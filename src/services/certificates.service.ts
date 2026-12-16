import { apiClient, ApiError } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { openBlobInNewTab } from "@/services/resources.service";

export type CertificateStatus = "issued" | "revoked";

export interface CertificateRecord {
  id: number;
  mentee_id: number;
  cycle_id: number;
  thematic_area_id: number;
  template_id: number | null;
  mentee_name_snapshot: string;
  status: CertificateStatus;
  pdf_url: string | null;
  issued_by: number | null;
  issued_at: string;
  version: number;
  mentee?: {
    id: number;
    full_name: string;
    email?: string;
  } | null;
  cycle?: {
    id: number;
    name: string;
  } | null;
  thematicArea?: {
    id: number;
    name: string;
  } | null;
  template?: {
    id: number;
    name: string;
  } | null;
  issuedBy?: {
    id: number;
    full_name: string;
  } | null;
}

export interface CertificateListResult {
  items: CertificateRecord[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CertificateEligibilityResult {
  eligible: boolean;
  reason: string | null;
  assessment: Record<string, unknown> | null;
  existingCertificate: CertificateRecord | null;
  noActivePassingRule?: boolean;
}

export interface IssueCertificateInput {
  mentee_id: number;
  cycle_id: number;
  thematic_area_id: number;
  template_id?: number | null;
}

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RawRecord)
    : {};
}

function asString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function unwrapData(payload: unknown): unknown {
  let current = payload;
  for (let i = 0; i < 3; i++) {
    if (Array.isArray(current) || current === null || typeof current !== "object") {
      return current;
    }
    const rec = current as RawRecord;
    if (rec.data !== undefined && rec.data !== current) {
      current = rec.data;
      continue;
    }
    break;
  }
  return current;
}

function normalizeCertificate(raw: unknown): CertificateRecord | null {
  const rec = asRecord(raw);
  const id = asNumber(rec.id);
  if (!id || id <= 0) return null;

  const menteeObj = asRecord(rec.mentee);
  const cycleObj = asRecord(rec.cycle);
  const areaObj = asRecord(rec.thematicArea ?? rec.thematic_area);
  const templateObj = asRecord(rec.template);
  const issuedByObj = asRecord(rec.issuedBy ?? rec.issued_by_user);

  const menteeId = asNumber(rec.mentee_id ?? rec.menteeId ?? menteeObj.id) ?? 0;
  const cycleId = asNumber(rec.cycle_id ?? rec.cycleId ?? cycleObj.id) ?? 0;
  const areaId =
    asNumber(rec.thematic_area_id ?? rec.thematicAreaId ?? areaObj.id) ?? 0;

  const rawStatus = String(rec.status ?? "issued").toLowerCase();
  const status: CertificateStatus = rawStatus === "revoked" ? "revoked" : "issued";

  const menteeName =
    asString(rec.mentee_name_snapshot ?? rec.menteeNameSnapshot) ??
    asString(menteeObj.full_name ?? menteeObj.fullName ?? menteeObj.name) ??
    `Mentee #${menteeId || id}`;

  return {
    id,
    mentee_id: menteeId,
    cycle_id: cycleId,
    thematic_area_id: areaId,
    template_id: asNumber(rec.template_id ?? rec.templateId ?? templateObj.id),
    mentee_name_snapshot: menteeName,
    status,
    pdf_url: asString(rec.pdf_url ?? rec.pdfUrl),
    issued_by: asNumber(rec.issued_by ?? rec.issuedById ?? issuedByObj.id),
    issued_at:
      asString(rec.issued_at ?? rec.issuedAt) ?? new Date().toISOString(),
    version: asNumber(rec.version) ?? 1,
    mentee:
      Object.keys(menteeObj).length > 0
        ? {
            id: asNumber(menteeObj.id) ?? menteeId,
            full_name:
              asString(menteeObj.full_name ?? menteeObj.fullName ?? menteeObj.name) ??
              menteeName,
            email: asString(menteeObj.email) ?? undefined,
          }
        : null,
    cycle:
      Object.keys(cycleObj).length > 0
        ? {
            id: asNumber(cycleObj.id) ?? cycleId,
            name: asString(cycleObj.name) ?? `Cycle #${cycleId}`,
          }
        : null,
    thematicArea:
      Object.keys(areaObj).length > 0
        ? {
            id: asNumber(areaObj.id) ?? areaId,
            name: asString(areaObj.name) ?? `Thematic Area #${areaId}`,
          }
        : null,
    template:
      Object.keys(templateObj).length > 0
        ? {
            id: asNumber(templateObj.id) ?? 0,
            name: asString(templateObj.name) ?? "Standard Certificate",
          }
        : null,
    issuedBy:
      Object.keys(issuedByObj).length > 0
        ? {
            id: asNumber(issuedByObj.id) ?? 0,
            full_name:
              asString(issuedByObj.full_name ?? issuedByObj.fullName ?? issuedByObj.name) ??
              "Administrator",
          }
        : null,
  };
}

/**
 * GET /api/v1/certificates
 * Retrieves a paginated list of certificates (optionally filtered by mentee, cycle, thematic area, or status).
 */
