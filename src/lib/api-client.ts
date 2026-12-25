/**
 * src/lib/api-client.ts
 *
 * Reusable, isomorphic API Client for the Digital Midwife Platform.
 * Compatible with Next.js App Router (Server Components & Client Components).
 *
 * Features:
 * 1. Base URL resolution using process.env.NEXT_PUBLIC_API_URL.
 * 2. Automatic NextAuth session retrieval & Bearer token attachment.
 * 3. Query parameter serialization.
 * 4. Automatic JSON serialization & error parsing.
 * 5. Full support for Next.js caching options (revalidate, tags, cache).
 */

export class ApiError extends Error {
  status: number;
  data: any;

  constructor(message: string, status: number, data?: any) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  params?: Record<string, string | number | boolean | undefined | null>;
  body?: any;
  token?: string; // Optional manual override
  _isRetry?: boolean;
  timeout?: number; // Custom timeout in milliseconds
  next?: {
    revalidate?: number | false;
    tags?: string[];
  };
}

/**
 * Safely resolves the active access token across both Server and Client environments.
 */
// Client-side in-memory session token cache & deduplication to eliminate session fetching loop
let clientCachedToken: string | null = null;
let clientTokenExpiry = 0;
let inFlightSessionPromise: Promise<string | null> | null = null;
const inFlightRefreshes = new Map<string, Promise<string | null>>();

export function clearTokenCache(): void {
  clientCachedToken = null;
  clientTokenExpiry = 0;
  inFlightSessionPromise = null;
}

async function refreshAccessToken(refreshToken: string): Promise<string | null> {
  const pendingRefresh = inFlightRefreshes.get(refreshToken);
  if (pendingRefresh) return pendingRefresh;

  const refreshPromise = (async () => {
    const baseUrl = (process.env.NEXT_PUBLIC_API_URL || "https://cbcm-backend-tntq.onrender.com").replace(/\/+$/, "");
    const refreshEndpoint = baseUrl.endsWith("/api/v1")
      ? `${baseUrl}/auth/refresh-token`
      : `${baseUrl}/api/v1/auth/refresh-token`;
    const response = await fetch(refreshEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });

    if (!response.ok) return null;

    const data = await response.json().catch(() => null);
    const payload = data?.data || data;
    return payload?.accessToken || payload?.token || null;
  })();

  inFlightRefreshes.set(refreshToken, refreshPromise);
  try {
    return await refreshPromise;
  } finally {
    if (inFlightRefreshes.get(refreshToken) === refreshPromise) {
      inFlightRefreshes.delete(refreshToken);
    }
  }
}

/**
 * Safely resolves the active access token across both Server and Client environments.
 * Caches client tokens for 60s and deduplicates in-flight calls to eliminate session loops.
 */
async function resolveAccessToken(): Promise<string | null> {
  try {
    if (typeof window === "undefined") {
      // SERVER-SIDE: Read cookies via NextAuth getServerSession
      const { getServerSession } = await import("next-auth/next");
      const { authOptions } = await import("@/app/api/auth/[...nextauth]/route");
      const session = await getServerSession(authOptions);
      return session?.accessToken || (session as any)?.user?.accessToken || null;
    } else {
      // CLIENT-SIDE: Return cached token if still fresh (valid for at least 30s)
      if (clientCachedToken && Date.now() < clientTokenExpiry) {
        return clientCachedToken;
      }

      // Deduplicate concurrent getSession() requests
      if (inFlightSessionPromise) {
        return await inFlightSessionPromise;
      }

      inFlightSessionPromise = (async () => {
        try {
          const { getSession } = await import("next-auth/react");
          const session = await getSession();
          const token = session?.accessToken || (session as any)?.user?.accessToken || null;
          if (token) {
            clientCachedToken = token;
            // Cache token for 60 seconds
            clientTokenExpiry = Date.now() + 60_000;
          } else {
            clientCachedToken = null;
            clientTokenExpiry = 0;
          }
          return token;
        } catch {
          return null;
        } finally {
          inFlightSessionPromise = null;
        }
      })();

      return await inFlightSessionPromise;
    }
  } catch (err) {
    // If running in an unauthenticated or public context, proceed without token
    return null;
  }
}

/**
 * Builds the complete URL by combining NEXT_PUBLIC_API_URL and the endpoint path.
 */
