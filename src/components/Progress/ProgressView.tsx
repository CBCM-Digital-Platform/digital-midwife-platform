"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  Award,
  BarChart3,
  Calendar,
  Eye,
  Filter,
  Loader2,
  Plus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProgressChart, type ProgressChartPoint } from "@/components/Progress/ProgressChart";
import { CompetencyChart } from "@/components/Progress/CompetencyChart";
import {
  createKnowledgeSnapshot,
  getKnowledgeSnapshotById,
  getProgressPageData,
} from "@/services/progress.service";
import type { KnowledgeSnapshot, ProgressPageData } from "@/types/progress";
import { cn } from "@/lib/utils";

function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function levelBadgeStyle(level?: string | null): string {
  const l = (level || "").toLowerCase();
  if (l === "advanced" || l === "proficient" || l === "mastery") {
    return "bg-emerald-50 text-emerald-800 border-emerald-200";
  }
  if (l === "intermediate" || l === "qualified" || l === "competent") {
    return "bg-[#FDD028]/25 text-amber-950 border-[#FDD028]/60";
  }
  if (l === "beginner" || l === "novice" || l === "remediation") {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  return "bg-gray-100 text-gray-700 border-gray-200";
}

export function ProgressView({ initialData }: { initialData: ProgressPageData }) {
  const [data, setData] = useState<ProgressPageData>(initialData);
  const [isLoading, setIsLoading] = useState(false);

  // Filters
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedThematicAreaId, setSelectedThematicAreaId] = useState<string>("all");
  const [selectedMenteeId, setSelectedMenteeId] = useState<string>(
    initialData.menteeId ? String(initialData.menteeId) : "",
  );
  const [selectedCycleId, setSelectedCycleId] = useState<string>("all");
  const [selectedFacilityId, setSelectedFacilityId] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Snapshot detail dialog (powered by GET /api/v1/progress/knowledge-snapshots/{id})
  const [detailSnapshot, setDetailSnapshot] = useState<KnowledgeSnapshot | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Admin: Record Snapshot modal (powered by POST /api/v1/progress/knowledge-snapshots)
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [formMenteeId, setFormMenteeId] = useState<string>(
    initialData.menteeOptions[0]?.id ? String(initialData.menteeOptions[0].id) : "",
  );
  const [formFacilityId, setFormFacilityId] = useState<string>(
    initialData.facilityOptions[0]?.id ? String(initialData.facilityOptions[0].id) : "",
  );
  const [formCycleId, setFormCycleId] = useState<string>(
    initialData.cycleOptions[0]?.id ? String(initialData.cycleOptions[0].id) : "",
  );
  const [formAreaId, setFormAreaId] = useState<string>(
    initialData.thematicAreaOptions[0]?.id ? String(initialData.thematicAreaOptions[0].id) : "",
  );
  const [formScore, setFormScore] = useState<string>("");
  const [formLevel, setFormLevel] = useState<string>("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const fetchFiltered = async (overrides?: {
    menteeId?: string;
    startDate?: string;
    endDate?: string;
    cycleId?: string;
    facilityId?: string;
    thematicAreaId?: string;
    page?: number;
  }) => {
    setIsLoading(true);
    try {
      const mIdStr = overrides?.menteeId !== undefined ? overrides.menteeId : selectedMenteeId;
      const sDate = overrides?.startDate !== undefined ? overrides.startDate : startDate;
      const eDate = overrides?.endDate !== undefined ? overrides.endDate : endDate;
      const cIdStr = overrides?.cycleId !== undefined ? overrides.cycleId : selectedCycleId;
      const fIdStr = overrides?.facilityId !== undefined ? overrides.facilityId : selectedFacilityId;
      const tIdStr =
        overrides?.thematicAreaId !== undefined ? overrides.thematicAreaId : selectedThematicAreaId;
      const pg = overrides?.page ?? currentPage;

      const fresh = await getProgressPageData({
        menteeId: mIdStr ? Number(mIdStr) : null,
        startDate: sDate || undefined,
        endDate: eDate || undefined,
        cycleId: cIdStr !== "all" ? Number(cIdStr) : undefined,
        facilityId: fIdStr !== "all" ? Number(fIdStr) : undefined,
        thematicAreaId: tIdStr !== "all" ? Number(tIdStr) : undefined,
        page: pg,
      });
      setData(fresh);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenSnapshotDetail = async (snap: KnowledgeSnapshot) => {
    setDetailSnapshot(snap);
    setDetailError(null);
    setIsDetailOpen(true);
    if (!snap.id) return;

    setIsLoadingDetail(true);
    try {
      const fresh = await getKnowledgeSnapshotById(snap.id, data.lookups);
      setDetailSnapshot(fresh);
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : "Could not load full snapshot details.",
      );
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const scoreNum = Number(formScore);
    if (!formMenteeId || !formFacilityId || !formCycleId) {
      setCreateError("Mentee, facility, and mentorship cycle are required.");
      return;
    }
    if (formScore.trim() === "" || Number.isNaN(scoreNum) || scoreNum < 0 || scoreNum > 100) {
      setCreateError("Score must be a number between 0 and 100.");
      return;
    }

    setIsCreating(true);
    try {
      await createKnowledgeSnapshot(
        {
          mentee_id: Number(formMenteeId),
          facility_id: Number(formFacilityId),
          cycle_id: Number(formCycleId),
          thematic_area_id: formAreaId ? Number(formAreaId) : undefined,
          score: scoreNum,
          competency_level: formLevel.trim() || undefined,
        },
        data.lookups,
      );
      setIsCreateOpen(false);
      setFormScore("");
      setFormLevel("");
      await fetchFiltered({ page: 1 });
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Failed to create knowledge-score snapshot.",
      );
    } finally {
      setIsCreating(false);
    }
  };

  const isMenteeDetailMode = Boolean(data.menteeId);

  // Available thematic area options derived from snapshots/competencies or catalog
  const localAreaFilterOptions = useMemo(() => {
    if (data.thematicAreaOptions.length > 0) return data.thematicAreaOptions;
    const map = new Map<number, string>();
    for (const c of data.competencies) {
      if (c.thematic_area_id !== null) {
        map.set(
          c.thematic_area_id,
          c.thematicAreaName || `Thematic Area #${c.thematic_area_id}`,
        );
      }
    }
    for (const s of data.snapshots) {
      if (s.thematic_area_id !== null) {
        map.set(
          s.thematic_area_id,
          s.thematicAreaName || `Thematic Area #${s.thematic_area_id}`,
        );
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [data.competencies, data.snapshots, data.thematicAreaOptions]);

  // Scoped snapshots after client thematic-area filtering
  const filteredSnapshots = useMemo(() => {
    if (selectedThematicAreaId === "all") return data.snapshots;
    return data.snapshots.filter(
      (s) => String(s.thematic_area_id ?? "") === selectedThematicAreaId,
    );
  }, [data.snapshots, selectedThematicAreaId]);

  // Build chart points strictly from backend trend endpoints (with snapshot fallback only if trends empty)
  const chartPoints: ProgressChartPoint[] = useMemo(() => {
    if (isMenteeDetailMode && data.menteeTrends) {
      return data.menteeTrends.trends
        .filter(
          (t) =>
            selectedThematicAreaId === "all" ||
            String(t.thematic_area_id ?? "") === selectedThematicAreaId,
        )
        .map((t) => ({
          date: t.date,
          score: t.score,
          label:
            t.thematicAreaName ||
            (t.thematic_area_id !== null ? `Area #${t.thematic_area_id}` : null),
          competencyLevel: t.competency_level,
        }));
    }

    if (data.aggregateTrends) {
      return data.aggregateTrends.trends.map((t) => ({
        date: t.date,
        score: t.average_score,
        label: `${t.snapshot_count} snapshot${t.snapshot_count === 1 ? "" : "s"}`,
        count: t.snapshot_count,
      }));
    }

    return [];
  }, [data.aggregateTrends, data.menteeTrends, isMenteeDetailMode, selectedThematicAreaId]);

  // Compute real KPI metrics
  const kpis = useMemo(() => {
    if (!isMenteeDetailMode && data.summary) {
      return {
        avgScore: data.summary.total_snapshots > 0 ? `${data.summary.average_score.toFixed(1)}%` : "—",
        totalSnapshots: data.summary.total_snapshots,
        latestScore: "—",
        latestLevel: null as string | null,
        deltaLabel: null as number | null,
        competencyAreasCount: Object.keys(data.summary.competency_distribution).length,
      };
    }

    const sortedSnaps = [...filteredSnapshots].sort((a, b) => {
      const ta = new Date(a.recorded_at).getTime();
      const tb = new Date(b.recorded_at).getTime();
      return (Number.isNaN(ta) ? 0 : ta) - (Number.isNaN(tb) ? 0 : tb);
    });

    const total = sortedSnaps.length;
    const avg =
      total > 0
        ? `${(sortedSnaps.reduce((sum, s) => sum + s.score, 0) / total).toFixed(1)}%`
        : "—";
    const latest = total > 0 ? sortedSnaps[total - 1] : null;
    const first = total > 1 ? sortedSnaps[0] : null;
    const delta = latest && first ? Number((latest.score - first.score).toFixed(1)) : null;

    return {
      avgScore: avg,
      totalSnapshots: data.menteeTrends?.total_snapshots ?? total,
      latestScore: latest ? `${latest.score.toFixed(1)}%` : "—",
      latestLevel: latest?.competency_level ?? null,
      deltaLabel: delta,
      competencyAreasCount: data.competencies.length,
    };
  }, [data.competencies.length, data.menteeTrends?.total_snapshots, data.summary, filteredSnapshots, isMenteeDetailMode]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#194611] tracking-tight">
            {data.isAdminScope
              ? "Progress & Knowledge Tracking"
              : data.menteeName
              ? `${data.menteeName} — Progress`
              : "My Progress"}
          </h1>
          <p className="text-sm text-gray-500 mt-1 max-w-2xl">
            Track knowledge-score snapshots, competency mastery by thematic area, and chronological
            assessment trends from live program records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => void fetchFiltered()}
            disabled={isLoading}
            className="border-gray-200 bg-white text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className={cn("h-4 w-4 mr-1.5", isLoading && "animate-spin")} />
            {isLoading ? "Updating..." : "Refresh"}
          </Button>
          {data.isAdminScope && (
            <Button
              type="button"
              onClick={() => {
                setCreateError(null);
                setIsCreateOpen(true);
              }}
              className="bg-[#194611] hover:bg-[#13360d] text-white cursor-pointer"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Record Snapshot
            </Button>
          )}
        </div>
      </div>

      {/* Live Error Banner */}
      {data.error && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to load some progress metrics</p>
              <p className="text-xs text-red-700 mt-0.5">{data.error}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchFiltered()}
            disabled={isLoading}
            className="border-red-300 bg-white text-red-700 hover:bg-red-100 shrink-0 cursor-pointer"
          >
            Retry
          </Button>
        </div>
      )}

      {/* Filter Bar */}
      <Card className="bg-white border border-gray-200 shadow-xs">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            {(data.isAdminScope || data.role.toLowerCase().includes("mentor")) &&
              data.menteeOptions.length > 0 && (
                <div className="min-w-[200px] flex-1 space-y-1">
                  <Label className="text-xs font-semibold text-gray-600">Mentee</Label>
                  <select
                    value={selectedMenteeId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedMenteeId(val);
                      setCurrentPage(1);
                      void fetchFiltered({ menteeId: val, page: 1 });
                    }}
                    className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]"
                  >
                    {data.isAdminScope && <option value="">All Mentees (Cohort Summary)</option>}
                    {!data.isAdminScope && <option value="">Select a mentee...</option>}
                    {data.menteeOptions.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

            {data.isAdminScope && data.facilityOptions.length > 1 && (
              <div className="min-w-[170px] space-y-1">
                <Label className="text-xs font-semibold text-gray-600">Facility</Label>
                <select
                  value={selectedFacilityId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedFacilityId(val);
                    setCurrentPage(1);
                    void fetchFiltered({ facilityId: val, page: 1 });
                  }}
                  className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]"
                >
                  <option value="all">All Facilities</option>
                  {data.facilityOptions.map((f) => (
                    <option key={f.id} value={String(f.id)}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {data.isAdminScope && data.cycleOptions.length > 0 && (
              <div className="min-w-[160px] space-y-1">
                <Label className="text-xs font-semibold text-gray-600">Cycle</Label>
                <select
                  value={selectedCycleId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedCycleId(val);
                    setCurrentPage(1);
                    void fetchFiltered({ cycleId: val, page: 1 });
                  }}
                  className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]"
                >
                  <option value="all">All Cycles</option>
                  {data.cycleOptions.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {localAreaFilterOptions.length > 0 && (
              <div className="min-w-[180px] space-y-1">
                <Label className="text-xs font-semibold text-gray-600">Thematic Area</Label>
                <select
                  value={selectedThematicAreaId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedThematicAreaId(val);
                    if (data.isAdminScope && !selectedMenteeId) {
                      setCurrentPage(1);
                      void fetchFiltered({ thematicAreaId: val, page: 1 });
                    }
                  }}
                  className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]"
                >
                  <option value="all">All Thematic Areas</option>
                  {localAreaFilterOptions.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-gray-600 flex items-center gap-1">
                <Calendar className="h-3 w-3" /> Start Date
              </Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-9 text-xs w-36 bg-white"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-gray-600 flex items-center gap-1">
                <Calendar className="h-3 w-3" /> End Date
              </Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-9 text-xs w-36 bg-white"
              />
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => void fetchFiltered({ page: 1 })}
                disabled={isLoading}
                className="h-9 bg-[#194611] hover:bg-[#13360d] text-white text-xs cursor-pointer"
              >
                <Filter className="h-3.5 w-3.5 mr-1.5" />
                Apply
              </Button>
              {(startDate || endDate || selectedThematicAreaId !== "all") && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setStartDate("");
                    setEndDate("");
                    setSelectedThematicAreaId("all");
                    void fetchFiltered({
                      startDate: "",
                      endDate: "",
                      thematicAreaId: "all",
                      page: 1,
                    });
                  }}
                  disabled={isLoading}
                  className="h-9 text-xs border-gray-200 cursor-pointer"
                >
                  Reset
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white border border-gray-200 shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Average Knowledge Score
              </p>
              <span className="h-8 w-8 rounded-lg bg-emerald-50 text-[#194611] flex items-center justify-center">
                <BarChart3 className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-gray-900">{kpis.avgScore}</p>
            <p className="mt-1 text-xs text-gray-500">Across recorded snapshots</p>
          </CardContent>
        </Card>

        <Card className="bg-white border border-gray-200 shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                {isMenteeDetailMode ? "Latest Recorded Score" : "Competency Tiers"}
              </p>
              <span className="h-8 w-8 rounded-lg bg-[#FDD028]/25 text-amber-900 flex items-center justify-center">
                <Award className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <p className="text-2xl font-bold text-gray-900">
                {isMenteeDetailMode ? kpis.latestScore : kpis.competencyAreasCount}
              </p>
              {isMenteeDetailMode && kpis.latestLevel && (
                <Badge
                  variant="outline"
                  className={cn("text-xs capitalize", levelBadgeStyle(kpis.latestLevel))}
                >
                  {kpis.latestLevel}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {isMenteeDetailMode ? "Most recent assessment snapshot" : "Active competency categories"}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-white border border-gray-200 shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Total Snapshots
              </p>
              <span className="h-8 w-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-gray-900">{kpis.totalSnapshots}</p>
            <p className="mt-1 text-xs text-gray-500">Chronological evaluations logged</p>
          </CardContent>
        </Card>

        <Card className="bg-white border border-gray-200 shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                {kpis.deltaLabel !== null ? "Score Progression" : "Areas Assessed"}
              </p>
              <span className="h-8 w-8 rounded-lg bg-emerald-50 text-[#194611] flex items-center justify-center">
                {kpis.deltaLabel !== null && kpis.deltaLabel < 0 ? (
                  <TrendingDown className="h-4 w-4 text-amber-600" />
                ) : (
                  <TrendingUp className="h-4 w-4" />
                )}
              </span>
            </div>
            <p
              className={cn(
                "mt-2 text-2xl font-bold",
                kpis.deltaLabel !== null
                  ? kpis.deltaLabel >= 0
                    ? "text-emerald-700"
                    : "text-amber-700"
                  : "text-gray-900",
              )}
            >
              {kpis.deltaLabel !== null
                ? `${kpis.deltaLabel >= 0 ? "+" : ""}${kpis.deltaLabel}%`
                : kpis.competencyAreasCount}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {kpis.deltaLabel !== null
                ? "Change from first to latest snapshot"
                : "Thematic areas with competency scores"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ProgressChart
          title={isMenteeDetailMode ? "Score Progression Over Time" : "Cohort Average Score Trend"}
          description={
            isMenteeDetailMode
              ? "Historical knowledge scores grouped by date and thematic area."
              : "Historical average scores across recorded snapshots."
          }
          points={chartPoints}
        />

        <CompetencyChart
          competencies={data.competencies}
          distribution={data.summary?.competency_distribution}
          isAggregateView={!isMenteeDetailMode && data.isAdminScope}
        />
      </div>

      {/* Snapshots History Table */}
      <Card className="bg-white border border-gray-200 shadow-xs">
        <CardHeader className="border-b border-gray-100 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold text-gray-900">
                Knowledge-Score Snapshots ({filteredSnapshots.length})
              </CardTitle>
              <CardDescription>
                Detailed log of every knowledge-score snapshot returned by the backend.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          {filteredSnapshots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/60 py-10 px-4 text-center">
              <Activity className="h-8 w-8 text-gray-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-gray-700">No knowledge-score snapshots yet</p>
              <p className="text-xs text-gray-500 mt-1">
                Snapshots appear here as exams, assessments, or manual evaluations are recorded.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-gray-200 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                      <th className="py-3 px-3">Recorded At</th>
                      <th className="py-3 px-3">Thematic Area</th>
                      <th className="py-3 px-3">Cycle</th>
                      <th className="py-3 px-3">Score</th>
                      <th className="py-3 px-3">Competency Level</th>
                      <th className="py-3 px-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredSnapshots.map((snap, idx) => (
                      <tr
                        key={`${snap.id}-${snap.recorded_at}-${idx}`}
                        className="hover:bg-gray-50/70 transition"
                      >
                        <td className="py-3 px-3 text-xs text-gray-700 whitespace-nowrap">
                          {formatDateTime(snap.recorded_at)}
                        </td>
                        <td className="py-3 px-3 font-medium text-gray-900">
                          {snap.thematicAreaName ||
                            (snap.thematic_area_id !== null
                              ? `Thematic Area #${snap.thematic_area_id}`
                              : "General")}
                        </td>
                        <td className="py-3 px-3 text-xs text-gray-600">
                          {snap.cycleName || (snap.cycle_id ? `Cycle #${snap.cycle_id}` : "—")}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2 min-w-[110px]">
                            <div className="h-2 w-16 rounded-full bg-gray-200 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#194611]"
                                style={{ width: `${Math.max(0, Math.min(100, snap.score))}%` }}
                              />
                            </div>
                            <span className="font-bold text-[#194611] text-xs">
                              {snap.score.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          {snap.competency_level ? (
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[11px] capitalize",
                                levelBadgeStyle(snap.competency_level),
                              )}
                            >
                              {snap.competency_level.replace(/[_-]+/g, " ")}
                            </Badge>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {snap.id > 0 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => void handleOpenSnapshotDetail(snap)}
                              className="h-7 px-2.5 text-xs text-[#194611] hover:bg-emerald-50 cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5 mr-1" />
                              View
                            </Button>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {!isMenteeDetailMode &&
                data.paginatedSnapshots &&
                data.paginatedSnapshots.totalPages > 1 && (
                  <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-600">
                    <span>
                      Page {data.paginatedSnapshots.page} of {data.paginatedSnapshots.totalPages} (
                      {data.paginatedSnapshots.total} total)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={currentPage <= 1 || isLoading}
                        onClick={() => {
                          const next = currentPage - 1;
                          setCurrentPage(next);
                          void fetchFiltered({ page: next });
                        }}
                        className="h-7 text-xs cursor-pointer"
                      >
                        Previous
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          currentPage >= data.paginatedSnapshots.totalPages || isLoading
                        }
                        onClick={() => {
                          const next = currentPage + 1;
                          setCurrentPage(next);
                          void fetchFiltered({ page: next });
                        }}
                        className="h-7 text-xs cursor-pointer"
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Snapshot Detail Modal (GET /api/v1/progress/knowledge-snapshots/{id}) */}
      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="bg-white sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#194611]">
              Knowledge-Score Snapshot #{detailSnapshot?.id}
            </DialogTitle>
            <DialogDescription>
              Verified snapshot record retrieved from the backend progress service.
            </DialogDescription>
          </DialogHeader>

          {isLoadingDetail ? (
            <div className="py-8 flex items-center justify-center text-sm text-gray-500 gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#194611]" />
              Loading snapshot details...
            </div>
          ) : detailSnapshot ? (
            <div className="space-y-3 text-sm pt-2">
              {detailError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                  {detailError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-gray-50 border border-gray-100 p-3">
                  <p className="text-[11px] uppercase font-semibold text-gray-500">Score</p>
                  <p className="text-lg font-bold text-[#194611] mt-0.5">
                    {detailSnapshot.score.toFixed(1)}%
                  </p>
                </div>
                <div className="rounded-lg bg-gray-50 border border-gray-100 p-3">
                  <p className="text-[11px] uppercase font-semibold text-gray-500">
                    Competency Level
                  </p>
                  <p className="text-sm font-semibold text-gray-900 mt-1 capitalize">
                    {detailSnapshot.competency_level?.replace(/[_-]+/g, " ") || "—"}
                  </p>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-gray-100 p-3.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-gray-500">Thematic Area</span>
                  <span className="font-medium text-gray-900">
                    {detailSnapshot.thematicAreaName ||
                      (detailSnapshot.thematic_area_id !== null
                        ? `Thematic Area #${detailSnapshot.thematic_area_id}`
                        : "General")}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-gray-500">Mentorship Cycle</span>
                  <span className="font-medium text-gray-900">
                    {detailSnapshot.cycleName || `Cycle #${detailSnapshot.cycle_id}`}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-gray-500">Facility</span>
                  <span className="font-medium text-gray-900">
                    {detailSnapshot.facilityName || `Facility #${detailSnapshot.facility_id}`}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-gray-500">Recorded At</span>
                  <span className="font-medium text-gray-900">
                    {formatDateTime(detailSnapshot.recorded_at)}
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsDetailOpen(false)}
              className="cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Admin Create Snapshot Modal (POST /api/v1/progress/knowledge-snapshots) */}
      {data.isAdminScope && (
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogContent className="bg-white sm:max-w-lg rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold text-[#194611]">
                Record Knowledge-Score Snapshot
              </DialogTitle>
              <DialogDescription>
                Create a new competency score snapshot for a mentee in an active cycle.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleCreateSnapshot} className="space-y-4 pt-2">
              {createError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-gray-700">Mentee *</Label>
                  <select
                    value={formMenteeId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormMenteeId(val);
                      const chosen = data.menteeOptions.find((m) => String(m.id) === val);
                      if (chosen?.facility_id) {
                        setFormFacilityId(String(chosen.facility_id));
                      }
                    }}
                    required
                    className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs"
                  >
                    <option value="">Select mentee...</option>
                    {data.menteeOptions.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-gray-700">Facility *</Label>
                  <select
                    value={formFacilityId}
                    onChange={(e) => setFormFacilityId(e.target.value)}
                    required
                    className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs"
                  >
                    <option value="">Select facility...</option>
                    {data.facilityOptions.map((f) => (
                      <option key={f.id} value={String(f.id)}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-gray-700">Mentorship Cycle *</Label>
                  <select
                    value={formCycleId}
                    onChange={(e) => setFormCycleId(e.target.value)}
                    required
                    className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs"
                  >
                    <option value="">Select cycle...</option>
                    {data.cycleOptions.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-gray-700">Thematic Area</Label>
                  <select
                    value={formAreaId}
                    onChange={(e) => setFormAreaId(e.target.value)}
                    className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs"
                  >
                    <option value="">General / Unspecified</option>
                    {data.thematicAreaOptions.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-gray-700">Score (0–100) *</Label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={formScore}
                    onChange={(e) => setFormScore(e.target.value)}
                    placeholder="e.g. 85.5"
                    required
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-gray-700">Competency Level</Label>
                  <select
                    value={formLevel}
                    onChange={(e) => setFormLevel(e.target.value)}
                    className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs"
                  >
                    <option value="">Auto / None</option>
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="proficient">Proficient</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCreateOpen(false)}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isCreating}
                  className="bg-[#194611] hover:bg-[#13360d] text-white cursor-pointer"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Save Snapshot"
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
