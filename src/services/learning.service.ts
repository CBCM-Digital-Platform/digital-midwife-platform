import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { isPracticalAssessmentResource } from "@/services/resources.service";
import {
  getThematicAreas,
  INITIAL_THEMATIC_AREAS,
} from "@/services/thematic-areas.service";
import type {
  LearningModule,
  ModuleContent,
} from "@/types/learning";

let cachedThematicAreaMap: Map<string, string> | null = null;

/**
 * Returns a fast lookup map for resolving thematic area IDs and codes to actual clinical titles.
 */
export async function getThematicAreaNameMap(): Promise<Map<string, string>> {
  if (cachedThematicAreaMap && cachedThematicAreaMap.size > 0) {
    return cachedThematicAreaMap;
  }

  const map = new Map<string, string>();

  // 1. Seed from known MOH clinical thematic framework
  INITIAL_THEMATIC_AREAS.forEach((ta) => {
    map.set(String(ta.id), ta.name);
    if (ta.code) {
      map.set(ta.code.toLowerCase(), ta.name);
    }
  });

  // 2. Fetch and overlay live backend thematic areas
  try {
    const list = await getThematicAreas();
    if (Array.isArray(list)) {
      list.forEach((ta) => {
        if (ta.id) map.set(String(ta.id), ta.name);
        if (ta.code) map.set(ta.code.toLowerCase(), ta.name);
      });
    }
  } catch {
    // Retain initial seeded map
  }

  cachedThematicAreaMap = map;
  return map;
}

/**
 * Resolves a thematic area ID or placeholder into its official clinical title.
 */
export function resolveThematicAreaTitle(
  id?: string | number,
  rawName?: string,
  map?: Map<string, string>
): string {
  const idStr = id !== undefined && id !== null ? String(id).trim() : "";

  // 1. If we have a thematicAreaId, check the map / cache
  if (idStr) {
    const fromMap = map?.get(idStr) || cachedThematicAreaMap?.get(idStr);
    if (fromMap) return fromMap;

    const fromInitial = INITIAL_THEMATIC_AREAS.find(
      (a) => String(a.id) === idStr || a.code.toLowerCase() === idStr.toLowerCase()
    );
    if (fromInitial) return fromInitial.name;
  }

  // 2. If rawName is already a descriptive title, return it directly
  if (
    rawName &&
    !rawName.startsWith("Thematic Area #") &&
    isNaN(Number(rawName)) &&
    rawName !== "General Midwifery" &&
    rawName.trim() !== ""
  ) {
    return rawName.trim();
  }

  // 3. If rawName was formatted like "Thematic Area #1", extract ID and resolve
  if (rawName && rawName.startsWith("Thematic Area #")) {
    const extractedId = rawName.replace("Thematic Area #", "").trim();
    const fromMap = map?.get(extractedId) || cachedThematicAreaMap?.get(extractedId);
    if (fromMap) return fromMap;

    const fromInitial = INITIAL_THEMATIC_AREAS.find(
      (a) => String(a.id) === extractedId
    );
    if (fromInitial) return fromInitial.name;
  }

  // 4. Fallback if ID is present but unmapped
  if (idStr) {
    return `Thematic Area #${idStr}`;
  }

  return rawName || "General Midwifery";
}

/**
 * Normalizes raw API response into a typed LearningModule domain model.
 */
