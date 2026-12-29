import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import type {
  AdminResource,
  AdminResourceType,
  CreateResourceInput,
  UpdateResourceInput,
  LearningMaterialCategory,
} from "@/types/resource";

const LOCAL_STORAGE_KEY = "cbcm_admin_resources_cache";
const LOCAL_ASSIGNMENTS_KEY = "cbcm_mentor_assigned_resources";

export interface StoredMentorAssignment {
  resourceId: string;
  mentorIds: string[];
  facilityId?: string;
  instructions?: string;
  assignedAt: string;
}

export function getStoredMentorAssignments(): StoredMentorAssignment[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_ASSIGNMENTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveMentorResourceAssignment(assignment: StoredMentorAssignment): void {
  if (typeof window === "undefined") return;
  try {
    const stored = getStoredMentorAssignments();
    const updated = [
      assignment,
      ...stored.filter(
        (a) =>
          !(
            a.resourceId === assignment.resourceId &&
            a.mentorIds.some((m) => assignment.mentorIds.includes(m))
          )
      ),
    ];
    localStorage.setItem(LOCAL_ASSIGNMENTS_KEY, JSON.stringify(updated));
  } catch (err) {
    console.warn("Failed to store mentor assignment locally:", err);
  }
}

export function isPracticalAssessmentResource(item: {
  category?: string | null;
  title?: string | null;
  description?: string | null;
  examinationStage?: string | null;
}): boolean {
  const cat = String(item?.category ?? "").toUpperCase();
  const stage = String(item?.examinationStage ?? "").toUpperCase();
  const title = String(item?.title ?? "").toLowerCase();
  const desc = String(item?.description ?? "").toLowerCase();

  if (
    cat === "EXAMINATION" ||
    cat === "PRETEST" ||
    cat === "POST_TEST" ||
    stage === "PRETEST" ||
    stage === "PRE_TEST" ||
    stage === "POST_TEST" ||
    title.includes("pre-test") ||
    title.includes("post-test") ||
    title.includes("course examination")
  ) {
    return false;
  }

  return (
    cat === "PRACTICAL_ASSESSMENT" ||
    title.startsWith("[osce]") ||
    title.includes("practical assessment") ||
    /\bosce\b/.test(title) ||
    desc.startsWith("osce practical checklist:") ||
    desc.includes("topic/skill:") ||
    desc.includes("clinical observation steps")
  );
}

/**
 * Normalizes backend raw API object from /api/v1/resources to a standard AdminResource.
 */
export function normalizeAdminResource(inputRaw: any): AdminResource {
  const raw =
    inputRaw?.resource && typeof inputRaw.resource === "object"
      ? { ...inputRaw.resource, thematic_area_id: inputRaw.resource.thematic_area_id ?? inputRaw.thematic_area_id, thematicAreaId: inputRaw.resource.thematicAreaId ?? inputRaw.thematicAreaId }
      : inputRaw;
  const id = String(raw?.id ?? raw?._id ?? inputRaw?.resource_id ?? inputRaw?.resourceId ?? "");
  const title = String(raw?.title || raw?.name || "Untitled Resource").trim();
  const description = String(raw?.description || raw?.summary || "").trim();

  // Keep the library's display types while preserving the backend classification fields.
  const rawType = String(raw?.type || raw?.kind || "").toLowerCase().trim();
  let type: AdminResourceType = "document";
  if (rawType.includes("video")) {
    type = "video";
  } else if (rawType.includes("audio")) {
    type = "audio";
  } else if (rawType.includes("presentation") || rawType.includes("powerpoint")) {
    type = "presentation";
  } else if (rawType.includes("link") || rawType.includes("url")) {
    type = "link";
  } else {
    type = "document";
  }

  const fileId = raw?.file_id ?? raw?.fileId ?? raw?.file?.id;
  const fileName = raw?.file?.name || raw?.file_name || raw?.fileName;
  const sizeBytes = raw?.file?.sizeBytes ?? raw?.size_bytes;
  const fileSizeMb = sizeBytes
    ? Number((sizeBytes / (1024 * 1024)).toFixed(1))
    : raw?.sizeMb ?? undefined;

  let url = raw?.url || "";
  if (!url && fileId) {
    const baseUrl = (
      process.env.NEXT_PUBLIC_API_URL || "https://cbcm-backend-tntq.onrender.com/api/v1"
    ).replace(/\/+$/, "");
    url = `${baseUrl}/uploads/${fileId}/content`;
  }

  const createdAt = raw?.created_at || raw?.createdAt || new Date().toISOString();
  const updatedAt = raw?.updated_at || raw?.updatedAt || createdAt;

  const rawCategory = raw?.category as LearningMaterialCategory | undefined;
  const resolvedCategory: LearningMaterialCategory | undefined = isPracticalAssessmentResource({
    category: rawCategory,
    title,
    description,
    examinationStage: raw?.examination_stage ?? raw?.examinationStage,
  })
    ? "PRACTICAL_ASSESSMENT"
    : rawCategory;

  return {
    id,
    title,
    description,
    type,
    url: url || undefined,
    fileId,
    fileName,
    fileSizeMb,
    thematicAreaId:
      raw?.thematic_area_id ??
      raw?.thematicAreaId ??
      raw?.thematicArea?.id ??
      raw?.thematic_area?.id ??
      raw?.module?.thematic_area_id ??
      raw?.module?.thematicAreaId,
    thematicAreaName:
      raw?.thematicArea?.name ??
      raw?.thematic_area?.name ??
      raw?.thematic_area_name ??
      raw?.thematicAreaName,
    moduleId: raw?.module_id ?? raw?.moduleId ?? raw?.module?.id,
    category: resolvedCategory,
    examinationStage: raw?.examination_stage ?? raw?.examinationStage,
    isRequired: raw?.is_required ?? raw?.isRequired,
    createdAt,
    updatedAt,
  };
}

/**
 * Normalizes backend raw API object from /api/v1/hierarchical-resources to a standard AdminResource.
 */
export function normalizeHierarchicalResource(raw: any): AdminResource {
  const id = String(raw?.id ?? raw?._id ?? "");
  const title = String(raw?.title || raw?.name || "Untitled Resource").trim();
  const description = String(raw?.description || "").trim();

  const rawType = String(raw?.type || "").toLowerCase().trim();
  let type: AdminResourceType = "document";
  if (rawType.includes("video")) {
    type = "video";
  } else if (rawType.includes("link") || rawType.includes("url")) {
    type = "link";
  } else {
    type = "document";
  }

  const baseUrl = (
    process.env.NEXT_PUBLIC_API_URL || "https://cbcm-backend-tntq.onrender.com/api/v1"
  ).replace(/\/+$/, "");
  const url = `${baseUrl}/hierarchical-resources/${id}/content`;

  const createdAt = raw?.created_at || raw?.createdAt || new Date().toISOString();
  const updatedAt = raw?.updated_at || raw?.updatedAt || createdAt;

  return {
    id,
    title,
    description,
    type,
    url,
    fileName: raw?.original_filename || raw?.originalFilename || raw?.fileName,
    createdAt,
    updatedAt,
  };
}

/**
 * Retrieves user-created resources from browser localStorage.
 * Strictly ignores any predefined mock data.
 */
export function getStoredResources(): AdminResource[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    // Filter out dummy/mock items
    const dummyIds = new Set(["1", "2", "3", "4", "5", "6"]);
    return parsed.filter(
      (item: any) =>
        item &&
        typeof item.id === "string" &&
        !dummyIds.has(item.id) &&
        !item.id.match(/^res-[0-9]+$/)
    );
  } catch {
    return [];
  }
}

