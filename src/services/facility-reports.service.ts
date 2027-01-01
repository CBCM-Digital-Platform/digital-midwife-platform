import { apiClient } from "@/lib/api-client";
import {
  extractObjectReport,
  extractPaginatedReport,
  formatReportEndpointError,
} from "@/services/admin-reports.service";
import { ENDPOINTS } from "@/services/endpoints";
import type {
  FacilityCompletionLedgerData,
  FacilityCompletionLedgerRow,
  FacilityDepartmentRollupData,
  FacilityExportType,
  FacilityFunnelData,
  FacilityLiftGroupBy,
  FacilityLiftTrendsData,
  FacilityMentorPerformanceData,
  FacilityMentorPerformanceRow,
  FacilityOutcomeSummary,
  FacilityReportFilters,
  FacilityReportsBundle,
  FacilityRollupGroupBy,
  FacilitySessionAttendanceData,
  FacilitySessionAttendanceLogData,
  FacilitySessionAttendanceLogRow,
  FacilityTrendsData,
  ReportEndpointError,
  ReportPaginationMeta,
  ReportTrendInterval,
  SortOrder,
} from "@/types/report";

interface ReportObjectResponse<T> {
  success?: boolean;
  data?: T;
}

interface ReportListResponse<T> {
  success?: boolean;
  data?: T[];
  meta?: ReportPaginationMeta;
}

function buildFacilityParams(
  filters: FacilityReportFilters = {},
  extra: Record<string, string | number | undefined> = {}
): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  const add = (key: string, val: unknown) => {
    if (val === undefined || val === null) return;
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (!trimmed || trimmed === "ALL") return;
      params[key] = trimmed;
      return;
    }
    if (typeof val === "number") {
      if (!Number.isFinite(val) || val <= 0) return;
      params[key] = val;
    }
  };

  add("date_from", filters.date_from);
  add("date_to", filters.date_to);
  add("cycle_id", filters.cycle_id);
  add("thematic_area_id", filters.thematic_area_id);
  add("mentor_id", filters.mentor_id);
  add("department_unit", filters.department_unit);
  if (filters.session_format && filters.session_format !== "all") {
    add("session_format", filters.session_format);
  }
  add("search", filters.search);

  for (const [k, v] of Object.entries(extra)) {
    add(k, v);
  }
  return params;
}

const DEFAULT_META: ReportPaginationMeta = {
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 1,
};

export async function getFacilityOutcomeSummary(
  filters: FacilityReportFilters = {},
  token?: string
): Promise<FacilityOutcomeSummary> {
  const defaults: FacilityOutcomeSummary = {
    session_completion_rate: 0,
    avg_days_to_complete: null,
    facility_pass_rate: 0,
    aggregate_knowledge_lift: null,
    avg_osce_score: null,
    cohort_size: 0,
    unassigned_mentees: 0,
    mentor_capacity: {
      zero: 0,
      under_capacity: 0,
      at_capacity: 0,
      over_capacity: 0,
    },
  };
  const res = await apiClient.get<ReportObjectResponse<FacilityOutcomeSummary>>(
    ENDPOINTS.REPORTS.FACILITY.OUTCOME_SUMMARY,
    { params: buildFacilityParams(filters), token }
  );
  const extracted = extractObjectReport(res, defaults);
  return {
    ...extracted,
    mentor_capacity: {
      ...defaults.mentor_capacity,
      ...(extracted.mentor_capacity ?? {}),
    },
  };
}

export async function getFacilityLiftTrends(
  filters: FacilityReportFilters = {},
  groupBy: FacilityLiftGroupBy = "cycle",
  token?: string
): Promise<FacilityLiftTrendsData> {
  const defaults: FacilityLiftTrendsData = { group_by: groupBy, items: [] };
  const res = await apiClient.get<ReportObjectResponse<FacilityLiftTrendsData>>(
    ENDPOINTS.REPORTS.FACILITY.LIFT_TRENDS,
    { params: buildFacilityParams(filters, { group_by: groupBy }), token }
  );
  const extracted = extractObjectReport(res, defaults);
  return {
    group_by: extracted.group_by || groupBy,
    items: Array.isArray(extracted.items) ? extracted.items : [],
  };
}

export async function getFacilityTrends(
  filters: FacilityReportFilters = {},
  interval: ReportTrendInterval = "month",
  token?: string
): Promise<FacilityTrendsData> {
  const defaults: FacilityTrendsData = { interval, series: [] };
  const res = await apiClient.get<ReportObjectResponse<FacilityTrendsData>>(
    ENDPOINTS.REPORTS.FACILITY.TRENDS,
    { params: buildFacilityParams(filters, { interval }), token }
  );
  const extracted = extractObjectReport(res, defaults);
  return {
    interval: extracted.interval || interval,
    series: Array.isArray(extracted.series) ? extracted.series : [],
  };
}

