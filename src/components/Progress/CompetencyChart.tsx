"use client";

import React from "react";
import { Award, Layers } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { CompetencyBreakdownItem } from "@/types/progress";
import { cn } from "@/lib/utils";

interface CompetencyChartProps {
  competencies: CompetencyBreakdownItem[];
  distribution?: Record<string, number> | null;
  isAggregateView?: boolean;
}

function formatDate(dateStr?: string): string {
  if (!dateStr) return "";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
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

function barColor(score: number): string {
  if (score >= 80) return "bg-[#194611]";
  if (score >= 60) return "bg-[#FDD028]";
  return "bg-amber-500";
}

export function CompetencyChart({
  competencies,
  distribution,
  isAggregateView = false,
}: CompetencyChartProps) {
  const distEntries = distribution
    ? Object.entries(distribution).filter(([, count]) => count > 0)
    : [];
  const totalDistCount = distEntries.reduce((acc, [, count]) => acc + count, 0);

  return (
    <Card className="bg-white border border-gray-200 shadow-xs">
      <CardHeader className="border-b border-gray-100 pb-4">
        <CardTitle className="text-base font-bold text-gray-900 flex items-center gap-2">
          <Award className="h-4 w-4 text-[#194611]" />
          {isAggregateView ? "Competency Level Distribution" : "Competency Breakdown"}
        </CardTitle>
        <CardDescription>
          {isAggregateView
            ? "Snapshot distribution across clinical competency tiers."
            : "Latest knowledge scores across clinical thematic areas."}
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-5">
        {isAggregateView ? (
          distEntries.length === 0 ? (
            <div className="h-56 rounded-xl border border-dashed border-gray-200 bg-gray-50/60 flex flex-col items-center justify-center text-center px-4">
              <Layers className="h-7 w-7 text-gray-400 mb-2" />
              <p className="text-sm font-medium text-gray-700">No competency distribution data</p>
              <p className="text-xs text-gray-500 mt-1">
                Competency distribution appears once snapshots are recorded.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {distEntries.map(([level, count]) => {
                const pct = totalDistCount > 0 ? Math.round((count / totalDistCount) * 100) : 0;
                return (
                  <div key={level} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-gray-800 capitalize">
                        {level.replace(/[_-]+/g, " ")}
                      </span>
                      <span className="text-gray-600 font-medium">
                        {count} snapshots ({pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#194611] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : competencies.length === 0 ? (
          <div className="h-56 rounded-xl border border-dashed border-gray-200 bg-gray-50/60 flex flex-col items-center justify-center text-center px-4">
            <Award className="h-7 w-7 text-gray-400 mb-2" />
            <p className="text-sm font-medium text-gray-700">No competency breakdown yet</p>
            <p className="text-xs text-gray-500 mt-1">
              Thematic area mastery scores will appear after assessments or snapshots are recorded.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {competencies.map((item, idx) => {
              const clamped = Math.max(0, Math.min(100, item.score));
              const areaLabel =
                item.thematicAreaName ||
                (item.thematic_area_id !== null
                  ? `Thematic Area #${item.thematic_area_id}`
                  : "General Clinical Competency");

              return (
                <div
                  key={`${item.thematic_area_id ?? "general"}-${idx}`}
                  className="rounded-lg border border-gray-100 bg-gray-50/50 p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-gray-900">{areaLabel}</span>
                    <div className="flex items-center gap-2">
                      {item.competency_level && (
                        <Badge
                          variant="outline"
                          className={cn("text-[11px] capitalize", levelBadgeStyle(item.competency_level))}
                        >
                          {item.competency_level.replace(/[_-]+/g, " ")}
                        </Badge>
                      )}
                      <span className="text-sm font-bold text-[#194611]">
                        {clamped.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  <div className="h-2.5 w-full rounded-full bg-gray-200/80 overflow-hidden">
                    <div
                      className={cn("h-full rounded-full transition-all", barColor(clamped))}
                      style={{ width: `${clamped}%` }}
                    />
                  </div>

                  {item.recorded_at && (
                    <p className="text-[11px] text-gray-500">
                      Last updated {formatDate(item.recorded_at)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