/**
 * Saves user-created resources to browser localStorage.
 */
export function saveStoredResources(resources: AdminResource[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(resources));
  } catch (err) {
    console.warn("Failed to persist resources locally:", err);
  }
}

/**
 * Helper to check whether the current user is in a mock session.
 */
async function isMockUserSession(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const { getSession } = await import("next-auth/react");
    const session = await getSession();
    const token = (session as any)?.accessToken || (session as any)?.user?.accessToken;
    return !token || String(token).startsWith("mock-");
  } catch {
    return false;
  }
}

/** GET /api/v1/resources. Visibility is enforced by the backend actor scope. */
export async function getResources(filters?: {
  category?: string;
  thematicAreaId?: string | number;
}): Promise<AdminResource[]> {
  const mergedList: AdminResource[] = [];
  const seenIds = new Set<string>();

  const query = new URLSearchParams({ limit: "100" });
  if (filters?.category) query.set("category", filters.category);
  if (filters?.thematicAreaId) query.set("thematic_area_id", String(filters.thematicAreaId));

  // 1. Fetch standard resources
  try {
    const res = await apiClient.get<any>(`${ENDPOINTS.RESOURCES.BASE}?${query.toString()}`);

    const rawList = Array.isArray(res?.data)
      ? res.data
      : Array.isArray(res?.data?.resources)
      ? res.data.resources
      : Array.isArray(res?.data?.items)
      ? res.data.items
      : Array.isArray(res?.data?.data)
      ? res.data.data
      : Array.isArray(res?.resources)
      ? res.resources
      : Array.isArray(res?.items)
      ? res.items
      : Array.isArray(res)
      ? res
      : [];

    for (const r of rawList) {
      const norm = normalizeAdminResource(r);
      if (norm.id && !seenIds.has(norm.id)) {
        seenIds.add(norm.id);
        mergedList.push(norm);
      }
    }
  } catch (err: any) {
    console.warn("Failed to fetch standard resources from backend API:", err?.message || err);
  }

  return mergedList;
}

/** GET /api/v1/resources?thematic_area_id={id}&limit=100 */
export async function getResourcesByThematicArea(
  thematicAreaId: string | number
): Promise<AdminResource[]> {
  const numericAreaId = parsePositiveInt(thematicAreaId);
  if (!numericAreaId) return [];

  try {
    const res = await apiClient.get<Record<string, unknown>>(
      `${ENDPOINTS.RESOURCES.BASE}?thematic_area_id=${numericAreaId}&limit=100`
    );
    const dataObj = res?.data as Record<string, unknown> | undefined;
    const rawList = Array.isArray(res?.data)
      ? res.data
      : Array.isArray(dataObj?.resources)
      ? dataObj.resources
      : Array.isArray(dataObj?.items)
      ? dataObj.items
      : Array.isArray(dataObj?.data)
      ? dataObj.data
      : Array.isArray(res?.resources)
      ? res.resources
      : Array.isArray(res?.items)
      ? res.items
      : Array.isArray(res)
      ? res
      : [];

    const seen = new Set<string>();
    const results: AdminResource[] = [];
    for (const item of rawList) {
      const norm = normalizeAdminResource(item);
      if (norm.id && !seen.has(norm.id)) {
        seen.add(norm.id);
        results.push(norm);
      }
    }
    return results;
  } catch {
    return [];
  }
}

export const RESOURCE_ALLOWED_ERROR_MESSAGE =
  "Only PDF, PowerPoint, audio, and video files are allowed.";

export type UploadResourceChoice = "pdf" | "presentation" | "video" | "audio" | "link";

export const RESOURCE_ACCEPT_BY_CHOICE: Record<
  Exclude<UploadResourceChoice, "link">,
  string
