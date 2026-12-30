export interface ReportPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type ReportTrendInterval = "month" | "quarter";
export type SortOrder = "asc" | "desc";

// ---------------------------------------------------------------------------
// Shared Funnel & Trend Items
// ---------------------------------------------------------------------------

export interface ReportFunnelStage {
  stage: string;
  count: number;
  avg_days_from_previous: number | null;
}

export interface ReportTrendPoint {
  period: string;
  interval: string;
  submissions: number;
  pass_rate: number;
  assessments_created: number;
  assessments_completed: number;
  completion_rate: number;
}

// ---------------------------------------------------------------------------
// Super Admin Reports (/api/v1/reports/admin/*)
// ---------------------------------------------------------------------------

export interface AdminReportFilters {
  date_from?: string;
  date_to?: string;
  cycle_id?: number;
  region?: string;
  zone_or_subcity?: string;
  woreda?: string;
  facility_id?: number;
  thematic_area_id?: number;
  cadre?: string;
  search?: string;
}

export type AdminOutcomeGroupBy = "thematic_area" | "region" | "cycle";
export type AdminExportType =
  | "learning_outcomes"
  | "funnel"
  | "assessment_failures"
  | "osce_failures"
  | "facility_comparison"
  | "certification_ledger";

export interface AdminOutcomeSummary {
  avg_knowledge_lift: number | null;
  avg_osce_score: number | null;
  competency_pass_rate: number;
  avg_days_to_complete: number | null;
  cohort_size: number;
  assessment_count: number;
}

export interface AdminLearningOutcomeItem {
  group_by: string;
  group_key: string | number | null;
  group_label: string | null;
  assessment_count: number;
  avg_pre_score: number | null;
  avg_post_score: number | null;
  avg_knowledge_lift: number | null;
}

export interface AdminLearningOutcomesData {
  group_by: string;
  items: AdminLearningOutcomeItem[];
}

export interface AdminTrendsData {
  interval: string;
  series: ReportTrendPoint[];
}

export interface AdminTheoryVsPractical {
  avg_theory_score: number | null;
  avg_practical_score: number | null;
  theory_practical_gap: number | null;
  theory_assessment_count: number;
  practical_assessment_count: number;
}

export interface AdminFunnelData {
  cohort_size: number;
  funnel: ReportFunnelStage[];
}

export interface AdminAssessmentFailureItem {
  question_id: number;
  question_text: string;
  exam_id: number;
  thematic_area_id: number | null;
  attempt_count: number;
  wrong_count: number;
  wrong_answer_rate: number;
}

export interface AdminAssessmentFailuresData {
  total: number;
  items: AdminAssessmentFailureItem[];
}

export interface AdminOsceFailureItem {
  checklist_item_id: number;
  item_text: string;
  is_critical: boolean;
  procedure: string | null;
  practical_checklist_id: number | null;
  fail_count: number;
  evaluation_count: number;
  fail_rate: number;
}

export interface AdminOsceFailuresData {
  total: number;
  items: AdminOsceFailureItem[];
}

export interface AdminFacilityComparisonRow {
  facility_id: number;
  facility_name: string;
  mentee_count: number;
  completion_rate: number;
  avg_knowledge_lift: number | null;
  avg_osce_score: number | null;
  pass_cert_rate: number;
  overdue_stalled_rate: number;
  stalled_mentee_count: number;
  avg_days_waiting_stalled: number | null;
  variance_vs_benchmark: Record<string, number | null>;
}

export interface AdminFacilityComparisonData {
  items: AdminFacilityComparisonRow[];
  meta: ReportPaginationMeta;
}

export type CertificationLedgerStatus =
  | "Passed"
  | "Cert Ready"
  | "Needs Remediation"
  | "Incomplete";

export interface AdminCertificationLedgerRow {
  mentee_id: number;
  mentee_name: string | null;
  license_registration_id: string | null;
  facility_name: string | null;
  thematic_area: string | null;
  theory_score: number | null;
  practical_score: number | null;
  composite_score: number | null;
  completion_date: string | null;
  status: CertificationLedgerStatus;
  cert_or_cpd_status: string;
}

export interface AdminCertificationLedgerData {
  items: AdminCertificationLedgerRow[];
  meta: ReportPaginationMeta;
}

export interface ReportEndpointError {
  endpoint: string;
  status?: number;
  message: string;
}

export interface AdminReportsBundle {
  outcomeSummary: AdminOutcomeSummary;
  learningOutcomes: AdminLearningOutcomesData;
  trends: AdminTrendsData;
  theoryVsPractical: AdminTheoryVsPractical;
  funnel: AdminFunnelData;
  assessmentFailures: AdminAssessmentFailuresData;
  osceFailures: AdminOsceFailuresData;
  facilityComparison: AdminFacilityComparisonData;
  certificationLedger: AdminCertificationLedgerData;
  errors?: ReportEndpointError[];
  refreshedAt: string;
}

// ---------------------------------------------------------------------------
// Facility Admin Reports (/api/v1/reports/facility/*)
// ---------------------------------------------------------------------------

