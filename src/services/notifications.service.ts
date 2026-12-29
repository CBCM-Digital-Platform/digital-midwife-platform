import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import {
  getMenteeAssignedModules,
  getMenteeResourceAssignments,
  getModules,
  resolveThematicAreaTitle,
  type MenteeModuleProgressRecord,
} from "@/services/learning.service";
import { getAssessments } from "@/services/mentor-assessments.service";
import { getMyMentees } from "@/services/my-mentees.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
import {
  getMenteePostTestAccessStatus,
  listExams,
} from "@/services/exams.service";
import type { MentorAssessment } from "@/types/mentor-assessment";
import type {
  AppNotification,
  NotificationCategory,
  NotificationType,
} from "@/types/notification";

const STORAGE_KEY_READ_IDS = "cbcm_notifications_read_ids";
const STORAGE_KEY_DELETED_IDS = "cbcm_notifications_deleted_ids";
const STORAGE_KEY_ALL_READ = "cbcm_notifications_all_read";
const MENTOR_ACTIONS_CACHE_TTL_MS = 15_000;

let cachedMentorActions: { timestamp: number; items: MentorModuleCompletionAction[] } | null = null;

export function clearMentorActionsNotificationCache(): void {
  cachedMentorActions = null;
}

export interface MentorModuleCompletionAction {
  id: string;
  kind: "next_module_access" | "post_exam_access" | "practical_assessment_needed";
  menteeId: number;
  menteeName: string;
  thematicAreaId: number;
  thematicAreaName: string;
  completedModuleId: number;
  completedModuleTitle: string;
  nextModuleId?: number;
  nextModuleTitle?: string;
  totalModulesInArea: number;
  completedAt: string;
  title: string;
  message: string;
  actionUrl: string;
}

export function getLocalReadIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(STORAGE_KEY_READ_IDS);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveLocalReadId(id: string) {
  if (typeof window === "undefined") return;
  try {
    const ids = getLocalReadIds();
    ids.add(String(id));
    localStorage.setItem(STORAGE_KEY_READ_IDS, JSON.stringify(Array.from(ids)));
  } catch {
    // Ignore storage errors
  }
}

export function getLocalDeletedIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DELETED_IDS);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveLocalDeletedId(id: string) {
  if (typeof window === "undefined") return;
  try {
    const ids = getLocalDeletedIds();
    ids.add(String(id));
    localStorage.setItem(STORAGE_KEY_DELETED_IDS, JSON.stringify(Array.from(ids)));
  } catch {
    // Ignore storage errors
  }
}

export function isLocalAllRead(role?: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(`${STORAGE_KEY_ALL_READ}_${role || "default"}`) === "true";
  } catch {
    return false;
  }
}

export function setLocalAllRead(role?: string, value: boolean = true) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`${STORAGE_KEY_ALL_READ}_${role || "default"}`, String(value));
  } catch {
    // Ignore
  }
}

export function isMenteeSelfNotification(title?: string, message?: string): boolean {
  const combined = `${title ?? ""} ${message ?? ""}`.toLowerCase();
  const titleLower = String(title ?? "").trim().toLowerCase();
  return (
    titleLower === "batch completed" ||
    /\byou completed\b/.test(combined) ||
    /\byour pre[_\s-]?test\b/.test(combined) ||
    /\byour post[_\s-]?test\b/.test(combined) ||
    /\byour pre-exam\b/.test(combined) ||
    /\byour post-exam\b/.test(combined)
  );
}

export function formatNotificationCopy(
  rawTitle?: string,
  rawMessage?: string,
  fallbackTitle = "Notification"
): { title: string; message: string } {
  let title = String(rawTitle ?? "").trim() || fallbackTitle;
  let message = String(rawMessage ?? "").trim();

  if (/^batch completed$/i.test(title)) {
    title = "Module Completed";
  } else if (/^pre[_\s-]?test completed$/i.test(title)) {
    title = "Pre-Exam Completed";
  } else if (/^post[_\s-]?test completed$/i.test(title)) {
    title = "Post-Exam Completed";
  } else {
    title = title
      .replace(/\bPRE_TEST\b/g, "Pre-Exam")
      .replace(/\bPOST_TEST\b/g, "Post-Exam");
  }

  message = message
    .replace(/\bPRE_TEST\b/g, "Pre-Exam")
    .replace(/\bPOST_TEST\b/g, "Post-Exam");

  return { title, message };
}

