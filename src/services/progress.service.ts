import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import {
  getMenteeAssignedModules,
  getThematicAreaNameMap,
  resolveThematicAreaTitle,
} from "@/services/learning.service";
import {
  confirmModuleTrainingCompletion,
  getMenteeCourseFlowContext,
} from "@/services/mentee-module-flow.service";
import { getAssessmentsForMentee } from "@/services/mentor-assessments.service";
import { getMyMentees } from "@/services/my-mentees.service";
import type {
  CompetencyBreakdownItem,
  MenteeCourseProgressSummary,
  MenteeModuleProgressDetail,
  MenteeTrendPoint,
  ModuleResourceProgressItem,
  ProgressFilterOption,
  ProgressPageData,
} from "@/types/progress";

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RawRecord)
    : {};
}

function asArray(value: unknown): RawRecord[] {
  return Array.isArray(value) ? value.map((item) => asRecord(item)) : [];
}

function asString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function parsePositiveInt(value: unknown): number | null {
  const num = asNumber(value);
  return num !== null && Number.isInteger(num) && num > 0 ? num : null;
}

function unwrapData(res: unknown): unknown {
  let current = res;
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

function unwrapList(res: unknown): RawRecord[] {
  const unwrapped = unwrapData(res);
  if (Array.isArray(unwrapped)) return unwrapped.map(asRecord);
  const rec = asRecord(unwrapped);
  const root = asRecord(res);
  for (const candidate of [
    rec.items,
    rec.modules,
    rec.users,
    rec.cycles,
    rec.thematic_areas,
    rec.thematicAreas,
    root.items,
    root.users,
  ]) {
    if (Array.isArray(candidate)) return candidate.map(asRecord);
  }
  return [];
}

function isNonModuleCourseItem(r: RawRecord): boolean {
  const cat = String(r.category ?? r.resource_type ?? r.type ?? "").toUpperCase();
  const stage = String(r.examination_stage ?? r.examinationStage ?? "").toUpperCase();
  const title = String(r.title ?? r.name ?? "").toLowerCase();
  return (
    cat === "PARTICIPANT_MANUAL" ||
    cat === "FACILITATOR_GUIDE" ||
    cat === "PRACTICAL_ASSESSMENT" ||
    cat === "EXAMINATION" ||
    cat === "PRETEST" ||
    cat === "POST_TEST" ||
    cat === "ANSWER_KEY" ||
    stage === "PRE_TEST" ||
    stage === "PRETEST" ||
    stage === "POST_TEST" ||
    title.includes("participant manual") ||
    title.includes("facilitator guide") ||
    title.includes("answer key") ||
    title.includes("practical assessment") ||
    title.includes("osce")
  );
}

function competencyLevelForPct(pct: number): string {
  if (pct >= 80) return "proficient";
  if (pct >= 60) return "competent";
  if (pct > 0) return "in_progress";
  return "not_started";
}

/**
 * GET /api/v1/progress/mentees/{menteeId}/competencies
 * Allowed for mentees (own breakdown) and Facility Admins (mentees in their facility).
 */
export async function getMenteeCompetencies(
  menteeId: string | number,
  areaNameMap?: Map<string, string>
): Promise<CompetencyBreakdownItem[]> {
  const numericMenteeId = parsePositiveInt(menteeId);
  if (!numericMenteeId) return [];

  const res = await apiClient.get<unknown>(
    ENDPOINTS.PROGRESS.MENTEE_COMPETENCIES(numericMenteeId)
  );
  const unwrapped = asRecord(unwrapData(res));
  const rawList = Array.isArray(unwrapped.latest_competencies)
    ? unwrapped.latest_competencies
    : Array.isArray(unwrapped.competencies)
      ? unwrapped.competencies
      : [];

  return rawList.map((entry) => {
    const rec = asRecord(entry);
    const areaId = parsePositiveInt(rec.thematic_area_id ?? rec.thematicAreaId);
    const score = asNumber(rec.score) ?? 0;
    const areaName =
      asString(rec.thematic_area_name ?? rec.thematicAreaName) ??
      resolveThematicAreaTitle(areaId ?? undefined, undefined, areaNameMap);
    return {
      thematic_area_id: areaId,
      thematicAreaName: areaName,
      score,
      competency_level:
        asString(rec.competency_level ?? rec.competencyLevel) ??
        competencyLevelForPct(score),
      recorded_at:
        asString(rec.recorded_at ?? rec.recordedAt) ?? new Date().toISOString(),
    };
  });
}

/**
 * Fetches live module completion progress for one assigned module using:
 * - GET /api/v1/learning/my/modules/{moduleId}
 * - GET /api/v1/learning/my/modules/{moduleId}/progress
 * - GET /api/v1/learning/my/modules/{moduleId}/resources/progress
 */
export async function getMyModuleProgress(
  moduleId: string | number,
  options?: {
    cycleId?: number | null;
    fallbackTitle?: string;
    fallbackAreaId?: number | null;
    areaNameMap?: Map<string, string>;
    cycleNameMap?: Map<string, string>;
  }
): Promise<MenteeModuleProgressDetail | null> {
  const numericModuleId = parsePositiveInt(moduleId);
  if (!numericModuleId) return null;

  const cycleParams = options?.cycleId
    ? { cycleId: options.cycleId, cycle_id: options.cycleId }
    : undefined;

  const [detailRes, progressRes, resourcesProgRes] = await Promise.allSettled([
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_DETAIL(numericModuleId), {
      params: cycleParams,
    }),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(numericModuleId), {
      params: cycleParams,
    }),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_RESOURCES_PROGRESS(numericModuleId), {
      params: cycleParams,
    }),
  ]);

  const detailData =
    detailRes.status === "fulfilled" ? asRecord(unwrapData(detailRes.value)) : {};
  const progressData =
    progressRes.status === "fulfilled" ? asRecord(unwrapData(progressRes.value)) : {};
  const resourcesProgData =
    resourcesProgRes.status === "fulfilled" ? asRecord(unwrapData(resourcesProgRes.value)) : {};

  if (
    Object.keys(detailData).length === 0 &&
    Object.keys(progressData).length === 0 &&
    Object.keys(resourcesProgData).length === 0
  ) {
    return null;
  }

  const mergedMod = asRecord(
    Object.keys(asRecord(detailData.module)).length > 0
      ? detailData.module
      : Object.keys(asRecord(progressData.module)).length > 0
        ? progressData.module
        : resourcesProgData.module
  );

  const cycleId =
    parsePositiveInt(
      resourcesProgData.cycleId ??
        resourcesProgData.cycle_id ??
        progressData.cycleId ??
        progressData.cycle_id ??
        detailData.cycleId ??
        detailData.cycle_id
    ) ??
    options?.cycleId ??
    null;

  const rawAreaObj = asRecord(
    mergedMod.thematicArea ??
      mergedMod.thematic_area ??
      detailData.thematicArea ??
      progressData.thematicArea
  );
  const thematicAreaId =
    parsePositiveInt(
      mergedMod.thematicAreaId ??
        mergedMod.thematic_area_id ??
        detailData.thematicAreaId ??
        detailData.thematic_area_id ??
        progressData.thematicAreaId ??
        progressData.thematic_area_id ??
        rawAreaObj.id
    ) ??
    options?.fallbackAreaId ??
    0;

  const rawAreaName =
    asString(rawAreaObj.name ?? rawAreaObj.title) ??
    asString(mergedMod.thematicAreaName ?? mergedMod.thematic_area_name);
  const thematicAreaName = resolveThematicAreaTitle(
    thematicAreaId > 0 ? thematicAreaId : undefined,
    rawAreaName ?? undefined,
    options?.areaNameMap
  );

  // Merge resource completion lists across /resources/progress, /progress, and /my/modules/{id}
  const resourceMap = new Map<number, ModuleResourceProgressItem>();
  for (const list of [
    asArray(detailData.resources),
    asArray(progressData.resources),
    asArray(resourcesProgData.resources),
  ]) {
    for (const r of list) {
      if (isNonModuleCourseItem(r)) continue;
      const rId = parsePositiveInt(r.id ?? r.resourceId ?? r.resource_id);
      if (!rId) continue;
      const existing = resourceMap.get(rId);
      const completed = Boolean(r.completed ?? r.isCompleted ?? existing?.completed);
      const completedAt =
        asString(r.completedAt ?? r.completed_at) ?? existing?.completedAt ?? null;
      const title =
        asString(r.title ?? r.name) ?? existing?.title ?? `Resource #${rId}`;
      resourceMap.set(rId, {
        id: rId,
        title,
        completed,
        completedAt,
      });
    }
  }

  const resources = Array.from(resourceMap.values());
  const rawTotalReq =
    asNumber(
      resourcesProgData.totalRequiredResources ??
        progressData.totalRequiredResources ??
        detailData.totalRequiredResources
    ) ?? resources.length;
  const rawCompletedReq =
    asNumber(
      resourcesProgData.completedRequiredResources ??
        progressData.completedRequiredResources ??
        detailData.completedRequiredResources
    ) ?? resources.filter((r) => r.completed).length;

  const totalResources = resources.length > 0 ? resources.length : rawTotalReq;
  const completedResources =
    resources.length > 0
      ? resources.filter((r) => r.completed).length
      : rawCompletedReq;
  const incompleteResources = Math.max(0, totalResources - completedResources);

  const rawStatus = String(
    progressData.status ??
      resourcesProgData.status ??
      detailData.status ??
      "not_started"
  ).toLowerCase();
  const completedAt =
    asString(
      progressData.completedAt ??
        progressData.completed_at ??
        detailData.completedAt ??
        detailData.completed_at ??
        resourcesProgData.completedAt ??
        resourcesProgData.completed_at
    ) ?? null;
  const startedAt =
    asString(
      progressData.startedAt ??
        progressData.started_at ??
        detailData.startedAt ??
        detailData.started_at
    ) ?? null;
  const lastAccessedAt =
    asString(
      progressData.lastAccessedAt ??
        progressData.last_accessed_at ??
        detailData.lastAccessedAt ??
        detailData.last_accessed_at
    ) ?? null;

  const completed = rawStatus === "completed" || Boolean(completedAt);
  const apiPct = asNumber(
    resourcesProgData.completionPercentage ??
      progressData.completionPercentage ??
      detailData.completionPercentage
  );
  const completionPercentage = completed
    ? 100
    : totalResources > 0
      ? Math.round((completedResources / totalResources) * 100)
      : apiPct !== null
        ? Math.round(apiPct)
        : 0;

  return {
    moduleId: numericModuleId,
    cycleId,
    cycleName: cycleId ? options?.cycleNameMap?.get(String(cycleId)) ?? null : null,
    thematicAreaId,
    thematicAreaName,
    title:
      asString(mergedMod.title ?? detailData.title ?? progressData.title) ??
      options?.fallbackTitle ??
      `Module #${numericModuleId}`,
    status: completed
      ? "completed"
      : completionPercentage > 0 || rawStatus === "in_progress"
        ? "in_progress"
        : rawStatus,
    completed,
    completionPercentage,
    completedResources,
    totalResources,
    incompleteResources,
    startedAt,
    completedAt,
    lastAccessedAt,
    resources,
  };
}

