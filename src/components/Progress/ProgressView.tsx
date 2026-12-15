"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ProgressChart, type ProgressChartPoint } from "@/components/Progress/ProgressChart";
import { CompetencyChart } from "@/components/Progress/CompetencyChart";
import {
  confirmMyModuleCompletion,
  getProgressPageData,
} from "@/services/progress.service";
import type {
  MenteeModuleProgressDetail,
  ProgressPageData,
} from "@/types/progress";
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

function statusBadgeStyle(status: string, completed: boolean): string {
  if (completed || status === "completed") {
    return "bg-emerald-100 text-[#194611] border-emerald-200";
  }
  if (status === "in_progress") {
    return "bg-[#FDD028]/25 text-amber-950 border-[#FDD028]/60";
  }
  return "bg-gray-100 text-gray-700 border-gray-200";
}

export function ProgressView({ initialData }: { initialData: ProgressPageData }) {
  const [data, setData] = useState<ProgressPageData>(initialData);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedThematicAreaId, setSelectedThematicAreaId] = useState<string>("all");
  const [selectedMenteeId, setSelectedMenteeId] = useState<string>(
    initialData.menteeId ? String(initialData.menteeId) : ""
  );
  const [expandedModuleIds, setExpandedModuleIds] = useState<Record<number, boolean>>({});
  const [confirmingModuleId, setConfirmingModuleId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const isMentorOrAdmin = data.isAdminScope || data.role.toLowerCase().includes("mentor");

  const handleRefresh = async (overrides?: { menteeId?: string; thematicAreaId?: string }) => {
    setIsLoading(true);
    try {
      const mIdStr = overrides?.menteeId !== undefined ? overrides.menteeId : selectedMenteeId;
      const tIdStr =
        overrides?.thematicAreaId !== undefined ? overrides.thematicAreaId : selectedThematicAreaId;
      const fresh = await getProgressPageData({
        menteeId: mIdStr ? Number(mIdStr) : null,
        thematicAreaId: tIdStr !== "all" ? Number(tIdStr) : undefined,
      });
      setData(fresh);
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmModule = async (mod: MenteeModuleProgressDetail) => {
    setConfirmingModuleId(mod.moduleId);
    setFeedback(null);
    try {
      const res = await confirmMyModuleCompletion(mod.moduleId, mod.cycleId);
      setFeedback({
        type: "success",
        text: res.message || `Confirmed completion for "${mod.title}".`,
      });
      await handleRefresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Complete all required resources before confirming module completion.",
      });
    } finally {
      setConfirmingModuleId(null);
    }
  };

  const toggleModuleExpanded = (moduleId: number) => {
    setExpandedModuleIds((prev) => ({ ...prev, [moduleId]: !prev[moduleId] }));
  };

  const filteredCourses = useMemo(() => {
    if (selectedThematicAreaId === "all") return data.courseProgress;
    return data.courseProgress.filter(
      (cp) => String(cp.thematicAreaId) === selectedThematicAreaId
    );
  }, [data.courseProgress, selectedThematicAreaId]);

  const filteredModules = useMemo(() => {
    if (selectedThematicAreaId === "all") return data.modules;
    return data.modules.filter(
      (m) => String(m.thematicAreaId) === selectedThematicAreaId
    );
  }, [data.modules, selectedThematicAreaId]);

  const filteredCompetencies = useMemo(() => {
    if (selectedThematicAreaId === "all") return data.competencies;
    return data.competencies.filter(
      (c) => String(c.thematic_area_id ?? "") === selectedThematicAreaId
    );
  }, [data.competencies, selectedThematicAreaId]);

  const chartPoints: ProgressChartPoint[] = useMemo(() => {
    return data.trendPoints
      .filter(
        (t) =>
          selectedThematicAreaId === "all" ||
          String(t.thematic_area_id ?? "") === selectedThematicAreaId
      )
      .map((t) => ({
        date: t.date,
        score: t.score,
        label: t.thematicAreaName,
        competencyLevel: t.competency_level,
      }));
  }, [data.trendPoints, selectedThematicAreaId]);

  const kpis = useMemo(() => {
    const totalModules = filteredModules.length;
    const completedModules = filteredModules.filter((m) => m.completed).length;
    const totalResources = filteredModules.reduce((acc, m) => acc + m.totalResources, 0);
    const completedResources = filteredModules.reduce(
      (acc, m) => acc + m.completedResources,
      0
    );
    const overallPct =
      totalResources > 0
        ? Math.round((completedResources / totalResources) * 100)
        : totalModules > 0
          ? Math.round(
              filteredModules.reduce((acc, m) => acc + m.completionPercentage, 0) /
                totalModules
            )
          : 0;

    const recordedExamScores: number[] = [];
    for (const cp of filteredCourses) {
      if (cp.preTestScore !== null) recordedExamScores.push(cp.preTestScore);
      if (cp.postTestScore !== null) recordedExamScores.push(cp.postTestScore);
      if (cp.practicalScore !== null) recordedExamScores.push(cp.practicalScore);
    }
    const avgAssessmentScore =
      recordedExamScores.length > 0
        ? `${Math.round(
            recordedExamScores.reduce((a, b) => a + b, 0) / recordedExamScores.length
          )}%`
        : "—";

    return {
      overallPct,
      totalModules,
      completedModules,
      totalResources,
      completedResources,
      avgAssessmentScore,
      recordedScoresCount: recordedExamScores.length,
    };
  }, [filteredCourses, filteredModules]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#194611] tracking-tight">
            {isMentorOrAdmin
              ? data.menteeName
                ? `${data.menteeName} — Module & Course Progress`
                : "Mentee Learning Progress"
              : "My Learning Progress"}
          </h1>
          <p className="text-sm text-gray-500 mt-1 max-w-2xl">
            Live module completion, required resource progress, and examination milestones across your clinical courses.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => void handleRefresh()}
          disabled={isLoading}
          className="border-gray-200 bg-white text-gray-700 hover:bg-gray-50 cursor-pointer w-fit"
        >
          <RefreshCw className={cn("h-4 w-4 mr-1.5", isLoading && "animate-spin")} />
          {isLoading ? "Updating..." : "Refresh"}
        </Button>
      </div>

      {/* Feedback & Errors */}
      {feedback && (
        <div
          className={cn(
            "rounded-xl border px-4 py-3 text-xs font-medium flex items-center gap-2",
            feedback.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-red-200 bg-red-50 text-red-800"
          )}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {data.error && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to load some progress details</p>
              <p className="text-xs text-red-700 mt-0.5">{data.error}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleRefresh()}
            disabled={isLoading}
            className="border-red-300 bg-white text-red-700 hover:bg-red-100 shrink-0 cursor-pointer"
          >
            Retry
          </Button>
        </div>
      )}

      {/* Filter Bar */}
      {(data.thematicAreaOptions.length > 0 ||
        (isMentorOrAdmin && data.menteeOptions.length > 0)) && (
        <Card className="bg-white border border-gray-200 shadow-xs">
          <CardContent className="p-4 flex flex-wrap items-end gap-4">
            {isMentorOrAdmin && data.menteeOptions.length > 0 && (
              <div className="min-w-[200px] flex-1 max-w-xs space-y-1">
                <Label className="text-xs font-semibold text-gray-600">Mentee</Label>
                <select
                  value={selectedMenteeId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedMenteeId(val);
                    setSelectedThematicAreaId("all");
                    void handleRefresh({ menteeId: val, thematicAreaId: "all" });
                  }}
                  className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]"
                >
                  {data.menteeOptions.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {data.thematicAreaOptions.length > 0 && (
              <div className="min-w-[200px] flex-1 max-w-xs space-y-1">
                <Label className="text-xs font-semibold text-gray-600">Thematic Area</Label>
                <select
                  value={selectedThematicAreaId}
                  onChange={(e) => setSelectedThematicAreaId(e.target.value)}
                  className="h-9 w-full rounded-md border border-gray-200 bg-white px-2.5 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]"
                >
                  <option value="all">All Thematic Areas</option>
                  {data.thematicAreaOptions.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white border border-gray-200 shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Overall Completion
              </p>
              <span className="h-8 w-8 rounded-lg bg-emerald-50 text-[#194611] flex items-center justify-center">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-gray-900">{kpis.overallPct}%</p>
            <p className="mt-1 text-xs text-gray-500">Across assigned modules</p>
          </CardContent>
        </Card>

        <Card className="bg-white border border-gray-200 shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Modules Completed
              </p>
              <span className="h-8 w-8 rounded-lg bg-emerald-50 text-[#194611] flex items-center justify-center">
                <Layers className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-gray-900">
              {kpis.completedModules} / {kpis.totalModules}
            </p>
            <p className="mt-1 text-xs text-gray-500">Confirmed module completions</p>
          </CardContent>
        </Card>

        <Card className="bg-white border border-gray-200 shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Required Resources
              </p>
              <span className="h-8 w-8 rounded-lg bg-[#FDD028]/25 text-amber-900 flex items-center justify-center">
                <BookOpen className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-gray-900">
              {kpis.completedResources} / {kpis.totalResources}
            </p>
            <p className="mt-1 text-xs text-gray-500">Completed study materials</p>
          </CardContent>
        </Card>

        <Card className="bg-white border border-gray-200 shadow-xs">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Avg. Exam &amp; Practical
              </p>
              <span className="h-8 w-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                <Award className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-gray-900">{kpis.avgAssessmentScore}</p>
            <p className="mt-1 text-xs text-gray-500">
              {kpis.recordedScoresCount > 0
                ? `Across ${kpis.recordedScoresCount} graded milestone${kpis.recordedScoresCount === 1 ? "" : "s"}`
                : "No exam or practical scores yet"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Live Course & Module Completion Breakdown */}
      <Card className="bg-white border border-gray-200 shadow-xs">
        <CardHeader className="border-b border-gray-100 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold text-gray-900 flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#194611]" />
                Course &amp; Module Completion
              </CardTitle>
              <CardDescription>
                Required resources and confirmation status per module.
              </CardDescription>
            </div>
            {!isMentorOrAdmin && (
              <Link
                href="/learning/modules"
                className="text-xs font-semibold text-[#194611] hover:underline"
              >
                Open Learning Materials →
              </Link>
            )}
          </div>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          {filteredCourses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/60 py-10 px-4 text-center">
              <BookOpen className="h-8 w-8 text-gray-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-gray-700">No assigned modules yet</p>
              <p className="text-xs text-gray-500 mt-1">
                Once your mentor grants module access, your resource and module completion progress will appear here.
              </p>
            </div>
          ) : (
            filteredCourses.map((cp) => {
              const stageLabel =
                cp.stage === 4
                  ? "Stage 4 · Practical Ready / Done"
                  : cp.stage === 3
                    ? "Stage 3 · Post-Exam"
                    : cp.stage === 2
                      ? "Stage 2 · Studying Modules"
                      : "Stage 1 · Baseline Pre-Exam";

              return (
                <div
                  key={`${cp.thematicAreaId}-${cp.thematicAreaName}`}
                  className="rounded-xl border border-gray-200 bg-gray-50/50 p-4 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-gray-900">{cp.thematicAreaName}</h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {cp.modulesCompleted} of {cp.totalModules} modules completed ·{" "}
                        {cp.resourcesCompleted} of {cp.totalResources} required resources done
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className="text-[10px] bg-white text-[#194611] border-emerald-200"
                      >
                        {stageLabel}
                      </Badge>
                      {cp.preTestScore !== null && (
                        <Badge className="bg-emerald-50 text-[#194611] border border-emerald-200 text-[10px]">
                          Pre-Exam: {Math.round(cp.preTestScore)}%
                        </Badge>
                      )}
                      {cp.postTestScore !== null && (
                        <Badge className="bg-emerald-100 text-[#194611] border border-emerald-200 text-[10px]">
                          Post-Exam: {Math.round(cp.postTestScore)}%
                        </Badge>
                      )}
                      {cp.practicalScore !== null && (
                        <Badge className="bg-[#194611] text-white text-[10px]">
                          Practical: {Math.round(cp.practicalScore)}%
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-gray-600">
                      <span>Course Progress</span>
                      <span className="text-[#194611]">{cp.completionPercentage}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-gray-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#194611] transition-all duration-300"
                        style={{ width: `${cp.completionPercentage}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {cp.modules.map((mod) => {
                      const isExpanded = Boolean(expandedModuleIds[mod.moduleId]);
                      const readyToConfirm =
                        !isMentorOrAdmin &&
                        !mod.completed &&
                        mod.totalResources > 0 &&
                        mod.incompleteResources === 0;

                      return (
                        <div
                          key={mod.moduleId}
                          className="rounded-xl border border-gray-200 bg-white p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <Link
                                href={`/learning/modules/${mod.moduleId}`}
                                className="text-sm font-semibold text-gray-900 hover:text-[#194611] hover:underline"
                              >
                                {mod.title}
                              </Link>
                              <p className="text-xs text-gray-500 mt-0.5">
                                {mod.completedResources} of {mod.totalResources} required resources ·{" "}
                                {mod.completionPercentage}% complete
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] capitalize",
                                  statusBadgeStyle(mod.status, mod.completed)
                                )}
                              >
                                {mod.completed ? (
                                  <>
                                    <CheckCircle2 className="h-3 w-3 mr-1" />
                                    Completed
                                  </>
                                ) : mod.status === "in_progress" ? (
                                  <>
                                    <Clock className="h-3 w-3 mr-1" />
                                    In Progress
                                  </>
                                ) : (
                                  "Not Started"
                                )}
                              </Badge>

                              {readyToConfirm && (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={confirmingModuleId === mod.moduleId}
                                  onClick={() => void handleConfirmModule(mod)}
                                  className="h-7 bg-[#194611] hover:bg-[#13360d] text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  {confirmingModuleId === mod.moduleId ? (
                                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                  ) : (
                                    <CheckCircle2 className="h-3 w-3 mr-1" />
                                  )}
                                  Confirm Completion
                                </Button>
                              )}

                              {mod.resources.length > 0 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => toggleModuleExpanded(mod.moduleId)}
                                  className="h-7 px-2 text-xs text-gray-600 cursor-pointer"
                                >
                                  {isExpanded ? (
                                    <>
                                      Hide Resources
                                      <ChevronUp className="h-3.5 w-3.5 ml-1" />
                                    </>
                                  ) : (
                                    <>
                                      Resources ({mod.resources.length})
                                      <ChevronDown className="h-3.5 w-3.5 ml-1" />
                                    </>
                                  )}
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#194611] transition-all duration-300"
                              style={{ width: `${mod.completionPercentage}%` }}
                            />
                          </div>

                          {isExpanded && mod.resources.length > 0 && (
                            <div className="pt-2 border-t border-gray-100 space-y-1.5">
                              {mod.resources.map((res) => (
                                <div
                                  key={res.id}
                                  className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-md bg-gray-50/70"
                                >
                                  <span
                                    className={cn(
                                      "truncate",
                                      res.completed ? "text-gray-900 font-medium" : "text-gray-600"
                                    )}
                                  >
                                    {res.title}
                                  </span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    {res.completedAt && (
                                      <span className="text-[11px] text-gray-400">
                                        {formatDateTime(res.completedAt)}
                                      </span>
                                    )}
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        "text-[10px]",
                                        res.completed
                                          ? "bg-emerald-50 text-[#194611] border-emerald-200"
                                          : "bg-white text-gray-500 border-gray-200"
                                      )}
                                    >
                                      {res.completed ? "Done" : "Pending"}
                                    </Badge>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ProgressChart
          title="Learning & Score Progression"
          description="Chronological progression across module completions and exam results."
          points={chartPoints}
        />

        <CompetencyChart competencies={filteredCompetencies} />
      </div>

      {/* Module Completion History Table */}
      <Card className="bg-white border border-gray-200 shadow-xs">
        <CardHeader className="border-b border-gray-100 pb-4">
          <CardTitle className="text-base font-bold text-gray-900">
            Module Completion Log ({filteredModules.length})
          </CardTitle>
          <CardDescription>
            Status, required resource counts, and completion timestamps per module.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          {filteredModules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/60 py-8 px-4 text-center text-xs text-gray-500">
              No module progress records found yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-gray-200 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    <th className="py-3 px-3">Module</th>
                    <th className="py-3 px-3">Thematic Area</th>
                    <th className="py-3 px-3">Resources</th>
                    <th className="py-3 px-3">Progress</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Completed At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredModules.map((mod) => (
                    <tr key={mod.moduleId} className="hover:bg-gray-50/70 transition">
                      <td className="py-3 px-3 font-medium text-gray-900">
                        <Link
                          href={`/learning/modules/${mod.moduleId}`}
                          className="hover:text-[#194611] hover:underline"
                        >
                          {mod.title}
                        </Link>
                      </td>
                      <td className="py-3 px-3 text-xs text-gray-600">{mod.thematicAreaName}</td>
                      <td className="py-3 px-3 text-xs text-gray-700">
                        {mod.completedResources} / {mod.totalResources}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 min-w-[110px]">
                          <div className="h-2 w-16 rounded-full bg-gray-200 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#194611]"
                              style={{ width: `${mod.completionPercentage}%` }}
                            />
                          </div>
                          <span className="font-bold text-[#194611] text-xs">
                            {mod.completionPercentage}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] capitalize",
                            statusBadgeStyle(mod.status, mod.completed)
                          )}
                        >
                          {mod.completed ? "Completed" : mod.status.replace(/[_-]+/g, " ")}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-xs text-gray-600 whitespace-nowrap">
                        {formatDateTime(mod.completedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