export function normalizeLearningModule(
  raw: any,
  areaMap?: Map<string, string>
): LearningModule {
  if (!raw) return {} as LearningModule;

  // Mentee module-list responses may be progress records whose actual module
  // is nested under `module`. Prefer that real module identity and metadata.
  const module = raw.module || {};
  const id = raw.module_id ?? raw.moduleId ?? module.id ?? raw.id ?? raw._id ?? "";
  const title = String(raw.title || raw.name || module.title || "Untitled Module").trim();
  const description = String(raw.description || raw.summary || module.description || "").trim();

  // Resolve thematic area ID
  let thematicAreaId: string | number | undefined =
    raw.thematic_area_id ??
    raw.thematicAreaId ??
    module.thematic_area_id ??
    module.thematicAreaId ??
    (typeof raw.thematic_area === "object" ? raw.thematic_area?.id : undefined) ??
    (typeof raw.thematicArea === "object" ? raw.thematicArea?.id : undefined);

  // Resolve raw name string if provided by backend
  let rawName: string | undefined;
  if (typeof raw.thematic_area === "string") {
    rawName = raw.thematic_area;
  } else if (raw.thematic_area?.name) {
    rawName = raw.thematic_area.name;
  } else if (typeof raw.thematicArea === "string") {
    rawName = raw.thematicArea;
  } else if (raw.thematicArea?.name) {
    rawName = raw.thematicArea.name;
  } else if (raw.thematic_area_name || raw.thematicAreaName) {
    rawName = raw.thematic_area_name || raw.thematicAreaName;
  }

  // Derive the human-readable clinical title
  const thematicAreaName = resolveThematicAreaTitle(thematicAreaId, rawName, areaMap);

  const rawStatus = String(raw.status || module.status || (raw.isPublished ?? module.is_published ? "published" : "draft")).toLowerCase();
  const status =
    rawStatus === "draft"
      ? "draft"
      : rawStatus === "archived"
      ? "archived"
      : "published";

  const rawContents = Array.isArray(raw.contents) ? raw.contents : [];
  const contents = rawContents.length > 0
    ? rawContents.map((c: any) => normalizeModuleContent(c, id))
    : undefined;

  return {
    id,
    title,
    description,
    thematicAreaId,
    thematicAreaName,
    thematicArea: raw.thematic_area || raw.thematicArea || thematicAreaName,
    status,
    isPublished: raw.isPublished ?? raw.is_published ?? module.isPublished ?? module.is_published ?? (status === "published"),
    isAuthorized: raw.isAuthorized ?? raw.is_authorized ?? module.isAuthorized ?? module.is_authorized ?? (status === "published"),
    order: raw.order ?? raw.orderNumber ?? raw.sort_order ?? module.order_number ?? 1,
    contentsCount: raw.contents_count ?? (contents ? contents.length : undefined),
    contents,
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updated_at || raw.updatedAt || new Date().toISOString(),
  };
}

/**
 * Normalizes raw API response into a typed ModuleContent.
 */
export function normalizeModuleContent(
  raw: any,
  fallbackModuleId?: string | number
): ModuleContent {
  if (!raw) return {} as ModuleContent;

  const id = raw.id ?? raw._id ?? `content-${Date.now()}`;
  const moduleId = raw.module_id ?? raw.moduleId ?? fallbackModuleId ?? "";
  const title = String(raw.title || raw.name || "Untitled Resource").trim();
  const description = raw.description ? String(raw.description).trim() : undefined;

  const rawType = String(raw.type || raw.kind || "document").toLowerCase();
  let type: ModuleContent["type"] = "document";
  if (rawType.includes("video") || rawType.includes("mp4")) {
    type = "video";
  } else if (rawType.includes("link") || rawType.includes("url")) {
    type = "link";
  } else if (rawType.includes("doc") || rawType.includes("pdf") || rawType.includes("guideline")) {
    type = "document";
  } else {
    type = "file";
  }

  const fileId = raw.file_id || raw.fileId || raw.file?.id;
  const url = raw.url || raw.link || raw.file_url || raw.download_url
    || (raw.id && fileId ? ENDPOINTS.RESOURCES.CONTENT(raw.id) : "#");
  const fileName = raw.file_name || raw.fileName || raw.filename || undefined;
  const fileSizeMb = raw.file_size_mb || raw.size_mb || (raw.file_size ? raw.file_size / (1024 * 1024) : undefined);

  const resolvedCategory = isPracticalAssessmentResource({
    category: raw.category,
    title,
    description,
    examinationStage: raw.examination_stage ?? raw.examinationStage,
  })
    ? "PRACTICAL_ASSESSMENT"
    : raw.category;

  return {
    id,
    moduleId,
    title,
    description,
    type,
    url,
    fileId,
    fileName,
    fileSizeMb: fileSizeMb ? Number(fileSizeMb.toFixed(2)) : undefined,
    durationLabel: raw.duration || raw.duration_label || undefined,
    order: raw.order ?? raw.orderNumber ?? raw.sort_order ?? 1,
    isRequired: Boolean(raw.is_required ?? raw.isRequired ?? false),
    category: resolvedCategory,
    examinationStage: raw.examination_stage ?? raw.examinationStage,
    isPublished: raw.isPublished ?? raw.is_published ?? true,
    isAuthorized: raw.isAuthorized ?? raw.is_authorized ?? true,
    isCompleted: Boolean(raw.isCompleted ?? raw.is_completed ?? raw.completedAt ?? raw.completed_at)
      || raw.assignment_status === "completed" || raw.assignment?.status === "completed",
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updated_at || raw.updatedAt,
  };
}

