export type ReportPeriod = "DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY";
export type CohortStatus = "COMPLETED" | "IN_PROGRESS" | "SCHEDULED";

export interface ReportKpis {
    totalMentors: number;
    mentorsChangePct: number; // vs previous cycle
    totalMentees: number;
    menteesChangePct: number; // new enrollments
    activeAssignments: number;
    pairingCapacityPct: number;
    avgKnowledgeScore: number;
    scoreDeltaPts: number; // pre vs post cohort delta
    completedCycles: number;
    onScheduleCompletionPct: number;
}

export interface MonthlyTrend {
    month: string;
    code: string; // e.g. "M01"
    mentors: number;
    mentees: number;
    assignments: number;
    assessments: number;
    avgScore: number;
    peak?: boolean;
}

export interface DomainBreakdown {
    domain: string;
    mentees: number;
    sessions: number;
    avgScore: number;
}

export interface CohortRecord {
    id: string;
    facility: string;
    domain: string;
    leadMentor: string;
    mentees: number;
    sessions: number;
    preScore: number | null;
    postScore: number | null;
    status: CohortStatus;
}

export interface ReportsData {
    refreshedAt: string;
    windowStart: string; // ISO date
    windowEnd: string;
    kpis: ReportKpis;
    monthly: MonthlyTrend[];
    domains: DomainBreakdown[];
    thematicAreas: string[];
    cohorts: CohortRecord[];
}

export interface AnalyticsDashboardMetrics {
    users: { total: number; active: number; inactive: number };
    mentors: { total: number; active: number };
    mentees: { total: number; active: number };
    assignments: { total: number; active: number };
    assessments: { total: number; finalized: number; draft: number };
    progress: { total_snapshots: number };
    facilities: { total: number; active: number };
    cycles: { total: number; active: number };
    learning: { total_modules: number };
}

export interface ActivitySummary {
    total_events: number;
    success: number;
    failure: number;
    denied: number;
    period: { start: string | null; end: string | null };
}

export interface LearningProgressMetrics {
    total_progress_records: number;
    total_modules: number;
}

export interface ActivityLogRecord {
    id: number;
    actor_id: number | null;
    facility_id: number | null;
    action: string;
    entity_type: string;
    entity_id: number | null;
    details: string | null;
    ip_address: string | null;
    user_agent: string | null;
    created_at: string;
}

export interface SuperAdminReportData {
    dashboard: AnalyticsDashboardMetrics;
    activitySummary: ActivitySummary;
    learningProgress: LearningProgressMetrics;
    activityLogs: ActivityLogRecord[];
    activityLogTotal: number;
    refreshedAt: string;
}