function buildUrl(endpoint: string, params?: Record<string, string | number | boolean | undefined | null>): string {
  // If endpoint is already an absolute URL (e.g. starts with http:// or https://), use it directly
  let fullUrl: string;
  if (/^https?:\/\//i.test(endpoint)) {
    fullUrl = endpoint;
  } else {
    const rawBase = (process.env.NEXT_PUBLIC_API_URL || "https://cbcm-backend-tntq.onrender.com/api/v1").replace(/\/+$/, "");
    let cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;

    // Prevent duplicate `/api/v1` or `/api` if base URL already ends with it
    if (rawBase.endsWith("/api/v1") && cleanEndpoint.startsWith("/api/v1/")) {
      cleanEndpoint = cleanEndpoint.substring(7);
    } else if (rawBase.endsWith("/api") && cleanEndpoint.startsWith("/api/")) {
      cleanEndpoint = cleanEndpoint.substring(4);
    }

    fullUrl = `${rawBase}${cleanEndpoint}`;
  }

  // Append query parameters if provided
  if (params) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        searchParams.append(key, String(value));
      }
    });
    const queryString = searchParams.toString();
    if (queryString) {
      fullUrl += fullUrl.includes("?") ? `&${queryString}` : `?${queryString}`;
    }
  }

  return fullUrl;
}

/**
 * Primary fetch wrapper.
 *
 * @example
 * // GET request with auto-attached token
 * const mentees = await apiClient<MenteeUser[]>("/api/v1/users?role=mentee");
 *
 * @example
 * // POST request with JSON body
 * const newMentor = await apiClient.post<MentorUser>("/api/v1/users", {
 *   name: "Sister Almaz",
 *   role: "mentor"
 * });
 */
export async function apiClient<T = any>(
  endpoint: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { params, body, token: explicitToken, headers: customHeaders, ...fetchOptions } = options;

  const url = buildUrl(endpoint, params);
  const headers = new Headers(customHeaders);

  // 1. Attach Bearer token if not already explicitly provided in headers
  let currentToken: string | null = explicitToken || null;
  if (!headers.has("Authorization")) {
    currentToken = currentToken || (await resolveAccessToken());
    if (currentToken) {
      headers.set("Authorization", `Bearer ${currentToken}`);
    }
  } else {
    const authHeader = headers.get("Authorization") || "";
    currentToken = authHeader.replace(/^Bearer\s+/i, "");
  }

  // 2. Handle Body and Content-Type
  let resolvedBody: BodyInit | undefined = undefined;
  if (body !== undefined && body !== null) {
    if (typeof body === "string" || body instanceof FormData || body instanceof URLSearchParams || body instanceof Blob) {
      resolvedBody = body;
    } else {
      // Plain JavaScript object or array
      resolvedBody = JSON.stringify(body);
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
    }
  }

  // 3. Ensure Accept and Accept-Language headers are forwarded
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }
  if (!headers.has("Accept-Language")) {
    let activeLang = "en";
    try {
      if (typeof window !== "undefined") {
        const stored = window.localStorage.getItem("cbcm_lang");
        if (stored === "am" || stored === "en") {
          activeLang = stored;
        } else {
          const match = document.cookie.match(/(?:^|;\s*)cbcm_lang=(am|en)\b/);
          if (match) activeLang = match[1];
        }
      } else {
        const { cookies } = await import("next/headers");
        const cookieStore = await cookies();
        const cookieLang = cookieStore.get("cbcm_lang")?.value;
        if (cookieLang === "am" || cookieLang === "en") {
          activeLang = cookieLang;
        }
      }
    } catch {
      // Fallback safely to English outside request/browser contexts
    }
    headers.set("Accept-Language", activeLang);
  }

  // 4. Execute fetch with safe timeout (extended for multipart video/document uploads)
  const method = (fetchOptions.method || "GET").toUpperCase();
  const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
  const isMultipartUpload =
    resolvedBody instanceof FormData || resolvedBody instanceof Blob;
  const defaultTimeout = isMultipartUpload
    ? 300_000
    : isMutation
      ? 60_000
      : 45_000;
  const timeoutMs = options.timeout ?? defaultTimeout;
  const signal = fetchOptions.signal || AbortSignal.timeout(timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      headers,
      body: resolvedBody,
      signal,
    });
  } catch (fetchErr: any) {
    if (
      fetchErr?.name === "TimeoutError" ||
      String(fetchErr?.message || "").toLowerCase().includes("timed out") ||
      String(fetchErr?.message || "").toLowerCase().includes("signal")
    ) {
      throw new ApiError(
        isMultipartUpload
          ? "The file upload timed out before completing. Large video files may exceed backend upload limits or take longer over slow connections — try a smaller/compressed video or paste an external video URL."
          : "The server took too long to respond. The backend may be cold-starting or busy. Please try submitting again.",
        504,
        { code: "TIMEOUT", message: fetchErr?.message }
      );
    }
    throw fetchErr;
  }

  // 5. Handle HTTP errors
  if (!response.ok) {
    const isServerError = response.status >= 500;
    const method = (fetchOptions.method || "GET").toUpperCase();
    const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(method);

    // Strictly disable automatic retries for HTTP 500+ errors and mutations.
    // Only attempt 401 token refresh retry for idempotent GET requests.
    if (response.status === 401 && !options?._isRetry && !isServerError && !isMutation) {
      clearTokenCache();
      try {
        let refreshToken: string | null = null;
        if (typeof window !== "undefined") {
          const { getSession } = await import("next-auth/react");
          const session = await getSession();
          refreshToken = (session as any)?.refreshToken || (session as any)?.user?.refreshToken || null;
        } else {
          const { getServerSession } = await import("next-auth/next");
          const { authOptions } = await import("@/app/api/auth/[...nextauth]/route");
          const session = await getServerSession(authOptions);
          refreshToken = (session as any)?.refreshToken || (session as any)?.user?.refreshToken || null;
        }

        if (refreshToken) {
          const freshAccessToken = await refreshAccessToken(refreshToken);
          if (freshAccessToken) {
            return apiClient<T>(endpoint, {
              ...options,
              _isRetry: true,
              token: freshAccessToken,
            });
          }
        }
      } catch {
        // Fall through to standard error handling if retry fails
      }
    }

    let errorData: any = null;
    let errorMessage = `API request failed with status ${response.status}: ${response.statusText}`;

    try {
      errorData = await response.json();
      const detailsList = errorData?.error?.details || errorData?.details;
      let detailMsg = "";
      if (Array.isArray(detailsList) && detailsList.length > 0) {
        detailMsg = detailsList
          .map((d: any) => d?.message || d?.msg || (typeof d === "string" ? d : JSON.stringify(d)))
          .join(", ");
      } else if (typeof detailsList === "string") {
        detailMsg = detailsList;
      }

      const mainMsg = errorData?.error?.message || errorData?.message;
      if (mainMsg && detailMsg) {
        errorMessage = `${mainMsg}: ${detailMsg}`;
      } else if (mainMsg) {
        errorMessage = mainMsg;
      } else if (detailMsg) {
        errorMessage = detailMsg;
      } else if (errorData?.error) {
        errorMessage = typeof errorData.error === "string" ? errorData.error : JSON.stringify(errorData.error);
      }
    } catch {
      // Response was not JSON
    }

    throw new ApiError(errorMessage, response.status, errorData);
  }

  // 6. Handle 204 No Content
  if (response.status === 204) {
    return {} as T;
  }

  // 7. Parse and return JSON response
  try {
    const json = await response.json();
    return json as T;
  } catch {
    return {} as T;
  }
}