/**
 * GET /api/v1/learning/modules
 * Fetches real clinical learning modules from the backend database.
 * The backend automatically filters results according to the authenticated user's role and access grants.
 */
export interface GetModulesFilters {
  status?: string;
  thematicAreaId?: number;
  publishedOnly?: boolean;
  authorizedOnly?: boolean;
}

/**
 * GET /api/v1/learning/modules
 * Supports live Swagger filters: status, thematicAreaId, publishedOnly, authorizedOnly.
 */
export async function getModules(filters?: GetModulesFilters): Promise<LearningModule[]> {
  try {
    const params: Record<string, any> = {};
    if (filters?.status) params.status = filters.status;
    if (filters?.thematicAreaId) {
      params.thematicAreaId = filters.thematicAreaId;
      params.thematic_area_id = filters.thematicAreaId;
    }
    if (filters?.publishedOnly !== undefined) params.publishedOnly = filters.publishedOnly;
    if (filters?.authorizedOnly !== undefined) params.authorizedOnly = filters.authorizedOnly;

    const [res, areaMap] = await Promise.all([
      apiClient.get<any>(ENDPOINTS.LEARNING.BASE, { params }),
      getThematicAreaNameMap().catch(() => new Map<string, string>()),
    ]);
    const raw = res?.data?.modules || res?.data?.items || res?.data || res?.modules || res?.items || res;
    const list = Array.isArray(raw) ? raw : [];
    if (list.length > 0) {
      return list.map((m) => normalizeLearningModule(m, areaMap));
    }
  } catch (error: any) {
    // Expected when role is mentee without global modules read access
  }

  // 1. Try mentee enrolled modules endpoint: GET /api/v1/learning/my/modules
  try {
    const [myRes, areaMap] = await Promise.all([
      apiClient.get<any>(ENDPOINTS.LEARNING.MY_MODULES),
      getThematicAreaNameMap().catch(() => new Map<string, string>()),
    ]);
    const rawMy = myRes?.data?.modules || myRes?.data?.items || myRes?.data || myRes?.modules || myRes?.items || myRes;
    const myList = Array.isArray(rawMy) ? rawMy : [];
    if (myList.length > 0) {
      return myList.map((m) => normalizeLearningModule(m, areaMap));
    }
  } catch {}

  // Return strictly database records: empty if none exist
  return [];
}

/**
 * GET /api/v1/learning/modules/{id}
 * Fetches details for a single learning module by ID directly from backend.
 */
