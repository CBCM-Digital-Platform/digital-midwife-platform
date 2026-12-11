import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { parsePositiveInt, getThematicAreaNameMap } from "@/services/learning.service";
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

function findResume(chapters: Chapter[]): ResumeTarget | null {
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
  ] = await Promise.allSettled([
    getAssignedMentors(),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULES),
    getThematicAreaNameMap(),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_RESOURCES),
    getMenteeAssessments(),
    getUpcomingSessions(),
    apiClient.get<unknown>(ENDPOINTS.ACTIVITY_LOGS.BASE, { params: { limit: 12 } }),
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
      const progRes = await apiClient.get<unknown>(
        ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(moduleId),
        { params: cycleId ? { cycleId } : undefined }
      );
      return { moduleId, data: asRecord(unwrapData(progRes)) };
    })
  );

  const progressByModuleId = new Map<number, RawRecord>();
  for (const outcome of progressOutcomes) {
    if (outcome.status === "fulfilled" && outcome.value) {
      progressByModuleId.set(outcome.value.moduleId, outcome.value.data);
    }
  }

  interface ChapterAccumulator {
    areaKey: string;
    areaTitle: string;
    modules: CurriculumModule[];
  }
  const chaptersByArea = new Map<string, ChapterAccumulator>();
  const activityFeed: MenteeActivityItem[] = [];

  rawModuleRecords.forEach((entry, idx) => {
    const nestedMod = asRecord(entry.module);
    const moduleId = parsePositiveInt(
      entry.moduleId ?? entry.module_id ?? nestedMod.id ?? entry.id
    );
    if (!moduleId) return;

    const prog = progressByModuleId.get(moduleId) ?? {};
    const progMod = asRecord(prog.module);
    const modSource =
      Object.keys(nestedMod).length > 0
        ? nestedMod
        : Object.keys(progMod).length > 0
          ? progMod
          : entry;

    const moduleTitle =
      asString(modSource.title || entry.title) || `Module #${moduleId}`;
    const areaId = parsePositiveInt(
      modSource.thematicAreaId ??
        modSource.thematic_area_id ??
        entry.thematicAreaId ??
        entry.thematic_area_id
    );
    const areaObj = asRecord(modSource.thematicArea ?? modSource.thematic_area);
    const areaTitle =
      (areaId ? areaMap.get(String(areaId)) : undefined) ||
      asString(areaObj.name) ||
      (areaId ? `Thematic Area #${areaId}` : "Clinical Curriculum");
    const areaKey = areaId ? `area-${areaId}` : `area-${areaTitle}`;

    const rawResources = asArray(prog.resources);
    const totalReq =
      asNumber(prog.totalRequiredResources) ?? rawResources.length;
    const completedReq =
      asNumber(prog.completedRequiredResources) ??
      rawResources.filter((r) => Boolean(r.completed)).length;
    const completionPct =
      asNumber(prog.completionPercentage ?? entry.completionPercentage) ??
      (totalReq > 0 ? Math.round((completedReq / totalReq) * 100) : 0);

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
    const orderNum = asNumber(modSource.orderNumber ?? modSource.order_number);

    const modItem: CurriculumModule = {
      id: String(moduleId),
      number: orderNum && orderNum > 0 ? orderNum : idx + 1,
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
    } else {
      chaptersByArea.set(areaKey, {
        areaKey,
        areaTitle,
        modules: [modItem],
      });
    }
  });

  const chaptersList = Array.from(chaptersByArea.values());
  let assignedActiveChapter = false;
  const chapters: Chapter[] = chaptersList.map((group, idx) => {
    const sortedModules = [...group.modules].sort((a, b) => a.number - b.number);
    const allPassed =
      sortedModules.length > 0 &&
      sortedModules.every((m) => m.status === "PASSED");
    const hasInProgress = sortedModules.some((m) => m.status === "IN_PROGRESS");

    let chapterStatus: Chapter["status"] = "NEXT";
    if (allPassed) {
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
          : "/mentee/resources",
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
        href: "/assessments",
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

  // Include live /api/v1/activity-logs items if returned
  if (activityLogsOutcome.status === "fulfilled") {
    const rawLogs = unwrapArray(activityLogsOutcome.value);
    for (const log of rawLogs) {
      const action = asString(log.action);
      const entityType = asString(log.entity_type ?? log.entityType);
      const createdAt = asString(log.created_at ?? log.createdAt);
      if (!action || !createdAt) continue;
      const formatted = formatActivityAction(action, entityType);
      activityFeed.push({
        id: `log-${asString(log.id) || createdAt}`,
        title: formatted.title,
        subtitle: entityType ? entityType.replace(/_/g, " ") : "Activity log",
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
    resume: findResume(chapters),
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
  };
}