function normalizeNotification(raw: any, role?: string): AppNotification {
  const id = String(raw?.id ?? raw?._id ?? "");
  const isReadRaw =
    raw?.is_read ?? raw?.isRead ?? Boolean(raw?.read_at ?? raw?.readAt);

  const localReadIds = getLocalReadIds();
  const allRead = isLocalAllRead(role);
  const isRead = allRead || localReadIds.has(id) || Boolean(isReadRaw);

  const type = (raw?.type ?? raw?.notification_type ?? "info").toLowerCase() as NotificationType;
  const category = (raw?.category ?? raw?.entity_type ?? "general").toLowerCase() as NotificationCategory;

  let actionUrl = raw?.action_url ?? raw?.actionUrl ?? raw?.link ?? undefined;
  const rawTitleLower = String(raw?.title ?? raw?.subject ?? "").toLowerCase();
  const rawMsgLower = String(raw?.message ?? raw?.body ?? raw?.content ?? "").toLowerCase();
  const normalizedUserRole = String(role ?? "").toLowerCase().replace(/[-_\s]/g, "");
  const isMenteeUser = normalizedUserRole === "mentee";
  const isModuleCompletionText =
    rawMsgLower.includes("learning module") || rawTitleLower.includes("batch completed");

  // Auto-resolve actionUrl from backend reference fields or notification type
  if (!actionUrl) {
    const refType = String(raw?.referenceType ?? raw?.reference_type ?? "").toLowerCase();
    const refId =
      raw?.referenceId ??
      raw?.reference_id ??
      raw?.data?.conversationId ??
      raw?.data?.conversation_id ??
      raw?.data?.userId ??
      raw?.data?.senderId;
    const rawType = String(raw?.type ?? raw?.notification_type ?? "").toLowerCase();

    if ((refType === "conversation" || refType === "message") && refId) {
      actionUrl = `/messaging?conversationId=${refId}`;
    } else if (refType === "user" && refId) {
      actionUrl = `/messaging?userId=${refId}`;
    } else if (rawType === "message_received" || rawType.includes("message")) {
      actionUrl = refId ? `/messaging?conversationId=${refId}` : "/messaging";
    } else if (isModuleCompletionText || refType === "module" || rawType.includes("module") || rawType.includes("learning")) {
      actionUrl =
        normalizedUserRole === "mentor" && (rawType.includes("complet") || isModuleCompletionText)
          ? "/learning/modules"
          : refType === "module" && refId
          ? `/learning/modules/${refId}`
          : "/learning/modules";
    } else if (
      rawType.includes("post_test_submitted") ||
      rawType.includes("post_exam_completed") ||
      rawType.includes("exam_submitted")
    ) {
      actionUrl =
        normalizedUserRole === "mentor"
          ? "/my-assessments?tab=practical"
          : "/learning/modules";
    } else if (rawType.includes("post_test") || rawType.includes("post-exam") || rawType.includes("post_exam")) {
      actionUrl = isMenteeUser ? "/learning/modules" : "/my-assessments?tab=theory&stage=POST_TEST";
    } else if (rawType.includes("assessment")) {
      actionUrl = isMenteeUser
        ? "/learning/modules"
        : refId
          ? `/my-assessments/${refId}`
          : "/my-assessments";
    }
  } else if (isMenteeUser && String(actionUrl).toLowerCase().includes("/my-assessments")) {
    actionUrl = "/learning/modules";
  } else if (isModuleCompletionText && String(actionUrl).toLowerCase().includes("/my-assessments")) {
    actionUrl = "/learning/modules";
  }

  const rawTitle =
    raw?.title ??
    raw?.subject ??
    (type.includes("message") ? "New message" : "Notification");

  const rawMessage = raw?.message ?? raw?.body ?? raw?.content ?? "";
  const formatted = formatNotificationCopy(
    rawTitle,
    rawMessage,
    type.includes("message") ? "New message" : "Notification"
  );

  return {
    id,
    userId: raw?.user_id ?? raw?.userId,
    title: formatted.title,
    message: formatted.message,
    type: ["info", "success", "warning", "alert", "system"].includes(type) ? type : "info",
    category: category || (type.includes("message") ? "mentorship" : "general"),
    isRead,
    createdAt: raw?.created_at ?? raw?.createdAt ?? new Date().toISOString(),
    readAt: raw?.read_at ?? raw?.readAt ?? null,
    actionUrl,
    data: raw?.data,
  };
}