> = {
  pdf: ".pdf,application/pdf",
  presentation:
    ".ppt,.pptx,.odp,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.oasis.opendocument.presentation",
  video:
    ".mp4,.webm,.mov,.m4v,.avi,.mkv,.mpeg,.mpg,.ogv,.3gp,.wmv,video/*",
  audio:
    ".mp3,.wav,.m4a,.ogg,.oga,.aac,.flac,.weba,.wma,audio/*",
};

export const RESOURCE_FILE_ACCEPT_STANDARD =
  ".pdf,.ppt,.pptx,.odp,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.oasis.opendocument.presentation";

export const RESOURCE_FILE_ACCEPT_TRAINING =
  ".pdf,.ppt,.pptx,.odp,.mp4,.webm,.mov,.m4v,.avi,.mkv,.mpeg,.mpg,.ogv,.3gp,.wmv,.mp3,.wav,.m4a,.ogg,.oga,.aac,.flac,.weba,.wma,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.oasis.opendocument.presentation,video/*,audio/*";

export const RESOURCE_FILE_ACCEPT_ALL = RESOURCE_FILE_ACCEPT_TRAINING;

export function getUploadChoiceErrorMessage(
  choice: Exclude<UploadResourceChoice, "link">
): string {
  switch (choice) {
    case "pdf":
      return "Please select a valid PDF (.pdf) file.";
    case "presentation":
      return "Please select a valid PowerPoint (.ppt, .pptx, .odp) file.";
    case "video":
      return "Please select a valid video file (.mp4, .webm, .mov, etc.).";
    case "audio":
      return "Please select a valid audio file (.mp3, .wav, .m4a, etc.).";
  }
}

export function isFileValidForUploadChoice(
  file: File | null | undefined,
  choice: Exclude<UploadResourceChoice, "link">
): boolean {
  if (!isAllowedResourceFile(file)) return false;
  return detectBackendResourceType(undefined, file) === choice;
}

const RESOURCE_EXTENSION_MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".odp": "application/vnd.oasis.opendocument.presentation",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
  ".avi": "video/x-msvideo",
  ".mkv": "video/x-matroska",
  ".mpeg": "video/mpeg",
  ".mpg": "video/mpeg",
  ".ogv": "video/ogg",
  ".3gp": "video/3gpp",
  ".wmv": "video/x-ms-wmv",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".weba": "audio/webm",
  ".wma": "audio/x-ms-wma",
};

function getFileExtensionLower(fileName?: string): string {
  const name = (fileName || "").trim().toLowerCase();
  const lastDot = name.lastIndexOf(".");
  return lastDot >= 0 ? name.slice(lastDot) : "";
}

/**
 * Checks whether a File is one of the backend-accepted resource types:
 * PDF, PowerPoint, audio, or video.
 */
export function isAllowedResourceFile(file?: File | null): boolean {
  if (!file) return false;
  const ext = getFileExtensionLower(file.name);
  const mime = (file.type || "").toLowerCase();

  if (ext && ext in RESOURCE_EXTENSION_MIME_MAP) {
    return true;
  }

  return (
    mime === "application/pdf" ||
    mime === "application/vnd.ms-powerpoint" ||
    mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
    mime === "application/vnd.oasis.opendocument.presentation" ||
    mime.includes("presentation") ||
    mime.includes("powerpoint") ||
    mime.startsWith("video/") ||
    mime.startsWith("audio/")
  );
}

/**
 * Validates that an uploadable resource file is PDF, PowerPoint, audio, or video,
 * and repairs empty/generic `application/octet-stream` MIME types from browser pickers.
 */
export function validateAndNormalizeResourceFile(file: File): File {
  if (!isAllowedResourceFile(file)) {
    throw new Error(RESOURCE_ALLOWED_ERROR_MESSAGE);
  }

  const ext = getFileExtensionLower(file.name);
  const mime = (file.type || "").toLowerCase();
  const mappedMime = ext ? RESOURCE_EXTENSION_MIME_MAP[ext] : undefined;

  if (mappedMime && (!mime || mime === "application/octet-stream")) {
    return new File([file], file.name, {
      type: mappedMime,
      lastModified: file.lastModified,
    });
  }

  return file;
}

/**
 * Detects the correct backend resource type based on uploaded file extension and MIME type.
 * Ensures that presentation slides uploaded as PDF are sent as type 'pdf' to satisfy
 * backend MIME validation, while preserving category 'POWERPOINT_PRESENTATION'.
 */
export function detectBackendResourceType(
  requestedType?: string,
  file?: File | null,
  fileName?: string
): "pdf" | "presentation" | "video" | "audio" {
  const name = (file?.name || fileName || "").toLowerCase();
  const mime = (file?.type || "").toLowerCase();

  // 1. Detect from actual file extension / MIME first if a file is present
  if (name.endsWith(".pdf") || mime === "application/pdf") {
    return "pdf";
  }
  if (
    name.endsWith(".ppt") ||
    name.endsWith(".pptx") ||
    name.endsWith(".odp") ||
    mime.includes("presentation") ||
    mime.includes("powerpoint")
  ) {
    return "presentation";
  }
  if (
    name.endsWith(".mp4") ||
    name.endsWith(".webm") ||
    name.endsWith(".mov") ||
    name.endsWith(".m4v") ||
    name.endsWith(".avi") ||
    name.endsWith(".mkv") ||
    name.endsWith(".mpeg") ||
    name.endsWith(".mpg") ||
    name.endsWith(".ogv") ||
    name.endsWith(".3gp") ||
    name.endsWith(".wmv") ||
    mime.startsWith("video/")
  ) {
    return "video";
  }
  if (
    name.endsWith(".mp3") ||
    name.endsWith(".wav") ||
    name.endsWith(".m4a") ||
    name.endsWith(".ogg") ||
    name.endsWith(".oga") ||
    name.endsWith(".aac") ||
    name.endsWith(".flac") ||
    name.endsWith(".weba") ||
    name.endsWith(".wma") ||
    mime.startsWith("audio/")
  ) {
    return "audio";
  }

  // 2. Fall back to requested type
  const req = (requestedType || "").toLowerCase();
  if (req.includes("presentation") || req.includes("powerpoint")) {
    return "presentation";
  }
  if (req.includes("video")) {
    return "video";
  }
  if (req.includes("audio")) {
    return "audio";
  }
  return "pdf";
}