export async function getModuleDetails(id: string | number): Promise<LearningModule | null> {
  const numericId = parsePositiveInt(id) ?? id;
  try {
    const [res, areaMap] = await Promise.all([
      apiClient.get<any>(ENDPOINTS.LEARNING.DETAIL(numericId)),
      getThematicAreaNameMap().catch(() => new Map<string, string>()),
    ]);
    const raw = res?.data?.module || res?.data || res?.module || res;
    if (raw && (raw.id || raw.title)) {
      return normalizeLearningModule(raw, areaMap);
    }
    return null;
  } catch (error: any) {
    const status = error?.response?.status || error?.status;
    const msg = String(error?.response?.data?.message || error?.message || "");

    // Fallback: if GET /learning/modules/{id} fails (e.g. backend DB relation "quizzes" does not exist),
    // resolve the module metadata cleanly from GET /learning/modules list.
    try {
      const allModules = await getModules();
      const matched = allModules.find(
        (m) => String(m.id) === String(numericId) || String(m.id) === String(id)
      );
      if (matched) {
        console.warn(
          `Detail endpoint failed for module #${id} (${msg}); resolved from modules list fallback.`
        );
        return matched;
      }
    } catch {
      // Fall through to role/error handling below
    }

    // Gracefully handle expected RBAC facility boundary (403 Forbidden)
    if (status === 403 || msg.toLowerCase().includes("permission")) {
      // If user is an enrolled mentee, try mentee enrolled module endpoint
      try {
        const myModRes = await apiClient.get<any>(ENDPOINTS.LEARNING.MY_MODULE_DETAIL(numericId));
        const rawMyMod = myModRes?.data?.module || myModRes?.data || myModRes?.module || myModRes;
        if (rawMyMod && (rawMyMod.id || rawMyMod.title)) {
          const areaMap = await getThematicAreaNameMap().catch(() => new Map<string, string>());
          return normalizeLearningModule(rawMyMod, areaMap);
        }
      } catch {
        // Fall through to facility restricted placeholder
      }

      console.warn(`Learning module #${id} is restricted to its designated facility: ${msg}`);
      return {
        id: numericId,
        title: `Module #${id} (Restricted)`,
        description: "This learning module is restricted to preceptors and administrators of its designated facility.",
        status: "published",
        isPublished: true,
        isAuthorized: true,
        thematicAreaName: "Facility Restricted",
        isAccessRestricted: true,
      };
    }

    console.warn(`Unable to fetch learning module details #${id}:`, error?.message || error);
    return null;
  }
}

/**
 * Fetches Thematic-Area-level Participant Manuals and Facilitator Guides
 * (`PARTICIPANT_MANUAL` & `FACILITATOR_GUIDE`) so they appear inside modules
 * under the same Thematic Area even when uploaded without a module_id.
 */
export async function getThematicAreaGuidesAndManuals(
  thematicAreaId: string | number
): Promise<ModuleContent[]> {
  const numericAreaId = parsePositiveInt(thematicAreaId);
  if (!numericAreaId) return [];

  const collected: ModuleContent[] = [];
  const seenIds = new Set<string>();
  const targetCategories = new Set(["PARTICIPANT_MANUAL", "FACILITATOR_GUIDE"]);

  const ingest = (rawList: Array<Record<string, unknown>>) => {
    for (const item of rawList) {
      if (
        isAssessmentMaterial({
          category: item?.category as string | undefined,
          title: (item?.title ?? item?.name) as string | undefined,
          description: (item?.description ?? item?.summary) as string | undefined,
          examinationStage: (item?.examination_stage ?? item?.examinationStage) as string | undefined,
        }) ||
        isPracticalAssessmentResource({
          category: item?.category as string | undefined,
          title: (item?.title ?? item?.name) as string | undefined,
          description: (item?.description ?? item?.summary) as string | undefined,
          examinationStage: (item?.examination_stage ?? item?.examinationStage) as string | undefined,
        })
      ) {
        continue;
      }

      const cat = String(item?.category || "").toUpperCase();
      const title = String(item?.title || item?.name || "").toLowerCase();
      const isTarget =
        targetCategories.has(cat) ||
        title.includes("participant manual") ||
        title.includes("facilitator guide");
      if (!isTarget) continue;

      const thematicObj = item?.thematicArea as Record<string, unknown> | undefined;
      const itemAreaId = parsePositiveInt(
        item?.thematic_area_id ?? item?.thematicAreaId ?? thematicObj?.id
      );
      if (itemAreaId && itemAreaId !== numericAreaId) continue;

      const norm = normalizeModuleContent(item);
      const key = String(norm.id || norm.title).toLowerCase().trim();
      if (key && !seenIds.has(key)) {
        seenIds.add(key);
        collected.push(norm);
      }
    }
  };

  const extractList = (res: unknown): Array<Record<string, unknown>> => {
    const r = res as Record<string, unknown> | undefined;
    const dataObj = r?.data as Record<string, unknown> | undefined;
    const raw =
      dataObj?.resources ||
      dataObj?.items ||
      dataObj?.data ||
      r?.data ||
      r?.resources ||
      r?.items ||
      res;
    return Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : [];
  };

  try {
    const res = await apiClient.get<unknown>(
      `${ENDPOINTS.RESOURCES.BASE}?thematic_area_id=${numericAreaId}&limit=100`
    );
    ingest(extractList(res));
  } catch {
    // Mentees or restricted roles may rely on /learning/my/resources below
  }

  try {
    const myRes = await apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_RESOURCES);
    ingest(extractList(myRes));
  } catch {
    // Only applicable to authenticated mentees
  }

  return collected;
}

