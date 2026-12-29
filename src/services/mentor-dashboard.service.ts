import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { getMyMentees } from "@/services/my-mentees.service";
import { getAssessments, parseAssessmentSummary } from "@/services/mentor-assessments.service";
import {
    formatNotificationCopy,
    getLocalDeletedIds,
    getMentorModuleCompletionActions,
    isMenteeSelfNotification,
} from "@/services/notifications.service";
import type {
    ActivityItem,
    ActivityKind,
    MentorDashboardData,
    MentorStats,
    ScheduleItem,
    ScheduleStatus,
} from "@/types/mentor-dashboard";

function formatSessionTime(dateString?: string): string {
    if (!dateString) return "10:00 AM";
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return "10:00 AM";
    return d.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
}

function formatTimeAgo(dateString?: string): string {
    if (!dateString) return "Recent";
    const ts = new Date(dateString).getTime();
    if (Number.isNaN(ts)) return "Recent";
    const diffMins = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function mapScheduleStatus(status?: string): ScheduleStatus {
    const s = String(status || "").toLowerCase();
    if (s === "completed" || s === "done") return "DONE";
    if (s === "in_progress" || s === "ongoing") return "NOW";
    return "UPCOMING";
}

function extractItemsArray(res: unknown): Array<Record<string, unknown>> {
    let current = res;
    for (let i = 0; i < 3; i++) {
        if (Array.isArray(current)) {
            return current.filter((x): x is Record<string, unknown> => x !== null && typeof x === "object");
        }
        if (current && typeof current === "object") {
            const rec = current as Record<string, unknown>;
            const list = rec.items ?? rec.notifications ?? rec.results ?? rec.sessions;
            if (Array.isArray(list)) {
                return list.filter((x): x is Record<string, unknown> => x !== null && typeof x === "object");
            }
            if (rec.data !== undefined && rec.data !== current) {
                current = rec.data;
                continue;
            }
        }
        break;
    }
    return [];
}

function humanizeActivityAction(actionRaw: string, entityTypeRaw: string, detailsRaw: unknown): string {
    const action = actionRaw.toLowerCase();
    const entity = entityTypeRaw.toLowerCase();

    let parsedDetail: Record<string, unknown> | null = null;
    if (typeof detailsRaw === "string" && detailsRaw.trim().startsWith("{")) {
        try {
            parsedDetail = JSON.parse(detailsRaw) as Record<string, unknown>;
        } catch {
            parsedDetail = null;
        }
    } else if (detailsRaw && typeof detailsRaw === "object") {
        parsedDetail = detailsRaw as Record<string, unknown>;
    }

    if (parsedDetail) {
        const readable = parsedDetail.message ?? parsedDetail.summary ?? parsedDetail.description;
        if (typeof readable === "string" && readable.trim()) return readable.trim();
    }

    if (action.includes("practical") && action.includes("eval")) return "submitted a practical assessment evaluation.";
    if (action.includes("finaliz")) return "finalized a clinical assessment.";
    if (action.includes("review")) return "reviewed an assessment record.";
    if (action.includes("post_test") || action.includes("post-test")) return "updated Post-Exam access.";
    if (action.includes("access") && action.includes("module")) return "granted module access to a mentee.";
    if (action.includes("session") && action.includes("create")) return "scheduled a mentoring session.";
    if (action.includes("session") && action.includes("complete")) return "completed a mentoring session.";
    if (action.includes("assessment") && action.includes("create")) return "assigned a clinical assessment.";

    const cleanedAction = action.replace(/[._-]+/g, " ").trim();
    const cleanedEntity = entity.replace(/[._-]+/g, " ").trim();
    if (cleanedAction) {
        return cleanedEntity && !cleanedAction.includes(cleanedEntity)
            ? `performed ${cleanedAction} on ${cleanedEntity}.`
            : `${cleanedAction}.`;
    }
    if (typeof detailsRaw === "string" && detailsRaw.trim() && !detailsRaw.trim().startsWith("{")) {
        return detailsRaw.trim();
    }
    return "completed a mentoring activity.";
}

/**
 * Fetches real metrics, upcoming sessions, and recent clinical activities
 * for the mentor preceptor dashboard from live backend APIs.
 * No mock data fallback is used.
 */
export async function getMentorDashboard(mentorIdOverride?: string | number): Promise<MentorDashboardData> {
    try {
        let myId = mentorIdOverride ? String(mentorIdOverride) : null;
        let myName = "You";

        // Resolve mentor from session if running in Server Component
        if (typeof window === "undefined") {
            try {
                const { getServerSession } = await import("next-auth/next");
                const { authOptions } = await import("@/app/api/auth/[...nextauth]/route");
                const session = await getServerSession(authOptions);
                const user = session?.user as Record<string, unknown> | undefined;
                if (!myId && user?.id) {
                    myId = String(user.id);
                }
                if (typeof user?.name === "string" && user.name.trim()) {
                    myName = user.name.trim();
                }
            } catch {
                // Ignore session lookup error
            }
        }

        const [
            assessments,
            sessionsRes,
            mentees,
            activityLogsRes,
            notificationsRes,
            completionActions,
        ] = await Promise.all([
            getAssessments().catch(() => []),
            apiClient.get<unknown>(`${ENDPOINTS.SESSIONS.BASE}?limit=20`).catch(() => null),
            getMyMentees(myId || undefined).catch(() => []),
            apiClient.get<unknown>(`${ENDPOINTS.ACTIVITY_LOGS.BASE}?limit=20`).catch(() => null),
            apiClient.get<unknown>(`${ENDPOINTS.NOTIFICATIONS.BASE}?limit=15`).catch(() => null),
            getMentorModuleCompletionActions(myId || undefined).catch(() => []),
        ]);

        const menteeIdSet = new Set<string>(mentees.map((m) => String(m.id)));
        const menteeNameMap = new Map<string, string>(
            mentees.map((m) => [String(m.id), m.name])
        );

        // 1. Total Mentees
        const totalMentees = mentees.length;
        const menteesTrend =
            totalMentees > 0
                ? `${totalMentees} active ${totalMentees === 1 ? "mentee" : "mentees"}`
                : "No mentees assigned";

        // 2. Pending Assessments (filtered to this mentor's cohort or assessments)
        const relevantAssessments = assessments.filter((a) => {
            if (menteeIdSet.size > 0 && menteeIdSet.has(String(a.menteeId))) return true;
            if (myId && String(a.mentorId) === myId) return true;
            return menteeIdSet.size === 0;
        });

        const pendingCount = relevantAssessments.filter(
            (a) => a.status === "PENDING" || a.status === "DRAFT" || a.status === "NEEDS_REVIEW"
        ).length;

        // 3. Average Competency Score
        const graded = relevantAssessments.filter((a) => a.scorePct !== null && a.scorePct !== undefined);
        const avgCompetencyPct =
            graded.length > 0
                ? Math.round(graded.reduce((acc, curr) => acc + (curr.scorePct || 0), 0) / graded.length)
                : 0;

        const competencyTrend =
            graded.length > 0 ? `${avgCompetencyPct}% average` : "No scores yet";

        // 4. Clinical Sessions Schedule
        const rawSessions = extractItemsArray(sessionsRes);
        const relevantSessions = rawSessions.filter((s) => {
            const menteeObj = (s.mentee ?? {}) as Record<string, unknown>;
            const mentorObj = (s.mentor ?? {}) as Record<string, unknown>;
            const sessMenteeId = String(s.mentee_id ?? s.menteeId ?? menteeObj.id ?? "");
            const sessMentorId = String(s.mentor_id ?? s.mentorId ?? mentorObj.id ?? "");
            if (myId && sessMentorId === myId) return true;
            if (menteeIdSet.size > 0 && menteeIdSet.has(sessMenteeId)) return true;
            return menteeIdSet.size === 0 && !myId;
        });

        const schedule: ScheduleItem[] = relevantSessions.slice(0, 5).map((s, idx) => {
            const menteeObj = (s.mentee ?? {}) as Record<string, unknown>;
            const sessMenteeId = String(s.mentee_id ?? s.menteeId ?? menteeObj.id ?? "");
            const menteeName = String(
                menteeObj.full_name ??
                    s.mentee_name ??
                    menteeObj.name ??
                    menteeNameMap.get(sessMenteeId) ??
                    "Assigned Mentee"
            );
            const titleStr = String(
                s.clinical_setting ?? s.session_goals ?? "Clinical Mentoring Session"
            );
            return {
                id: String(s.id ?? `sess-${idx}`),
                time: formatSessionTime(String(s.scheduled_at ?? s.scheduledAt ?? "")),
                title: titleStr,
                person: menteeName,
                location: String(
                    s.clinical_setting ?? (s.mode === "virtual" ? "Virtual Encounter" : "Clinical Suite")
                ),
                joinUrl: s.mode === "virtual" ? `/sessions` : undefined,
                status: mapScheduleStatus(String(s.status ?? "")),
            };
        });

        const upcomingSessions =
            relevantSessions.filter((s) => {
                const st = String(s.status ?? "").toLowerCase();
                return st === "scheduled" || st === "draft" || st === "in_progress";
            }).length ||
            schedule.filter((s) => s.status === "UPCOMING" || s.status === "NOW").length;

        // 5. Recent Activity Feed (Combine pending completion actions, notifications, assessments, sessions & activity logs)
        const deletedIds = getLocalDeletedIds();
        const rankedActivity: Array<{ sortTs: number; item: ActivityItem }> = [];

        for (const act of completionActions) {
            if (deletedIds.has(act.id)) continue;
            const ts = act.completedAt ? new Date(act.completedAt).getTime() : Date.now();
            rankedActivity.push({
                sortTs: Number.isNaN(ts) ? Date.now() : ts,
                item: {
                    id: act.id,
                    kind: "LOGBOOK",
                    actor: act.menteeName,
                    text:
                        act.kind === "practical_assessment_needed"
                            ? `completed the ${act.thematicAreaName} Post-Exam.`
                            : act.kind === "post_exam_access"
                              ? `completed all ${act.totalModulesInArea} module${act.totalModulesInArea === 1 ? "" : "s"} in ${act.thematicAreaName}.`
                              : `completed "${act.completedModuleTitle}" in ${act.thematicAreaName}.`,
                    timeAgo: "Action needed",
                    actionLabel:
                        act.kind === "practical_assessment_needed"
                            ? "Give Practical Assessment →"
                            : act.kind === "post_exam_access"
                              ? "Unlock Post-Exam →"
                              : `Grant Access: ${act.nextModuleTitle} →`,
                    href: act.actionUrl,
                },
            });
        }

        const rawNotifications = extractItemsArray(notificationsRes);
        for (let i = 0; i < rawNotifications.length; i++) {
            const n = rawNotifications[i];
            const nId = String(n.id ?? i);
            if (deletedIds.has(nId)) continue;
            const rawTitle = String(n.title ?? "").trim();
            const rawMessage = String(n.message ?? n.body ?? "").trim();
            if (!rawTitle && !rawMessage) continue;
            if (isMenteeSelfNotification(rawTitle, rawMessage)) {
                continue;
            }
            const formatted = formatNotificationCopy(rawTitle, rawMessage, "Clinical Update");
            const createdAt = String(n.created_at ?? n.createdAt ?? "");
            const ts = createdAt ? new Date(createdAt).getTime() : 0;
            const lower = `${formatted.title} ${formatted.message}`.toLowerCase();
            const kind: ActivityKind = lower.includes("message")
                ? "MESSAGE"
                : lower.includes("assessment")
                  ? "MISSED_ASSESSMENT"
                  : "LOGBOOK";
            const rawHref =
                typeof n.action_url === "string" && n.action_url ? n.action_url : "";
            const resolvedHref =
                rawHref && !rawHref.toLowerCase().includes("/my-assessments")
                    ? rawHref
                    : kind === "MESSAGE"
                      ? "/messaging"
                      : lower.includes("module") || lower.includes("pre-exam") || lower.includes("post-exam")
                        ? "/learning/modules"
                        : "/my-assessments";
            rankedActivity.push({
                sortTs: Number.isNaN(ts) ? 0 : ts,
                item: {
                    id: `notif-${nId}`,
                    kind,
                    actor: formatted.title,
                    text: formatted.message || "Updated clinical activity.",
                    timeAgo: formatTimeAgo(createdAt),
                    actionLabel:
                        kind === "MESSAGE"
                            ? "Open Messages →"
                            : kind === "MISSED_ASSESSMENT"
                              ? "Open Assessments →"
                              : "View Details →",
                    href: resolvedHref,
                },
            });
        }

        const rawLogs = extractItemsArray(activityLogsRes);
        for (let i = 0; i < rawLogs.length; i++) {
            const log = rawLogs[i];
            const actionStr = String(log.action ?? "");
            const actionLower = actionStr.toLowerCase();
            // Skip dev/auth noise
            if (
                actionLower.includes("login") ||
                actionLower.includes("logout") ||
                actionLower.includes("refresh") ||
                actionLower.includes("password")
            ) {
                continue;
            }
            const actorId = String(log.actor_id ?? log.user_id ?? log.userId ?? "");
            const entityType = String(log.entity_type ?? log.entityType ?? "");
            const createdAt = String(log.created_at ?? log.createdAt ?? "");
            const ts = createdAt ? new Date(createdAt).getTime() : 0;
            const userObj = (log.user ?? {}) as Record<string, unknown>;
            const actorName = String(
                userObj.full_name ??
                    log.userName ??
                    userObj.name ??
                    (actorId && menteeNameMap.get(actorId)) ??
                    (myId && actorId === myId ? myName : "Mentoring Workspace")
            );
            const kind: ActivityKind = actionLower.includes("message")
                ? "MESSAGE"
                : actionLower.includes("assessment")
                  ? "MISSED_ASSESSMENT"
                  : "LOGBOOK";

            rankedActivity.push({
                sortTs: Number.isNaN(ts) ? 0 : ts,
                item: {
                    id: `log-${String(log.id ?? i)}`,
                    kind,
                    actor: actorName,
                    text: humanizeActivityAction(actionStr, entityType, log.details ?? log.description),
                    timeAgo: formatTimeAgo(createdAt),
                    actionLabel:
                        kind === "MESSAGE"
                            ? "Reply →"
                            : kind === "MISSED_ASSESSMENT"
                              ? "View Assessments →"
                              : "Review →",
                    href:
                        kind === "MESSAGE"
                            ? "/messaging"
                            : kind === "MISSED_ASSESSMENT"
                              ? "/my-assessments"
                              : "/my-mentees",
                },
            });
        }

        // Synthesize recent assessment & session milestones so feed is never blank
        for (const a of relevantAssessments.slice(0, 6)) {
            const summary = parseAssessmentSummary(a);
            const ts = a.date ? new Date(a.date).getTime() : 0;
            const isDone = ["PASS", "FINALIZED", "REVIEWED"].includes(a.status);
            const hasPrac = a.practicalScore !== null && a.practicalScore !== undefined && Number(a.practicalScore) > 0;
            rankedActivity.push({
                sortTs: Number.isNaN(ts) ? 0 : ts,
                item: {
                    id: `assess-${a.id}`,
                    kind: isDone || hasPrac ? "LOGBOOK" : "MISSED_ASSESSMENT",
                    actor: a.menteeName || menteeNameMap.get(String(a.menteeId)) || "Mentee",
                    text:
                        isDone || hasPrac
                            ? `practical assessment "${summary.title}" ${hasPrac ? `scored ${a.practicalScore}/5` : "evaluated"}.`
                            : `has an assigned practical assessment "${summary.title}" awaiting evaluation.`,
                    timeAgo: formatTimeAgo(a.date),
                    actionLabel: isDone || hasPrac ? "View Assessment →" : "Evaluate Now →",
                    href: `/my-assessments/${a.id}`,
                },
            });
        }

        for (let i = 0; i < Math.min(relevantSessions.length, 4); i++) {
            const s = relevantSessions[i];
            const menteeObj = (s.mentee ?? {}) as Record<string, unknown>;
            const sessMenteeId = String(s.mentee_id ?? s.menteeId ?? menteeObj.id ?? "");
            const menteeName = String(
                menteeObj.full_name ??
                    s.mentee_name ??
                    menteeObj.name ??
                    menteeNameMap.get(sessMenteeId) ??
                    "Assigned Mentee"
            );
            const schedAt = String(s.scheduled_at ?? s.scheduledAt ?? "");
            const ts = schedAt ? new Date(schedAt).getTime() : 0;
            const setting = String(s.clinical_setting ?? s.session_goals ?? "clinical mentoring session");
            const st = String(s.status ?? "").toLowerCase();
            rankedActivity.push({
                sortTs: Number.isNaN(ts) ? 0 : ts,
                item: {
                    id: `sess-act-${String(s.id ?? i)}`,
                    kind: "LOGBOOK",
                    actor: menteeName,
                    text:
                        st === "completed"
                            ? `completed session (${setting}).`
                            : `scheduled for ${setting} at ${formatSessionTime(schedAt)}.`,
                    timeAgo: formatTimeAgo(schedAt),
                    actionLabel: "Open Sessions →",
                    href: "/sessions",
                },
            });
        }

        const dedupedActivity: ActivityItem[] = [];
        const seenKeys = new Set<string>();
        for (const entry of rankedActivity.sort((a, b) => b.sortTs - a.sortTs)) {
            const dedupeKey = `${entry.item.actor}:${entry.item.text}`.toLowerCase();
            if (seenKeys.has(dedupeKey)) continue;
            seenKeys.add(dedupeKey);
            dedupedActivity.push(entry.item);
            if (dedupedActivity.length >= 6) break;
        }

        const stats: MentorStats = {
            totalMentees,
            menteesTrend,
            upcomingSessions,
            pendingAssessments: pendingCount,
            avgCompetencyPct,
            competencyTrend,
        };

        return {
            stats,
            activity: dedupedActivity,
            scheduleDate: new Date().toISOString().slice(0, 10),
            schedule,
            mentees,
        };
    } catch (err) {
        console.warn("Error synthesizing live mentor dashboard data from database:", err);
        return {
            stats: {
                totalMentees: 0,
                menteesTrend: "No mentees assigned",
                upcomingSessions: 0,
                pendingAssessments: 0,
                avgCompetencyPct: 0,
                competencyTrend: "No data",
            },
            activity: [],
            scheduleDate: new Date().toISOString().slice(0, 10),
            schedule: [],
            mentees: [],
        };
    }
}
