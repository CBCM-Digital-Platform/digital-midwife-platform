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
  let loadedFromLiveApi = false;

  // Fetch live backend thematic areas first so real DB names take precedence over fallback defaults
  try {
    const list = await getThematicAreas();
    if (Array.isArray(list) && list.length > 0 && list !== INITIAL_THEMATIC_AREAS) {
      loadedFromLiveApi = true;
      list.forEach((ta) => {
        if (ta.id) map.set(String(ta.id), ta.name);
        if (ta.code) map.set(ta.code.toLowerCase(), ta.name);
      });
    }
  } catch {
    // Fall back to seeded map for this call only
  }

  if (loadedFromLiveApi) {
    cachedThematicAreaMap = map;
    return map;
  }

  INITIAL_THEMATIC_AREAS.forEach((ta) => {
    if (!map.has(String(ta.id))) map.set(String(ta.id), ta.name);
    if (ta.code && !map.has(ta.code.toLowerCase())) {
      map.set(ta.code.toLowerCase(), ta.name);
    }
  });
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

  // 1. Always trust an explicit descriptive name returned directly by the API
  if (
    rawName &&
    !rawName.startsWith("Thematic Area #") &&
    isNaN(Number(rawName)) &&
    rawName !== "General Midwifery" &&
    rawName !== "Assigned Course" &&
    rawName.trim() !== ""
  ) {
    return rawName.trim();
  }

  // 2. Otherwise look up by thematic area ID in the live map
  if (idStr) {
    const fromMap = map?.get(idStr) || cachedThematicAreaMap?.get(idStr);
    if (fromMap) return fromMap;
  }

  // 3. Fall back to seeded framework map only if neither live map nor rawName resolved
  if (idStr) {
    const fromInitial = INITIAL_THEMATIC_AREAS.find(
      (a) => String(a.id) === idStr || a.code.toLowerCase() === idStr.toLowerCase()
    );
    if (fromInitial) return fromInitial.name;
  }

  // 4. If rawName was formatted like "Thematic Area #1", extract ID and resolve
  if (rawName && rawName.startsWith("Thematic Area #")) {
    const extractedId = rawName.replace("Thematic Area #", "").trim();
    const fromMap = map?.get(extractedId) || cachedThematicAreaMap?.get(extractedId);
    if (fromMap) return fromMap;

    const fromInitial = INITIAL_THEMATIC_AREAS.find(
      (a) => String(a.id) === extractedId
    );
    if (fromInitial) return fromInitial.name;
  }

  // 5. Fallback if ID is present but unmapped
  if (idStr) {
    return `Thematic Area #${idStr}`;
  }

  return rawName || "Assigned Course";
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
    (typeof raw.thematicArea === "object" ? raw.thematicArea?.id : undefined) ??
    (typeof module.thematic_area === "object" ? module.thematic_area?.id : undefined) ??
    (typeof module.thematicArea === "object" ? module.thematicArea?.id : undefined);

  // Resolve raw name string if provided by backend (checking both row and nested module)
  let rawName: string | undefined;
  const areaObj =
    (typeof raw.thematic_area === "object" && raw.thematic_area) ||
    (typeof raw.thematicArea === "object" && raw.thematicArea) ||
    (typeof module.thematic_area === "object" && module.thematic_area) ||
    (typeof module.thematicArea === "object" && module.thematicArea) ||
    null;
  if (typeof raw.thematic_area === "string") {
    rawName = raw.thematic_area;
  } else if (typeof raw.thematicArea === "string") {
    rawName = raw.thematicArea;
  } else if (areaObj?.name) {
    rawName = areaObj.name;
  } else if (typeof module.thematic_area === "string") {
    rawName = module.thematic_area;
  } else if (typeof module.thematicArea === "string") {
    rawName = module.thematicArea;
  } else if (raw.thematic_area_name || raw.thematicAreaName) {
    rawName = raw.thematic_area_name || raw.thematicAreaName;
  } else if (module.thematic_area_name || module.thematicAreaName) {
    rawName = module.thematic_area_name || module.thematicAreaName;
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
    order:
      raw.order ??
      raw.orderIndex ??
      raw.order_index ??
      raw.orderNumber ??
      raw.order_number ??
      raw.sort_order ??
      raw.moduleNumber ??
      raw.module_number ??
      module.orderNumber ??
      module.order_number ??
      module.order ??
      module.orderIndex ??
      module.order_index ??
      1,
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

function extractLearningArray(payload: any, extraKeys: string[] = []): Array<Record<string, any>> {
  let current = payload;
  for (let depth = 0; depth < 5; depth += 1) {
    if (Array.isArray(current)) return current;
    if (!current || typeof current !== "object") break;
    for (const key of [
      "items",
      "assignments",
      "modules",
      "resources",
      "thematic_areas",
      "thematicAreas",
      "results",
      ...extraKeys,
    ]) {
      if (Array.isArray(current[key])) return current[key];
    }
    if (current.data !== undefined && current.data !== current) {
      current = current.data;
      continue;
    }
    break;
  }
  return [];
}

async function hydrateMissingModuleThematicAreas(
  rawRows: Array<Record<string, any>>,
  areaMap: Map<string, string>,
  preloadedMyResList?: any
): Promise<LearningModule[]> {
  const isGenericAreaName = (name?: string | null) =>
    !name ||
    name === "General Midwifery" ||
    name === "Assigned Course" ||
    name.startsWith("Thematic Area #");

  const normalizedEntries = rawRows.map((rawRow) => {
    const modObj = rawRow?.module && typeof rawRow.module === "object" ? rawRow.module : {};
    const rawCycleId = parsePositiveInt(
      rawRow?.cycle_id ??
        rawRow?.cycleId ??
        modObj?.cycle_id ??
        modObj?.cycleId ??
        rawRow?.assignment?.cycle_id ??
        rawRow?.assignment?.cycleId
    );
    return {
      mod: normalizeLearningModule(rawRow, areaMap),
      rawCycleId,
    };
  });

  const needsAreaHydration = normalizedEntries.some(
    ({ mod }) => !mod.thematicAreaId || isGenericAreaName(mod.thematicAreaName)
  );
  if (!needsAreaHydration) {
    return normalizedEntries.map(({ mod }) => mod);
  }

  const myResList =
    preloadedMyResList !== undefined
      ? preloadedMyResList
      : await apiClient.get<any>(ENDPOINTS.LEARNING.MY_RESOURCES).catch(() => null);

  const resourceAreaByModule = new Map<string, { areaId?: number; areaName?: string }>();
  const rawResArr = extractLearningArray(myResList, ["resources"]);
  for (const r of rawResArr) {
    const resObj = r?.resource || r || {};
    const mId = parsePositiveInt(r?.module_id ?? r?.moduleId ?? resObj?.module_id ?? resObj?.moduleId);
    const aId = parsePositiveInt(
      r?.thematic_area_id ??
        r?.thematicAreaId ??
        resObj?.thematic_area_id ??
        resObj?.thematicAreaId ??
        resObj?.thematicArea?.id ??
        resObj?.thematic_area?.id
    );
    const aName =
      resObj?.thematicArea?.name ||
      resObj?.thematic_area?.name ||
      r?.thematicArea?.name ||
      r?.thematic_area_name;
    if (mId && (aId || aName)) {
      resourceAreaByModule.set(String(mId), { areaId: aId ?? undefined, areaName: aName });
    }
  }

  // Fetch mentee assignments & cycle thematic areas when module rows omit thematic_area_id
  const assignedAreasByCycle = new Map<number, { id: number; name: string }>();
  const uniqueAssignedAreas = new Map<number, { id: number; name: string }>();
  if (normalizedEntries.some(({ mod }) => !mod.thematicAreaId)) {
    try {
      const meRes = await apiClient.get<any>("/api/v1/users/me");
      const meUnwrapped = meRes?.data?.data ?? meRes?.data ?? meRes;
      const meData = meUnwrapped?.user || meUnwrapped?.profile || meUnwrapped;
      const menteeId = parsePositiveInt(
        meData?.id ?? meData?.userId ?? meData?.user_id ?? meData?.menteeId ?? meData?.mentee_id
      );
      if (menteeId) {
        const assignRes = await apiClient
          .get<any>(ENDPOINTS.ASSIGNMENTS.MENTEE_ASSIGNMENTS(menteeId))
          .catch(() => null);
        const assignList = extractLearningArray(assignRes, ["assignments"]);
        const isActiveAssignment = (a: Record<string, any>) => {
          const s = String(a?.status || "").toLowerCase();
          return s === "assigned" || s === "active" || s === "in_progress" || s === "approved" || s === "";
        };
        const activeFirst = [
          ...assignList.filter(isActiveAssignment),
          ...assignList.filter((a) => !isActiveAssignment(a)),
        ];
        const cyclesMissingAreas = new Set<number>();
        for (const row of activeFirst) {
          const cycleObj = (row?.cycle || row?.mentorshipCycle || row?.mentorship_cycle) as
            | Record<string, any>
            | undefined;
          const cId = parsePositiveInt(
            row?.cycleId ?? row?.cycle_id ?? row?.mentorship_cycle_id ?? cycleObj?.id
          );
          const singleArea = (
            row?.thematicArea ||
            row?.thematic_area ||
            cycleObj?.thematicArea ||
            cycleObj?.thematic_area
          ) as Record<string, any> | undefined;
          const areaCandidates: Array<{ id: number; name: string }> = [];
          const sId = parsePositiveInt(
            row?.thematicAreaId ??
              row?.thematic_area_id ??
              cycleObj?.thematicAreaId ??
              cycleObj?.thematic_area_id ??
              singleArea?.id
          );
          if (sId) {
            const sName = String(
              singleArea?.name ||
                singleArea?.title ||
                resolveThematicAreaTitle(sId, undefined, areaMap)
            );
            areaCandidates.push({ id: sId, name: sName });
          }
          const multi =
            row?.thematicAreas ??
            row?.thematic_areas ??
            cycleObj?.thematicAreas ??
            cycleObj?.thematic_areas;
          if (Array.isArray(multi)) {
            for (const item of multi) {
              const id = parsePositiveInt(
                item?.id ?? item?.thematicAreaId ?? item?.thematic_area_id ?? item
              );
              if (id) {
                const name = String(
                  item?.name || item?.title || resolveThematicAreaTitle(id, undefined, areaMap)
                );
                areaCandidates.push({ id, name });
              }
            }
          }
          if (cId && areaCandidates.length === 0) {
            cyclesMissingAreas.add(cId);
          }
          for (const area of areaCandidates) {
            if (!isGenericAreaName(area.name)) {
              areaMap.set(String(area.id), area.name);
            }
            if (!uniqueAssignedAreas.has(area.id)) {
              uniqueAssignedAreas.set(area.id, area);
            }
            if (cId && !assignedAreasByCycle.has(cId)) {
              assignedAreasByCycle.set(cId, area);
            }
          }
        }

        if (cyclesMissingAreas.size > 0) {
          await Promise.allSettled(
            Array.from(cyclesMissingAreas).map(async (cId) => {
              const cycleAreasRes = await apiClient
                .get<any>(ENDPOINTS.CYCLES.THEMATIC_AREAS(cId))
                .catch(() => null);
              const cycleAreas = extractLearningArray(cycleAreasRes, [
                "thematic_areas",
                "thematicAreas",
              ]);
              for (const item of cycleAreas) {
                const areaObj = item?.thematicArea ?? item?.thematic_area ?? item;
                const id = parsePositiveInt(
                  areaObj?.id ?? item?.thematicAreaId ?? item?.thematic_area_id
                );
                if (id) {
                  const name = String(
                    areaObj?.name ||
                      areaObj?.title ||
                      resolveThematicAreaTitle(id, undefined, areaMap)
                  );
                  const area = { id, name };
                  if (!isGenericAreaName(name)) areaMap.set(String(id), name);
                  if (!uniqueAssignedAreas.has(id)) uniqueAssignedAreas.set(id, area);
                  if (!assignedAreasByCycle.has(cId)) assignedAreasByCycle.set(cId, area);
                }
              }
            })
          );
        }
      }
    } catch {
      // Ignore optional assignment lookup failures
    }
  }

  const hydrated = await Promise.all(
    normalizedEntries.map(async ({ mod, rawCycleId }) => {
      const areaNameStr = mod.thematicAreaName ?? "";
      if (Boolean(mod.thematicAreaId) && !isGenericAreaName(areaNameStr)) {
        return mod;
      }

      if (mod.thematicAreaId) {
        const mappedName = areaMap.get(String(mod.thematicAreaId));
        if (mappedName && !isGenericAreaName(mappedName)) {
          return { ...mod, thematicAreaName: mappedName };
        }
      }

      const fromRes = resourceAreaByModule.get(String(mod.id));
      if (fromRes?.areaId || (fromRes?.areaName && !isGenericAreaName(fromRes.areaName))) {
        const areaId = fromRes.areaId ?? mod.thematicAreaId;
        return {
          ...mod,
          thematicAreaId: areaId,
          thematicAreaName: resolveThematicAreaTitle(areaId, fromRes.areaName, areaMap),
        };
      }

      const cycleParamOpt = rawCycleId ? { params: { cycleId: rawCycleId } } : undefined;
      const [detailRes, progRes, pubDetailRes, modResourcesRes] = await Promise.allSettled([
        apiClient.get<any>(ENDPOINTS.LEARNING.MY_MODULE_DETAIL(mod.id), cycleParamOpt),
        apiClient.get<any>(ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(mod.id), cycleParamOpt),
        apiClient.get<any>(ENDPOINTS.LEARNING.DETAIL(mod.id)),
        apiClient.get<any>(ENDPOINTS.LEARNING.RESOURCES_BY_MODULE(mod.id)),
      ]);
      const detailEnvelope =
        detailRes.status === "fulfilled"
          ? detailRes.value?.data?.data ?? detailRes.value?.data ?? detailRes.value
          : null;
      const detailRaw = detailEnvelope?.module || detailEnvelope;
      const progEnvelope =
        progRes.status === "fulfilled"
          ? progRes.value?.data?.data ?? progRes.value?.data ?? progRes.value
          : null;
      const progRaw = progEnvelope?.module || progEnvelope;
      const pubDetailRaw =
        pubDetailRes.status === "fulfilled"
          ? pubDetailRes.value?.data?.module || pubDetailRes.value?.data || pubDetailRes.value
          : null;

      let resourceDerivedAreaId: number | undefined;
      let resourceDerivedAreaName: string | undefined;
      const candidateResourceLists: Array<Record<string, any>> = [
        ...(modResourcesRes.status === "fulfilled"
          ? extractLearningArray(modResourcesRes.value, ["resources"])
          : []),
        ...extractLearningArray(detailEnvelope?.resources ?? detailEnvelope?.contents),
        ...extractLearningArray(progEnvelope?.resources ?? progEnvelope?.contents),
      ];
      for (const mr of candidateResourceLists) {
        const inner = (
          mr?.resource && typeof mr.resource === "object" ? mr.resource : mr
        ) as Record<string, any>;
        const tObj = (
          inner?.thematicArea ||
          inner?.thematic_area ||
          mr?.thematicArea ||
          mr?.thematic_area
        ) as Record<string, any> | undefined;
        const aId = parsePositiveInt(
          inner?.thematic_area_id ??
            inner?.thematicAreaId ??
            tObj?.id ??
            mr?.thematic_area_id ??
            mr?.thematicAreaId
        );
        const aName = (tObj?.name || tObj?.title || inner?.thematicAreaName) as string | undefined;
        if (aId) {
          resourceDerivedAreaId = aId;
          resourceDerivedAreaName = aName;
          break;
        }
      }

      for (const source of [detailRaw, pubDetailRaw, progRaw]) {
        if (!source) continue;
        const resolved = normalizeLearningModule({ ...source, id: mod.id }, areaMap);
        const candidateId = resolved.thematicAreaId ?? mod.thematicAreaId ?? resourceDerivedAreaId;
        const candidateName = !isGenericAreaName(resolved.thematicAreaName)
          ? resolved.thematicAreaName
          : resourceDerivedAreaName;
        if (candidateId || !isGenericAreaName(candidateName)) {
          return {
            ...mod,
            thematicAreaId: candidateId,
            thematicAreaName: resolveThematicAreaTitle(candidateId, candidateName, areaMap),
            thematicArea: resolved.thematicArea ?? mod.thematicArea,
          };
        }
      }

      if (resourceDerivedAreaId || !isGenericAreaName(resourceDerivedAreaName)) {
        return {
          ...mod,
          thematicAreaId: resourceDerivedAreaId ?? mod.thematicAreaId,
          thematicAreaName: resolveThematicAreaTitle(
            resourceDerivedAreaId,
            resourceDerivedAreaName,
            areaMap
          ),
        };
      }

      const cycleCandidates = [
        rawCycleId,
        parsePositiveInt(
          (detailRaw as any)?.cycle_id ??
            (detailRaw as any)?.cycleId ??
            detailEnvelope?.cycle_id ??
            detailEnvelope?.cycleId
        ),
        parsePositiveInt(
          (progRaw as any)?.cycle_id ??
            (progRaw as any)?.cycleId ??
            progEnvelope?.cycle_id ??
            progEnvelope?.cycleId
        ),
        parsePositiveInt((pubDetailRaw as any)?.cycle_id ?? (pubDetailRaw as any)?.cycleId),
      ].filter((id): id is number => id !== null && id > 0);

      for (const cId of cycleCandidates) {
        const matchedArea = assignedAreasByCycle.get(cId);
        if (matchedArea) {
          return {
            ...mod,
            thematicAreaId: matchedArea.id,
            thematicAreaName: resolveThematicAreaTitle(matchedArea.id, matchedArea.name, areaMap),
          };
        }
      }
      if (uniqueAssignedAreas.size === 1) {
        const onlyArea = Array.from(uniqueAssignedAreas.values())[0];
        return {
          ...mod,
          thematicAreaId: onlyArea.id,
          thematicAreaName: resolveThematicAreaTitle(onlyArea.id, onlyArea.name, areaMap),
        };
      }

      return mod;
    })
  );

  const seenIds = new Set<string>();
  const deduped = hydrated.filter((m) => {
    const key = String(m.id ?? "");
    if (!key || seenIds.has(key)) return false;
    seenIds.add(key);
    return true;
  });

  return deduped.sort((a, b) => {
    const orderDiff = Number(a.order ?? 0) - Number(b.order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    const idA = Number(a.id);
    const idB = Number(b.id);
    if (Number.isFinite(idA) && Number.isFinite(idB) && idA !== idB) {
      return idA - idB;
    }
    const timeA = new Date(a.createdAt || 0).getTime();
    const timeB = new Date(b.createdAt || 0).getTime();
    if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
      return timeA - timeB;
    }
    return a.title.localeCompare(b.title, undefined, { numeric: true });
  });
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
    const list = extractLearningArray(res, ["modules"]);
    if (list.length > 0) {
      return hydrateMissingModuleThematicAreas(list, areaMap);
    }
  } catch {
    // Expected when role is mentee without global modules read access
  }

  // 1. Try mentee enrolled modules endpoint: GET /api/v1/learning/my/modules
  try {
    const [myRes, areaMap, myResList] = await Promise.all([
      apiClient.get<any>(ENDPOINTS.LEARNING.MY_MODULES),
      getThematicAreaNameMap().catch(() => new Map<string, string>()),
      apiClient.get<any>(ENDPOINTS.LEARNING.MY_RESOURCES).catch(() => null),
    ]);
    const myList = extractLearningArray(myRes, ["modules"]);
    if (myList.length > 0) {
      return hydrateMissingModuleThematicAreas(myList, areaMap, myResList);
    }
    return [];
  } catch (err: any) {
    const status = err?.status ?? err?.response?.status;
    if (status === 403 || status === 404) {
      return [];
    }
    throw err;
  }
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
      // Unwrap MY_RESOURCES assignment wrappers ({ id, status, resource: { ... } })
      const resItem = (
        item?.resource && typeof item.resource === "object" ? item.resource : item
      ) as Record<string, unknown>;
      const resolvedId = resItem?.id ?? item?.resource_id ?? item?.resourceId ?? item?.id;
      const category = (resItem?.category ?? resItem?.resource_type ?? resItem?.type ?? item?.category) as string | undefined;
      const titleRaw = (resItem?.title ?? resItem?.name ?? item?.title ?? item?.name) as string | undefined;
      const descriptionRaw = (resItem?.description ?? resItem?.summary ?? item?.description ?? item?.summary) as string | undefined;
      const stageRaw = (resItem?.examination_stage ?? resItem?.examinationStage ?? item?.examination_stage ?? item?.examinationStage) as string | undefined;

      if (
        isAssessmentMaterial({
          category,
          title: titleRaw,
          description: descriptionRaw,
          examinationStage: stageRaw,
        }) ||
        isPracticalAssessmentResource({
          category,
          title: titleRaw,
          description: descriptionRaw,
          examinationStage: stageRaw,
        })
      ) {
        continue;
      }

      const cat = String(category || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
      const title = String(titleRaw || "").toLowerCase();
      const isTarget =
        targetCategories.has(cat) ||
        title.includes("participant manual") ||
        title.includes("facilitator guide");
      if (!isTarget) continue;

      const thematicObj = (resItem?.thematicArea ?? resItem?.thematic_area ?? item?.thematicArea) as Record<string, unknown> | undefined;
      const itemAreaId = parsePositiveInt(
        resItem?.thematic_area_id ??
          resItem?.thematicAreaId ??
          thematicObj?.id ??
          item?.thematic_area_id ??
          item?.thematicAreaId
      );
      if (itemAreaId && itemAreaId !== numericAreaId) continue;

      const norm = normalizeModuleContent({
        ...resItem,
        id: resolvedId,
        category: targetCategories.has(cat)
          ? cat
          : title.includes("facilitator guide")
            ? "FACILITATOR_GUIDE"
            : "PARTICIPANT_MANUAL",
        title: titleRaw,
        description: descriptionRaw,
        thematic_area_id: itemAreaId ?? resItem?.thematic_area_id ?? numericAreaId,
      });
      const key = String(norm.id || norm.title).toLowerCase().trim();
      if (key && !seenIds.has(key)) {
        seenIds.add(key);
        collected.push(norm);
      }
    }
  };

  const [byManualRes, byGuideRes, byAreaRes, myRes] = await Promise.allSettled([
    apiClient.get<unknown>(
      `${ENDPOINTS.RESOURCES.BASE}?thematic_area_id=${numericAreaId}&category=PARTICIPANT_MANUAL&limit=100`
    ),
    apiClient.get<unknown>(
      `${ENDPOINTS.RESOURCES.BASE}?thematic_area_id=${numericAreaId}&category=FACILITATOR_GUIDE&limit=100`
    ),
    apiClient.get<unknown>(
      `${ENDPOINTS.RESOURCES.BASE}?thematic_area_id=${numericAreaId}&limit=100`
    ),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_RESOURCES),
  ]);

  if (byManualRes.status === "fulfilled") {
    ingest(extractLearningArray(byManualRes.value, ["resources"]));
  }
  if (byGuideRes.status === "fulfilled") {
    ingest(extractLearningArray(byGuideRes.value, ["resources"]));
  }
  if (byAreaRes.status === "fulfilled") {
    ingest(extractLearningArray(byAreaRes.value, ["resources"]));
  }
  if (myRes.status === "fulfilled") {
    ingest(extractLearningArray(myRes.value, ["resources"]));
  }

  return collected;
}

