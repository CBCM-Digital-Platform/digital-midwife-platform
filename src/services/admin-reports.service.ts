import { apiClient, ApiError } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import type {
  AdminAssessmentFailuresData,
  AdminCertificationLedgerData,
  AdminCertificationLedgerRow,
  AdminExportType,
  AdminFacilityComparisonData,
  AdminFacilityComparisonRow,
  AdminFunnelData,
  AdminLearningOutcomesData,
  AdminOsceFailuresData,
  AdminOutcomeGroupBy,
  AdminOutcomeSummary,
  AdminReportFilters,
  AdminReportsBundle,
  AdminTheoryVsPractical,
  AdminTrendsData,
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

function buildFilterParams(
  filters: AdminReportFilters = {},
  extra: Record<string, string | number | boolean | undefined> = {}
): Record<string, string | number | boolean> {
  const params: Record<string, string | number | boolean> = {};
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
      return;
    }
    if (typeof val === "boolean") {
      params[key] = val;
    }
  };

  add("date_from", filters.date_from);
  add("date_to", filters.date_to);
  add("cycle_id", filters.cycle_id);
  add("region", filters.region);
  add("zone_or_subcity", filters.zone_or_subcity);
  add("woreda", filters.woreda);
  add("facility_id", filters.facility_id);
  add("thematic_area_id", filters.thematic_area_id);
  add("cadre", filters.cadre);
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

export function extractObjectReport<T extends object>(
  raw: unknown,
  defaults: T
): T {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...defaults };
  }
  const root = raw as Record<string, unknown>;
  let payload: Record<string, unknown> | null = null;

  if (root.data && typeof root.data === "object" && !Array.isArray(root.data)) {
    const inner = root.data as Record<string, unknown>;
    if (inner.data && typeof inner.data === "object" && !Array.isArray(inner.data)) {
      payload = inner.data as Record<string, unknown>;
    } else {
      payload = inner;
    }
  } else if (!("success" in root) || Object.keys(root).some((k) => k in defaults)) {
    payload = root;
  }

  if (!payload) {
    return { ...defaults };
  }
  return {
    ...defaults,
    ...(payload as Partial<T>),
  };
}

export function extractPaginatedReport<T>(
  raw: unknown,
  fallbackPage = 1,
  fallbackLimit = 20
): { items: T[]; meta: ReportPaginationMeta } {
  const root = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const dataVal = root.data !== undefined ? root.data : root;
  const dataObj = (
    dataVal && typeof dataVal === "object" && !Array.isArray(dataVal) ? dataVal : {}
  ) as Record<string, unknown>;

  const items: T[] = Array.isArray(dataVal)
    ? (dataVal as T[])
    : Array.isArray(dataObj.data)
      ? (dataObj.data as T[])
      : Array.isArray(dataObj.items)
        ? (dataObj.items as T[])
        : Array.isArray(dataObj.rows)
          ? (dataObj.rows as T[])
          : Array.isArray(dataObj.results)
            ? (dataObj.results as T[])
            : Array.isArray(dataObj.records)
              ? (dataObj.records as T[])
              : Array.isArray(root.items)
                ? (root.items as T[])
                : Array.isArray(root.rows)
                  ? (root.rows as T[])
                  : [];

  const hasNonEmptyObj = (val: unknown): val is Record<string, unknown> =>
    Boolean(val && typeof val === "object" && !Array.isArray(val) && Object.keys(val).length > 0);

  const metaRoot = (
    hasNonEmptyObj(root.meta)
      ? root.meta
      : hasNonEmptyObj(dataObj.meta)
        ? dataObj.meta
        : dataObj
  ) as Record<string, unknown>;
  const nestedPag = (
    metaRoot.pagination && typeof metaRoot.pagination === "object"
      ? metaRoot.pagination
      : metaRoot
  ) as Record<string, unknown>;

  const page =
    Number(
      nestedPag.page ??
        nestedPag.currentPage ??
        nestedPag.current_page ??
        dataObj.page
    ) || fallbackPage;
  const limit =
    Number(
      nestedPag.limit ??
        nestedPag.perPage ??
        nestedPag.per_page ??
        dataObj.limit
    ) || fallbackLimit;
  const rawTotal =
    nestedPag.total ??
    nestedPag.totalItems ??
    nestedPag.total_items ??
    nestedPag.totalCount ??
    nestedPag.count ??
    dataObj.total ??
    root.total;
  const total =
    rawTotal !== undefined && rawTotal !== null && Number.isFinite(Number(rawTotal))
      ? Number(rawTotal)
      : items.length;
  const rawTotalPages =
    nestedPag.totalPages ?? nestedPag.total_pages ?? dataObj.totalPages;
  const totalPages =
    rawTotalPages !== undefined &&
    rawTotalPages !== null &&
    Number.isFinite(Number(rawTotalPages)) &&
    Number(rawTotalPages) > 0
      ? Number(rawTotalPages)
      : Math.max(1, Math.ceil(total / Math.max(1, limit)));

  return {
    items,
    meta: { page, limit, total, totalPages },
  };
}