export async function getFacilityFunnel(
  filters: FacilityReportFilters = {},
  token?: string
): Promise<FacilityFunnelData> {
  const defaults: FacilityFunnelData = {
    cohort_size: 0,
    stalled_mentee_count: 0,
    avg_days_waiting_stalled: null,
    funnel: [],
  };
  const res = await apiClient.get<ReportObjectResponse<FacilityFunnelData>>(
    ENDPOINTS.REPORTS.FACILITY.FUNNEL,
    { params: buildFacilityParams(filters), token }
  );
  const extracted = extractObjectReport(res, defaults);
  return {
    ...extracted,
    cohort_size: Number(extracted.cohort_size) || 0,
    stalled_mentee_count: Number(extracted.stalled_mentee_count) || 0,
    funnel: Array.isArray(extracted.funnel) ? extracted.funnel : [],
  };
}

export async function getFacilitySessionAttendance(
  filters: FacilityReportFilters = {},
  interval: ReportTrendInterval = "month",
  token?: string
): Promise<FacilitySessionAttendanceData> {
  const defaults: FacilitySessionAttendanceData = {
    session_format: filters.session_format ?? "all",
    by_modality: {},
    totals: { completed: 0, cancelled: 0, missed: 0 },
    adherence_over_time: [],
  };
  const res = await apiClient.get<
    ReportObjectResponse<FacilitySessionAttendanceData>
  >(ENDPOINTS.REPORTS.FACILITY.SESSION_ATTENDANCE, {
    params: buildFacilityParams(filters, { interval }),
    token,
  });
  const extracted = extractObjectReport(res, defaults);
  return {
    ...extracted,
    by_modality: extracted.by_modality ?? {},
    totals: {
      ...defaults.totals,
      ...(extracted.totals ?? {}),
    },
    adherence_over_time: Array.isArray(extracted.adherence_over_time)
      ? extracted.adherence_over_time
      : [],
  };
}

export async function getFacilitySessionAttendanceLog(
  filters: FacilityReportFilters = {},
  options: {
    page?: number;
    limit?: number;
    sort?: string;
    order?: SortOrder;
    token?: string;
  } = {}
): Promise<FacilitySessionAttendanceLogData> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const res = await apiClient.get<
    ReportListResponse<FacilitySessionAttendanceLogRow>
  >(ENDPOINTS.REPORTS.FACILITY.SESSION_ATTENDANCE_LOG, {
    params: buildFacilityParams(filters, {
      page,
      limit,
      ...(options.sort ? { sort: options.sort, order: options.order ?? "asc" } : {}),
    }),
    token: options.token,
  });
  return extractPaginatedReport<FacilitySessionAttendanceLogRow>(res, page, limit);
}

export async function getFacilityMentorPerformance(
  filters: FacilityReportFilters = {},
  options: {
    page?: number;
    limit?: number;
    sort?: string;
    order?: SortOrder;
    token?: string;
  } = {}
): Promise<FacilityMentorPerformanceData> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const res = await apiClient.get<
    ReportListResponse<FacilityMentorPerformanceRow>
  >(ENDPOINTS.REPORTS.FACILITY.MENTOR_PERFORMANCE, {
    params: buildFacilityParams(filters, {
      page,
      limit,
      ...(options.sort ? { sort: options.sort, order: options.order ?? "asc" } : {}),
    }),
    token: options.token,
  });
  return extractPaginatedReport<FacilityMentorPerformanceRow>(res, page, limit);
}

export async function getFacilityCompletionLedger(
  filters: FacilityReportFilters = {},
  options: {
    page?: number;
    limit?: number;
    sort?: string;
    order?: SortOrder;
    token?: string;
  } = {}
): Promise<FacilityCompletionLedgerData> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const res = await apiClient.get<
    ReportListResponse<FacilityCompletionLedgerRow>
  >(ENDPOINTS.REPORTS.FACILITY.COMPLETION_LEDGER, {
    params: buildFacilityParams(filters, {
      page,
      limit,
      ...(options.sort ? { sort: options.sort, order: options.order ?? "asc" } : {}),
    }),
    token: options.token,
  });
  return extractPaginatedReport<FacilityCompletionLedgerRow>(res, page, limit);
}

export async function getFacilityDepartmentRollup(
  filters: FacilityReportFilters = {},
  groupBy: FacilityRollupGroupBy = "thematic_area",
  token?: string
): Promise<FacilityDepartmentRollupData> {
  const defaults: FacilityDepartmentRollupData = { group_by: groupBy, items: [] };
  const res = await apiClient.get<
    ReportObjectResponse<FacilityDepartmentRollupData>
  >(ENDPOINTS.REPORTS.FACILITY.DEPARTMENT_ROLLUP, {
    params: buildFacilityParams(filters, { group_by: groupBy }),
    token,
  });
  const extracted = extractObjectReport(res, defaults);
  return {
    ...extracted,
    group_by: extracted.group_by || groupBy,
    items: Array.isArray(extracted.items) ? extracted.items : [],
  };
}