function isModuleProgressCompleted(record?: MenteeModuleProgressRecord): boolean {
  if (!record) return false;
  return (
    record.status === "completed" ||
    Boolean(record.completedAt) ||
    record.completionPercentage >= 100
  );
}

function assessmentIsPracticalForArea(a: MentorAssessment): boolean {
  const combined = `${a.feedback ?? ""} ${a.instructions ?? ""} ${a.type ?? ""}`.toLowerCase();
  return (
    a.practicalScore !== null ||
    combined.includes("[checklist #") ||
    combined.includes("practical assessment")
  );
}

/**
 * Computes live mentor action notifications when a mentee completes a module:
 * - Either grant access to the next module in the Thematic Area,
 * - Grant Post-Exam access once all modules in the Thematic Area are completed, or
 * - Assign & schedule a Practical Assessment once Post-Exam is completed.
 */
export async function getMentorModuleCompletionActions(
  mentorIdOverride?: string | number
): Promise<MentorModuleCompletionAction[]> {
  if (
    typeof window !== "undefined" &&
    !mentorIdOverride &&
    cachedMentorActions &&
    Date.now() - cachedMentorActions.timestamp < MENTOR_ACTIONS_CACHE_TTL_MS
  ) {
    return cachedMentorActions.items;
  }

  try {
    const [mentees, allModules, areas, exams, allAssessments] = await Promise.all([
      getMyMentees(mentorIdOverride).catch(() => []),
      getModules().catch(() => []),
      getThematicAreas().catch(() => []),
      listExams().catch(() => []),
      getAssessments().catch(() => [] as MentorAssessment[]),
    ]);

    if (mentees.length === 0 || allModules.length === 0) {
      if (typeof window !== "undefined" && !mentorIdOverride) {
        cachedMentorActions = { timestamp: Date.now(), items: [] };
      }
      return [];
    }

    const areaNameMap = new Map<number, string>();
    for (const area of areas) {
      const idNum = Number(area.id);
      if (Number.isFinite(idNum) && idNum > 0 && area.name) {
        areaNameMap.set(idNum, area.name);
      }
    }

    const publishedModules = allModules.filter((m) => m.status !== "draft");
    const modulesByArea = new Map<number, typeof publishedModules>();
    for (const mod of publishedModules) {
      const areaId = Number(mod.thematicAreaId);
      if (!Number.isFinite(areaId) || areaId <= 0) continue;
      if (!areaNameMap.has(areaId) && mod.thematicAreaName) {
        areaNameMap.set(areaId, resolveThematicAreaTitle(areaId, mod.thematicAreaName));
      }
      const list = modulesByArea.get(areaId) ?? [];
      list.push(mod);
      modulesByArea.set(areaId, list);
    }

    for (const [areaId, list] of modulesByArea.entries()) {
      list.sort((a, b) => {
        const orderDiff = (a.order ?? 1) - (b.order ?? 1);
        if (orderDiff !== 0) return orderDiff;
        return Number(a.id) - Number(b.id);
      });
      modulesByArea.set(areaId, list);
    }

    const menteeModuleLists = await Promise.all(
      mentees.map(async (mentee) => {
        const progressList = await getMenteeAssignedModules(mentee.id).catch(() => []);
        return { mentee, progressList };
      })
    );

    const actions: MentorModuleCompletionAction[] = [];
    const postExamChecks: Array<{
      menteeId: number;
      menteeName: string;
      areaId: number;
      areaName: string;
      latestCompletedId: number;
      latestCompletedTitle: string;
      completedAt: string;
      totalModulesInArea: number;
      examId: number | null;
    }> = [];

    for (const { mentee, progressList } of menteeModuleLists) {
      const numericMenteeId = Number(mentee.id);
      if (!Number.isFinite(numericMenteeId) || numericMenteeId <= 0 || progressList.length === 0) {
        continue;
      }

      const progressByModuleId = new Map<number, MenteeModuleProgressRecord>();
      for (const rec of progressList) {
        progressByModuleId.set(rec.moduleId, rec);
      }

      for (const [areaId, areaModules] of modulesByArea.entries()) {
        if (areaModules.length === 0) continue;

        const completedRecords = areaModules
          .map((mod) => ({ mod, progress: progressByModuleId.get(Number(mod.id)) }))
          .filter((entry) => isModuleProgressCompleted(entry.progress));

        if (completedRecords.length === 0) continue;

        const hasIncompleteAssignedModule = areaModules.some((mod) => {
          const rec = progressByModuleId.get(Number(mod.id));
          return rec !== undefined && !isModuleProgressCompleted(rec);
        });

        // Mentee still has an active uncompleted module assigned in this course
        if (hasIncompleteAssignedModule) continue;

        const latestEntry = [...completedRecords].sort((a, b) => {
          const tA = a.progress?.completedAt ? new Date(a.progress.completedAt).getTime() : 0;
          const tB = b.progress?.completedAt ? new Date(b.progress.completedAt).getTime() : 0;
          return tB - tA;
        })[0];

        const areaName =
          areaNameMap.get(areaId) ?? resolveThematicAreaTitle(areaId);
        const completedAt =
          latestEntry.progress?.completedAt ??
          latestEntry.progress?.lastAccessedAt ??
          latestEntry.progress?.assignedAt ??
          new Date().toISOString();

        const nextUngrantedModule = areaModules.find(
          (mod) => !progressByModuleId.has(Number(mod.id))
        );

        if (nextUngrantedModule) {
          actions.push({
            id: `module-next-${numericMenteeId}-${latestEntry.mod.id}-to-${nextUngrantedModule.id}`,
            kind: "next_module_access",
            menteeId: numericMenteeId,
            menteeName: mentee.name,
            thematicAreaId: areaId,
            thematicAreaName: areaName,
            completedModuleId: Number(latestEntry.mod.id),
            completedModuleTitle: latestEntry.mod.title,
            nextModuleId: Number(nextUngrantedModule.id),
            nextModuleTitle: nextUngrantedModule.title,
            totalModulesInArea: areaModules.length,
            completedAt,
            title: `${mentee.name} completed ${latestEntry.mod.title}`,
            message: `${mentee.name} finished "${latestEntry.mod.title}" in ${areaName}. Grant access to the next module: "${nextUngrantedModule.title}".`,
            actionUrl: `/learning/modules/${nextUngrantedModule.id}?grantAccessMenteeId=${numericMenteeId}`,
          });
        } else if (completedRecords.length >= areaModules.length) {
          const areaPostExam =
            exams.find(
              (e) => Number(e.thematicAreaId) === areaId && e.stage === "POST_TEST"
            ) ?? exams.find((e) => Number(e.thematicAreaId) === areaId);

          postExamChecks.push({
            menteeId: numericMenteeId,
            menteeName: mentee.name,
            areaId,
            areaName,
            latestCompletedId: Number(latestEntry.mod.id),
            latestCompletedTitle: latestEntry.mod.title,
            completedAt,
            totalModulesInArea: areaModules.length,
            examId: areaPostExam?.id ?? null,
          });
        }
      }
    }

    if (postExamChecks.length > 0) {
      const uniquePostCheckMenteeIds = Array.from(
        new Set(postExamChecks.map((item) => item.menteeId))
      );
      const [checked, menteeResourcePairs] = await Promise.all([
        Promise.all(
          postExamChecks.map(async (item) => {
            if (!item.examId) return { item, status: null };
            const status = await getMenteePostTestAccessStatus(item.examId, item.menteeId).catch(
              () => null
            );
            return { item, status };
          })
        ),
        Promise.all(
          uniquePostCheckMenteeIds.map(async (mId) => {
            const resources = await getMenteeResourceAssignments(mId).catch(() => []);
            return [mId, resources] as const;
          })
        ),
      ]);

      const resMap = new Map(menteeResourcePairs);

      for (const { item, status } of checked) {
        const menteeAreaAssessments = allAssessments.filter(
          (a) =>
            String(a.menteeId) === String(item.menteeId) &&
            (!a.thematicAreaId || Number(a.thematicAreaId) === Number(item.areaId))
        );
        const hasPracticalAssigned = menteeAreaAssessments.some(
          assessmentIsPracticalForArea
        );

        const hasAssessmentPostTest = menteeAreaAssessments.some(
          (a) => a.postTestScore !== null || a.theoryScore !== null
        );
        const menteeResList = resMap.get(item.menteeId) ?? [];
        const hasCompletedPostResource = menteeResList.some((r) => {
          if (!r.isCompleted) return false;
          const cat = String(r.category ?? "").toUpperCase();
          const title = String(r.title ?? "").toLowerCase();
          return (
            cat === "POST_TEST" ||
            title.includes("post-test") ||
            title.includes("post exam")
          );
        });

        const isPostExamCompleted = Boolean(
          status?.postTestSubmitted ||
            (status?.postTestScore !== null && status?.postTestScore !== undefined) ||
            status?.postTestCompletedAt ||
            hasAssessmentPostTest ||
            hasCompletedPostResource
        );

        if (isPostExamCompleted) {
          if (!hasPracticalAssigned) {
            actions.push({
              id: `practical-needed-${item.menteeId}-${item.areaId}`,
              kind: "practical_assessment_needed",
              menteeId: item.menteeId,
              menteeName: item.menteeName,
              thematicAreaId: item.areaId,
              thematicAreaName: item.areaName,
              completedModuleId: item.latestCompletedId,
              completedModuleTitle: item.latestCompletedTitle,
              totalModulesInArea: item.totalModulesInArea,
              completedAt:
                status?.postTestCompletedAt ?? item.completedAt,
              title: `${item.menteeName} completed Post-Exam in ${item.areaName}`,
              message: `${item.menteeName} finished the ${item.areaName} Post-Exam. Assign and schedule her Practical Assessment.`,
              actionUrl: `/my-assessments?tab=practical&thematicAreaId=${item.areaId}&menteeId=${item.menteeId}`,
            });
          }
          continue;
        }

        if (status?.accessGranted) continue;
        actions.push({
          id: `course-postexam-${item.menteeId}-${item.areaId}`,
          kind: "post_exam_access",
          menteeId: item.menteeId,
          menteeName: item.menteeName,
          thematicAreaId: item.areaId,
          thematicAreaName: item.areaName,
          completedModuleId: item.latestCompletedId,
          completedModuleTitle: item.latestCompletedTitle,
          totalModulesInArea: item.totalModulesInArea,
          completedAt: item.completedAt,
          title: `${item.menteeName} finished all modules in ${item.areaName}`,
          message: `${item.menteeName} completed all ${item.totalModulesInArea} module${item.totalModulesInArea === 1 ? "" : "s"} in ${item.areaName}. Grant Post-Exam access when ready.`,
          actionUrl: `/my-assessments?tab=theory&stage=POST_TEST&thematicAreaId=${item.areaId}&menteeId=${item.menteeId}`,
        });
      }
    }

    actions.sort(
      (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
    );

    if (typeof window !== "undefined" && !mentorIdOverride) {
      cachedMentorActions = { timestamp: Date.now(), items: actions };
    }

    return actions;
  } catch {
    return [];
  }
}

/**
 * GET /api/v1/notifications
 * Lists the authenticated user's notifications.
 */
export async function getNotifications(role?: string): Promise<AppNotification[]> {
  const resultList: AppNotification[] = [];
  const deletedIds = getLocalDeletedIds();
  const localReadIds = getLocalReadIds();
  const allRead = isLocalAllRead(role);
  const normalizedRole = (role || "").toLowerCase().replace(/[-_\s]/g, "");

  try {
    const res = await apiClient.get<any>(ENDPOINTS.NOTIFICATIONS.BASE);
    const rawList = Array.isArray(res?.data)
      ? res.data
      : Array.isArray(res?.notifications)
      ? res.notifications
      : Array.isArray(res)
      ? res
      : [];

    if (rawList.length > 0) {
      const isNonMenteeRole =
        normalizedRole === "mentor" ||
        normalizedRole.includes("admin");
      for (const item of rawList) {
        const n = normalizeNotification(item, role);
        if (isNonMenteeRole && isMenteeSelfNotification(n.title, n.message)) {
          continue;
        }
        if (!deletedIds.has(n.id)) {
          resultList.push(n);
        }
      }
    }
  } catch (err) {
    // Backend notifications request failed or table empty
  }

  // For mentors: surface actionable notifications when mentees complete modules
  if (normalizedRole === "mentor") {
    try {
      const completionActions = await getMentorModuleCompletionActions();
      for (const action of [...completionActions].reverse()) {
        if (deletedIds.has(action.id)) continue;
        const alreadyCovered = resultList.some((existing) => {
          const text = `${existing.title} ${existing.message}`.toLowerCase();
          return (
            text.includes(action.menteeName.toLowerCase()) &&
            (action.kind === "practical_assessment_needed"
              ? text.includes("practical assessment") || text.includes("post-exam") || text.includes("post exam")
              : action.kind === "post_exam_access"
                ? text.includes("post-exam") || text.includes("post exam") || text.includes("all modules")
                : text.includes(action.completedModuleTitle.toLowerCase()))
          );
        });
        if (alreadyCovered) continue;

        resultList.unshift({
          id: action.id,
          title: action.title,
          message: action.message,
          type: "success",
          category:
            action.kind === "post_exam_access" || action.kind === "practical_assessment_needed"
              ? "assessment"
              : "curriculum",
          isRead: allRead || localReadIds.has(action.id),
          createdAt: action.completedAt,
          actionUrl: action.actionUrl,
          data: {
            kind: action.kind,
            menteeId: action.menteeId,
            thematicAreaId: action.thematicAreaId,
            completedModuleId: action.completedModuleId,
            nextModuleId: action.nextModuleId,
          },
        });
      }
    } catch {
      // Non-critical, ignore
    }
  }

  // Also check active conversations with unread messages to guarantee message notifications appear
  try {
    const { getConversations } = await import("@/services/messages.service");
    const conversations = await getConversations().catch(() => []);
    for (const conv of conversations) {
      if ((conv.unreadCount ?? 0) > 0) {
        const notifId = `msg-conv-${conv.id}`;
        if (
          !deletedIds.has(notifId) &&
          !resultList.some((n) => n.actionUrl?.includes(`conversationId=${conv.id}`))
        ) {
          const partner = conv.participants?.find((p) => p.role !== role) || conv.participants?.[0];
          const name = partner?.fullName || "Mentorship Partner";
          const isRead = allRead || localReadIds.has(notifId);
          resultList.unshift({
            id: notifId,
            title: `New message from ${name}`,
            message: conv.lastMessage?.content || "You received a new direct message.",
            type: "info",
            category: "mentorship",
            isRead,
            createdAt: conv.lastMessageAt || conv.updatedAt || new Date().toISOString(),
            actionUrl: `/messaging?conversationId=${conv.id}&name=${encodeURIComponent(name)}`,
          });
        }
      }
    }
  } catch {
    // Non-critical, ignore
  }

  return resultList;
}

/**
 * GET /api/v1/notifications/unread-count
 * Gets the authenticated user's unread notification count.
 */
export async function getUnreadCount(role?: string): Promise<number> {
  try {
    const res = await apiClient.get<any>(ENDPOINTS.NOTIFICATIONS.UNREAD_COUNT);
    const count =
      res?.data?.unread_count ??
      res?.data?.count ??
      res?.unread_count ??
      res?.unreadCount ??
      res?.count;

    if (typeof count === "number") {
      return count;
    }
  } catch {
    // Fall back to counting unread from getNotifications
  }

  const list = await getNotifications(role);
  return list.filter((n) => !n.isRead).length;
}

/**
 * PATCH /api/v1/notifications/read-all
 * Marks all of the authenticated user's notifications as read.
 */
export async function markAllNotificationsAsRead(role?: string): Promise<{ success: boolean }> {
  try {
    await apiClient.patch(ENDPOINTS.NOTIFICATIONS.READ_ALL, {});
  } catch (err) {
    // Fall through to local persistence
  }

  // Update local storage for this role
  if (typeof window !== "undefined") {
    setLocalAllRead(role, true);
  }

  return { success: true };
}

/**
 * PATCH /api/v1/notifications/{id}/read
 * Marks a notification as read.
 */
export async function markNotificationAsRead(id: string): Promise<{ success: boolean }> {
  try {
    await apiClient.patch(ENDPOINTS.NOTIFICATIONS.READ(id), {});
  } catch (err) {
    // Fall through to local persistence
  }

  saveLocalReadId(id);
  return { success: true };
}

/**
 * DELETE /api/v1/notifications/{id}
 * Deletes a notification.
 */
export async function deleteNotification(id: string): Promise<{ success: boolean }> {
  try {
    await apiClient.delete(ENDPOINTS.NOTIFICATIONS.DETAIL(id));
  } catch (err) {
    // Fall through to local persistence
  }

  saveLocalDeletedId(id);
  return { success: true };
}