export type FacilitySessionFormatFilter = "all" | "in_person" | "virtual";
export type FacilityLiftGroupBy = "cycle" | "thematic_area";
export type FacilityRollupGroupBy = "thematic_area" | "department_unit";
export type FacilityExportType =
  | "lift_trends"
  | "funnel"
  | "session_attendance"
  | "session_attendance_log"
  | "mentor_performance"
  | "completion_ledger"
  | "department_rollup";

export interface FacilityReportFilters {
  date_from?: string;
  date_to?: string;
  cycle_id?: number;
  thematic_area_id?: number;
  mentor_id?: number;
  department_unit?: string;
  session_format?: FacilitySessionFormatFilter;
  search?: string;
}

export interface FacilityOutcomeSummary {
  session_completion_rate: number;
  avg_days_to_complete: number | null;
  facility_pass_rate: number;
  aggregate_knowledge_lift: number | null;
  avg_osce_score: number | null;
  cohort_size: number;
  unassigned_mentees: number;
  mentor_capacity: {
    zero: number;
    under_capacity: number;
    at_capacity: number;
    over_capacity: number;
  };
}

export interface FacilityLiftTrendItem {
  group_by: string;
  group_key: string | number | null;
  group_label: string | null;
  assessment_count: number;
  avg_knowledge_lift: number | null;
  avg_osce_score: number | null;
  pass_cert_ready_rate: number;
}

export interface FacilityLiftTrendsData {
  group_by: string;
  items: FacilityLiftTrendItem[];
}

export interface FacilityTrendsData {
  interval: string;
  series: ReportTrendPoint[];
}

export interface FacilityFunnelData {
  cohort_size: number;
  stalled_mentee_count: number;
  avg_days_waiting_stalled: number | null;
  funnel: ReportFunnelStage[];
}

export interface FacilityModalityCounts {
  completed: number;
  cancelled: number;
  missed: number;
  other: number;
}

export interface FacilityAdherencePoint {
  period: string;
  scheduled: number;
  completed: number;
  cancelled: number;
  missed: number;
  adherence_rate: number;
}

export interface FacilitySessionAttendanceData {
  session_format: string;
  by_modality: Record<string, FacilityModalityCounts>;
  totals: {
    completed: number;
    cancelled: number;
    missed: number;
  };
  adherence_over_time: FacilityAdherencePoint[];
}

export interface FacilitySessionAttendanceLogRow {
  id: number;
  date: string | null;
  mentor_id: number | null;
  mentor_name: string | null;
  mentee_id: number | null;
  mentee_name: string | null;
  format: string | null;
  status: string | null;
  duration_minutes: number | null;
}

export interface FacilitySessionAttendanceLogData {
  items: FacilitySessionAttendanceLogRow[];
  meta: ReportPaginationMeta;
}

export interface FacilityMentorPerformanceRow {
  mentor_id: number | null;
  mentor_name: string | null;
  session_completion_rate: number;
  avg_days_to_unlock_post_exam: number | null;
  avg_days_to_review_osce: number | null;
  overdue_action_count: number;
  sessions_total: number;
  sessions_completed: number;
}

export interface FacilityMentorPerformanceData {
  items: FacilityMentorPerformanceRow[];
  meta: ReportPaginationMeta;
}

export type FacilityCompletionStatus =
  | "passed"
  | "cert_ready"
  | "needs_remediation"
  | "incomplete";

export interface FacilityCompletionLedgerRow {
  mentee_id: number;
  mentee_name: string | null;
  department_unit: string | null;
  mentor_id: number | null;
  mentor_name: string | null;
  cycle_id: number | null;
  cycle_name: string | null;
  thematic_area_id: number | null;
  thematic_area: string | null;
  final_status: FacilityCompletionStatus;
  completion_date: string | null;
}

export interface FacilityCompletionLedgerData {
  items: FacilityCompletionLedgerRow[];
  meta: ReportPaginationMeta;
}

export interface FacilityDepartmentRollupItem {
  group_by: string;
  group_key: string | number | null;
  group_label: string | null;
  mentee_count: number;
  pass_rate: number;
  completion_rate: number;
  score_bands: {
    "0-49": number;
    "50-69": number;
    "70-84": number;
    "85-100": number;
  };
}

export interface FacilityDepartmentRollupData {
  group_by: string;
  notes?: string;
  items: FacilityDepartmentRollupItem[];
}

export interface FacilityReportsBundle {
  outcomeSummary: FacilityOutcomeSummary;
  liftTrends: FacilityLiftTrendsData;
  trends: FacilityTrendsData;
  funnel: FacilityFunnelData;
  sessionAttendance: FacilitySessionAttendanceData;
  sessionAttendanceLog: FacilitySessionAttendanceLogData;
  mentorPerformance: FacilityMentorPerformanceData;
  completionLedger: FacilityCompletionLedgerData;
  departmentRollup: FacilityDepartmentRollupData;
  errors?: ReportEndpointError[];
  refreshedAt: string;
}