/**
 * Generates a valid standard PDF 1.4 binary blob in-memory with exact byte offsets.
 * Used for attaching official clinical documentation (e.g. OSCE Practical Checklists)
 * so that live backend resource creation always has a valid file_id.
 */
export function createDocumentPdfBlob(title: string, lines: string[] = []): Blob {
  const safeTitle = (title || "Clinical Resource").replace(/[()\\]/g, "");
  const textCommands: string[] = [
    "BT",
    "/F1 16 Tf",
    "50 740 Td",
    `(${safeTitle}) Tj`,
    "/F1 10 Tf",
    "0 -25 Td",
    "(Digital Midwife Mentoring Platform - Clinical Documentation) Tj",
    "0 -20 Td",
  ];

  for (const line of lines.slice(0, 25)) {
    const safeLine = line.replace(/[()\\]/g, "").slice(0, 95);
    textCommands.push(`(${safeLine}) Tj`, "0 -16 Td");
  }
  textCommands.push("ET");

  const streamContent = textCommands.join("\n");
  const encoder = new TextEncoder();
  const streamLength = encoder.encode(streamContent).length;

  const header = "%PDF-1.4\n";
  const obj1 = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
  const obj2 = "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n";
  const obj3 = "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n";
  const obj4 = `4 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamContent}\nendstream\nendobj\n`;
  const obj5 = "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n";

  const offset1 = encoder.encode(header).length;
  const offset2 = offset1 + encoder.encode(obj1).length;
  const offset3 = offset2 + encoder.encode(obj2).length;
  const offset4 = offset3 + encoder.encode(obj3).length;
  const offset5 = offset4 + encoder.encode(obj4).length;
  const xrefOffset = offset5 + encoder.encode(obj5).length;

  const pad10 = (n: number) => String(n).padStart(10, "0");
  const xref = `xref\n0 6\n0000000000 65535 f \n${pad10(offset1)} 00000 n \n${pad10(offset2)} 00000 n \n${pad10(offset3)} 00000 n \n${pad10(offset4)} 00000 n \n${pad10(offset5)} 00000 n \n`;
  const trailer = `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const fullPdf = header + obj1 + obj2 + obj3 + obj4 + obj5 + xref + trailer;
  return new Blob([fullPdf], { type: "application/pdf" });
}

export function createDocumentPdfFile(title: string, lines: string[] = []): File {
  const blob = createDocumentPdfBlob(title, lines);
  const safeName = (title || "Clinical_Resource").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 50);
  return new File([blob], `${safeName}.pdf`, { type: "application/pdf" });
}

/**
 * POST /api/v1/resources
 * Creates a resource in the backend database.
 */
export async function createResource(
  input: CreateResourceInput
): Promise<AdminResource> {
  let fileId: number | string | undefined = input.fileId;
  let fileName: string | undefined = undefined;
  let fileSizeMb: number | undefined = undefined;

  const isMock = await isMockUserSession();

  const trimmedUrl = input.url?.trim() || "";
  const isExternalVideoUrl =
    Boolean(trimmedUrl) &&
    (input.type === "video" || input.type === "link");

  // Handle file upload if a File instance is provided, or auto-generate a clinical PDF
  // only when neither a file/fileId nor an external video URL is supplied.
  let fileToUpload = input.file;
  if (!fileToUpload && !fileId && !isExternalVideoUrl) {
    fileToUpload = createDocumentPdfFile(
      input.title,
      input.description ? [input.description] : ["Clinical Mentorship Resource"]
    );
  }

  if (fileToUpload) {
    fileToUpload = validateAndNormalizeResourceFile(fileToUpload);
    fileName = fileToUpload.name;
    fileSizeMb = Number((fileToUpload.size / (1024 * 1024)).toFixed(2)) || 0.01;

    if (!isMock) {
      const formData = new FormData();
      formData.append("file", fileToUpload);
      formData.append("context", "resource");

      const uploadRes = await apiClient.post<any>(ENDPOINTS.UPLOADS.BASE, formData, {
        timeout: 300_000,
      });
      const uploaded = uploadRes?.data ?? uploadRes;
      const uploadedId = uploaded?.id ?? uploaded?.file?.id ?? uploaded?.upload?.id;
      if (uploadedId) {
        fileId = uploadedId;
      } else {
        throw new Error("File upload succeeded without returning a file ID.");
      }
    }
  }

  const parsedModuleId = input.moduleId ? parsePositiveInt(input.moduleId) : null;
  const backendType = isExternalVideoUrl
    ? "video"
    : detectBackendResourceType(input.type, fileToUpload, fileName);
  const category = input.category || "PARTICIPANT_MANUAL";
  if (category === "PRACTICAL_ASSESSMENT") {
    throw new Error(
      "Practical Assessments are managed through /api/v1/practical-checklists rather than /api/v1/resources."
    );
  }
  const backendCategory = category;
  const isCourseWideCategory =
    backendCategory === "PARTICIPANT_MANUAL" || backendCategory === "FACILITATOR_GUIDE";
  const isNonRequiredCategory = backendCategory === "FACILITATOR_GUIDE" || backendCategory === "ANSWER_KEY";

  const payload: Record<string, any> = {
    title: input.title.trim(),
    type: backendType,
    thematic_area_id: input.thematicAreaId ? Number(input.thematicAreaId) : null,
    category: backendCategory,
    is_required: isNonRequiredCategory ? false : (input.isRequired ?? true),
  };

  if (fileId) {
    payload.file_id = Number(fileId);
  } else if (!isExternalVideoUrl) {
    payload.file_id = null;
  }

  // Backend CreateResourceRequest oneOf requires examination_stage strictly for EXAMINATION
  // and forbids sending it for all other categories.
  if (backendCategory === "EXAMINATION") {
    const rawStage = String(input.examinationStage || "PRETEST").toUpperCase();
    payload.examination_stage = rawStage === "POST_TEST" ? "POST_TEST" : "PRETEST";
  }

  if (input.url && input.url.trim().length > 0) {
    payload.url = input.url.trim();
  }

  if (parsedModuleId && !isCourseWideCategory) {
    payload.module_id = parsedModuleId;
  }

  if (!isMock) {
    try {
      const res = await apiClient.post<any>(ENDPOINTS.RESOURCES.BASE, payload);
      const created = res?.data?.resource ?? res?.data ?? res;
      if (created?.id) {
        return normalizeAdminResource(created);
      }
      throw new Error("Server created the resource without returning a valid record ID.");
    } catch (err: any) {
      const msg = String(err?.message || "");
      // Retry only when a non-EXAMINATION category accidentally included examination_stage
      if (backendCategory !== "EXAMINATION" && msg.toLowerCase().includes("examination_stage")) {
        const cleanedPayload = { ...payload };
        delete cleanedPayload.examination_stage;
        const retryRes = await apiClient.post<any>(ENDPOINTS.RESOURCES.BASE, cleanedPayload);
        const created = retryRes?.data?.resource ?? retryRes?.data ?? retryRes;
        if (created?.id) {
          return normalizeAdminResource(created);
        }
      }
      // If thematic-area-only resource omitted module_id and backend expects explicit null, retry once with null
      if (!parsedModuleId && msg.toLowerCase().includes("module_id")) {
        const retryNullRes = await apiClient.post<Record<string, unknown>>(
          ENDPOINTS.RESOURCES.BASE,
          {
            ...payload,
            module_id: null,
          }
        );
        const retryData = retryNullRes?.data as Record<string, unknown> | undefined;
        const created = (retryData?.resource ?? retryNullRes?.data ?? retryNullRes) as Record<
          string,
          unknown
        >;
        if (created?.id) {
          return normalizeAdminResource(created);
        }
      }
      throw err;
    }
  }

  // Fallback local persistence
  const fallbackType: AdminResourceType =
    input.type === "video" || input.type === "audio" || input.type === "presentation" || input.type === "link"
      ? input.type
      : "document";

  const newResource: AdminResource = {
    id: `res-custom-${Date.now()}`,
    title: input.title.trim(),
    description: input.description?.trim() || "",
    type: fallbackType,
    url: input.url?.trim(),
    fileId,
    fileName,
    fileSizeMb,
    thematicAreaId: input.thematicAreaId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const stored = getStoredResources();
  saveStoredResources([newResource, ...stored]);
  return newResource;
}

/**
 * PATCH /api/v1/resources/{id}
 * Updates a resource in the backend database.
 */
export async function updateResource(
  id: string | number,
  input: UpdateResourceInput
): Promise<AdminResource> {
  const idStr = String(id);
  let fileId: number | string | undefined = input.fileId;
  let fileName: string | undefined = undefined;
  let fileSizeMb: number | undefined = undefined;

  const isMock = await isMockUserSession();

  let fileToUpload = input.file;
  if (fileToUpload) {
    fileToUpload = validateAndNormalizeResourceFile(fileToUpload);
    fileName = fileToUpload.name;
    fileSizeMb = Number((fileToUpload.size / (1024 * 1024)).toFixed(1));

    if (!isMock && !idStr.startsWith("res-custom-")) {
      const formData = new FormData();
      formData.append("file", fileToUpload);
      formData.append("context", "resource");

      const uploadRes = await apiClient.post<any>(ENDPOINTS.UPLOADS.BASE, formData, {
        timeout: 300_000,
      });
      const uploaded = uploadRes?.data ?? uploadRes;
      const uploadedId = uploaded?.id ?? uploaded?.file?.id ?? uploaded?.upload?.id;
      if (uploadedId) {
        fileId = uploadedId;
      } else {
        throw new Error("Updated file upload failed: no file ID returned by the server.");
      }
    }
  }

  const payload: Record<string, any> = {};
  if (input.title !== undefined) payload.title = input.title.trim();
  if (input.type !== undefined || fileToUpload !== undefined) {
    payload.type = detectBackendResourceType(input.type, fileToUpload, fileName);
  }
  if (fileId !== undefined) payload.file_id = Number(fileId);
  if (input.url !== undefined) {
    const trimmedUrl = input.url?.trim() || "";
    if (!trimmedUrl || !trimmedUrl.includes("/api/v1/")) {
      payload.url = trimmedUrl || null;
    }
  }
  if (input.thematicAreaId !== undefined) payload.thematic_area_id = Number(input.thematicAreaId);
  if (input.category !== undefined && input.category !== "PRACTICAL_ASSESSMENT") {
    payload.category = input.category;
  }
  if (payload.category === "EXAMINATION" && input.examinationStage !== undefined) {
    const rawStage = String(input.examinationStage || "PRETEST").toUpperCase();
    payload.examination_stage = rawStage === "POST_TEST" ? "POST_TEST" : "PRETEST";
  }
  if (input.isRequired !== undefined) payload.is_required = input.isRequired;
  if (input.moduleId === null) {
    payload.module_id = null;
  } else if (input.moduleId !== undefined) {
    const parsedMod = parsePositiveInt(input.moduleId);
    if (parsedMod) {
      payload.module_id = parsedMod;
    }
  }

  if (!isMock && !idStr.startsWith("res-custom-")) {
    try {
      const res = await apiClient.patch<any>(ENDPOINTS.RESOURCES.DETAIL(id), payload);
      const updated = res?.data?.resource ?? res?.data ?? res;
      if (updated?.id) {
        return normalizeAdminResource(updated);
      }
      throw new Error("Server updated the resource without returning an updated record.");
    } catch (err: any) {
      console.warn("Live backend resource update error:", err?.message || err);
      throw err;
    }
  }

  // Fallback local update
  const stored = getStoredResources();
  const existing = stored.find((r) => r.id === idStr);

  const fallbackUpdatedType: AdminResourceType =
    input.type === "video" || input.type === "audio" || input.type === "presentation" || input.type === "link"
      ? input.type
      : input.type !== undefined
      ? "document"
      : existing?.type || "document";

  const updated: AdminResource = {
    id: idStr,
    title: input.title !== undefined ? input.title.trim() : existing?.title || "",
    description: input.description !== undefined ? (input.description?.trim() || "") : (existing?.description || ""),
    type: fallbackUpdatedType,
    url: input.url !== undefined ? input.url?.trim() : existing?.url,
    fileId: fileId !== undefined ? fileId : existing?.fileId,
    fileName: fileName || existing?.fileName,
    fileSizeMb: fileSizeMb || existing?.fileSizeMb,
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  saveStoredResources(stored.map((r) => (r.id === idStr ? updated : r)));
  return updated;
}

/**
 * DELETE /api/v1/resources/{id}
 * Deletes a resource from the backend database.
 */
export async function deleteResource(
  id: string | number
): Promise<{ success: boolean; message?: string }> {
  const idStr = String(id);
  const isMock = await isMockUserSession();

  if (!isMock && !idStr.startsWith("res-custom-")) {
    try {
      await apiClient.delete<any>(ENDPOINTS.RESOURCES.DETAIL(id));
    } catch (err: any) {
      console.warn("Live backend resource delete error:", err?.message || err);
      throw err;
    }
  }

  const stored = getStoredResources();
  saveStoredResources(stored.filter((r) => r.id !== idStr));
  return { success: true };
}

/** Marks an assigned learner resource complete using the backend progress workflow. */
export async function completeAssignedResource(
  resourceId: string | number,
  cycleId?: number | null
): Promise<any> {
  let resolvedCycleId =
    typeof cycleId === "number" && Number.isInteger(cycleId) && cycleId > 0
      ? cycleId
      : null;

  if (!resolvedCycleId) {
    const myRes = await apiClient.get<any>(ENDPOINTS.LEARNING.MY_RESOURCES).catch(() => null);
    const items = Array.isArray(myRes?.data?.items)
      ? myRes.data.items
      : Array.isArray(myRes?.data)
        ? myRes.data
        : [];
    const matched = items.find((item: any) => {
      const rId = item?.resourceId ?? item?.resource_id ?? item?.resource?.id ?? item?.id;
      return String(rId) === String(resourceId);
    }) ?? items[0];
    const cId = Number(
      matched?.cycleId ?? matched?.cycle_id ?? matched?.assignment?.cycle_id ?? matched?.assignment?.cycleId
    );
    if (Number.isInteger(cId) && cId > 0) {
      resolvedCycleId = cId;
    }
  }

  const reqOpts = resolvedCycleId ? { params: { cycle_id: resolvedCycleId } } : undefined;
  try {
    const response = await apiClient.post<any>(
      ENDPOINTS.LEARNING.MY_RESOURCE_COMPLETE(resourceId),
      resolvedCycleId ? { cycle_id: resolvedCycleId } : undefined,
      reqOpts
    );
    return response?.data ?? response;
  } catch (err: any) {
    const msg = String(err?.message || "").toLowerCase();
    if (resolvedCycleId && (msg.includes("should not exist") || msg.includes("unexpected"))) {
      const response = await apiClient.post<any>(
        ENDPOINTS.LEARNING.MY_RESOURCE_COMPLETE(resourceId),
        undefined,
        reqOpts
      );
      return response?.data ?? response;
    }
    throw err;
  }
}

/** Downloads an assigned resource through the authenticated mentee endpoint. */
export async function downloadAssignedResource(resourceId: string | number): Promise<Blob> {
  return apiClient.getBlob(ENDPOINTS.LEARNING.MY_RESOURCE_CONTENT(resourceId));
}

export function openBlobInNewTab(blob: Blob): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

/** Opens a protected uploaded file in a new tab using Bearer authentication. */
export async function openUploadedFileInNewTab(
  fileId: string | number
): Promise<void> {
  const blob = await apiClient.getBlob(ENDPOINTS.UPLOADS.CONTENT(fileId));
  openBlobInNewTab(blob);
}

/** Opens a protected resource file in a new tab using the current user's token. */
export async function openResourceInNewTab(
  resourceId: string | number,
  fileId?: string | number
): Promise<void> {
  let blob: Blob;
  try {
    blob = await apiClient.getBlob(ENDPOINTS.RESOURCES.CONTENT(resourceId));
  } catch (err: unknown) {
    let resolvedFileId: string | number | undefined = fileId;
    let externalUrl: string | undefined;

    if (!resolvedFileId) {
      try {
        const metaRes = await apiClient.get<Record<string, unknown>>(
          ENDPOINTS.RESOURCES.DETAIL(resourceId)
        );
        const rawMeta =
          (metaRes?.data as Record<string, unknown> | undefined)?.resource ??
          metaRes?.data ??
          metaRes;
        const metaRec =
          rawMeta && typeof rawMeta === "object"
            ? (rawMeta as Record<string, unknown>)
            : {};
        const fileRec =
          metaRec.file && typeof metaRec.file === "object"
            ? (metaRec.file as Record<string, unknown>)
            : {};
        resolvedFileId =
          (metaRec.file_id as string | number | undefined) ??
          (metaRec.fileId as string | number | undefined) ??
          (fileRec.id as string | number | undefined);
        if (
          typeof metaRec.url === "string" &&
          /^https?:\/\//i.test(metaRec.url) &&
          !metaRec.url.includes("/api/v1/")
        ) {
          externalUrl = metaRec.url;
        }
      } catch {
        // Ignore metadata lookup failure and surface primary/fallback error
      }
    }

    if (resolvedFileId) {
      try {
        blob = await apiClient.getBlob(ENDPOINTS.UPLOADS.CONTENT(resolvedFileId));
      } catch (uploadErr: unknown) {
        if (externalUrl) {
          window.open(externalUrl, "_blank", "noopener,noreferrer");
          return;
        }
        const msg =
          uploadErr instanceof Error
            ? uploadErr.message
            : err instanceof Error
              ? err.message
              : "The requested file could not be read.";
        const status = (uploadErr as { status?: number })?.status;
        if (status === 404) {
          throw new Error(
            `${msg} The underlying file is missing from server storage (older uploads on ephemeral hosting may require re-uploading).`
          );
        }
        throw new Error(
          `${msg} (Backend storage could not read this file via /resources/${resourceId}/content or /uploads/${resolvedFileId}/content.)`
        );
      }
    } else if (externalUrl) {
      window.open(externalUrl, "_blank", "noopener,noreferrer");
      return;
    } else {
      const msg =
        err instanceof Error ? err.message : "The requested file was not found.";
      const status = (err as { status?: number })?.status;
      if (status === 404) {
        throw new Error(
          `${msg} The underlying file is missing from server storage (older uploads on ephemeral hosting may require re-uploading).`
        );
      }
      throw new Error(msg);
    }
  }

  openBlobInNewTab(blob);
}

/**
 * POST /api/v1/hierarchical-resources/{id}/grant-mentor
 * Grants/assigns a clinical resource to mentors (Facility Admin action).
 */
export async function assignResourceToMentor(
  resourceId: string | number,
  mentorIds: (string | number)[],
  facilityId?: string | number,
  instructions?: string
): Promise<{ success: boolean; data?: any }> {
  const numericMentorIds = mentorIds
    .map((id) => (isNaN(Number(id)) ? id : Number(id)))
    .filter((id) => id !== undefined && id !== null && id !== "");
  const numericResourceId = isNaN(Number(resourceId)) ? resourceId : Number(resourceId);

  // If in mock session or custom local resource, save assignment locally without hitting live endpoint
  const isMock = await isMockUserSession();
  const idStr = String(resourceId);
  if (isMock || idStr.startsWith("res-custom-") || idStr.startsWith("r")) {
    saveMentorResourceAssignment({
      resourceId: String(resourceId),
      mentorIds: mentorIds.map(String),
      facilityId: String(facilityId || "1"),
      instructions,
      assignedAt: new Date().toISOString(),
    });
    return { success: true, data: { granted: numericMentorIds.length, local: true } };
  }

  // Module visibility is thematic-area based; use only the resource assignment API.
  try {
    const res = await apiClient.post<any>(
      ENDPOINTS.HIERARCHICAL_RESOURCES.GRANT_MENTOR(numericResourceId),
      { mentor_ids: numericMentorIds }
    );

    saveMentorResourceAssignment({
      resourceId: String(resourceId),
      mentorIds: mentorIds.map(String),
      facilityId: String(facilityId || "1"),
      instructions,
      assignedAt: new Date().toISOString(),
    });

    return { success: true, data: res?.data || res };
  } catch (err: any) {
    console.warn("Hierarchical resource assignment failed:", err?.message || err);

    throw err;
  }
}

function parsePositiveInt(val: any): number | null {
  if (typeof val === "number" && !isNaN(val) && val > 0) {
    return Math.floor(val);
  }
  if (!val) return null;
  const str = String(val).trim();
  const direct = parseInt(str, 10);
  if (!isNaN(direct) && direct > 0 && String(direct) === str) {
    return direct;
  }
  const match = str.match(/\d+/);
  if (match) {
    const extracted = parseInt(match[0], 10);
    if (!isNaN(extracted) && extracted > 0) {
      return extracted;
    }
  }
  return null;
}

function extractErrorString(err: any): string {
  if (!err) return "Failed to assign resource to mentee in the database.";
  if (typeof err === "string") return err;
  const data = err.data || err.response?.data;
  if (data) {
    if (typeof data.message === "string" && data.message) return data.message;
    if (data.error && typeof data.error.message === "string") return data.error.message;
    if (typeof data.error === "string" && data.error) return data.error;
    if (typeof data.detail === "string" && data.detail) return data.detail;
  }
  if (typeof err.message === "string" && err.message) return err.message;
  if (err.status) return `Server returned status ${err.status}`;
  return "Failed to assign resource to mentee in the database.";
}

/**
 * Live Swagger: POST /api/v1/resources/{id}/mentees/{menteeId}
 * Mentors assign individual resources to actively assigned mentees.
 */
export async function assignResourceToMentee(
  resourceId: string | number,
  menteeIds: (string | number)[],
  moduleId?: string | number,
  resourceData?: any
): Promise<{ success: boolean; data?: any; message?: string }> {
  const numericMenteeIds = menteeIds
    .map((id) => Number(id))
    .filter((id) => !isNaN(id) && id > 0);

  if (numericMenteeIds.length === 0) {
    return { success: false, message: "No valid mentee IDs provided." };
  }

  // 1. Check if in mock user session or custom/mock resource
  const isMock = await isMockUserSession();
  const idStr = String(resourceId);

  // Helper to persist assignment in local preceptor cache
  const storeLocalAssignment = () => {
    if (typeof window === "undefined") return;
    try {
      const storedKey = "cbcm_mentee_resource_assignments";
      const raw = localStorage.getItem(storedKey);
      const existing = raw ? JSON.parse(raw) : [];
      const newEntry = {
        resourceId: String(resourceId),
        moduleId: moduleId ? String(moduleId) : undefined,
        menteeIds: numericMenteeIds.map(String),
        assignedAt: new Date().toISOString(),
        resource: resourceData || null,
      };
      existing.unshift(newEntry);
      localStorage.setItem(storedKey, JSON.stringify(existing));

      if (moduleId && resourceData) {
        const modKey = `cbcm_module_contents_${moduleId}`;
        const rawMod = localStorage.getItem(modKey);
        const existingMod = rawMod ? JSON.parse(rawMod) : [];
        const found = existingMod.some((m: any) => String(m.id) === String(resourceId));
        if (!found) {
          existingMod.push(resourceData);
          localStorage.setItem(modKey, JSON.stringify(existingMod));
        }
      }
    } catch {
      // ignore
    }
  };

  if (isMock || idStr.startsWith("content-") || idStr.startsWith("res-custom-")) {
    storeLocalAssignment();
    return {
      success: true,
      message: `Resource successfully assigned to ${numericMenteeIds.length} mentee(s).`,
      data: { assigned: numericMenteeIds.length, local: true },
    };
  }

  // 2. Dispatch to live backend
  let lastData: any = null;
  let lastErrorMsg: string | null = null;
  let successCount = 0;

  const numModId = parsePositiveInt(moduleId);
  let numResId = parsePositiveInt(resourceId);

  // Intelligent ID Resolution: verify if numResId exists on the backend
  if (numResId) {
    try {
      const checkRes = await apiClient.get<any>(ENDPOINTS.RESOURCES.DETAIL(numResId)).catch(() => null);
      if (!checkRes || (!checkRes.id && !checkRes.data?.id)) {
        // Resource was not found by numResId (e.g. old resource was deleted and new one re-uploaded).
        // Resolve the active resource from the live database:
        const allRes = await apiClient.get<any>(`${ENDPOINTS.RESOURCES.BASE}?limit=100`).catch(() => null);
        const rawList = allRes?.data?.data || allRes?.data?.resources || allRes?.data?.items || allRes?.data || allRes;
        if (Array.isArray(rawList) && rawList.length > 0) {
          const match = rawList.find((r: any) =>
            (resourceData?.title && r.title && r.title.trim().toLowerCase() === resourceData.title.trim().toLowerCase()) ||
            (numModId && (r.module_id === numModId || r.moduleId === numModId))
          ) || (rawList.length === 1 ? rawList[0] : null);

          if (match && match.id) {
            numResId = parsePositiveInt(match.id);
          }
        }
      }
    } catch {
      // Proceed with numResId
    }
  }

  // Pre-emptively ensure resource is linked to this module in the database (sets resources.module_id = numModId)
  if (numModId && numResId) {
    try {
      await apiClient.patch<any>(ENDPOINTS.RESOURCES.DETAIL(numResId), {
        module_id: numModId,
        moduleId: numModId,
      });
    } catch {
      // Ignore if current role does not have resource edit permission
    }
  }

  for (const menteeId of numericMenteeIds) {
    let assigned = false;
    const numMenteeId = parsePositiveInt(menteeId);
    if (!numMenteeId) continue;

    // A. Live Swagger primary learning module resource assignment endpoint:
    // POST /api/v1/learning/modules/{moduleId}/resources/{resourceId}/assignments
    if (numModId && numResId) {
      try {
        const modRes = await apiClient.post<any>(
          ENDPOINTS.LEARNING.RESOURCE_ASSIGNMENT(numModId, numResId),
          { mentee_id: numMenteeId }
        );
        lastData = modRes?.data || modRes;
        assigned = true;
        successCount++;
      } catch (errA: any) {
        lastErrorMsg = extractErrorString(errA);
      }
    }

    // B. Direct resource assignment endpoint:
    // POST /api/v1/resources/{id}/mentees/{menteeId}
    if (!assigned && numResId) {
      try {
        const res = await apiClient.post<any>(
          ENDPOINTS.RESOURCES.ASSIGN_MENTEE(numResId, numMenteeId),
          {}
        );
        lastData = res?.data || res;
        assigned = true;
        successCount++;
      } catch (errB: any) {
        lastErrorMsg = extractErrorString(errB);
      }
    }
  }

  // If live backend assignment failed, return failure so user is alerted to DB authorization issues
  if (successCount === 0) {
    console.error("Live backend resource assignment failed:", lastErrorMsg);
    return {
      success: false,
      message: lastErrorMsg || "Failed to assign resource to mentee in the database.",
    };
  }

  return {
    success: true,
    data: lastData,
    message: `Resource successfully assigned to ${successCount} mentee(s).`,
  };
}

/**
 * POST /api/v1/hierarchical-resources/{id}
 * Grants resource access to facilities (Super Admin action).
 */
export async function grantResourceToFacilities(
  resourceId: string | number,
  facilityIds: (string | number)[]
): Promise<{ success: boolean; data?: any }> {
  const numericFacilityIds = facilityIds.map((id) => (isNaN(Number(id)) ? id : Number(id)));

  try {
    const res = await apiClient.post<any>(
      ENDPOINTS.HIERARCHICAL_RESOURCES.GRANT_FACILITIES(resourceId),
      { facility_ids: numericFacilityIds }
    );
    return { success: true, data: res?.data || res };
  } catch (err: any) {
    console.warn("Facility resource grant failed:", err?.message || err);
    throw err;
  }
}