/**
 * GET /api/v1/learning/modules/{moduleId}/contents
 * Fetches the materials/contents attached to a specific module.
 */
export async function getModuleContents(
  moduleId: string | number,
  thematicAreaId?: string | number
): Promise<ModuleContent[]> {
  const numericModuleId = parsePositiveInt(moduleId) ?? moduleId;
  const collectedContents: ModuleContent[] = [];
  const seenKeys = new Set<string>();

  // Fetch resources explicitly linked to this module in the database.
  try {
    const resRes = await apiClient.get<any>(ENDPOINTS.LEARNING.RESOURCES_BY_MODULE(numericModuleId));
    const rawRes = resRes?.data?.data || resRes?.data?.items || resRes?.data || resRes?.items || resRes;
    const resList = Array.isArray(rawRes) ? rawRes : [];
    for (const item of resList) {
      const normalized = normalizeModuleContent(item, moduleId);
      const key = String(normalized.id || normalized.title).toLowerCase().trim();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        collectedContents.push(normalized);
      }
    }
  } catch {
    // An unavailable endpoint produces an empty database-backed material list.
  }

  // Merge thematic-area Participant Manuals & Facilitator Guides when thematicAreaId is provided.
  if (thematicAreaId) {
    const thematicMaterials = await getThematicAreaGuidesAndManuals(thematicAreaId);
    for (const item of thematicMaterials) {
      const key = String(item.id || item.title).toLowerCase().trim();
      if (key && !seenKeys.has(key)) {
        seenKeys.add(key);
        collectedContents.push(item);
      }
    }
  }

  return collectedContents;
}

/**
 * Parses positive integers safely from number, string numeric, or prefixed strings ("usr-1", "mentor-3").
 */
