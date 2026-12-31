"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  RotateCcw,
  TrendingUp,
} from "lucide-react";
import type { Facility } from "@/types/facility";
import type {
  AdminCertificationLedgerData,
  AdminExportType,
  AdminFacilityComparisonData,
  AdminOutcomeGroupBy,
  AdminReportFilters,
  AdminReportsBundle,
  ReportTrendInterval,
  SortOrder,
} from "@/types/report";
import type { ThematicArea } from "@/types/thematic-area";
import {
  exportAdminReportCsv,
  getAdminCertificationLedger,
  getAdminFacilityComparison,
  getAdminLearningOutcomes,
  getAdminOsceFailures,
  getAdminReportsBundle,
  getAdminTrends,
} from "@/services/admin-reports.service";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import {
  FunnelStageList,
  PaginationBar,
  SortableHeader,
  TableSearchInput,
  TrendSeriesTable,
  fmtDateShort,
  fmtInt,
  fmtNum,
  fmtPct,
  fmtSignedLift,
  triggerCsvDownload,
} from "@/components/Reports/ReportVisuals";

interface SuperAdminReportsViewProps {
  facilities: Facility[];
  thematicAreas: ThematicArea[];
  initialBundle: AdminReportsBundle;
}

type AdminReportTab =
  | "outcomes"
  | "comparison"
  | "diagnostics"
  | "ledger";

const EXPORT_OPTIONS: Array<{ value: AdminExportType; label: string }> = [
  { value: "certification_ledger", label: "Mentee Results & Certificates" },
  { value: "facility_comparison", label: "Facility Comparison" },
  { value: "learning_outcomes", label: "Pre vs. Post Exam Improvement" },
  { value: "funnel", label: "Mentee Progress Steps" },
  { value: "assessment_failures", label: "Most-Missed Exam Questions" },
  { value: "osce_failures", label: "Most-Missed Practical Steps" },
];

const LEDGER_STATUS_STYLE: Record<string, string> = {
  Passed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  "Cert Ready": "bg-green-100 text-[#194611] border-emerald-300",
  "Needs Remediation": "bg-amber-50 text-amber-800 border-amber-200",
  Incomplete: "bg-gray-100 text-gray-600 border-gray-200",
};