export async function exportFacilityReportCsv(
  type: FacilityExportType,
  filters: FacilityReportFilters = {}
): Promise<Blob> {
  return apiClient.getBlob(ENDPOINTS.REPORTS.FACILITY.EXPORT, {
    params: buildFacilityParams(filters, { type }),
  });
}

export async function getFacilityReportsBundle(
  filters: FacilityReportFilters = {},
  options: {
    liftGroupBy?: FacilityLiftGroupBy;
    trendInterval?: ReportTrendInterval;
    attendanceInterval?: ReportTrendInterval;
    rollupGroupBy?: FacilityRollupGroupBy;
    attendancePage?: number;
    attendanceSort?: string;
    attendanceOrder?: SortOrder;
    mentorPage?: number;
    mentorSort?: string;
    mentorOrder?: SortOrder;
    ledgerPage?: number;
    ledgerSort?: string;
    ledgerOrder?: SortOrder;
    token?: string;
  } = {}
): Promise<FacilityReportsBundle> {
  const errors: ReportEndpointError[] = [];
  const capture = <T,>(
    endpointLabel: string,
    promise: Promise<T>,
    fallback: T
  ): Promise<T> =>
    promise.catch((err) => {
      errors.push(formatReportEndpointError(endpointLabel, err));
      return fallback;
    });

  const liftGroupBy = options.liftGroupBy ?? "cycle";
  const trendInterval = options.trendInterval ?? "month";
  const attendanceInterval = options.attendanceInterval ?? "month";
  const rollupGroupBy = options.rollupGroupBy ?? "thematic_area";

  const [
    outcomeSummary,
    liftTrends,
    trends,
    funnel,
    sessionAttendance,
    sessionAttendanceLog,
    mentorPerformance,
    completionLedger,
    departmentRollup,
  ] = await Promise.all([
    capture(
      "outcome-summary",
      getFacilityOutcomeSummary(filters, options.token),
      {
        session_completion_rate: 0,
        avg_days_to_complete: null,
        facility_pass_rate: 0,
        aggregate_knowledge_lift: null,
        avg_osce_score: null,
        cohort_size: 0,
        unassigned_mentees: 0,
        mentor_capacity: {
          zero: 0,
          under_capacity: 0,
          at_capacity: 0,
          over_capacity: 0,
        },
      }
    ),
    capture(
      "lift-trends",
      getFacilityLiftTrends(filters, liftGroupBy, options.token),
      { group_by: liftGroupBy, items: [] }
    ),
    capture(
      "trends",
      getFacilityTrends(filters, trendInterval, options.token),
      { interval: trendInterval, series: [] }
    ),
    capture(
      "funnel",
      getFacilityFunnel(filters, options.token),
      {
        cohort_size: 0,
        stalled_mentee_count: 0,
        avg_days_waiting_stalled: null,
        funnel: [],
      }
    ),
    capture(
      "session-attendance",
      getFacilitySessionAttendance(filters, attendanceInterval, options.token),
      {
        session_format: filters.session_format ?? "all",
        by_modality: {},
        totals: { completed: 0, cancelled: 0, missed: 0 },
        adherence_over_time: [],
      }
    ),
    capture(
      "session-attendance-log",
      getFacilitySessionAttendanceLog(filters, {
        page: options.attendancePage ?? 1,
        sort: options.attendanceSort,
        order: options.attendanceOrder ?? "asc",
        token: options.token,
      }),
      { items: [], meta: DEFAULT_META }
    ),
    capture(
      "mentor-performance",
      getFacilityMentorPerformance(
        { ...filters, mentor_id: undefined },
        {
          page: options.mentorPage ?? 1,
          sort: options.mentorSort,
          order: options.mentorOrder ?? "asc",
          token: options.token,
        }
      ),
      { items: [], meta: DEFAULT_META }
    ),
    capture(
      "completion-ledger",
      getFacilityCompletionLedger(filters, {
        page: options.ledgerPage ?? 1,
        sort: options.ledgerSort,
        order: options.ledgerOrder ?? "asc",
        token: options.token,
      }),
      { items: [], meta: DEFAULT_META }
    ),
    capture(
      "department-rollup",
      getFacilityDepartmentRollup(filters, rollupGroupBy, options.token),
      { group_by: rollupGroupBy, items: [] }
    ),
  ]);

  return {
    outcomeSummary,
    liftTrends,
    trends,
    funnel,
    sessionAttendance,
    sessionAttendanceLog,
    mentorPerformance,
    completionLedger,
    departmentRollup,
    errors,
    refreshedAt: new Date().toISOString(),
  };
}