export function formatReportEndpointError(
  endpoint: string,
  err: unknown
): ReportEndpointError {
  if (err instanceof ApiError) {
    return {
      endpoint,
      status: err.status,
      message: err.message,
    };
  }
  return {
    endpoint,
    status: (err as { status?: number } | undefined)?.status,
    message: err instanceof Error ? err.message : "Failed to load report section.",
  };
}

export async function getAdminOutcomeSummary(
  filters: AdminReportFilters = {},
  token?: string
): Promise<AdminOutcomeSummary> {
  const defaults: AdminOutcomeSummary = {
    avg_knowledge_lift: null,
    avg_osce_score: null,
    competency_pass_rate: 0,
    avg_days_to_complete: null,
    cohort_size: 0,
    assessment_count: 0,
  };
  const res = await apiClient.get<ReportObjectResponse<AdminOutcomeSummary>>(
    ENDPOINTS.REPORTS.ADMIN.OUTCOME_SUMMARY,
    { params: buildFilterParams(filters), token }
  );
  return extractObjectReport(res, defaults);
}

export async function getAdminLearningOutcomes(
  filters: AdminReportFilters = {},
  groupBy: AdminOutcomeGroupBy = "thematic_area",
  token?: string
): Promise<AdminLearningOutcomesData> {
  const defaults: AdminLearningOutcomesData = { group_by: groupBy, items: [] };
  const res = await apiClient.get<ReportObjectResponse<AdminLearningOutcomesData>>(
    ENDPOINTS.REPORTS.ADMIN.LEARNING_OUTCOMES,
    { params: buildFilterParams(filters, { group_by: groupBy }), token }
  );
  const extracted = extractObjectReport(res, defaults);
  return {
    group_by: extracted.group_by || groupBy,
    items: Array.isArray(extracted.items) ? extracted.items : [],
  };
}

export async function getAdminTrends(
  filters: AdminReportFilters = {},
  interval: ReportTrendInterval = "month",
  token?: string
): Promise<AdminTrendsData> {
  const defaults: AdminTrendsData = { interval, series: [] };
  const res = await apiClient.get<ReportObjectResponse<AdminTrendsData>>(
    ENDPOINTS.REPORTS.ADMIN.TRENDS,
    { params: buildFilterParams(filters, { interval }), token }
  );
  const extracted = extractObjectReport(res, defaults);
  return {
    interval: extracted.interval || interval,
    series: Array.isArray(extracted.series) ? extracted.series : [],
  };
}