export async function getCertificates(params?: {
  page?: number;
  limit?: number;
  mentee_id?: number;
  cycle_id?: number;
  thematic_area_id?: number;
  status?: CertificateStatus;
}): Promise<CertificateListResult> {
  const res = await apiClient.get<unknown>(ENDPOINTS.CERTIFICATES.BASE, {
    params: {
      page: params?.page ?? 1,
      limit: params?.limit ?? 100,
      ...(params?.mentee_id ? { mentee_id: params.mentee_id } : {}),
      ...(params?.cycle_id ? { cycle_id: params.cycle_id } : {}),
      ...(params?.thematic_area_id
        ? { thematic_area_id: params.thematic_area_id }
        : {}),
      ...(params?.status ? { status: params.status } : {}),
    },
  });

  const root = asRecord(res);
  const unwrapped = unwrapData(res);
  const rec = asRecord(unwrapped);

  const rawList = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(rec.items)
      ? rec.items
      : Array.isArray(rec.certificates)
        ? rec.certificates
        : Array.isArray(root.data)
          ? root.data
          : [];

  const items = rawList
    .map(normalizeCertificate)
    .filter((c): c is CertificateRecord => c !== null);

  const meta = asRecord(root.meta ?? rec.meta);
  return {
    items,
    page: asNumber(meta.page) ?? params?.page ?? 1,
    limit: asNumber(meta.limit) ?? params?.limit ?? 100,
    total: asNumber(meta.total) ?? items.length,
    totalPages: asNumber(meta.totalPages) ?? 1,
  };
}

/**
 * GET /api/v1/certificates/{id}
 */
export async function getCertificateById(
  id: string | number
): Promise<CertificateRecord | null> {
  const numericId = asNumber(id);
  if (!numericId || numericId < 1) {
    throw new Error("Certificate ID must be a positive integer.");
  }
  const res = await apiClient.get<unknown>(ENDPOINTS.CERTIFICATES.DETAIL(numericId));
  return normalizeCertificate(unwrapData(res));
}

/**
 * GET /api/v1/certificates/eligibility/{mentee_id}/{cycle_id}/{thematic_area_id}
 */
export async function checkCertificateEligibility(
  menteeId: string | number,
  cycleId: string | number,
  thematicAreaId: string | number
): Promise<CertificateEligibilityResult> {
  const mId = asNumber(menteeId);
  const cId = asNumber(cycleId);
  const taId = asNumber(thematicAreaId);
  if (!mId || !cId || !taId) {
    throw new Error("Mentee, Cycle, and Thematic Area are required to check eligibility.");
  }

  try {
    const res = await apiClient.get<unknown>(
      ENDPOINTS.CERTIFICATES.ELIGIBILITY(mId, cId, taId)
    );
    const data = asRecord(unwrapData(res));
    const existingCert = data.existingCertificate
      ? normalizeCertificate(data.existingCertificate)
      : null;

    return {
      eligible: Boolean(data.eligible),
      reason: asString(data.reason),
      assessment:
        data.assessment && typeof data.assessment === "object"
          ? asRecord(data.assessment)
          : null,
      existingCertificate: existingCert,
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 422) {
      return {
        eligible: false,
        reason:
          err.message ||
          "No active passing rule is configured for this cycle and thematic area.",
        assessment: null,
        existingCertificate: null,
        noActivePassingRule: true,
      };
    }
    throw err;
  }
}

/**
 * POST /api/v1/certificates
 */
export async function issueCertificate(
  input: IssueCertificateInput
): Promise<CertificateRecord> {
  if (!input.mentee_id || !input.cycle_id || !input.thematic_area_id) {
    throw new Error("Mentee, Cycle, and Thematic Area are required to issue a certificate.");
  }

  const body = {
    mentee_id: Number(input.mentee_id),
    cycle_id: Number(input.cycle_id),
    thematic_area_id: Number(input.thematic_area_id),
    ...(input.template_id ? { template_id: Number(input.template_id) } : {}),
  };

  const res = await apiClient.post<unknown>(ENDPOINTS.CERTIFICATES.BASE, body);
  const created = normalizeCertificate(unwrapData(res));
  if (!created) {
    throw new Error("Certificate was issued, but the server did not return certificate details.");
  }
  return created;
}

/**
 * DELETE /api/v1/certificates/{id}
 * Revokes an issued certificate.
 */
export async function revokeCertificate(id: string | number): Promise<void> {
  const numericId = asNumber(id);
  if (!numericId || numericId < 1) {
    throw new Error("Certificate ID must be a positive integer.");
  }
  await apiClient.delete(ENDPOINTS.CERTIFICATES.DETAIL(numericId));
}

/**
 * Opens the certificate PDF safely in a new tab (handling both protected API paths and relative uploads paths).
 */
export async function openCertificatePdf(cert: CertificateRecord): Promise<void> {
  let pdfPath = cert.pdf_url;
  if (!pdfPath) {
    const detailed = await getCertificateById(cert.id).catch(() => null);
    pdfPath = detailed?.pdf_url ?? null;
  }
  if (!pdfPath) {
    throw new Error("No PDF file URL is attached to this certificate yet.");
  }

  // Direct external URL (e.g., Cloudinary/S3)
  if (/^https?:\/\//i.test(pdfPath) && !pdfPath.includes("/api/v1/")) {
    window.open(pdfPath, "_blank", "noopener,noreferrer");
    return;
  }

  const normalizedPath = pdfPath.startsWith("/") ? pdfPath : `/${pdfPath}`;
  if (normalizedPath.includes("/api/v1/")) {
    const blob = await apiClient.getBlob(normalizedPath);
    openBlobInNewTab(blob);
    return;
  }

  // Relative backend path like "uploads/certificate-uuid.pdf"
  try {
    const blob = await apiClient.getBlob(normalizedPath);
    openBlobInNewTab(blob);
  } catch {
    const baseUrl = (
      process.env.NEXT_PUBLIC_API_URL || "https://cbcm-backend-tntq.onrender.com"
    ).replace(/\/+$/, "").replace(/\/api\/v1$/, "");
    window.open(`${baseUrl}${normalizedPath}`, "_blank", "noopener,noreferrer");
  }
}
