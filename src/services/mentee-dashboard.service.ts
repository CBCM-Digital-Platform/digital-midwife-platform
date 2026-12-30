import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { parsePositiveInt, getThematicAreaNameMap } from "@/services/learning.service";
import {
  getMenteeCourseFlowContext,
  type MenteeCourseFlowContext,
} from "@/services/mentee-module-flow.service";
import {
  getAssignedMentors,
  getMenteeAssessments,
  getUpcomingSessions,
} from "@/services/mentee.service";
import type {
  AssignedMentor,
  Chapter,
  CurriculumModule,
  CurriculumSummary,
  Handbook,
  Lesson,
  MenteeActivityItem,
  MenteeDashboardData,
  MenteeScheduleItem,
  ModuleStatus,
  ResumeTarget,
} from "@/types/mentee-dashboard";

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RawRecord)
    : {};
}

function asArray(value: unknown): RawRecord[] {
  return Array.isArray(value) ? value.map((item) => asRecord(item)) : [];
}

function asString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function unwrapArray(payload: unknown, keys: string[] = []): RawRecord[] {
  let current: unknown = payload;
  for (let i = 0; i < 4; i++) {
    if (Array.isArray(current)) return asArray(current);
    const rec = asRecord(current);
    for (const k of ["items", "modules", "resources", "logs", "results", ...keys]) {
      if (Array.isArray(rec[k])) return asArray(rec[k]);
    }
    if (rec.data !== undefined && rec.data !== current) {
      current = rec.data;
      continue;
    }
    break;
  }
  return [];
}

function unwrapData(payload: unknown): unknown {
  const rec = asRecord(payload);
  return rec.data !== undefined ? rec.data : payload;
}

function formatActivityAction(action: string, entityType: string): {
  title: string;
  kind: MenteeActivityItem["kind"];
} {
  const act = action.toLowerCase();
  const ent = entityType.toLowerCase();

  if (act.includes("exam") || ent.includes("exam")) {
    return {
      title: act.includes("submit")
        ? "Examination submitted"
        : action.replace(/[._]/g, " "),
      kind: "assessment",
    };
  }
  if (act.includes("assessment") || ent.includes("assessment")) {
    return {
      title: act.includes("final")
        ? "Assessment finalized"
        : act.includes("eval")
          ? "Practical evaluation recorded"
          : action.replace(/[._]/g, " "),
      kind: "assessment",
    };
  }
  if (act.includes("resource") || ent.includes("resource")) {
    return {
      title: act.includes("complete")
        ? "Completed learning resource"
        : action.replace(/[._]/g, " "),
      kind: "resource",
    };
  }
  if (act.includes("module") || ent.includes("module")) {
    return {
      title: act.includes("complete")
        ? "Module completed"
        : act.includes("access") || act.includes("grant")
          ? "Module access granted"
          : action.replace(/[._]/g, " "),
      kind: "module",
    };
  }
  if (act.includes("session") || ent.includes("session")) {
    return {
      title: act.includes("join")
        ? "Joined mentoring session"
        : act.includes("complete")
          ? "Completed mentoring session"
          : action.replace(/[._]/g, " "),
      kind: "session",
    };
  }
  return {
    title: action ? action.replace(/[._]/g, " ") : "Activity recorded",
    kind: "system",
  };
}

function summarize(chapters: Chapter[]): CurriculumSummary {
  const modules = chapters.flatMap((c) => c.modules);
  const lessonsDone = modules.reduce((n, m) => n + m.lessonsDone, 0);
  const lessonsTotal = modules.reduce((n, m) => n + m.lessonsTotal, 0);

  return {
    lessonsDone,
    lessonsTotal,
    progressPct:
      lessonsTotal > 0 ? Math.round((lessonsDone / lessonsTotal) * 100) : 0,
    chaptersDone: chapters.filter((c) => c.status === "COMPLETED").length,
    chaptersActive: chapters.filter((c) => c.status === "ACTIVE").length,
    chaptersTotal: chapters.length,
    modulesPassed: modules.filter((m) => m.status === "PASSED").length,
    modulesTotal: modules.length,
  };
}