/**
 * POST /api/v1/learning/my/modules/{moduleId}/confirm-completion
 * Confirms completion of a learning module once required resources are finished.
 */
export async function confirmMyModuleCompletion(
  moduleId: string | number,
  cycleId?: number | null
): Promise<{ success: boolean; message: string }> {
  return confirmModuleTrainingCompletion(moduleId, cycleId);
}

async function resolveSessionContext(): Promise<{
  id: number | null;
  name: string | null;
  role: string;
}> {
  try {
    if (typeof window === "undefined") {
      const { getServerSession } = await import("next-auth/next");
      const { authOptions } = await import("@/app/api/auth/[...nextauth]/route");
      const session = await getServerSession(authOptions);
      const user = asRecord(session?.user);
      return {
        id: asNumber(user.id ?? user.userId),
        name: asString(user.name),
        role: asString(user.role) ?? "mentee",
      };
    }

    const { getSession } = await import("next-auth/react");
    const session = await getSession();
    const user = asRecord(session?.user);
    return {
      id: asNumber(user.id ?? user.userId),
      name: asString(user.name),
      role: asString(user.role) ?? "mentee",
    };
  } catch {
    return { id: null, name: null, role: "mentee" };
  }
}

/**
 * Loads live Module Completion progress for /progress using:
 * - GET /api/v1/learning/my/modules
 * - GET /api/v1/learning/my/modules/{moduleId}
 * - GET /api/v1/learning/my/modules/{moduleId}/progress
 * - GET /api/v1/learning/my/modules/{moduleId}/resources/progress
 */
