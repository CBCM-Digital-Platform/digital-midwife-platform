"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  BarChart3,
  CalendarCheck,
  CheckCircle2,
  Download,
  Loader2,
  RotateCcw,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import type { Cycle } from "@/types/cycle";
import type {
  FacilityCompletionLedgerData,
  FacilityExportType,
  FacilityLiftGroupBy,
  FacilityMentorPerformanceData,
  FacilityReportFilters,
  FacilityReportsBundle,
  FacilitySessionAttendanceLogData,
  FacilitySessionFormatFilter,
  ReportTrendInterval,
  SortOrder,
} from "@/types/report";
import type { ThematicArea } from "@/types/thematic-area";
import type { MentorUser } from "@/types/user";
import {
  exportFacilityReportCsv,
  getFacilityCompletionLedger,
  getFacilityLiftTrends,
  getFacilityMentorPerformance,
  getFacilityReportsBundle,
  getFacilitySessionAttendance,
  getFacilitySessionAttendanceLog,
  getFacilityTrends,
} from "@/services/facility-reports.service";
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

interface FacilityAdminReportsViewProps {
  facilityName?: string;
  thematicAreas: ThematicArea[];
  cycles: Cycle[];
  mentors: MentorUser[];
  initialBundle: FacilityReportsBundle;
}

type FacilityReportTab =
  | "outcomes"
  | "attendance"
  | "mentors"
  | "ledger";

const EXPORT_OPTIONS: Array<{ value: FacilityExportType; label: string }> = [
  { value: "completion_ledger", label: "Mentee Results" },
  { value: "mentor_performance", label: "Mentor Follow-up" },
  { value: "session_attendance_log", label: "Session Log" },
  { value: "session_attendance", label: "Session Attendance Summary" },
  { value: "lift_trends", label: "Score Improvement Trends" },
  { value: "funnel", label: "Mentee Progress Steps" },
  { value: "department_rollup", label: "Results by Thematic Area" },
];