function findResume(
  chapters: Chapter[],
  flowByAreaId: Map<string, MenteeCourseFlowContext>
): ResumeTarget | null {
  const activeChapter =
    chapters.find((c) => c.status === "ACTIVE") ??
    chapters.find((c) => c.status !== "COMPLETED") ??
    chapters[0];
  if (!activeChapter) return null;

  const mod =
    activeChapter.modules.find((m) => m.status === "IN_PROGRESS") ??
    activeChapter.modules.find((m) => m.status === "AVAILABLE") ??
    activeChapter.modules[0];
  if (!mod) return null;

  const flow = flowByAreaId.get(activeChapter.id);
  const lessons = mod.lessons ?? [];
  const currentIdx = lessons.findIndex((l) => l.status === "CURRENT");
  const firstPendingIdx =
    currentIdx >= 0
      ? currentIdx
      : lessons.findIndex((l) => l.status === "PENDING");
  const lessonIdx = firstPendingIdx >= 0 ? firstPendingIdx : 0;
  const targetLesson = lessons[lessonIdx];

  const modulePct =
    mod.lessonsTotal > 0
      ? Math.round((mod.lessonsDone / mod.lessonsTotal) * 100)
      : mod.status === "PASSED"
        ? 100
        : 0;

  if (flow) {
    const hasPretestDone =
      flow.pretestScore !== null || flow.pretestCompletedAt !== null;
    const hasPostTestDone =
      flow.postTestScore !== null || flow.postTestCompletedAt !== null;
    const areaHref = flow.thematicAreaId
      ? `/learning/modules?areaId=${flow.thematicAreaId}`
      : "/learning/modules";

    if (!hasPretestDone && flow.stage === 1) {
      return {
        chapterNumber: activeChapter.number,
        chapterTitle: activeChapter.title,
        chaptersTotal: chapters.length,
        moduleId: mod.id,
        moduleNumber: mod.number,
        moduleTitle: mod.title,
        href: areaHref,
        lessonNumber: 0,
        lessonTitle: flow.pretestExam?.title
          ? `${flow.pretestExam.title} (Baseline Pre-Exam)`
          : `Baseline Pre-Exam — ${activeChapter.title}`,
        lessonsDone: 0,
        lessonsTotal: mod.lessonsTotal,
        progressPct: 0,
        minutesLeft: 0,
        verificationPending: false,
        currentStage: "PRE_EXAM",
        stepLabel: "Stage 1 of 4 · Baseline Pre-Exam Pending",
        headline: `You have not taken the Pre-Exam yet for "${activeChapter.title}". Complete the Baseline Pre-Exam to unlock ${mod.title} resources.`,
        ctaLabel: flow.pretestExam ? "Take Pre-Exam" : "Open Course",
      };
    }

    if (flow.allModulesCompleted && !hasPostTestDone) {
      return {
        chapterNumber: activeChapter.number,
        chapterTitle: activeChapter.title,
        chaptersTotal: chapters.length,
        moduleId: mod.id,
        moduleNumber: mod.number,
        moduleTitle: mod.title,
        href: areaHref,
        lessonNumber: mod.lessonsTotal,
        lessonTitle: flow.postTestUnlocked
          ? `${flow.postTestExam?.title || "Final Post-Exam"} (Post-Exam)`
          : "Awaiting Mentor Post-Exam Unlock",
        lessonsDone: mod.lessonsDone,
        lessonsTotal: mod.lessonsTotal,
        progressPct: 100,
        minutesLeft: 0,
        verificationPending: !flow.postTestUnlocked,
        currentStage: "POST_EXAM",
        stepLabel: flow.postTestUnlocked
          ? "Stage 3 of 4 · Final Post-Exam Ready"
          : "Stage 3 of 4 · Modules Completed",
        headline: flow.postTestUnlocked
          ? `All modules completed in "${activeChapter.title}". Take the Final Post-Exam to proceed to Practical Assessment.`
          : `You completed all module resources in "${activeChapter.title}". Your mentor will unlock the Final Post-Exam next.`,
        ctaLabel: flow.postTestUnlocked ? "Take Post-Exam" : "View Course",
      };
    }

    if (hasPostTestDone) {
      const donePractical = flow.practicalScore !== null;
      return {
        chapterNumber: activeChapter.number,
        chapterTitle: activeChapter.title,
        chaptersTotal: chapters.length,
        moduleId: mod.id,
        moduleNumber: mod.number,
        moduleTitle: mod.title,
        href: areaHref,
        lessonNumber: mod.lessonsTotal,
        lessonTitle: donePractical
          ? `Completed (${activeChapter.title})`
          : "Practical Assessment Observation",
        lessonsDone: mod.lessonsDone,
        lessonsTotal: mod.lessonsTotal,
        progressPct: 100,
        minutesLeft: 0,
        verificationPending: !donePractical,
        currentStage: donePractical ? "COMPLETED" : "PRACTICAL",
        stepLabel: donePractical
          ? "Course Completed"
          : "Stage 4 of 4 · Practical Assessment",
        headline: donePractical
          ? `You have completed "${activeChapter.title}" including theoretical exams and practical evaluation.`
          : `Pre-Exam and Post-Exam completed for "${activeChapter.title}". Pending mentor practical checklist assessment.`,
        ctaLabel: "View Pathway",
      };
    }
  }

  return {
    chapterNumber: activeChapter.number,
    chapterTitle: activeChapter.title,
    chaptersTotal: chapters.length,
    moduleId: mod.id,
    moduleNumber: mod.number,
    moduleTitle: mod.title,
    href: mod.href || `/learning/modules/${mod.id}`,
    lessonNumber: lessonIdx + 1,
    lessonTitle:
      targetLesson?.title ||
      (mod.lessonsTotal === 0 ? "Pre-Exam & Course Materials" : mod.title),
    lessonsDone: mod.lessonsDone,
    lessonsTotal: mod.lessonsTotal,
    progressPct: modulePct,
    minutesLeft: targetLesson?.minutesLeft ?? mod.estimatedDurationMinutes ?? 0,
    verificationPending: lessons.some((l) => l.status === "PENDING"),
    currentStage: "RESOURCE",
    stepLabel: `Currently Taking in ${mod.title}`,
    headline: targetLesson?.title
      ? `Currently studying "${targetLesson.title}" in ${mod.title}. Continue below to complete your resources.`
      : `Currently taking "${mod.title}". Continue below to complete your resources and assessments.`,
    ctaLabel: "Continue Resource",
  };
}