export function SuperAdminReportsView({
  facilities,
  thematicAreas,
  initialBundle,
}: SuperAdminReportsViewProps) {
  const [activeTab, setActiveTab] = useState<AdminReportTab>("outcomes");
  const [bundle, setBundle] = useState<AdminReportsBundle>(initialBundle);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Shared Admin Report Filters
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [region, setRegion] = useState<string>("ALL");
  const [facilityId, setFacilityId] = useState<string>("ALL");
  const [thematicAreaId, setThematicAreaId] = useState<string>("ALL");
  const [search, setSearch] = useState("");

  // Section-specific controls
  const [outcomeGroupBy, setOutcomeGroupBy] =
    useState<AdminOutcomeGroupBy>("thematic_area");
  const [trendInterval, setTrendInterval] = useState<ReportTrendInterval>("month");
  const [osceCriticalOnly, setOsceCriticalOnly] = useState(false);

  // Facility comparison table state
  const [comparisonData, setComparisonData] =
    useState<AdminFacilityComparisonData>(initialBundle.facilityComparison);
  const [compSort, setCompSort] = useState<string | undefined>(undefined);
  const [compOrder, setCompOrder] = useState<SortOrder>("asc");

  // Certification ledger table state
  const [ledgerData, setLedgerData] = useState<AdminCertificationLedgerData>(
    initialBundle.certificationLedger
  );
  const [ledgerSort, setLedgerSort] = useState<string | undefined>(undefined);
  const [ledgerOrder, setLedgerOrder] = useState<SortOrder>("asc");

  // Export state
  const [exportType, setExportType] =
    useState<AdminExportType>("certification_ledger");
  const [isExporting, setIsExporting] = useState(false);

  const isFirstRender = useRef(true);

  const regionsList = useMemo(() => {
    const set = new Set<string>();
    facilities.forEach((f) => {
      if (f.region?.trim()) set.add(f.region.trim());
    });
    return Array.from(set).sort();
  }, [facilities]);

  const areaNameById = useMemo(() => {
    const map = new Map<string, string>();
    thematicAreas.forEach((a) => {
      if (a.id && a.name) map.set(String(a.id), a.name);
    });
    return map;
  }, [thematicAreas]);

  const filteredFacilities = useMemo(() => {
    if (region === "ALL") return facilities;
    return facilities.filter(
      (f) => f.region?.trim().toLowerCase() === region.trim().toLowerCase()
    );
  }, [facilities, region]);

  const activeFilters: AdminReportFilters = useMemo(
    () => ({
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      region: region !== "ALL" ? region : undefined,
      facility_id: facilityId !== "ALL" ? Number(facilityId) : undefined,
      thematic_area_id:
        thematicAreaId !== "ALL" ? Number(thematicAreaId) : undefined,
      search: search.trim() || undefined,
    }),
    [dateFrom, dateTo, region, facilityId, thematicAreaId, search]
  );

  // Re-fetch full bundle helper (shared across filter updates, manual refresh, and SSR recovery)
  const refreshBundle = async (filters: AdminReportFilters) => {
    setIsRefreshing(true);
    setFetchError(null);
    try {
      const next = await getAdminReportsBundle(filters, {
        outcomeGroupBy,
        trendInterval,
        osceCriticalOnly,
        facilitySort: compSort,
        facilityOrder: compOrder,
        ledgerSort,
        ledgerOrder,
      });
      setBundle(next);
      setComparisonData(next.facilityComparison);
      setLedgerData(next.certificationLedger);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to refresh admin reports."
      );
    } finally {
      setIsRefreshing(false);
    }
  };

  // Re-fetch on mount if SSR reported errors (e.g., expired SSR token or cold start),
  // and whenever global filters change (debounced for search).
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      if (initialBundle.errors && initialBundle.errors.length > 0) {
        void refreshBundle(activeFilters);
      }
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      if (!active) return;
      await refreshBundle(activeFilters);
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFilters]);

  const handleOutcomeGroupChange = async (groupBy: AdminOutcomeGroupBy) => {
    setOutcomeGroupBy(groupBy);
    setFetchError(null);
    try {
      const next = await getAdminLearningOutcomes(activeFilters, groupBy);
      setBundle((prev) => ({ ...prev, learningOutcomes: next }));
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load learning outcomes."
      );
    }
  };

  const handleTrendIntervalChange = async (interval: ReportTrendInterval) => {
    setTrendInterval(interval);
    setFetchError(null);
    try {
      const next = await getAdminTrends(activeFilters, interval);
      setBundle((prev) => ({ ...prev, trends: next }));
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load performance trends."
      );
    }
  };

  const handleOsceCriticalToggle = async (criticalOnly: boolean) => {
    setOsceCriticalOnly(criticalOnly);
    setFetchError(null);
    try {
      const next = await getAdminOsceFailures(activeFilters, criticalOnly);
      setBundle((prev) => ({ ...prev, osceFailures: next }));
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load OSCE step failures."
      );
    }
  };

  const loadComparisonPage = async (
    page: number,
    sort = compSort,
    order = compOrder
  ) => {
    setFetchError(null);
    try {
      const next = await getAdminFacilityComparison(activeFilters, {
        page,
        sort,
        order,
      });
      setComparisonData(next);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load facility comparison."
      );
    }
  };

  const handleCompSort = (field: string) => {
    const nextOrder: SortOrder =
      compSort === field && compOrder === "asc" ? "desc" : "asc";
    setCompSort(field);
    setCompOrder(nextOrder);
    void loadComparisonPage(1, field, nextOrder);
  };

  const loadLedgerPage = async (
    page: number,
    sort = ledgerSort,
    order = ledgerOrder
  ) => {
    setFetchError(null);
    try {
      const next = await getAdminCertificationLedger(activeFilters, {
        page,
        sort,
        order,
      });
      setLedgerData(next);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load certification ledger."
      );
    }
  };

  const handleLedgerSort = (field: string) => {
    const nextOrder: SortOrder =
      ledgerSort === field && ledgerOrder === "asc" ? "desc" : "asc";
    setLedgerSort(field);
    setLedgerOrder(nextOrder);
    void loadLedgerPage(1, field, nextOrder);
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    setFetchError(null);
    try {
      const blob = await exportAdminReportCsv(exportType, activeFilters);
      triggerCsvDownload(blob, `admin-${exportType}-report.csv`);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to export CSV report."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleTabChange = (nextTab: AdminReportTab) => {
    setActiveTab(nextTab);
    if (search) setSearch("");
  };

  const handleResetFilters = () => {
    setDateFrom("");
    setDateTo("");
    setRegion("ALL");
    setFacilityId("ALL");
    setThematicAreaId("ALL");
    setSearch("");
  };

  const { outcomeSummary, learningOutcomes, trends, theoryVsPractical, funnel, assessmentFailures, osceFailures } =
    bundle;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* 1. HEADER */}
      <PageHeader
        title="Program Reports"
        description="Track mentee learning progress, exam pass rates, facility performance, and certification across all facilities."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={exportType}
              onChange={(e) => setExportType(e.target.value as AdminExportType)}
              aria-label="Export report dataset"
              className="h-8 rounded-lg border border-gray-200 bg-white pl-3 pr-8 text-xs font-medium text-gray-800 outline-none cursor-pointer"
            >
              {EXPORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Export CSV</span>
            </button>
          </div>
        }
      />

      {/* 2. OUTCOME SUMMARY STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Avg. Score Improvement"
          value={fmtSignedLift(outcomeSummary.avg_knowledge_lift)}
          subtext={`Pre-exam to post-exam gain (${fmtInt(outcomeSummary.assessment_count)} exams)`}
          icon={TrendingUp}
          iconBgColor="bg-green-50"
          iconColor="text-[#194611]"
        />
        <StatCard
          title="Avg. Practical Score"
          value={
            outcomeSummary.avg_osce_score !== null
              ? fmtPct(outcomeSummary.avg_osce_score)
              : "—"
          }
          subtext="Average hands-on clinical score"
          icon={CheckCircle2}
          iconBgColor="bg-emerald-50"
          iconColor="text-emerald-700"
        />
        <StatCard
          title="Overall Pass Rate"
          value={fmtPct(outcomeSummary.competency_pass_rate)}
          subtext={`Out of ${fmtInt(outcomeSummary.cohort_size)} total mentees`}
          icon={Award}
          iconBgColor="bg-amber-50"
          iconColor="text-amber-700"
        />
        <StatCard
          title="Avg. Time to Finish"
          value={
            outcomeSummary.avg_days_to_complete !== null
              ? `${fmtNum(outcomeSummary.avg_days_to_complete, 1)} days`
              : "—"
          }
          subtext="From enrollment to completion"
          icon={Clock}
          iconBgColor="bg-blue-50"
          iconColor="text-blue-700"
        />
      </div>

      {/* 3. ROLE-TAILORED REPORT TABS */}
      <div className="flex flex-wrap items-center gap-1 border-b border-gray-200">
        {(
          [
            { id: "outcomes", label: "Progress & Scores", icon: BarChart3 },
            { id: "comparison", label: "Facility Comparison", icon: Building2 },
            { id: "diagnostics", label: "Hardest Questions & Skills", icon: AlertTriangle },
            { id: "ledger", label: "Mentee Results", icon: Award },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`px-3 sm:px-4 py-2.5 text-xs font-semibold rounded-t-lg border-b-2 transition cursor-pointer flex items-center gap-1.5 sm:gap-2 ${
                activeTab === tab.id
                  ? "border-[#194611] text-[#194611] bg-emerald-50/50"
                  : "border-transparent text-gray-500 hover:text-gray-900 hover:bg-gray-50"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 4. RESPONSIVE REPORT FILTER BAR */}
      <div className="bg-white rounded-xl border border-gray-200 px-3 py-2.5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Date from"
              className="h-8 px-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-gray-700 flex-1 min-w-0 sm:flex-none"
            />
            <span className="text-xs text-gray-400 shrink-0">–</span>
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Date to"
              className="h-8 px-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-gray-700 flex-1 min-w-0 sm:flex-none"
            />
          </div>

          {activeTab !== "comparison" && filteredFacilities.length > 0 && (
            <select
              value={facilityId}
              onChange={(e) => setFacilityId(e.target.value)}
              className="h-8 pl-2.5 pr-7 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 cursor-pointer w-full sm:w-auto sm:max-w-[180px]"
            >
              <option value="ALL">All Facilities</option>
              {filteredFacilities.map((f) => (
                <option key={f.id} value={String(f.id)}>
                  {f.name}
                </option>
              ))}
            </select>
          )}

          {regionsList.length > 0 && (
            <select
              value={region}
              onChange={(e) => {
                const nextRegion = e.target.value;
                setRegion(nextRegion);
                if (nextRegion !== "ALL" && facilityId !== "ALL") {
                  const chosen = facilities.find(
                    (f) => String(f.id) === facilityId
                  );
                  if (
                    chosen &&
                    chosen.region?.trim().toLowerCase() !==
                      nextRegion.trim().toLowerCase()
                  ) {
                    setFacilityId("ALL");
                  }
                }
              }}
              className="h-8 pl-2.5 pr-7 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 cursor-pointer w-full sm:w-auto sm:max-w-[150px]"
            >
              <option value="ALL">All Regions</option>
              {regionsList.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}

          {thematicAreas.length > 0 && (
            <select
              value={thematicAreaId}
              onChange={(e) => setThematicAreaId(e.target.value)}
              className="h-8 pl-2.5 pr-7 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 cursor-pointer w-full sm:w-auto sm:max-w-[180px]"
            >
              <option value="ALL">All Thematic Areas</option>
              {thematicAreas.map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0">
          {isRefreshing && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#194611]" />
          )}
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {fetchError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between gap-2">
          <span>{fetchError}</span>
          <button
            type="button"
            onClick={() => setFetchError(null)}
            className="font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {bundle.errors && bundle.errors.length > 0 ? (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <p className="font-semibold">
              Unable to load {bundle.errors.length} report section
              {bundle.errors.length === 1 ? "" : "s"} from the server.
            </p>
            <p className="text-[11px] text-amber-800">
              {bundle.errors
                .slice(0, 3)
                .map((e) => `${e.endpoint}${e.status ? ` (${e.status})` : ""}: ${e.message}`)
                .join(" · ")}
              {bundle.errors.length > 3 ? ` (+${bundle.errors.length - 3} more)` : ""}
            </p>
          </div>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void refreshBundle(activeFilters)}
            className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-amber-900 font-semibold hover:bg-amber-100 transition cursor-pointer disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      ) : (
        outcomeSummary.cohort_size === 0 &&
        outcomeSummary.assessment_count === 0 &&
        learningOutcomes.items.length === 0 && (
          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-blue-900 text-xs">
            Connected to the server, but there are no completed exams, practical evaluations, or finished mentorship records in this filter window yet.
          </div>
        )
      )}

      {/* ERROR / STATUS BANNERS */}

      {/* TAB 1: OUTCOMES & FUNNEL */}
      {activeTab === "outcomes" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Learning Outcomes grouped by dimension */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">
                    Pre-Exam vs. Post-Exam Improvement
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Average scores before and after training, and how much mentees improved.
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
                  {(
                    [
                      { value: "thematic_area", label: "Thematic Area" },
                      { value: "region", label: "Region" },
                      { value: "cycle", label: "Cycle" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => void handleOutcomeGroupChange(opt.value)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                        outcomeGroupBy === opt.value
                          ? "bg-[#194611] text-white"
                          : "text-gray-600 hover:text-gray-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {learningOutcomes.items.length === 0 ? (
                <p className="text-xs text-gray-400 py-8 text-center">
                  No exam score comparison data recorded for these filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-gray-200 bg-gray-50/60 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                        <th className="px-3 py-2.5">
                          {outcomeGroupBy === "region"
                            ? "Region"
                            : outcomeGroupBy === "cycle"
                            ? "Cycle"
                            : "Thematic Area"}
                        </th>
                        <th className="px-3 py-2.5 text-right">Paired Exams</th>
                        <th className="px-3 py-2.5 text-right">Pre-Exam Avg</th>
                        <th className="px-3 py-2.5 text-right">Post-Exam Avg</th>
                        <th className="px-3 py-2.5 text-right">Score Gain</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {learningOutcomes.items.map((row, idx) => (
                        <tr
                          key={`${row.group_key ?? idx}-${idx}`}
                          className="hover:bg-gray-50/80"
                        >
                          <td className="px-3 py-2.5 font-semibold text-gray-900">
                            {row.group_label || String(row.group_key ?? "Unspecified")}
                          </td>
                          <td className="px-3 py-2.5 text-right text-gray-700">
                            {fmtInt(row.assessment_count)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-gray-600">
                            {fmtPct(row.avg_pre_score)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-gray-800 font-medium">
                            {fmtPct(row.avg_post_score)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-[#194611]">
                            {fmtSignedLift(row.avg_knowledge_lift)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Theory vs Practical Gap */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
              <div className="pb-3 border-b border-gray-100">
                <h3 className="text-sm font-bold text-gray-900">
                  Written Exam vs. Practical Skills
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Compares written exam scores with hands-on clinical evaluation scores.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200">
                  <p className="text-[11px] font-semibold text-blue-900">Written Exam Avg</p>
                  <p className="text-xl font-bold text-blue-950 mt-1">
                    {fmtPct(theoryVsPractical.avg_theory_score)}
                  </p>
                  <p className="text-[11px] text-blue-700 mt-0.5">
                    {theoryVsPractical.theory_assessment_count} exams
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200">
                  <p className="text-[11px] font-semibold text-[#194611]">Practical Avg</p>
                  <p className="text-xl font-bold text-[#194611] mt-1">
                    {fmtPct(theoryVsPractical.avg_practical_score)}
                  </p>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    {theoryVsPractical.practical_assessment_count} evaluations
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200">
                  <p className="text-[11px] font-semibold text-amber-900">Difference</p>
                  <p className="text-xl font-bold text-amber-950 mt-1">
                    {theoryVsPractical.theory_practical_gap !== null
                      ? `${fmtNum(theoryVsPractical.theory_practical_gap, 1)} pts`
                      : "—"}
                  </p>
                  <p className="text-[11px] text-amber-700 mt-0.5">Written − Practical</p>
                </div>
              </div>
            </div>
          </div>

          <FunnelStageList
            stages={funnel.funnel}
            cohortSize={funnel.cohort_size}
            subtitle="How many mentees reach each step from enrollment to certification, and average days per step."
          />

          <TrendSeriesTable
            series={trends.series}
            interval={trendInterval}
            onIntervalChange={(next) => void handleTrendIntervalChange(next)}
          />
        </div>
      )}

      {/* TAB 2: FACILITY COMPARISON MATRIX */}
      {activeTab === "comparison" && (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
          <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-gray-700">
              Facilities Overview ({comparisonData.meta.total} facilities)
            </span>
            <TableSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search facility name..."
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/50">
                  <th className="px-4 py-3">
                    <SortableHeader
                      label="Facility"
                      field="facility_name"
                      activeSort={compSort}
                      order={compOrder}
                      onSort={handleCompSort}
                    />
                  </th>
                  <th className="px-4 py-3 text-right">
                    <SortableHeader
                      label="Mentees"
                      field="mentee_count"
                      activeSort={compSort}
                      order={compOrder}
                      onSort={handleCompSort}
                      align="right"
                    />
                  </th>
                  <th className="px-4 py-3 text-right">
                    <SortableHeader
                      label="Completed"
                      field="completion_rate"
                      activeSort={compSort}
                      order={compOrder}
                      onSort={handleCompSort}
                      align="right"
                    />
                  </th>
                  <th className="px-4 py-3 text-right">
                    <SortableHeader
                      label="Avg. Score Gain"
                      field="avg_knowledge_lift"
                      activeSort={compSort}
                      order={compOrder}
                      onSort={handleCompSort}
                      align="right"
                    />
                  </th>
                  <th className="px-4 py-3 text-right">
                    <SortableHeader
                      label="Avg. Practical"
                      field="avg_osce_score"
                      activeSort={compSort}
                      order={compOrder}
                      onSort={handleCompSort}
                      align="right"
                    />
                  </th>
                  <th className="px-4 py-3 text-right">
                    <SortableHeader
                      label="Pass Rate"
                      field="pass_cert_rate"
                      activeSort={compSort}
                      order={compOrder}
                      onSort={handleCompSort}
                      align="right"
                    />
                  </th>
                  <th className="px-4 py-3 text-right">
                    <SortableHeader
                      label="Waiting / Stuck"
                      field="overdue_stalled_rate"
                      activeSort={compSort}
                      order={compOrder}
                      onSort={handleCompSort}
                      align="right"
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {comparisonData.items.length > 0 ? (
                  comparisonData.items.map((row) => (
                    <tr key={row.facility_id} className="hover:bg-gray-50/80">
                      <td className="px-4 py-3 font-semibold text-gray-900">
                        {row.facility_name}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-700">
                        {fmtInt(row.mentee_count)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {fmtPct(row.completion_rate)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#194611]">
                        {fmtSignedLift(row.avg_knowledge_lift)}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-800">
                        {fmtPct(row.avg_osce_score)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-gray-900">
                        {fmtPct(row.pass_cert_rate)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="font-semibold text-amber-800">
                          {fmtPct(row.overdue_stalled_rate)}
                        </span>
                        {row.stalled_mentee_count > 0 && (
                          <span className="block text-[11px] text-gray-400">
                            {row.stalled_mentee_count} waiting
                            {row.avg_days_waiting_stalled !== null
                              ? ` (${fmtNum(row.avg_days_waiting_stalled, 0)} days)`
                              : ""}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-gray-400">
                      No facility comparison outcomes available for the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <PaginationBar
            meta={comparisonData.meta}
            onPageChange={(p) => void loadComparisonPage(p)}
          />
        </section>
      )}

      {/* TAB 3: DIAGNOSTICS */}
      {activeTab === "diagnostics" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-gray-500">
              Find specific missed exam questions or practical checklist steps
            </span>
            <TableSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search question or practical step..."
            />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Most-Missed Theoretical Exam Questions */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div>
                <h3 className="text-sm font-bold text-gray-900">
                  Most-Missed Written Questions
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Questions mentees get wrong most often across submitted exams.
                </p>
              </div>
              <span className="text-xs text-gray-500 font-medium">
                {assessmentFailures.total} items
              </span>
            </div>

            {assessmentFailures.items.length === 0 ? (
              <p className="text-xs text-gray-400 py-8 text-center">
                No missed exam questions recorded for these filters.
              </p>
            ) : (
              <div className="space-y-2.5">
                {assessmentFailures.items.map((item) => (
                  <div
                    key={item.question_id}
                    className="p-3 rounded-lg border border-gray-200 bg-gray-50/40 space-y-1.5"
                  >
                    <p className="text-xs font-semibold text-gray-900 leading-snug">
                      {item.question_text}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500">
                      <span>
                        {item.thematic_area_id
                          ? areaNameById.get(String(item.thematic_area_id)) ??
                            "Curriculum Area"
                          : "Written Exam"}
                      </span>
                      <span className="font-bold text-red-700">
                        {item.wrong_count}/{item.attempt_count} wrong (
                        {fmtPct(item.wrong_answer_rate)})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top OSCE Critical-Step Failures */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
              <div>
                <h3 className="text-sm font-bold text-gray-900">
                  Most-Missed Practical Steps
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Hands-on checklist steps mentees miss most often during evaluation.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={osceCriticalOnly}
                  onChange={(e) => void handleOsceCriticalToggle(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-gray-300 text-[#194611]"
                />
                <span>Critical steps only</span>
              </label>
            </div>

            {osceFailures.items.length === 0 ? (
              <p className="text-xs text-gray-400 py-8 text-center">
                No missed practical steps recorded for these filters.
              </p>
            ) : (
              <div className="space-y-2.5">
                {osceFailures.items.map((item) => (
                  <div
                    key={item.checklist_item_id}
                    className="p-3 rounded-lg border border-gray-200 bg-gray-50/40 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-gray-900 leading-snug">
                        {item.item_text}
                      </p>
                      {item.is_critical && (
                        <span className="shrink-0 rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-bold">
                          Critical
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500">
                      <span>{item.procedure || "Practical Skill"}</span>
                      <span className="font-bold text-red-700">
                        {item.fail_count}/{item.evaluation_count} missed (
                        {fmtPct(item.fail_rate)})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        </div>
      )}

      {/* TAB 4: CERTIFICATION & REMEDIATION LEDGER */}
      {activeTab === "ledger" && (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
          <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-gray-700">
              Mentee Results &amp; Certificate Status ({ledgerData.meta.total} records)
            </span>
            <TableSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search mentee or facility..."
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/50">
                  <th className="px-4 py-3">
                    <SortableHeader
                      label="Mentee"
                      field="mentee_name"
                      activeSort={ledgerSort}
                      order={ledgerOrder}
                      onSort={handleLedgerSort}
                    />
                  </th>
                  <th className="px-4 py-3">
                    <SortableHeader
                      label="Facility"
                      field="facility_name"
                      activeSort={ledgerSort}
                      order={ledgerOrder}
                      onSort={handleLedgerSort}
                    />
                  </th>
                  <th className="px-4 py-3">Thematic Area</th>
                  <th className="px-4 py-3 text-right">Written Exam</th>
                  <th className="px-4 py-3 text-right">Practical</th>
                  <th className="px-4 py-3 text-right">Final Score</th>
                  <th className="px-4 py-3">Finished On</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Certificate / CPD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {ledgerData.items.length > 0 ? (
                  ledgerData.items.map((row, idx) => (
                    <tr
                      key={`${row.mentee_id}-${row.thematic_area ?? idx}`}
                      className="hover:bg-gray-50/80"
                    >
                      <td className="px-4 py-3 font-semibold text-gray-900">
                        {row.mentee_name || "Mentee"}
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        {row.facility_name || "—"}
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        {row.thematic_area || "—"}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-700">
                        {fmtPct(row.theory_score)}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-700">
                        {fmtPct(row.practical_score)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#194611]">
                        {fmtPct(row.composite_score)}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {fmtDateShort(row.completion_date)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            LEDGER_STATUS_STYLE[row.status] ??
                            "bg-gray-100 text-gray-700 border-gray-200"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-700 font-medium">
                        {row.cert_or_cpd_status || "—"}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={9} className="px-6 py-12 text-center text-gray-400">
                      No certification ledger records match the active filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <PaginationBar
            meta={ledgerData.meta}
            onPageChange={(p) => void loadLedgerPage(p)}
          />
        </section>
      )}
    </div>
  );
}
