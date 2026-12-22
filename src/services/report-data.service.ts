import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import type { ReportsData, CohortRecord, DomainBreakdown, MonthlyTrend } from "@/types/report";

/**
 * Builds the standard reports view from backend API data.
 */
export async function getReportsData(): Promise<ReportsData> {
    try {
        const [analyticsRes, progressRes, mentorsRes, menteesRes, assignmentsRes, cyclesRes, facilitiesRes, areasRes, assessmentsRes] =
            await Promise.all([
                apiClient<any>(ENDPOINTS.ANALYTICS.DASHBOARD).catch(() => null),
                apiClient<any>(ENDPOINTS.PROGRESS.SUMMARY).catch(() => null),
                apiClient<any>("/api/v1/users?role=mentor&limit=100").catch(() => null),
                apiClient<any>("/api/v1/users?role=mentee&limit=100").catch(() => null),
                apiClient<any>("/api/v1/assignments?limit=100").catch(() => null),
                apiClient<any>("/api/v1/mentorship-cycles?limit=100").catch(() => null),
                apiClient<any>("/api/v1/facilities?limit=100").catch(() => null),
                apiClient<any>("/api/v1/thematic-areas?limit=100").catch(() => null),
                apiClient<any>("/api/v1/assessments?limit=100").catch(() => null),
            ]);

        const analytics = analyticsRes?.data ?? analyticsRes;
        const progressSummary = progressRes?.data ?? progressRes;

        const mentorsList = Array.isArray(mentorsRes?.data?.users)
            ? mentorsRes.data.users
            : Array.isArray(mentorsRes?.data)
            ? mentorsRes.data
            : Array.isArray(mentorsRes)
            ? mentorsRes
            : [];

        const menteesList = Array.isArray(menteesRes?.data?.users)
            ? menteesRes.data.users
            : Array.isArray(menteesRes?.data)
            ? menteesRes.data
            : Array.isArray(menteesRes)
            ? menteesRes
            : [];

        const assignmentsList = Array.isArray(assignmentsRes?.data?.items)
            ? assignmentsRes.data.items
            : Array.isArray(assignmentsRes?.data)
            ? assignmentsRes.data
            : Array.isArray(assignmentsRes)
            ? assignmentsRes
            : [];

        const cyclesList = Array.isArray(cyclesRes?.data)
            ? cyclesRes.data
            : Array.isArray(cyclesRes)
            ? cyclesRes
            : [];

        const facilitiesList = Array.isArray(facilitiesRes?.data)
            ? facilitiesRes.data
            : Array.isArray(facilitiesRes)
            ? facilitiesRes
            : [];

        const areasList = (Array.isArray(areasRes?.data?.items)
            ? areasRes.data.items
            : Array.isArray(areasRes?.data)
            ? areasRes.data
            : Array.isArray(areasRes?.items)
            ? areasRes.items
            : Array.isArray(areasRes)
            ? areasRes
            : []);
        const _areasListLegacy = Array.isArray(areasRes?.data)
            ? areasRes.data
            : Array.isArray(areasRes)
            ? areasRes
            : [];

        const assessmentsList = Array.isArray(assessmentsRes?.data)
            ? assessmentsRes.data
            : Array.isArray(assessmentsRes)
            ? assessmentsRes
            : [];

        const totalMentors = Number(analytics?.mentors?.total ?? mentorsList.length);
        const totalMentees = Number(analytics?.mentees?.total ?? menteesList.length);
        const activeAssignments = Number(analytics?.assignments?.active ?? assignmentsList.length);
        const pairingCapacity = totalMentors > 0
            ? Math.min(100, Number(((activeAssignments / (totalMentors * 3)) * 100).toFixed(1)))
            : 0;

        // Calculate completed cycles
        const completedCycles = cyclesList.filter(
            (c: any) => String(c.status).toLowerCase() === "completed"
        ).length;

        // Calculate average score from backend progress summary or real assessments
        let avgScore =
            typeof progressSummary?.average_score === "number"
                ? Number(progressSummary.average_score.toFixed(1))
                : 0;
        if (avgScore === 0 && assessmentsList.length > 0) {
            const scores = assessmentsList
                .map((a: any) => Number(a.score || a.total_score || a.criteria_score))
                .filter((s: number) => !isNaN(s) && s > 0);
            if (scores.length > 0) {
                avgScore = Number((scores.reduce((a: number, b: number) => a + b, 0) / scores.length).toFixed(1));
            }
        }

        // Build facility lookup map
        const facilityMap = new Map<number | string, string>();
        facilitiesList.forEach((f: any) => {
            if (f?.id !== undefined && f?.name) {
                facilityMap.set(String(f.id), String(f.name));
            }
        });

        // Build thematic area names
        const thematicNames = areasList.length > 0
            ? areasList.map((a: any) => a.name)
            : [];

        // Build domain breakdown
        const domains: DomainBreakdown[] = thematicNames.slice(0, 4).map((name: string) => {
            const count = thematicNames.length > 0 ? Math.round(totalMentees / thematicNames.length) : 0;
            return {
                domain: name,
                mentees: count,
                sessions: 0,
                avgScore: 0,
            };
        });

        // Build cohorts list from live assignments and facilities
        const mentorMap = new Map<string, any>();
        mentorsList.forEach((m: any) => mentorMap.set(String(m.id), m));

        let cohorts: CohortRecord[] = [];
        if (assignmentsList.length > 0) {
            cohorts = assignmentsList.slice(0, 8).map((a: any, index: number) => {
                const facId = a.facility_id ?? a.facilityId;
                const facilityName =
                    (facId && facilityMap.get(String(facId))) ||
                    a.facility?.name ||
                    a.facility_name ||
                    "Assigned Facility";

                const mentor = mentorMap.get(String(a.mentor_id || a.mentorId));
                const leadMentor = mentor?.full_name || mentor?.name || "Lead Preceptor";
                const domain = a.thematic_domain || thematicNames[index % thematicNames.length] || "General Midwifery";

                return {
                    id: `CH-2026-${String(index + 1).padStart(3, "0")}`,
                    facility: facilityName,
                    domain,
                    leadMentor,
                    mentees: a.mentees_count || 1,
                    sessions: 0,
                    preScore: 0,
                    postScore: 0,
                    status: (a.status === "completed" ? "COMPLETED" : "IN_PROGRESS") as any,
                };
            });
        }

        const now = new Date();
        const refreshedAt = `Today, ${now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}`;

        return {
            refreshedAt,
            windowStart: "2026-01-01",
            windowEnd: "2026-06-30",
            kpis: {
                totalMentors,
                mentorsChangePct: 0,
                totalMentees,
                menteesChangePct: 0,
                activeAssignments,
                pairingCapacityPct: pairingCapacity,
                avgKnowledgeScore: avgScore,
                scoreDeltaPts: 0,
                completedCycles,
                onScheduleCompletionPct: completedCycles > 0 ? 100 : 0,
            },
            monthly: [],
            domains,
            thematicAreas: thematicNames,
            cohorts,
        };
    } catch (error) {
        console.warn("Failed to fetch reports from backend API:", error);
        return {
            refreshedAt: "Live",
            windowStart: "2026-01-01",
            windowEnd: "2026-06-30",
            kpis: {
                totalMentors: 0,
                mentorsChangePct: 0,
                totalMentees: 0,
                menteesChangePct: 0,
                activeAssignments: 0,
                pairingCapacityPct: 0,
                avgKnowledgeScore: 0,
                scoreDeltaPts: 0,
                completedCycles: 0,
                onScheduleCompletionPct: 0,
            },
            monthly: [],
            domains: [],
            thematicAreas: [],
            cohorts: [],
        };
    }
}