export async function getMenteeDashboard(): Promise<MenteeDashboardData> {
  let mentors: AssignedMentor[] = [];
  let mentorLoadError: string | undefined;

  const [
    mentorsOutcome,
    myModulesOutcome,
    areaMapOutcome,
    myResourcesOutcome,
    assessmentsOutcome,
    sessionsOutcome,
    activityLogsOutcome,
    meOutcome,
  ] = await Promise.allSettled([
    getAssignedMentors(),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULES),
    getThematicAreaNameMap(),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_RESOURCES),
    getMenteeAssessments(),
    getUpcomingSessions(),
    apiClient.get<unknown>(ENDPOINTS.ACTIVITY_LOGS.BASE, { params: { limit: 12 } }),
    apiClient.get<unknown>("/api/v1/users/me"),
  ]);

  if (mentorsOutcome.status === "fulfilled") {
    mentors = mentorsOutcome.value;
  } else {
    console.error("Could not load the mentee's assigned mentors:", mentorsOutcome.reason);
    mentorLoadError = "Unable to load your mentor assignments right now.";
  }

  const areaMap =
    areaMapOutcome.status === "fulfilled"
      ? areaMapOutcome.value
      : new Map<string, string>();

  const isGenericAreaTitle = (name?: string | null) =>
    !name ||
    name === "General Midwifery" ||
    name === "Assigned Course" ||
    name.startsWith("Thematic Area #");

  const assignedAreasByCycle = new Map<number, { id: number; name: string }>();
  const uniqueAssignedAreas = new Map<number, { id: number; name: string }>();
  if (meOutcome.status === "fulfilled") {
    try {
      const meUnwrapped = asRecord(unwrapData(meOutcome.value));
      const meRec = asRecord(meUnwrapped.user ?? meUnwrapped.profile ?? meUnwrapped);
      const menteeId = parsePositiveInt(
        meRec.id ?? meRec.userId ?? meRec.user_id ?? meRec.menteeId ?? meRec.mentee_id
      );
      if (menteeId) {
        const assignRes = await apiClient
          .get<unknown>(ENDPOINTS.ASSIGNMENTS.MENTEE_ASSIGNMENTS(menteeId))
          .catch(() => null);
        if (assignRes) {
          const rows = unwrapArray(assignRes, ["assignments"]);
          const isActiveStatus = (r: RawRecord) => {
            const s = asString(r.status).toLowerCase();
            return s === "active" || s === "assigned" || s === "in_progress" || s === "approved" || s === "";
          };
          const orderedRows = [
            ...rows.filter(isActiveStatus),
            ...rows.filter((r) => !isActiveStatus(r)),
          ];
          const cyclesMissingAreas = new Set<number>();
          for (const row of orderedRows) {
            const cycleObj = asRecord(row.cycle ?? row.mentorshipCycle ?? row.mentorship_cycle);
            const cId = parsePositiveInt(
              row.cycleId ?? row.cycle_id ?? row.mentorship_cycle_id ?? cycleObj.id
            );
            const singleArea = asRecord(
              row.thematicArea ?? row.thematic_area ?? cycleObj.thematicArea ?? cycleObj.thematic_area
            );
            const candidates: Array<{ id: number; name: string }> = [];
            const sId = parsePositiveInt(
              row.thematicAreaId ??
                row.thematic_area_id ??
                cycleObj.thematicAreaId ??
                cycleObj.thematic_area_id ??
                singleArea.id
            );
            if (sId) {
              const sName =
                asString(singleArea.name || singleArea.title) ||
                areaMap.get(String(sId)) ||
                `Thematic Area #${sId}`;
              candidates.push({ id: sId, name: sName });
            }
            for (const item of asArray(
              row.thematicAreas ?? row.thematic_areas ?? cycleObj.thematicAreas ?? cycleObj.thematic_areas
            )) {
              const id = parsePositiveInt(item.id ?? item.thematicAreaId ?? item.thematic_area_id);
              if (id) {
                const name =
                  asString(item.name || item.title) ||
                  areaMap.get(String(id)) ||
                  `Thematic Area #${id}`;
                candidates.push({ id, name });
              }
            }
            if (cId && candidates.length === 0) {
              cyclesMissingAreas.add(cId);
            }
            for (const cand of candidates) {
              if (!isGenericAreaTitle(cand.name)) {
                areaMap.set(String(cand.id), cand.name);
              }
              if (!uniqueAssignedAreas.has(cand.id)) {
                uniqueAssignedAreas.set(cand.id, cand);
              }
              if (cId && !assignedAreasByCycle.has(cId)) {
                assignedAreasByCycle.set(cId, cand);
              }
            }
          }

          if (cyclesMissingAreas.size > 0) {
            await Promise.allSettled(
              Array.from(cyclesMissingAreas).map(async (cId) => {
                const cycleAreasRes = await apiClient
                  .get<unknown>(ENDPOINTS.CYCLES.THEMATIC_AREAS(cId))
                  .catch(() => null);
                for (const item of unwrapArray(cycleAreasRes, ["thematic_areas", "thematicAreas"])) {
                  const areaObj = asRecord(item.thematicArea ?? item.thematic_area ?? item);
                  const id = parsePositiveInt(
                    areaObj.id ?? item.thematicAreaId ?? item.thematic_area_id
                  );
                  if (id) {
                    const name =
                      asString(areaObj.name || areaObj.title) ||
                      areaMap.get(String(id)) ||
                      `Thematic Area #${id}`;
                    const cand = { id, name };
                    if (!isGenericAreaTitle(name)) areaMap.set(String(id), name);
                    if (!uniqueAssignedAreas.has(id)) uniqueAssignedAreas.set(id, cand);
                    if (!assignedAreasByCycle.has(cId)) assignedAreasByCycle.set(cId, cand);
                  }
                }
              })
            );
          }
        }
      }
    } catch {
      // Optional assignment enrichment failed
    }
  }

  const rawModuleRecords =
    myModulesOutcome.status === "fulfilled"
      ? unwrapArray(myModulesOutcome.value)
      : [];

  const progressOutcomes = await Promise.allSettled(
    rawModuleRecords.map(async (entry) => {
      const nestedMod = asRecord(entry.module);
      const moduleId = parsePositiveInt(
        entry.moduleId ?? entry.module_id ?? nestedMod.id ?? entry.id
      );
      if (!moduleId) return null;
      const cycleId = parsePositiveInt(entry.cycleId ?? entry.cycle_id);
      const hasAreaAlready = Boolean(
        parsePositiveInt(
          nestedMod.thematicAreaId ??
            nestedMod.thematic_area_id ??
            entry.thematicAreaId ??
            entry.thematic_area_id
        )
      );
      const [progRes, detailRes, pubDetailRes, modResourcesRes] = await Promise.allSettled([
        apiClient.get<unknown>(
          ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(moduleId),
          { params: cycleId ? { cycleId } : undefined }
        ),
        hasAreaAlready
          ? Promise.resolve(null)
          : apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_DETAIL(moduleId)),
        hasAreaAlready
          ? Promise.resolve(null)
          : apiClient.get<unknown>(ENDPOINTS.LEARNING.DETAIL(moduleId)),
        hasAreaAlready
          ? Promise.resolve(null)
          : apiClient.get<unknown>(ENDPOINTS.LEARNING.RESOURCES_BY_MODULE(moduleId)),
      ]);
      const progData =
        progRes.status === "fulfilled" && progRes.value
          ? asRecord(unwrapData(progRes.value))
          : {};
      const myDetailData =
        detailRes.status === "fulfilled" && detailRes.value
          ? asRecord(unwrapData(detailRes.value))
          : {};
      const pubDetailData =
        pubDetailRes.status === "fulfilled" && pubDetailRes.value
          ? asRecord(unwrapData(pubDetailRes.value))
          : {};
      const combinedDetail = {
        ...asRecord(pubDetailData.module ?? pubDetailData),
        ...asRecord(myDetailData.module ?? myDetailData),
      };
      if (modResourcesRes.status === "fulfilled" && modResourcesRes.value) {
        const modResItems = unwrapArray(modResourcesRes.value);
        for (const mr of modResItems) {
          const inner = asRecord(mr.resource && typeof mr.resource === "object" ? mr.resource : mr);
          const tObj = asRecord(inner.thematicArea ?? inner.thematic_area ?? mr.thematicArea);
          const rAreaId = parsePositiveInt(
            inner.thematic_area_id ?? inner.thematicAreaId ?? tObj.id ?? mr.thematic_area_id ?? mr.thematicAreaId
          );
          if (rAreaId) {
            if (!combinedDetail.thematicAreaId && !combinedDetail.thematic_area_id) {
              combinedDetail.thematicAreaId = rAreaId;
            }
            const rAreaName = asString(tObj.name || tObj.title);
            if (rAreaName && !isGenericAreaTitle(rAreaName) && !areaMap.has(String(rAreaId))) {
              areaMap.set(String(rAreaId), rAreaName);
            }
            break;
          }
        }
      }
      return {
        moduleId,
        cycleId,
        data: progData,
        detail: combinedDetail,
      };
    })
  );

  const resourceAreaByModule = new Map<number, { areaId: number | null; areaName: string }>();
  if (myResourcesOutcome.status === "fulfilled") {
    for (const item of unwrapArray(myResourcesOutcome.value)) {
      const resObj = asRecord(
        item.resource && typeof item.resource === "object" ? item.resource : item
      );
      const mId = parsePositiveInt(
        resObj.moduleId ?? resObj.module_id ?? item.moduleId ?? item.module_id
      );
      const resAreaObj = asRecord(resObj.thematicArea ?? resObj.thematic_area);
      const aId = parsePositiveInt(
        resObj.thematicAreaId ??
          resObj.thematic_area_id ??
          item.thematicAreaId ??
          item.thematic_area_id ??
          resAreaObj.id
      );
      const aName = asString(resAreaObj.name || resObj.thematicAreaName || item.thematicAreaName);
      if (mId && (aId || aName)) {
        resourceAreaByModule.set(mId, { areaId: aId, areaName: aName });
      }
    }
  }

  const progressByModuleId = new Map<
    number,
    { data: RawRecord; detail: RawRecord; cycleId: number | null }
  >();
  for (const outcome of progressOutcomes) {
    if (outcome.status === "fulfilled" && outcome.value) {
      progressByModuleId.set(outcome.value.moduleId, {
        data: outcome.value.data,
        detail: outcome.value.detail,
        cycleId: outcome.value.cycleId,
      });
    }
  }

  interface ChapterAccumulator {
    areaKey: string;
    areaId: number | null;
    cycleId: number | null;
    areaTitle: string;
    modules: CurriculumModule[];
  }
  const chaptersByArea = new Map<string, ChapterAccumulator>();
  const seenModuleIds = new Set<number>();
  const activityFeed: MenteeActivityItem[] = [];

  rawModuleRecords.forEach((entry, idx) => {
    const nestedMod = asRecord(entry.module);
    const moduleId = parsePositiveInt(
      entry.moduleId ?? entry.module_id ?? nestedMod.id ?? entry.id
    );
    if (!moduleId || seenModuleIds.has(moduleId)) return;
    seenModuleIds.add(moduleId);

    const hydrated = progressByModuleId.get(moduleId);
    const prog = hydrated?.data ?? {};
    const detail = hydrated?.detail ?? {};
    const progMod = asRecord(prog.module);
    const modSource =
      Object.keys(detail).length > 0
        ? detail
        : Object.keys(nestedMod).length > 0
          ? nestedMod
          : Object.keys(progMod).length > 0
            ? progMod
            : entry;

    const moduleTitle =
      asString(modSource.title || nestedMod.title || entry.title) || `Module #${moduleId}`;
    const resFallbackArea = resourceAreaByModule.get(moduleId);
    const modAreaObj = asRecord(modSource.thematicArea ?? modSource.thematic_area);
    const nestedAreaObj = asRecord(nestedMod.thematicArea ?? nestedMod.thematic_area);
    const progAreaObj = asRecord(prog.thematicArea ?? prog.thematic_area ?? progMod.thematicArea);
    const modCycleId =
      hydrated?.cycleId ??
      parsePositiveInt(entry.cycleId ?? entry.cycle_id ?? modSource.cycleId ?? modSource.cycle_id);
    const cycleAssignedArea = modCycleId ? assignedAreasByCycle.get(modCycleId) : undefined;
    const onlyAssignedArea =
      uniqueAssignedAreas.size === 1 ? Array.from(uniqueAssignedAreas.values())[0] : undefined;

    const areaId =
      parsePositiveInt(
        modSource.thematicAreaId ??
          modSource.thematic_area_id ??
          modAreaObj.id ??
          nestedMod.thematicAreaId ??
          nestedMod.thematic_area_id ??
          nestedAreaObj.id ??
          progMod.thematicAreaId ??
          progMod.thematic_area_id ??
          prog.thematicAreaId ??
          prog.thematic_area_id ??
          entry.thematicAreaId ??
          entry.thematic_area_id
      ) ??
      resFallbackArea?.areaId ??
      cycleAssignedArea?.id ??
      onlyAssignedArea?.id ??
      null;
    const rawCandidateAreaTitle =
      (areaId ? areaMap.get(String(areaId)) : undefined) ||
      asString(modAreaObj.name || nestedAreaObj.name || progAreaObj.name) ||
      resFallbackArea?.areaName ||
      cycleAssignedArea?.name ||
      onlyAssignedArea?.name;
    const areaTitle =
      (rawCandidateAreaTitle && !isGenericAreaTitle(rawCandidateAreaTitle)
        ? rawCandidateAreaTitle
        : undefined) ||
      (areaId ? `Thematic Area #${areaId}` : "Assigned Course");
    const areaKey = areaId ? `area-${areaId}` : `area-${areaTitle}`;

    const isModuleTrainingMaterial = (r: RawRecord): boolean => {
      const cat = asString(r.category ?? r.resource_type ?? r.type).toUpperCase();
      const stage = asString(r.examination_stage ?? r.examinationStage).toUpperCase();
      const title = asString(r.title ?? r.name).toLowerCase();
      if (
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
        title.includes("osce") ||
        title.includes("pre-test") ||
        title.includes("post-test") ||
        title.includes("pretest") ||
        title.includes("posttest")
      ) {
        return false;
      }
      return true;
    };

    const allProgResources = asArray(prog.resources);
    const rawResources = allProgResources.filter(isModuleTrainingMaterial);
    const hasFilteredList = allProgResources.length > 0;
    const totalReq = hasFilteredList
      ? rawResources.length
      : (asNumber(prog.totalRequiredResources) ?? 0);
    const completedReq = hasFilteredList
      ? rawResources.filter((r) => Boolean(r.completed)).length
      : (asNumber(prog.completedRequiredResources) ?? 0);
    const completionPct = hasFilteredList
      ? (totalReq > 0 ? Math.round((completedReq / totalReq) * 100) : 0)
      : (asNumber(prog.completionPercentage ?? entry.completionPercentage) ?? 0);

    const rawStatus = asString(prog.status || entry.status).toLowerCase();
    let status: ModuleStatus = "AVAILABLE";
    if (
      rawStatus === "completed" ||
      (totalReq > 0 && completedReq >= totalReq) ||
      completionPct >= 100
    ) {
      status = "PASSED";
    } else if (rawStatus === "in_progress" || completedReq > 0) {
      status = "IN_PROGRESS";
    }

    let seenCurrent = false;
    const lessons: Lesson[] = rawResources.map((r, rIdx) => {
      const done = Boolean(r.completed);
      let lStatus: Lesson["status"] = done ? "COMPLETED" : "PENDING";
      if (!done && !seenCurrent && status !== "PASSED") {
        lStatus = "CURRENT";
        seenCurrent = true;
      }

      const completedAt = asString(r.completedAt ?? r.completed_at);
      if (done && completedAt) {
        activityFeed.push({
          id: `res-complete-${moduleId}-${asString(r.id) || rIdx}`,
          title: `Completed resource: ${asString(r.title) || "Material"}`,
          subtitle: moduleTitle,
          timestamp: completedAt,
          kind: "resource",
          href: `/learning/modules/${moduleId}`,
        });
      }

      return {
        id: asString(r.id) || `res-${moduleId}-${rIdx}`,
        title: asString(r.title) || `Material ${rIdx + 1}`,
        status: lStatus,
        progressPct: done ? 100 : undefined,
      };
    });

    const modTimestamp =
      asString(prog.completedAt ?? entry.completedAt) ||
      asString(prog.lastAccessedAt ?? entry.lastAccessedAt) ||
      asString(entry.assignedAt ?? prog.startedAt ?? entry.startedAt);
    if (modTimestamp) {
      activityFeed.push({
        id: `mod-event-${moduleId}`,
        title:
          status === "PASSED"
            ? `Completed module: ${moduleTitle}`
            : status === "IN_PROGRESS"
              ? `Studied module: ${moduleTitle}`
              : `Assigned module: ${moduleTitle}`,
        subtitle: `${areaTitle} • ${completionPct}% complete`,
        timestamp: modTimestamp,
        kind: "module",
        href: `/learning/modules/${moduleId}`,
      });
    }

    const durationMins = asNumber(
      modSource.estimatedDurationMinutes ?? modSource.estimated_duration_minutes
    );
    const orderNum = asNumber(
      modSource.orderIndex ??
        modSource.order_index ??
        modSource.orderNumber ??
        modSource.order_number ??
        modSource.order
    );

    const modItem: CurriculumModule = {
      id: String(moduleId),
      number: orderNum && orderNum > 0 ? orderNum : 0,
      title: moduleTitle,
      href: `/learning/modules/${moduleId}`,
      kind: areaTitle,
      status,
      lessonsDone: completedReq,
      lessonsTotal: totalReq,
      lessons: lessons.length > 0 ? lessons : undefined,
      estimatedDurationMinutes: durationMins ?? undefined,
    };

    const existing = chaptersByArea.get(areaKey);
    if (existing) {
      existing.modules.push(modItem);
      if (!existing.cycleId && modCycleId) existing.cycleId = modCycleId;
    } else {
      chaptersByArea.set(areaKey, {
        areaKey,
        areaId,
        cycleId: modCycleId ?? null,
        areaTitle,
        modules: [modItem],
      });
    }
  });

  const chaptersList = Array.from(chaptersByArea.values());

  // Fetch course-level Pre-Exam / Post-Exam / Practical stage context per Thematic Area
  const courseFlowOutcomes = await Promise.allSettled(
    chaptersList.map(async (group) => {
      if (!group.areaId && group.modules.length === 0) return null;
      const flow = await getMenteeCourseFlowContext(
        group.areaId ?? 0,
        group.modules.map((m) => m.id)
      );
      return [group.areaKey, flow] as const;
    })
  );
  const flowByChapterId = new Map<string, MenteeCourseFlowContext>();
  for (const outcome of courseFlowOutcomes) {
    if (outcome.status === "fulfilled" && outcome.value) {
      flowByChapterId.set(outcome.value[0], outcome.value[1]);
    }
  }

  let assignedActiveChapter = false;
  const chapters: Chapter[] = chaptersList.map((group, idx) => {
    const flow = flowByChapterId.get(group.areaKey);
    const preExamMissing =
      Boolean(flow) &&
      flow!.pretestScore === null &&
      flow!.pretestCompletedAt === null;

    const sortedModules = [...group.modules]
      .sort((a, b) => {
        if (a.number > 0 && b.number > 0 && a.number !== b.number) {
          return a.number - b.number;
        }
        const idA = Number(a.id);
        const idB = Number(b.id);
        if (Number.isFinite(idA) && Number.isFinite(idB) && idA !== idB) {
          return idA - idB;
        }
        return a.title.localeCompare(b.title, undefined, { numeric: true });
      })
      .map((m, mIdx) => {
        const numbered = { ...m, number: mIdx + 1 };
        return preExamMissing && numbered.status !== "PASSED"
          ? {
              ...numbered,
              status: "AVAILABLE" as ModuleStatus,
              lockedNote: "Complete Baseline Pre-Exam first",
            }
          : numbered;
      });
    const allPassed =
      sortedModules.length > 0 &&
      sortedModules.every((m) => m.status === "PASSED");
    const hasInProgress = sortedModules.some((m) => m.status === "IN_PROGRESS");

    let chapterStatus: Chapter["status"] = "NEXT";
    if (allPassed && (!flow || flow.practicalScore !== null)) {
      chapterStatus = "COMPLETED";
    } else if (!assignedActiveChapter && (hasInProgress || idx === 0)) {
      chapterStatus = "ACTIVE";
      assignedActiveChapter = true;
    }

    return {
      id: group.areaKey,
      number: idx + 1,
      title: group.areaTitle,
      status: chapterStatus,
      modules: sortedModules,
    };
  });

  let handbook: Handbook | null = null;
  if (myResourcesOutcome.status === "fulfilled") {
    const myResList = unwrapArray(myResourcesOutcome.value);
    const normalizedRes = myResList
      .map((item) => {
        const res = asRecord(
          item.resource && typeof item.resource === "object"
            ? item.resource
            : item
        );
        const title = asString(res.title || item.title);
        if (!title) return null;
        const category = asString(res.category || item.category);
        const type = asString(res.type || item.type) || "Document";
        const sizeMb = asNumber(res.fileSizeMb ?? res.file_size_mb);
        const modId = parsePositiveInt(
          res.moduleId ?? res.module_id ?? item.moduleId ?? item.module_id
        );
        return { title, category, type, sizeMb, modId };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const preferred =
      normalizedRes.find(
        (r) => r.category.toUpperCase() === "PARTICIPANT_MANUAL"
      ) ?? normalizedRes[0];

    if (preferred) {
      const detailParts = [
        preferred.type,
        preferred.sizeMb ? `${preferred.sizeMb} MB` : "",
        preferred.category ? preferred.category.replace(/_/g, " ") : "",
      ].filter(Boolean);
      handbook = {
        title: preferred.title,
        details: detailParts.join(" • ") || "Assigned Clinical Resource",
        href: preferred.modId
          ? `/learning/modules/${preferred.modId}`
          : "/learning/hub",
        offlineCached: false,
      };
    }
  }

  const assessments =
    assessmentsOutcome.status === "fulfilled" ? assessmentsOutcome.value : [];
  const assessmentsPassed = assessments.filter((a) =>
    ["PASS", "FINALIZED", "REVIEWED"].includes(a.status)
  ).length;

  for (const a of assessments) {
    if (a.createdAt) {
      activityFeed.push({
        id: `assess-${a.id}`,
        title: `Assessment: ${a.title}`,
        subtitle: `Status: ${a.status.replace(/_/g, " ")}${a.scorePct !== null && a.scorePct !== undefined ? ` • ${a.scorePct}%` : ""}`,
        timestamp: a.createdAt,
        kind: "assessment",
        href: "/learning/modules",
      });
    }
  }

  const sessions =
    sessionsOutcome.status === "fulfilled" ? sessionsOutcome.value : [];
  const upcomingSessions: MenteeScheduleItem[] = sessions
    .filter((s) => s.status === "scheduled" || s.status === "in_progress")
    .sort(
      (a, b) =>
        new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
    )
    .map((s) => ({
      id: s.id,
      title: s.title,
      mentorName: s.mentorName,
      mode: s.mode,
      scheduledAt: s.scheduledAt,
      durationMinutes: s.durationMinutes,
      clinicalSetting: s.clinicalSetting,
      status: s.status,
      isActiveNow: s.isActiveNow,
    }));
  const upcomingSessionsCount = upcomingSessions.length;
  const completedSessionsCount = sessions.filter(
    (s) => s.status === "completed"
  ).length;

  // Include live /api/v1/activity-logs items if returned (exclude dev/auth/system audit events)
  const ignoredAuditPattern =
    /\b(login|log_in|logout|log_out|signin|sign_in|signout|sign_out|auth|token|password|refresh|session_refresh|health|cron|ping|system|migrate|seed|debug)\b/i;

  if (activityLogsOutcome.status === "fulfilled") {
    const rawLogs = unwrapArray(activityLogsOutcome.value);
    for (const log of rawLogs) {
      const action = asString(log.action);
      const entityType = asString(log.entity_type ?? log.entityType);
      const createdAt = asString(log.created_at ?? log.createdAt);
      if (!action || !createdAt) continue;
      if (
        ignoredAuditPattern.test(action) ||
        ignoredAuditPattern.test(entityType)
      ) {
        continue;
      }
      const formatted = formatActivityAction(action, entityType);
      if (ignoredAuditPattern.test(formatted.title)) continue;
      activityFeed.push({
        id: `log-${asString(log.id) || createdAt}`,
        title: formatted.title,
        subtitle: entityType ? entityType.replace(/_/g, " ") : "Learning activity",
        timestamp: createdAt,
        kind: formatted.kind,
      });
    }
  }

  const recentActivities = activityFeed
    .filter((item) => !Number.isNaN(new Date(item.timestamp).getTime()))
    .sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )
    .slice(0, 6);

  const summary = summarize(chapters);
  const modulePassRate =
    summary.modulesTotal > 0
      ? Math.round((summary.modulesPassed / summary.modulesTotal) * 100)
      : 0;

  return {
    chapters,
    summary,
    resume: findResume(chapters, flowByChapterId),
    modulePassRate,
    assessmentsPassed,
    assessmentsTotal: assessments.length,
    upcomingSessionsCount,
    completedSessionsCount,
    mentors,
    mentorLoadError,
    handbook,
    recentActivities,
    upcomingSessions,
    courseFlows: Object.fromEntries(flowByChapterId.entries()),
  };
}