export async function getProgressPageData(options?: {
  menteeId?: number | null;
  thematicAreaId?: number;
}): Promise<ProgressPageData> {
  const sessionCtx = await resolveSessionContext();

  let meRecord: RawRecord = {};
  try {
    const meRes = await apiClient.get<unknown>("/api/v1/users/me");
    const unwrapped = asRecord(unwrapData(meRes));
    meRecord =
      Object.keys(asRecord(unwrapped.user)).length > 0
        ? asRecord(unwrapped.user)
        : unwrapped;
  } catch {
    // Fall back to session context
  }

  const userRole = asString(meRecord.role) ?? sessionCtx.role;
  const normalizedRole = userRole.toLowerCase().replace(/[-_\s]/g, "");
  const isAdminScope = normalizedRole.includes("admin");
  const isMentor = normalizedRole === "mentor";
  const selfUserId = asNumber(meRecord.id) ?? sessionCtx.id;
  const selfName = asString(meRecord.full_name ?? meRecord.name) ?? sessionCtx.name;

  const [areaMapOutcome, cyclesOutcome, menteesOutcome] = await Promise.allSettled([
    getThematicAreaNameMap(),
    apiClient.get<unknown>("/api/v1/mentorship-cycles?limit=50"),
    isMentor
      ? getMyMentees()
      : isAdminScope
        ? apiClient.get<unknown>("/api/v1/users?role=mentee&limit=100")
        : Promise.resolve(null),
  ]);

  const areaNameMap =
    areaMapOutcome.status === "fulfilled"
      ? areaMapOutcome.value
      : new Map<string, string>();
  const cycleNameMap = new Map<string, string>();
  if (cyclesOutcome.status === "fulfilled") {
    for (const c of unwrapList(cyclesOutcome.value)) {
      const id = parsePositiveInt(c.id);
      const name = asString(c.name);
      if (id && name) cycleNameMap.set(String(id), name);
    }
  }

  const menteeOptions: ProgressFilterOption[] = [];
  if (menteesOutcome.status === "fulfilled" && menteesOutcome.value) {
    if (Array.isArray(menteesOutcome.value)) {
      for (const m of menteesOutcome.value) {
        const id = parsePositiveInt(m.id);
        if (id && m.name) {
          menteeOptions.push({ id, name: m.name });
        }
      }
    } else {
      for (const m of unwrapList(menteesOutcome.value)) {
        const id = parsePositiveInt(m.id);
        const name = asString(m.full_name ?? m.name ?? m.email);
        if (id && name) {
          menteeOptions.push({ id, name });
        }
      }
    }
  }

  const targetMenteeId =
    isAdminScope || isMentor
      ? options?.menteeId ?? menteeOptions[0]?.id ?? null
      : selfUserId;
  const targetMenteeName =
    targetMenteeId === selfUserId
      ? selfName
      : menteeOptions.find((m) => m.id === targetMenteeId)?.name ?? null;

  const errors: string[] = [];
  const isFacilityAdmin = normalizedRole === "facilityadmin";
  let modules: MenteeModuleProgressDetail[] = [];
  const courseProgress: MenteeCourseProgressSummary[] = [];
  let competencies: CompetencyBreakdownItem[] = [];
  const trendPoints: MenteeTrendPoint[] = [];

  if (!isAdminScope && !isMentor) {
    try {
      const [myModulesRes, liveCompetencies] = await Promise.all([
        apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULES),
        selfUserId
          ? getMenteeCompetencies(selfUserId, areaNameMap).catch(() => [])
          : Promise.resolve([] as CompetencyBreakdownItem[]),
      ]);
      const rawModuleRecords = unwrapList(myModulesRes);

      const seenIds = new Set<number>();
      const moduleRequests: Array<{
        moduleId: number;
        cycleId: number | null;
        title?: string;
        areaId?: number | null;
      }> = [];

      for (const entry of rawModuleRecords) {
        const nestedMod = asRecord(entry.module);
        const modId = parsePositiveInt(
          entry.moduleId ?? entry.module_id ?? nestedMod.id ?? entry.id
        );
        if (!modId || seenIds.has(modId)) continue;
        seenIds.add(modId);
        moduleRequests.push({
          moduleId: modId,
          cycleId: parsePositiveInt(entry.cycleId ?? entry.cycle_id),
          title: asString(nestedMod.title ?? entry.title) ?? undefined,
          areaId: parsePositiveInt(
            nestedMod.thematicAreaId ??
              nestedMod.thematic_area_id ??
              entry.thematicAreaId ??
              entry.thematic_area_id
          ),
        });
      }

      const resolvedModules = await Promise.all(
        moduleRequests.map((req) =>
          getMyModuleProgress(req.moduleId, {
            cycleId: req.cycleId,
            fallbackTitle: req.title,
            fallbackAreaId: req.areaId,
            areaNameMap,
            cycleNameMap,
          })
        )
      );

      modules = resolvedModules.filter(
        (m): m is MenteeModuleProgressDetail => m !== null
      );

      // Group modules by Thematic Area and enrich with live course exam/practical stage flow
      const areaGroups = new Map<
        number,
        { areaId: number; areaName: string; cycleId: number | null; modules: MenteeModuleProgressDetail[] }
      >();
      for (const mod of modules) {
        const key = mod.thematicAreaId;
        const existing = areaGroups.get(key);
        if (existing) {
          existing.modules.push(mod);
          if (!existing.cycleId && mod.cycleId) existing.cycleId = mod.cycleId;
        } else {
          areaGroups.set(key, {
            areaId: key,
            areaName: mod.thematicAreaName,
            cycleId: mod.cycleId,
            modules: [mod],
          });
        }
      }

      const flowResults = await Promise.allSettled(
        Array.from(areaGroups.values()).map(async (group) => {
          const flow = await getMenteeCourseFlowContext(
            group.areaId,
            group.modules.map((m) => m.moduleId)
          );
          return [group.areaId, flow] as const;
        })
      );
      const flowByAreaId = new Map<number, Awaited<ReturnType<typeof getMenteeCourseFlowContext>>>();
      for (const outcome of flowResults) {
        if (outcome.status === "fulfilled") {
          flowByAreaId.set(outcome.value[0], outcome.value[1]);
        }
      }

      for (const group of areaGroups.values()) {
        const flow = flowByAreaId.get(group.areaId);
        const modulesCompleted = group.modules.filter((m) => m.completed).length;
        const totalModules = group.modules.length;
        const resourcesCompleted = group.modules.reduce(
          (acc, m) => acc + m.completedResources,
          0
        );
        const totalResources = group.modules.reduce(
          (acc, m) => acc + m.totalResources,
          0
        );
        const completionPercentage =
          totalModules > 0 && modulesCompleted === totalModules
            ? 100
            : totalResources > 0
              ? Math.round((resourcesCompleted / totalResources) * 100)
              : totalModules > 0
                ? Math.round(
                    group.modules.reduce((acc, m) => acc + m.completionPercentage, 0) /
                      totalModules
                  )
                : 0;

        courseProgress.push({
          thematicAreaId: group.areaId,
          thematicAreaName: group.areaName,
          cycleId: flow?.cycleId ?? group.cycleId,
          stage: (flow?.stage ?? 1) as 1 | 2 | 3 | 4,
          preTestScore: flow?.pretestScore ?? null,
          postTestScore: flow?.postTestScore ?? null,
          practicalScore: flow?.practicalScore ?? null,
          modulesCompleted,
          totalModules,
          resourcesCompleted,
          totalResources,
          completionPercentage,
          modules: group.modules,
        });

        const latestTimestamp =
          group.modules
            .map((m) => m.completedAt || m.lastAccessedAt || m.startedAt)
            .filter((t): t is string => Boolean(t))
            .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] ??
          new Date().toISOString();

        const masteryScore =
          flow?.practicalScore ??
          flow?.postTestScore ??
          flow?.pretestScore ??
          completionPercentage;

        competencies.push({
          thematic_area_id: group.areaId > 0 ? group.areaId : null,
          thematicAreaName: group.areaName,
          score: masteryScore,
          competency_level: competencyLevelForPct(masteryScore),
          recorded_at: latestTimestamp,
        });

        if (flow?.pretestScore !== null && flow?.pretestScore !== undefined) {
          const ts =
            flow.pretestCompletedAt &&
            flow.pretestCompletedAt !== "submitted" &&
            !Number.isNaN(new Date(flow.pretestCompletedAt).getTime())
              ? flow.pretestCompletedAt
              : latestTimestamp;
          trendPoints.push({
            thematic_area_id: group.areaId > 0 ? group.areaId : null,
            thematicAreaName: `${group.areaName} (Pre-Exam)`,
            date: ts,
            score: flow.pretestScore,
            competency_level: competencyLevelForPct(flow.pretestScore),
          });
        }

        for (const mod of group.modules) {
          const modTs = mod.completedAt || mod.lastAccessedAt || mod.startedAt;
          if (!modTs && mod.completionPercentage === 0) continue;
          trendPoints.push({
            thematic_area_id: group.areaId > 0 ? group.areaId : null,
            thematicAreaName: mod.title,
            date: modTs || new Date().toISOString(),
            score: mod.completionPercentage,
            competency_level: competencyLevelForPct(mod.completionPercentage),
          });
        }

        if (flow?.postTestScore !== null && flow?.postTestScore !== undefined) {
          const ts =
            flow.postTestCompletedAt &&
            flow.postTestCompletedAt !== "submitted" &&
            !Number.isNaN(new Date(flow.postTestCompletedAt).getTime())
              ? flow.postTestCompletedAt
              : latestTimestamp;
          trendPoints.push({
            thematic_area_id: group.areaId > 0 ? group.areaId : null,
            thematicAreaName: `${group.areaName} (Post-Exam)`,
            date: ts,
            score: flow.postTestScore,
            competency_level: competencyLevelForPct(flow.postTestScore),
          });
        }

        if (flow?.practicalScore !== null && flow?.practicalScore !== undefined) {
          trendPoints.push({
            thematic_area_id: group.areaId > 0 ? group.areaId : null,
            thematicAreaName: `${group.areaName} (Practical)`,
            date: latestTimestamp,
            score: flow.practicalScore,
            competency_level: competencyLevelForPct(flow.practicalScore),
          });
        }
      }

      if (liveCompetencies.length > 0) {
        competencies = liveCompetencies;
      }
    } catch (err) {
      errors.push(
        err instanceof Error ? err.message : "Unable to load your module completion progress."
      );
    }
  } else if (targetMenteeId) {
    // Mentor / Admin view of a mentee using GET /api/v1/learning/mentees/{menteeId}/modules + assessments
    // (+ GET /api/v1/progress/mentees/{menteeId}/competencies when Facility Admin)
    try {
      const [assignedMods, menteeAssessments, facilityCompetencies] = await Promise.all([
        getMenteeAssignedModules(targetMenteeId).catch(() => []),
        getAssessmentsForMentee(String(targetMenteeId)).catch(() => []),
        isFacilityAdmin
          ? getMenteeCompetencies(targetMenteeId, areaNameMap).catch(() => [])
          : Promise.resolve([] as CompetencyBreakdownItem[]),
      ]);

      modules = assignedMods.map((rec) => {
        const areaId = rec.thematicAreaId ?? 0;
        const areaName = resolveThematicAreaTitle(
          areaId > 0 ? areaId : undefined,
          undefined,
          areaNameMap
        );
        const completed =
          rec.status === "completed" ||
          Boolean(rec.completedAt) ||
          rec.completionPercentage >= 100;
        return {
          moduleId: rec.moduleId,
          cycleId: rec.cycleId,
          cycleName: rec.cycleId ? cycleNameMap.get(String(rec.cycleId)) ?? null : null,
          thematicAreaId: areaId,
          thematicAreaName: areaName,
          title: `Module #${rec.moduleId}`,
          status: completed ? "completed" : rec.status,
          completed,
          completionPercentage: completed ? 100 : Math.round(rec.completionPercentage),
          completedResources: 0,
          totalResources: 0,
          incompleteResources: 0,
          startedAt: rec.assignedAt,
          completedAt: rec.completedAt,
          lastAccessedAt: rec.lastAccessedAt,
          resources: [],
        };
      });

      const byArea = new Map<number, MenteeModuleProgressDetail[]>();
      for (const m of modules) {
        const list = byArea.get(m.thematicAreaId) ?? [];
        list.push(m);
        byArea.set(m.thematicAreaId, list);
      }

      for (const [areaId, mods] of byArea.entries()) {
        const areaName = mods[0]?.thematicAreaName ?? resolveThematicAreaTitle(areaId, undefined, areaNameMap);
        const areaAssessment = menteeAssessments.find(
          (a) => !a.thematicAreaId || Number(a.thematicAreaId) === areaId
        );
        const modulesCompleted = mods.filter((m) => m.completed).length;
        const avgPct =
          mods.length > 0
            ? Math.round(mods.reduce((acc, m) => acc + m.completionPercentage, 0) / mods.length)
            : 0;

        courseProgress.push({
          thematicAreaId: areaId,
          thematicAreaName: areaName,
          cycleId: mods[0]?.cycleId ?? null,
          stage:
            areaAssessment?.postTestScore !== null && areaAssessment?.postTestScore !== undefined
              ? 4
              : modulesCompleted === mods.length && mods.length > 0
                ? 3
                : 2,
          preTestScore: areaAssessment?.preTestScore ?? null,
          postTestScore: areaAssessment?.postTestScore ?? null,
          practicalScore:
            areaAssessment?.practicalPercentage ??
            (areaAssessment?.practicalScore !== null &&
            areaAssessment?.practicalScore !== undefined &&
            areaAssessment.practicalScore <= 5
              ? areaAssessment.practicalScore * 20
              : areaAssessment?.practicalScore ?? null),
          modulesCompleted,
          totalModules: mods.length,
          resourcesCompleted: 0,
          totalResources: 0,
          completionPercentage: avgPct,
          modules: mods,
        });

        competencies.push({
          thematic_area_id: areaId > 0 ? areaId : null,
          thematicAreaName: areaName,
          score: areaAssessment?.practicalScore ?? areaAssessment?.postTestScore ?? avgPct,
          competency_level: competencyLevelForPct(avgPct),
          recorded_at: new Date().toISOString(),
        });
      }

      if (facilityCompetencies.length > 0) {
        competencies = facilityCompetencies;
      }
    } catch (err) {
      errors.push(
        err instanceof Error ? err.message : "Unable to load mentee progress."
      );
    }
  }

  const thematicAreaMap = new Map<number, string>();
  for (const cp of courseProgress) {
    if (cp.thematicAreaId > 0) {
      thematicAreaMap.set(cp.thematicAreaId, cp.thematicAreaName);
    }
  }
  const thematicAreaOptions: ProgressFilterOption[] = Array.from(
    thematicAreaMap.entries()
  ).map(([id, name]) => ({ id, name }));

  return {
    role: userRole,
    isAdminScope,
    menteeId: targetMenteeId,
    menteeName: targetMenteeName,
    courseProgress,
    modules,
    competencies,
    trendPoints,
    menteeOptions,
    thematicAreaOptions,
    error: errors.length > 0 ? errors[0] : null,
  };
}