// Convenience helper methods
apiClient.get = <T = any>(endpoint: string, options?: Omit<ApiRequestOptions, "method" | "body">) => {
  return apiClient<T>(endpoint, { ...options, method: "GET" });
};

apiClient.post = <T = any>(endpoint: string, body?: any, options?: Omit<ApiRequestOptions, "method" | "body">) => {
  return apiClient<T>(endpoint, { ...options, method: "POST", body });
};

apiClient.put = <T = any>(endpoint: string, body?: any, options?: Omit<ApiRequestOptions, "method" | "body">) => {
  return apiClient<T>(endpoint, { ...options, method: "PUT", body });
};

apiClient.patch = <T = any>(endpoint: string, body?: any, options?: Omit<ApiRequestOptions, "method" | "body">) => {
  return apiClient<T>(endpoint, { ...options, method: "PATCH", body });
};

apiClient.delete = <T = any>(endpoint: string, options?: Omit<ApiRequestOptions, "method" | "body">) => {
  return apiClient<T>(endpoint, { ...options, method: "DELETE" });
};

/** GET a protected binary response while preserving the same API URL and auth handling. */
apiClient.getBlob = async (endpoint: string, options: Omit<ApiRequestOptions, "method" | "body"> = {}) => {
  const { params, token: explicitToken, headers: customHeaders, ...fetchOptions } = options;
  const url = buildUrl(endpoint, params);
  const headers = new Headers(customHeaders);
  const token = explicitToken || (await resolveAccessToken());
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...fetchOptions,
    method: "GET",
    headers,
    signal: fetchOptions.signal || AbortSignal.timeout(options.timeout || 180000),
  });

  if (!response.ok) {
    let message = `API request failed with status ${response.status}`;
    try {
      const data = await response.json();
      message = data?.error?.message || data?.message || message;
    } catch {
      // Keep the status-based message for non-JSON responses.
    }
    throw new ApiError(message, response.status);
  }

  return response.blob();
};

export default apiClient;