const FINAL_STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  passed: {
    label: "Passed",
    cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  cert_ready: {
    label: "Cert Ready",
    cls: "bg-green-100 text-[#194611] border-emerald-300",
  },
  needs_remediation: {
    label: "Needs Remediation",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  incomplete: {
    label: "Incomplete",
    cls: "bg-gray-100 text-gray-600 border-gray-200",
  },
};

export function FacilityAdminReportsView({
  facilityName,
  thematicAreas,
  cycles,
  mentors,
  initialBundle,
}: FacilityAdminReportsViewProps) {
  const [activeTab, setActiveTab] = useState<FacilityReportTab>("outcomes");
  const [bundle, setBundle] = useState<FacilityReportsBundle>(initialBundle);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Facility-scoped filter controls
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [cycleId, setCycleId] = useState("ALL");
  const [thematicAreaId, setThematicAreaId] = useState("ALL");
  const [mentorId, setMentorId] = useState("ALL");
  const [sessionFormat, setSessionFormat] =
    useState<FacilitySessionFormatFilter>("all");
  const [search, setSearch] = useState("");

  // Section-specific controls
  const [liftGroupBy, setLiftGroupBy] = useState<FacilityLiftGroupBy>("cycle");
  const [trendInterval, setTrendInterval] = useState<ReportTrendInterval>("month");
  const [attendanceInterval, setAttendanceInterval] =
    useState<ReportTrendInterval>("month");

  // Paginated / sortable tables state
  const [attendanceLogData, setAttendanceLogData] =
    useState<FacilitySessionAttendanceLogData>(initialBundle.sessionAttendanceLog);
  const [attSort, setAttSort] = useState<string | undefined>(undefined);
  const [attOrder, setAttOrder] = useState<SortOrder>("asc");

  const [mentorPerfData, setMentorPerfData] =
    useState<FacilityMentorPerformanceData>(initialBundle.mentorPerformance);
  const [mentorSort, setMentorSort] = useState<string | undefined>(undefined);
  const [mentorOrder, setMentorOrder] = useState<SortOrder>("asc");

  const [ledgerData, setLedgerData] = useState<FacilityCompletionLedgerData>(
    initialBundle.completionLedger
  );
  const [ledgerSort, setLedgerSort] = useState<string | undefined>(undefined);
  const [ledgerOrder, setLedgerOrder] = useState<SortOrder>("asc");

  const [exportType, setExportType] =
    useState<FacilityExportType>("completion_ledger");
  const [isExporting, setIsExporting] = useState(false);

  const isFirstRender = useRef(true);

  const activeFilters: FacilityReportFilters = useMemo(
    () => ({
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      cycle_id: cycleId !== "ALL" ? Number(cycleId) : undefined,
      thematic_area_id:
        thematicAreaId !== "ALL" ? Number(thematicAreaId) : undefined,
      mentor_id: mentorId !== "ALL" ? Number(mentorId) : undefined,
      session_format: sessionFormat,
      search: search.trim() || undefined,
    }),
    [dateFrom, dateTo, cycleId, thematicAreaId, mentorId, sessionFormat, search]
  );

  const refreshBundle = async (filters: FacilityReportFilters) => {
    setIsRefreshing(true);
    setFetchError(null);
    try {
      const next = await getFacilityReportsBundle(filters, {
        liftGroupBy,
        trendInterval,
        attendanceInterval,
        attendanceSort: attSort,
        attendanceOrder: attOrder,
        mentorSort,
        mentorOrder,
        ledgerSort,
        ledgerOrder,
      });
      setBundle(next);
      setAttendanceLogData(next.sessionAttendanceLog);
      setMentorPerfData(next.mentorPerformance);
      setLedgerData(next.completionLedger);
    } catch (err) {
      setFetchError(
        err instanceof Error
          ? err.message
          : "Failed to refresh facility reports."
      );
    } finally {
      setIsRefreshing(false);
    }
  };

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

  const handleLiftGroupChange = async (groupBy: FacilityLiftGroupBy) => {
    setLiftGroupBy(groupBy);
    setFetchError(null);
    try {
      const next = await getFacilityLiftTrends(activeFilters, groupBy);
      setBundle((prev) => ({ ...prev, liftTrends: next }));
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load lift trends."
      );
    }
  };

  const handleTrendIntervalChange = async (interval: ReportTrendInterval) => {
    setTrendInterval(interval);
    setFetchError(null);
    try {
      const next = await getFacilityTrends(activeFilters, interval);
      setBundle((prev) => ({ ...prev, trends: next }));
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load facility trends."
      );
    }
  };

  const handleAttendanceIntervalChange = async (interval: ReportTrendInterval) => {
    setAttendanceInterval(interval);
    setFetchError(null);
    try {
      const next = await getFacilitySessionAttendance(activeFilters, interval);
      setBundle((prev) => ({ ...prev, sessionAttendance: next }));
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load session attendance."
      );
    }
  };

  const loadAttendanceLogPage = async (
    page: number,
    sort = attSort,
    order = attOrder
  ) => {
    setFetchError(null);
    try {
      const next = await getFacilitySessionAttendanceLog(activeFilters, {
        page,
        sort,
        order,
      });
      setAttendanceLogData(next);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load attendance log."
      );
    }
  };

  const handleAttSort = (field: string) => {
    const nextOrder: SortOrder =
      attSort === field && attOrder === "asc" ? "desc" : "asc";
    setAttSort(field);
    setAttOrder(nextOrder);
    void loadAttendanceLogPage(1, field, nextOrder);
  };

  const loadMentorPage = async (
    page: number,
    sort = mentorSort,
    order = mentorOrder
  ) => {
    setFetchError(null);
    try {
      const next = await getFacilityMentorPerformance(activeFilters, {
        page,
        sort,
        order,
      });
      setMentorPerfData(next);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load mentor performance."
      );
    }
  };

  const handleMentorSort = (field: string) => {
    const nextOrder: SortOrder =
      mentorSort === field && mentorOrder === "asc" ? "desc" : "asc";
    setMentorSort(field);
    setMentorOrder(nextOrder);
    void loadMentorPage(1, field, nextOrder);
  };

  const loadLedgerPage = async (
    page: number,
    sort = ledgerSort,
    order = ledgerOrder
  ) => {
    setFetchError(null);
    try {
      const next = await getFacilityCompletionLedger(activeFilters, {
        page,
        sort,
        order,
      });
      setLedgerData(next);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to load completion ledger."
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
      const blob = await exportFacilityReportCsv(exportType, activeFilters);
      triggerCsvDownload(blob, `facility-${exportType}-report.csv`);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : "Failed to export facility CSV."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleTabChange = (nextTab: FacilityReportTab) => {
    setActiveTab(nextTab);
    if (search) setSearch("");
  };

  const handleResetFilters = () => {
    setDateFrom("");
    setDateTo("");
    setCycleId("ALL");
    setThematicAreaId("ALL");
    setMentorId("ALL");
    setSessionFormat("all");
    setSearch("");
  };

  const {
    outcomeSummary,
    liftTrends,
    trends,
    funnel,
    sessionAttendance,
    departmentRollup,
  } = bundle;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* 1. HEADER */}
      <PageHeader
        title="Facility Reports"
        description={
          facilityName
            ? `Track mentee progress, mentoring sessions, mentor follow-up, and results at ${facilityName}.`
            : "Track mentee progress, mentoring sessions, mentor follow-up, and results at your facility."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={exportType}
              onChange={(e) => setExportType(e.target.value as FacilityExportType)}
              aria-label="Export facility report dataset"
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

      {/* 2. FACILITY OUTCOME SUMMARY STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Facility Pass Rate"
          value={fmtPct(outcomeSummary.facility_pass_rate)}
          subtext={`Out of ${fmtInt(outcomeSummary.cohort_size)} total mentees`}
          icon={Award}
          iconBgColor="bg-green-50"
          iconColor="text-[#194611]"
        />
        <StatCard
          title="Sessions Completed"
          value={fmtPct(outcomeSummary.session_completion_rate)}
          subtext={
            outcomeSummary.avg_days_to_complete !== null
              ? `Avg ${fmtNum(outcomeSummary.avg_days_to_complete, 1)} days to finish mentorship`
              : "Share of scheduled sessions held"
          }
          icon={CalendarCheck}
          iconBgColor="bg-emerald-50"
          iconColor="text-emerald-700"
        />
        <StatCard
          title="Avg. Score Gain"
          value={fmtSignedLift(outcomeSummary.aggregate_knowledge_lift)}
          subtext={
            outcomeSummary.avg_osce_score !== null
              ? `Avg. practical score: ${fmtPct(outcomeSummary.avg_osce_score)}`
              : "Pre-exam to post-exam gain"
          }
          icon={TrendingUp}
          iconBgColor="bg-blue-50"
          iconColor="text-blue-700"
        />
        <StatCard
          title="Needs a Mentor"
          value={fmtInt(outcomeSummary.unassigned_mentees)}
          subtext="Mentees waiting to be paired"
          icon={Users}
          iconBgColor="bg-amber-50"
          iconColor="text-amber-700"
        />
      </div>

      {/* Mentor Capacity Strip */}
      <div className="bg-white rounded-xl border border-gray-200 px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="font-semibold text-gray-800 flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-[#194611]" />
          Mentor Workload
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 font-semibold">
            No mentees: {outcomeSummary.mentor_capacity?.zero ?? 0}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 font-semibold">
            Has room: {outcomeSummary.mentor_capacity?.under_capacity ?? 0}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-[#194611] font-semibold">
            Full: {outcomeSummary.mentor_capacity?.at_capacity ?? 0}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 font-semibold">
            Overloaded: {outcomeSummary.mentor_capacity?.over_capacity ?? 0}
          </span>
        </div>
      </div>

      {/* 3. FACILITY REPORT TABS */}
      <div className="flex flex-wrap items-center gap-1 border-b border-gray-200">
        {(
          [
            { id: "outcomes", label: "Progress & Scores", icon: BarChart3 },
            { id: "attendance", label: "Mentoring Sessions", icon: CalendarCheck },
            { id: "mentors", label: "Mentor Follow-up", icon: UserCheck },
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

      {/* 4. RESPONSIVE FACILITY FILTER BAR */}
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

          {cycles.length > 0 && (
            <select
              value={cycleId}
              onChange={(e) => setCycleId(e.target.value)}
              className="h-8 pl-2.5 pr-7 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 cursor-pointer w-full sm:w-auto sm:max-w-[160px]"
            >
              <option value="ALL">All Cycles</option>
              {cycles.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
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

          {activeTab !== "mentors" && mentors.length > 0 && (
            <select
              value={mentorId}
              onChange={(e) => setMentorId(e.target.value)}
              className="h-8 pl-2.5 pr-7 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 cursor-pointer w-full sm:w-auto sm:max-w-[160px]"
            >
              <option value="ALL">All Mentors</option>
              {mentors.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name}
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
              Unable to load {bundle.errors.length} facility report section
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
        liftTrends.items.length === 0 && (
          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-blue-900 text-xs">
            Connected to your facility, but there are no completed sessions, exams, or evaluated mentees in this filter window yet.
          </div>
        )
      )}

      {/* STATUS BANNERS */}

      {/* TAB 1: OUTCOMES, LIFT TRENDS, FUNNEL & SCORE-BAND ROLLUP */}
      {activeTab === "outcomes" && (
        <div className="space-y-6">
          {/* Lift Trends */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
              <div>
                <h3 className="text-sm font-bold text-gray-900">
                  Score Improvement &amp; Practical Results
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Average pre-to-post exam gain, practical score, and pass rate by cycle or thematic area.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
                {(
                  [
                    { value: "cycle", label: "By Cycle" },
                    { value: "thematic_area", label: "By Thematic Area" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => void handleLiftGroupChange(opt.value)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                      liftGroupBy === opt.value
                        ? "bg-[#194611] text-white"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {liftTrends.items.length === 0 ? (
              <p className="text-xs text-gray-400 py-8 text-center">
                No score improvement data recorded for the selected filters.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50/60 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                      <th className="px-3 py-2.5">
                        {liftGroupBy === "cycle" ? "Cycle" : "Thematic Area"}
                      </th>
                      <th className="px-3 py-2.5 text-right">Paired Exams</th>
                      <th className="px-3 py-2.5 text-right">Score Gain</th>
                      <th className="px-3 py-2.5 text-right">Avg. Practical</th>
                      <th className="px-3 py-2.5 text-right">Pass Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {liftTrends.items.map((row, idx) => (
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
                        <td className="px-3 py-2.5 text-right font-bold text-[#194611]">
                          {fmtSignedLift(row.avg_knowledge_lift)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-gray-800">
                          {fmtPct(row.avg_osce_score)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                          {fmtPct(row.pass_cert_ready_rate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-3">
              <FunnelStageList
                stages={funnel.funnel}
                cohortSize={funnel.cohort_size}
                title="Where Mentees Are in Training"
                subtitle="Step-by-step progress from getting a mentor to finishing all evaluations."
              />
              {funnel.stalled_mentee_count > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>{funnel.stalled_mentee_count}</strong> mentee
                    {funnel.stalled_mentee_count === 1 ? " has" : "s have"} not moved forward recently
                    {funnel.avg_days_waiting_stalled !== null
                      ? ` (waiting an average of ${fmtNum(funnel.avg_days_waiting_stalled, 1)} days)`
                      : ""}
                    .
                  </span>
                </div>
              )}
            </div>

            {/* Score-Band Rollup by Thematic Area */}
            <div className="lg:col-span-6 bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
              <div className="pb-3 border-b border-gray-100">
                <h3 className="text-sm font-bold text-gray-900">
                  Results by Thematic Area
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Pass rate, completion rate, and how many mentees scored in each range.
                </p>
              </div>

              {departmentRollup.items.length === 0 ? (
                <p className="text-xs text-gray-400 py-8 text-center">
                  No results recorded for the selected filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-gray-200 bg-gray-50/60 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                        <th className="px-3 py-2.5">Thematic Area</th>
                        <th className="px-3 py-2.5 text-right">Mentees</th>
                        <th className="px-3 py-2.5 text-right">Pass Rate</th>
                        <th className="px-3 py-2.5 text-right">Completed</th>
                        <th className="px-3 py-2.5 text-right">Score Ranges (0–49 / 50–69 / 70–84 / 85–100)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {departmentRollup.items.map((item, idx) => (
                        <tr
                          key={`${item.group_key ?? idx}-${idx}`}
                          className="hover:bg-gray-50/80"
                        >
                          <td className="px-3 py-2.5 font-semibold text-gray-900">
                            {item.group_label || String(item.group_key ?? "General")}
                          </td>
                          <td className="px-3 py-2.5 text-right text-gray-700">
                            {item.mentee_count}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-[#194611]">
                            {fmtPct(item.pass_rate)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-emerald-700 font-semibold">
                            {fmtPct(item.completion_rate)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-[11px] text-gray-600">
                            {item.score_bands?.["0-49"] ?? 0} /{" "}
                            {item.score_bands?.["50-69"] ?? 0} /{" "}
                            {item.score_bands?.["70-84"] ?? 0} /{" "}
                            {item.score_bands?.["85-100"] ?? 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <TrendSeriesTable
            series={trends.series}
            interval={trendInterval}
            onIntervalChange={(next) => void handleTrendIntervalChange(next)}
          />
        </div>
      )}

      {/* TAB 2: SESSION ATTENDANCE & LOG */}
      {activeTab === "attendance" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Totals + Modality Split */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
              <div className="pb-3 border-b border-gray-100">
                <h3 className="text-sm font-bold text-gray-900">
                  Session Outcomes
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  How many scheduled mentoring sessions were held, cancelled, or missed.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <p className="text-[11px] text-[#194611] font-semibold">Completed</p>
                  <p className="text-xl font-bold text-[#194611] mt-1">
                    {sessionAttendance.totals?.completed ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-gray-50 border border-gray-200">
                  <p className="text-[11px] text-gray-600 font-semibold">Cancelled</p>
                  <p className="text-xl font-bold text-gray-800 mt-1">
                    {sessionAttendance.totals?.cancelled ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-red-50 border border-red-200">
                  <p className="text-[11px] text-red-800 font-semibold">Missed</p>
                  <p className="text-xl font-bold text-red-900 mt-1">
                    {sessionAttendance.totals?.missed ?? 0}
                  </p>
                </div>
              </div>

              {Object.keys(sessionAttendance.by_modality ?? {}).length > 0 && (
                <div className="space-y-2 pt-2 border-t border-gray-100">
                  {Object.entries(sessionAttendance.by_modality ?? {}).map(
                    ([modality, counts]) => (
                      <div
                        key={modality}
                        className="flex items-center justify-between text-xs py-1.5 border-b border-gray-100 last:border-b-0"
                      >
                        <span className="font-semibold capitalize text-gray-800">
                          {modality.replace(/_/g, " ")}
                        </span>
                        <span className="text-gray-600">
                          {counts.completed} completed · {counts.cancelled} cancelled ·{" "}
                          {counts.missed} missed
                        </span>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Adherence Over Time */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">
                    Session Attendance Over Time
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Scheduled vs. completed sessions by month or quarter.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={sessionFormat}
                    onChange={(e) =>
                      setSessionFormat(e.target.value as FacilitySessionFormatFilter)
                    }
                    aria-label="Filter by session format"
                    className="pl-2.5 pr-7 py-1 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 cursor-pointer"
                  >
                    <option value="all">All Formats</option>
                    <option value="in_person">In-Person</option>
                    <option value="virtual">Virtual</option>
                  </select>
                  <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
                    {(["month", "quarter"] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => void handleAttendanceIntervalChange(opt)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                          attendanceInterval === opt
                            ? "bg-[#194611] text-white"
                            : "text-gray-600 hover:text-gray-900"
                        }`}
                      >
                        {opt === "month" ? "Monthly" : "Quarterly"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {sessionAttendance.adherence_over_time.length === 0 ? (
                <p className="text-xs text-gray-400 py-8 text-center">
                  No session adherence history in this filter window.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-gray-200 bg-gray-50/60 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                        <th className="px-3 py-2.5">Month / Quarter</th>
                        <th className="px-3 py-2.5 text-right">Scheduled</th>
                        <th className="px-3 py-2.5 text-right">Completed</th>
                        <th className="px-3 py-2.5 text-right">Missed</th>
                        <th className="px-3 py-2.5 text-right">Attendance Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {sessionAttendance.adherence_over_time.map((pt, idx) => (
                        <tr key={`${pt.period}-${idx}`} className="hover:bg-gray-50/80">
                          <td className="px-3 py-2.5 font-semibold text-gray-900">
                            {pt.period}
                          </td>
                          <td className="px-3 py-2.5 text-right text-gray-700">
                            {pt.scheduled}
                          </td>
                          <td className="px-3 py-2.5 text-right text-emerald-700 font-semibold">
                            {pt.completed}
                          </td>
                          <td className="px-3 py-2.5 text-right text-red-700">
                            {pt.missed}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-[#194611]">
                            {fmtPct(pt.adherence_rate)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Paginated Session Attendance Log */}
          <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
            <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-gray-700">
                All Mentoring Sessions ({attendanceLogData.meta.total} sessions)
              </span>
              <TableSearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search mentor or mentee..."
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50/50">
                    <th className="px-4 py-3">
                      <SortableHeader
                        label="Date"
                        field="date"
                        activeSort={attSort}
                        order={attOrder}
                        onSort={handleAttSort}
                      />
                    </th>
                    <th className="px-4 py-3">Mentor</th>
                    <th className="px-4 py-3">Mentee</th>
                    <th className="px-4 py-3">Format</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Length</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {attendanceLogData.items.length > 0 ? (
                    attendanceLogData.items.map((row) => (
                      <tr key={row.id} className="hover:bg-gray-50/80">
                        <td className="px-4 py-3 text-gray-700">
                          {fmtDateShort(row.date)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-gray-900">
                          {row.mentor_name || "—"}
                        </td>
                        <td className="px-4 py-3 text-gray-800">
                          {row.mentee_name || "—"}
                        </td>
                        <td className="px-4 py-3 capitalize text-gray-600">
                          {row.format ? row.format.replace(/_/g, " ") : "—"}
                        </td>
                        <td className="px-4 py-3 capitalize font-medium text-gray-800">
                          {row.status ? row.status.replace(/_/g, " ") : "—"}
                        </td>
                        <td className="px-4 py-3 text-right text-gray-600">
                          {row.duration_minutes ? `${row.duration_minutes} min` : "—"}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-gray-400">
                        No session attendance records match the active filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              meta={attendanceLogData.meta}
              onPageChange={(p) => void loadAttendanceLogPage(p)}
            />
          </section>
        </div>
      )}

      {/* TAB 3: MENTOR PERFORMANCE */}
      {activeTab === "mentors" && (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
          <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-gray-700">
              Mentor Activity &amp; Response Speed ({mentorPerfData.meta.total} mentors)
            </span>
            <TableSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search mentor name..."
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/50">
                  <th className="px-4 py-3">
                    <SortableHeader
                      label="Mentor"
                      field="mentor_name"
                      activeSort={mentorSort}
                      order={mentorOrder}
                      onSort={handleMentorSort}
                    />
                  </th>
                  <th className="px-4 py-3 text-right">Sessions Held</th>
                  <th className="px-4 py-3 text-right">
                    <SortableHeader
                      label="Session Rate"
                      field="session_completion_rate"
                      activeSort={mentorSort}
                      order={mentorOrder}
                      onSort={handleMentorSort}
                      align="right"
                    />
                  </th>
                  <th className="px-4 py-3 text-right">Days to Unlock Post-Exam</th>
                  <th className="px-4 py-3 text-right">Days to Grade Practical</th>
                  <th className="px-4 py-3 text-right">
                    <SortableHeader
                      label="Overdue Tasks"
                      field="overdue_action_count"
                      activeSort={mentorSort}
                      order={mentorOrder}
                      onSort={handleMentorSort}
                      align="right"
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {mentorPerfData.items.length > 0 ? (
                  mentorPerfData.items.map((row, idx) => (
                    <tr
                      key={`${row.mentor_id ?? idx}-${idx}`}
                      className="hover:bg-gray-50/80"
                    >
                      <td className="px-4 py-3 font-semibold text-gray-900">
                        {row.mentor_name || "Mentor"}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-700">
                        {row.sessions_completed} / {row.sessions_total}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#194611]">
                        {fmtPct(row.session_completion_rate)}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-700">
                        {row.avg_days_to_unlock_post_exam !== null
                          ? `${fmtNum(row.avg_days_to_unlock_post_exam, 1)} days`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-700">
                        {row.avg_days_to_review_osce !== null
                          ? `${fmtNum(row.avg_days_to_review_osce, 1)} days`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`font-bold ${
                            row.overdue_action_count > 0
                              ? "text-amber-800"
                              : "text-emerald-700"
                          }`}
                        >
                          {row.overdue_action_count}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-gray-400">
                      No mentor performance records match the active filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            meta={mentorPerfData.meta}
            onPageChange={(p) => void loadMentorPage(p)}
          />
        </section>
      )}

      {/* TAB 4: COMPLETION & REMEDIATION LEDGER */}
      {activeTab === "ledger" && (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
          <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-gray-700">
              Mentee Completion &amp; Status ({ledgerData.meta.total} records)
            </span>
            <TableSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search mentee or mentor..."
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
                  <th className="px-4 py-3">Mentor</th>
                  <th className="px-4 py-3">Cycle</th>
                  <th className="px-4 py-3">Thematic Area</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Finished On</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {ledgerData.items.length > 0 ? (
                  ledgerData.items.map((row, idx) => {
                    const badge = FINAL_STATUS_STYLE[row.final_status] ?? {
                      label: row.final_status,
                      cls: "bg-gray-100 text-gray-700 border-gray-200",
                    };
                    return (
                      <tr
                        key={`${row.mentee_id}-${row.cycle_id ?? idx}-${idx}`}
                        className="hover:bg-gray-50/80"
                      >
                        <td className="px-4 py-3 font-semibold text-gray-900">
                          {row.mentee_name || "Mentee"}
                        </td>
                        <td className="px-4 py-3 text-gray-700">
                          {row.mentor_name || "Unassigned"}
                        </td>
                        <td className="px-4 py-3 text-gray-700">
                          {row.cycle_name || "—"}
                        </td>
                        <td className="px-4 py-3 text-gray-700">
                          {row.thematic_area || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-600">
                          {fmtDateShort(row.completion_date)}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-gray-400">
                      No completion ledger records match the active filters.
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