export function parsePositiveInt(val: any): number | null {
  if (typeof val === "number" && !isNaN(val) && val > 0) {
    return Math.floor(val);
  }
  const str = String(val || "").trim();
  const directNum = Number(str);
  if (!isNaN(directNum) && directNum > 0) {
    return Math.floor(directNum);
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

export { createModule, addContent } from "@/services/super-admin.service";
export type { CreateModulePayload, AddContentPayload } from "@/services/super-admin.service";

/**
 * POST /api/v1/learning/modules/{moduleId}/resources/{resourceId}/assignments
 * Live Swagger schema: { "mentee_id": <integer, minimum: 1> }
 * Assigns one resource from this published module to an actively assigned mentee.
 */
export async function assignModuleResourceToMentee(
  moduleId: string | number,
  resourceId: string | number,
  menteeId: string | number
): Promise<{ success: boolean; data?: any }> {
  const numericModuleId = parsePositiveInt(moduleId);
  const numericResourceId = parsePositiveInt(resourceId);
  const numericMenteeId = parsePositiveInt(menteeId);

  if (!numericModuleId || !numericResourceId || !numericMenteeId) {
    throw new Error("moduleId, resourceId, and menteeId must all be valid positive numbers.");
  }

  const res = await apiClient.post<any>(
    ENDPOINTS.LEARNING.RESOURCE_ASSIGNMENT(numericModuleId, numericResourceId),
    {
      mentee_id: numericMenteeId,
    }
  );

  return { success: true, data: res?.data || res };
}

/**
 * POST /api/v1/learning/resource-assignments/{assignmentId}/revoke
 * Live Swagger endpoint to revoke an individual resource assignment.
 */
export async function revokeResourceAssignment(
  assignmentId: string | number
): Promise<{ success: boolean; message?: string }> {
  const numericId = parsePositiveInt(assignmentId);
  if (!numericId) {
    throw new Error("Invalid assignment ID");
  }

  const res = await apiClient.post<any>(
    ENDPOINTS.LEARNING.REVOKE_RESOURCE_ASSIGNMENT(numericId)
  );

  return { success: true, message: res?.message || "Resource assignment revoked." };
}

export interface MenteeResourceAssignmentStatus {
  assignmentId: number | null;
  resourceId: number;
  moduleId: number | null;
  title: string;
  category: string;
  status: string;
  isCompleted: boolean;
}

/**
 * Classifies whether a module content/resource belongs under Assessments
 * (Theoretical Exam or Practical OSCE Assessment) rather than general learning materials.
 */
export function isAssessmentMaterial(item: {
  category?: string | null;
  title?: string | null;
  description?: string | null;
  examinationStage?: string | null;
}): boolean {
  const cat = String(item.category ?? "").toUpperCase();
  const title = String(item.title ?? "").toLowerCase();
  const desc = String(item.description ?? "").toLowerCase();
  const stage = String(item.examinationStage ?? "").toUpperCase();

  if (
    cat === "EXAMINATION" ||
    cat === "PRETEST" ||
    cat === "POST_TEST" ||
    stage === "PRETEST" ||
    stage === "PRE_TEST" ||
    stage === "POST_TEST" ||
    title.includes("course examination") ||
    title.includes("pre-test") ||
    title.includes("post-test")
  ) {
    return true;
  }

  if (
    cat === "PRACTICAL_ASSESSMENT" ||
    title.startsWith("[osce]") ||
    title.includes("practical assessment") ||
    title.includes("osce") ||
    desc.startsWith("osce practical checklist:") ||
    desc.includes("clinical observation steps")
  ) {
    return true;
  }

  return false;
}

/**
 * POST /api/v1/learning/modules/{moduleId}/mentees/{menteeId}/access
 * Grants a mentee module access (cycle is resolved automatically by the backend).
 */
export async function grantModuleAccessToMentee(
  moduleId: string | number,
  menteeId: string | number
): Promise<void> {
  const numericModuleId = parsePositiveInt(moduleId);
  const numericMenteeId = parsePositiveInt(menteeId);
  if (!numericModuleId || !numericMenteeId) {
    throw new Error("moduleId and menteeId must be valid positive integers.");
  }
  await apiClient.post<unknown>(
    ENDPOINTS.LEARNING.MODULE_MENTEE_ACCESS(numericModuleId, numericMenteeId)
  );
}

/**
 * DELETE /api/v1/learning/modules/{moduleId}/mentees/{menteeId}/access
 * Revokes a mentee's module access.
 */
export async function revokeModuleAccessToMentee(
  moduleId: string | number,
  menteeId: string | number
): Promise<void> {
  const numericModuleId = parsePositiveInt(moduleId);
  const numericMenteeId = parsePositiveInt(menteeId);
  if (!numericModuleId || !numericMenteeId) {
    throw new Error("moduleId and menteeId must be valid positive integers.");
  }
  await apiClient.delete<unknown>(
    ENDPOINTS.LEARNING.MODULE_MENTEE_ACCESS(numericModuleId, numericMenteeId)
  );
}

export interface ModuleAssignedMenteeStatus {
  menteeId: number;
  name?: string;
  cycleId: number | null;
  status: string;
  completionPercentage: number;
}

/**
 * GET /api/v1/learning/modules/{moduleId}/mentees
 * Lists mentees granted access to this learning module by the authenticated mentor.
 */
export async function getModuleAssignedMentees(
  moduleId: string | number
): Promise<ModuleAssignedMenteeStatus[]> {
  const numericModuleId = parsePositiveInt(moduleId);
  if (!numericModuleId) return [];

  const res = await apiClient.get<unknown>(
    `${ENDPOINTS.LEARNING.DETAIL(numericModuleId)}/mentees`
  );
  const rec = (res && typeof res === "object" ? res : {}) as Record<string, unknown>;
  const dataVal = rec.data !== undefined ? rec.data : res;
  const rawList = Array.isArray(dataVal)
    ? dataVal
    : Array.isArray((dataVal as Record<string, unknown>)?.items)
      ? ((dataVal as Record<string, unknown>).items as unknown[])
      : [];

  return rawList
    .map((entry): ModuleAssignedMenteeStatus | null => {
      const row = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
      const menteeObj =
        row.mentee && typeof row.mentee === "object"
          ? (row.mentee as Record<string, unknown>)
          : {};
      const menteeId = parsePositiveInt(
        row.menteeId ?? row.mentee_id ?? menteeObj.id
      );
      if (!menteeId) return null;
      const pct = Number(
        row.completionPercentage ?? row.completion_percentage ?? 0
      );
      return {
        menteeId,
        name: typeof menteeObj.name === "string" ? menteeObj.name : undefined,
        cycleId: parsePositiveInt(row.cycleId ?? row.cycle_id) ?? null,
        status: String(row.status ?? "active"),
        completionPercentage: Number.isFinite(pct) ? pct : 0,
      };
    })
    .filter((item): item is ModuleAssignedMenteeStatus => item !== null);
}

/**
 * GET /api/v1/learning/mentees/{menteeId}/resources
 * Returns a mentee's assigned resources and completion statuses.
 */
export async function getMenteeResourceAssignments(
  menteeId: string | number
): Promise<MenteeResourceAssignmentStatus[]> {
  const numericMenteeId = parsePositiveInt(menteeId);
  if (!numericMenteeId) return [];

  const res = await apiClient.get<unknown>(
    ENDPOINTS.LEARNING.MENTEE_RESOURCES(numericMenteeId)
  );
  const rec = (res && typeof res === "object" ? res : {}) as Record<string, unknown>;
  const dataObj =
    rec.data && typeof rec.data === "object" && !Array.isArray(rec.data)
      ? (rec.data as Record<string, unknown>)
      : rec;
  const rawList = Array.isArray(rec.data)
    ? rec.data
    : Array.isArray(dataObj.items)
      ? dataObj.items
      : Array.isArray(dataObj.assignments)
        ? dataObj.assignments
        : Array.isArray(dataObj.resources)
          ? dataObj.resources
          : Array.isArray(res)
            ? res
            : [];

  return rawList
    .map((entry): MenteeResourceAssignmentStatus | null => {
      const row = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
      const nestedRes =
        row.resource && typeof row.resource === "object"
          ? (row.resource as Record<string, unknown>)
          : {};
      const resourceId = parsePositiveInt(
        row.resourceId ?? row.resource_id ?? nestedRes.id ?? row.id
      );
      if (!resourceId) return null;
      const status = String(row.status ?? row.assignment_status ?? "active").toLowerCase();
      const isCompleted =
        status === "completed" ||
        Boolean(row.completedAt ?? row.completed_at ?? row.isCompleted ?? row.is_completed);
      return {
        assignmentId: parsePositiveInt(row.assignmentId ?? row.assignment_id ?? row.id),
        resourceId,
        moduleId: parsePositiveInt(
          row.moduleId ?? row.module_id ?? nestedRes.moduleId ?? nestedRes.module_id
        ),
        title: String(nestedRes.title ?? row.title ?? ""),
        category: String(nestedRes.category ?? row.category ?? ""),
        status,
        isCompleted,
      };
    })
    .filter((item): item is MenteeResourceAssignmentStatus => item !== null);
}