export async function getAdminTheoryVsPractical(
  filters: AdminReportFilters = {},
  token?: string
): Promise<AdminTheoryVsPractical> {
  const defaults: AdminTheoryVsPractical = {
    avg_theory_score: null,
    avg_practical_score: null,
    theory_practical_gap: null,
    theory_assessment_count: 0,
    practical_assessment_count: 0,
  };
  const res = await apiClient.get<ReportObjectResponse<AdminTheoryVsPractical>>(
    ENDPOINTS.REPORTS.ADMIN.THEORY_VS_PRACTICAL,
    { params: buildFilterParams(filters), token }
  );
  return extractObjectReport(res, defaults);
}

export async function getAdminFunnel(
  filters: AdminReportFilters = {},
  token?: string
): Promise<AdminFunnelData> {
  const defaults: AdminFunnelData = { cohort_size: 0, funnel: [] };
  const res = await apiClient.get<ReportObjectResponse<AdminFunnelData>>(
    ENDPOINTS.REPORTS.ADMIN.FUNNEL,
    { params: buildFilterParams(filters), token }
  );
  const extracted = extractObjectReport(res, defaults);
  return {
    cohort_size: Number(extracted.cohort_size) || 0,
    funnel: Array.isArray(extracted.funnel) ? extracted.funnel : [],
  };
}

export async function getAdminAssessmentFailures(
  filters: AdminReportFilters = {},
  token?: string
): Promise<AdminAssessmentFailuresData> {
  const defaults: AdminAssessmentFailuresData = { total: 0, items: [] };
  const res = await apiClient.get<ReportObjectResponse<AdminAssessmentFailuresData>>(
    ENDPOINTS.REPORTS.ADMIN.ASSESSMENT_FAILURES,
    { params: buildFilterParams(filters), token }
  );
  const extracted = extractObjectReport(res, defaults);
  const items = Array.isArray(extracted.items) ? extracted.items : [];
  return {
    total: Number(extracted.total) || items.length,
    items,
  };
}

export async function getAdminOsceFailures(
  filters: AdminReportFilters = {},
  criticalOnly = true,
  token?: string
): Promise<AdminOsceFailuresData> {
  const defaults: AdminOsceFailuresData = { total: 0, items: [] };
  const res = await apiClient.get<ReportObjectResponse<AdminOsceFailuresData>>(
    ENDPOINTS.REPORTS.ADMIN.OSCE_FAILURES,
    {
      params: buildFilterParams(filters, {
        critical_only: criticalOnly ? "true" : "false",
      }),
      token,
    }
  );
  const extracted = extractObjectReport(res, defaults);
  const items = Array.isArray(extracted.items) ? extracted.items : [];
  return {
    total: Number(extracted.total) || items.length,
    items,
  };
}

export async function getAdminFacilityComparison(
  filters: AdminReportFilters = {},
  options: {
    page?: number;
    limit?: number;
    sort?: string;
    order?: SortOrder;
    token?: string;
  } = {}
): Promise<AdminFacilityComparisonData> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const res = await apiClient.get<ReportListResponse<AdminFacilityComparisonRow>>(
    ENDPOINTS.REPORTS.ADMIN.FACILITY_COMPARISON,
    {
      params: buildFilterParams(filters, {
        page,
        limit,
        ...(options.sort ? { sort: options.sort, order: options.order ?? "asc" } : {}),
      }),
      token: options.token,
    }
  );
  return extractPaginatedReport<AdminFacilityComparisonRow>(res, page, limit);
}

export async function getAdminCertificationLedger(
  filters: AdminReportFilters = {},
  options: {
    page?: number;
    limit?: number;
    sort?: string;
    order?: SortOrder;
    token?: string;
  } = {}
): Promise<AdminCertificationLedgerData> {
  const page = options.page ?? 1;
  const limit = options.limit ?? 20;
  const res = await apiClient.get<ReportListResponse<AdminCertificationLedgerRow>>(
    ENDPOINTS.REPORTS.ADMIN.CERTIFICATION_LEDGER,
    {
      params: buildFilterParams(filters, {
        page,
        limit,
        ...(options.sort ? { sort: options.sort, order: options.order ?? "asc" } : {}),
      }),
      token: options.token,
    }
  );
  const extracted = extractPaginatedReport<
    AdminCertificationLedgerRow & Record<string, unknown>
  >(res, page, limit);
  return {
    meta: extracted.meta,
    items: extracted.items.map((row) => ({
      ...row,
      practical_score:
        (row.practical_score ??
          row.osce_score ??
          row.avg_osce_score ??
          row.practicalScore ??
          row.practical ??
          null) as number | null,
    })),
  };
}

