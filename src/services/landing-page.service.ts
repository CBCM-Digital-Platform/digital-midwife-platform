import { ApiError, apiClient } from "@/lib/api-client";
import { DEFAULT_LANDING_PAGE_CONTENT } from "@/config/landing-page-defaults";
import type { LandingPageContent } from "@/types/landing-page";

interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
}

interface LandingPageResponse {
  content: LandingPageContent;
  updated_at: string;
}

function requireLandingPage(response: ApiResponse<LandingPageResponse>): LandingPageContent {
  if (!response?.success || !response.data?.content || typeof response.data.content !== "object") {
    throw new Error(response?.error?.message || "The landing page API returned invalid content.");
  }
  return response.data.content;
}

export async function getPublicLandingPageContent(): Promise<LandingPageContent> {
  try {
    return requireLandingPage(
      await apiClient.get<ApiResponse<LandingPageResponse>>("/api/v1/landing-page")
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return DEFAULT_LANDING_PAGE_CONTENT;
    }
    throw error;
  }
}

export async function getAdminLandingPageContent(): Promise<LandingPageContent> {
  return requireLandingPage(
    await apiClient.get<ApiResponse<LandingPageResponse>>("/api/v1/landing-page/admin")
  );
}

export async function updateLandingPageContent(content: LandingPageContent): Promise<LandingPageContent> {
  return requireLandingPage(
    await apiClient.patch<ApiResponse<LandingPageResponse>>(
      "/api/v1/landing-page/admin",
      { content }
    )
  );
}