export async function getMenteeParticipantManuals(): Promise<
  Array<{ content: ModuleContent; thematicAreaId?: number | string }>
> {
  const collected: Array<{ content: ModuleContent; thematicAreaId?: number | string }> = [];
  const seen = new Set<string>();
  const ingestManualItems = (items: Array<Record<string, any>>) => {
    for (const item of items) {
      const resItem = (
        item?.resource && typeof item.resource === "object" ? item.resource : item
      ) as Record<string, unknown>;
      const resolvedId = resItem?.id ?? item?.resource_id ?? item?.resourceId ?? item?.id;
      const category = (resItem?.category ?? resItem?.resource_type ?? resItem?.type ?? item?.category) as string | undefined;
      const titleRaw = (resItem?.title ?? resItem?.name ?? item?.title ?? item?.name) as string | undefined;
      const cat = String(category || "").toUpperCase();
      const title = String(titleRaw || "").toLowerCase();
      if (cat !== "PARTICIPANT_MANUAL" && !title.includes("participant manual")) continue;

      const thematicObj = (resItem?.thematicArea ?? resItem?.thematic_area ?? item?.thematicArea) as Record<string, unknown> | undefined;
      const itemAreaId = parsePositiveInt(
        resItem?.thematic_area_id ??
          resItem?.thematicAreaId ??
          thematicObj?.id ??
          item?.thematic_area_id ??
          item?.thematicAreaId
      );
      const norm = normalizeModuleContent({
        ...resItem,
        id: resolvedId,
        category,
        title: titleRaw,
      });
      const key = String(norm.id || norm.title).toLowerCase().trim();
      if (key && !seen.has(key)) {
        seen.add(key);
        collected.push({ content: norm, thematicAreaId: itemAreaId ?? undefined });
      }
    }
  };

  const [myResOutcome, catManualOutcome] = await Promise.allSettled([
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_RESOURCES),
    apiClient.get<unknown>(
      `${ENDPOINTS.RESOURCES.BASE}?category=PARTICIPANT_MANUAL&limit=100`
    ),
  ]);

  if (myResOutcome.status === "fulfilled") {
    ingestManualItems(extractLearningArray(myResOutcome.value, ["resources"]));
  }
  if (catManualOutcome.status === "fulfilled") {
    ingestManualItems(extractLearningArray(catManualOutcome.value, ["resources"]));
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

  const pushItems = (list: Array<Record<string, any>>) => {
    for (const item of list) {
      const resItem =
        item?.resource && typeof item.resource === "object" ? item.resource : item;
      const normalized = normalizeModuleContent(
        { ...resItem, id: resItem?.id ?? item?.resource_id ?? item?.resourceId ?? item?.id, completed: item?.completed ?? resItem?.completed },
        moduleId
      );
      const key = String(normalized.id || normalized.title).toLowerCase().trim();
      if (key && !seenKeys.has(key)) {
        seenKeys.add(key);
        collectedContents.push(normalized);
      }
    }
  };

  // Fetch resources explicitly linked to this module in the database.
  try {
    const resRes = await apiClient.get<any>(ENDPOINTS.LEARNING.RESOURCES_BY_MODULE(numericModuleId));
    pushItems(extractLearningArray(resRes, ["resources"]));
  } catch {
    // Mentees may not have /api/v1/resources access; fall back to mentee progress endpoints below.
  }

  // For mentees (including completed modules), load resources from mentee progress / detail endpoints
  if (collectedContents.length === 0) {
    const [progRes, resProgRes, detailRes] = await Promise.allSettled([
      apiClient.get<any>(ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(numericModuleId)),
      apiClient.get<any>(ENDPOINTS.LEARNING.MY_MODULE_RESOURCES_PROGRESS(numericModuleId)),
      apiClient.get<any>(ENDPOINTS.LEARNING.MY_MODULE_DETAIL(numericModuleId)),
    ]);
    for (const outcome of [progRes, resProgRes, detailRes]) {
      if (outcome.status !== "fulfilled" || !outcome.value) continue;
      const payload = outcome.value?.data?.data ?? outcome.value?.data ?? outcome.value;
      const modObj = payload?.module;
      const items = [
        ...extractLearningArray(payload?.resources ?? payload?.contents),
        ...extractLearningArray(modObj?.resources ?? modObj?.contents),
      ];
      if (items.length > 0) {
        pushItems(items);
      }
    }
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

function emitNotificationsRefresh(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("notifications:refresh"));
  }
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
  emitNotificationsRefresh();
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
  emitNotificationsRefresh();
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

export interface MenteeModuleProgressRecord {
  moduleId: number;
  menteeId: number;
  status: string;
  completionPercentage: number;
  completedAt: string | null;
  lastAccessedAt: string | null;
  assignedAt: string | null;
  thematicAreaId: number | null;
  cycleId: number | null;
}

/**
 * GET /api/v1/learning/mentees/{menteeId}/modules
 * Lists learning modules assigned to a mentee along with completion progress.
 */
export async function getMenteeAssignedModules(
  menteeId: string | number
): Promise<MenteeModuleProgressRecord[]> {
  const numericMenteeId = parsePositiveInt(menteeId);
  if (!numericMenteeId) return [];

  const res = await apiClient.get<unknown>(
    ENDPOINTS.LEARNING.MENTEE_MODULES(numericMenteeId)
  );
  const rec = (res && typeof res === "object" ? res : {}) as Record<string, unknown>;
  const dataVal = rec.data !== undefined ? rec.data : res;
  const rawList = Array.isArray(dataVal)
    ? dataVal
    : Array.isArray((dataVal as Record<string, unknown>)?.items)
      ? ((dataVal as Record<string, unknown>).items as unknown[])
      : [];

  return rawList
    .map((entry): MenteeModuleProgressRecord | null => {
      const row = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
      const modObj =
        row.module && typeof row.module === "object"
          ? (row.module as Record<string, unknown>)
          : {};
      const moduleId = parsePositiveInt(
        row.moduleId ?? row.module_id ?? modObj.id
      );
      if (!moduleId) return null;
      const pct = Number(
        row.completionPercentage ?? row.completion_percentage ?? 0
      );
      return {
        moduleId,
        menteeId: parsePositiveInt(row.menteeId ?? row.mentee_id) ?? numericMenteeId,
        status: String(row.status ?? "not_started").toLowerCase(),
        completionPercentage: Number.isFinite(pct) ? pct : 0,
        completedAt:
          typeof (row.completedAt ?? row.completed_at) === "string"
            ? String(row.completedAt ?? row.completed_at)
            : null,
        lastAccessedAt:
          typeof (row.lastAccessedAt ?? row.last_accessed_at) === "string"
            ? String(row.lastAccessedAt ?? row.last_accessed_at)
            : null,
        assignedAt:
          typeof (row.assignedAt ?? row.assigned_at) === "string"
            ? String(row.assignedAt ?? row.assigned_at)
            : null,
        thematicAreaId: parsePositiveInt(
          row.thematicAreaId ??
            row.thematic_area_id ??
            modObj.thematicAreaId ??
            modObj.thematic_area_id
        ),
        cycleId: parsePositiveInt(row.cycleId ?? row.cycle_id),
      };
    })
    .filter((item): item is MenteeModuleProgressRecord => item !== null);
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