export async function exportAdminReportCsv(
  type: AdminExportType,
  filters: AdminReportFilters = {}
): Promise<Blob> {
  return apiClient.getBlob(ENDPOINTS.REPORTS.ADMIN.EXPORT, {
    params: buildFilterParams(filters, { type }),
  });
}

export async function getAdminReportsBundle(
  filters: AdminReportFilters = {},
  options: {
    outcomeGroupBy?: AdminOutcomeGroupBy;
    trendInterval?: ReportTrendInterval;
    osceCriticalOnly?: boolean;
    facilityPage?: number;
    facilitySort?: string;
    facilityOrder?: SortOrder;
    ledgerPage?: number;
    ledgerSort?: string;
    ledgerOrder?: SortOrder;
    token?: string;
  } = {}
): Promise<AdminReportsBundle> {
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

  const outcomeGroupBy = options.outcomeGroupBy ?? "thematic_area";
  const trendInterval = options.trendInterval ?? "month";
  const osceCriticalOnly = options.osceCriticalOnly ?? false;

  const [
    outcomeSummary,
    learningOutcomes,
    trends,
    theoryVsPractical,
    funnel,
    assessmentFailures,
    osceFailures,
    facilityComparison,
    certificationLedger,
  ] = await Promise.all([
    capture(
      "outcome-summary",
      getAdminOutcomeSummary(filters, options.token),
      {
        avg_knowledge_lift: null,
        avg_osce_score: null,
        competency_pass_rate: 0,
        avg_days_to_complete: null,
        cohort_size: 0,
        assessment_count: 0,
      }
    ),
    capture(
      "learning-outcomes",
      getAdminLearningOutcomes(filters, outcomeGroupBy, options.token),
      { group_by: outcomeGroupBy, items: [] }
    ),
    capture(
      "trends",
      getAdminTrends(filters, trendInterval, options.token),
      { interval: trendInterval, series: [] }
    ),
    capture(
      "theory-vs-practical",
      getAdminTheoryVsPractical(filters, options.token),
      {
        avg_theory_score: null,
        avg_practical_score: null,
        theory_practical_gap: null,
        theory_assessment_count: 0,
        practical_assessment_count: 0,
      }
    ),
    capture(
      "funnel",
      getAdminFunnel(filters, options.token),
      { cohort_size: 0, funnel: [] }
    ),
    capture(
      "assessment-failures",
      getAdminAssessmentFailures(filters, options.token),
      { total: 0, items: [] }
    ),
    capture(
      "osce-failures",
      getAdminOsceFailures(filters, osceCriticalOnly, options.token),
      { total: 0, items: [] }
    ),
    capture(
      "facility-comparison",
      getAdminFacilityComparison(
        { ...filters, facility_id: undefined },
        {
          page: options.facilityPage ?? 1,
          sort: options.facilitySort,
          order: options.facilityOrder ?? "asc",
          token: options.token,
        }
      ),
      { items: [], meta: DEFAULT_META }
    ),
    capture(
      "certification-ledger",
      getAdminCertificationLedger(filters, {
        page: options.ledgerPage ?? 1,
        sort: options.ledgerSort,
        order: options.ledgerOrder ?? "asc",
        token: options.token,
      }),
      { items: [], meta: DEFAULT_META }
    ),
  ]);

  return {
    outcomeSummary,
    learningOutcomes,
    trends,
    theoryVsPractical,
    funnel,
    assessmentFailures,
    osceFailures,
    facilityComparison,
    certificationLedger,
    errors,
    refreshedAt: new Date().toISOString(),
  };
}
