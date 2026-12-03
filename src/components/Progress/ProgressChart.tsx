"use client";

import React, { useMemo, useState } from "react";
import { TrendingUp } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export interface ProgressChartPoint {
  date: string;
  score: number;
  label?: string | null;
  competencyLevel?: string | null;
  count?: number;
}

interface ProgressChartProps {
  title?: string;
  description?: string;
  points: ProgressChartPoint[];
}

function formatShortDate(dateStr: string): string {
  if (!dateStr) return "";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function ProgressChart({
  title = "Knowledge Score Trend",
  description = "Chronological progression of recorded knowledge scores.",
  points,
}: ProgressChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const sortedPoints = useMemo(() => {
    return [...points].sort((a, b) => {
      const ta = new Date(a.date).getTime();
      const tb = new Date(b.date).getTime();
      if (Number.isNaN(ta) || Number.isNaN(tb)) return a.date.localeCompare(b.date);
      return ta - tb;
    });
  }, [points]);

  const width = 640;
  const height = 240;
  const padLeft = 44;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const coordinates = useMemo(() => {
    const n = sortedPoints.length;
    return sortedPoints.map((pt, idx) => {
      const x = n === 1 ? padLeft + plotW / 2 : padLeft + (idx / (n - 1)) * plotW;
      const clampedScore = Math.max(0, Math.min(100, pt.score));
      const y = padTop + plotH - (clampedScore / 100) * plotH;
      return { ...pt, x, y, clampedScore };
    });
  }, [plotH, plotW, sortedPoints]);

  const polylinePoints = coordinates.map((c) => `${c.x},${c.y}`).join(" ");
  const areaPath =
    coordinates.length >= 2
      ? `M ${coordinates[0].x},${padTop + plotH} ` +
        coordinates.map((c) => `L ${c.x},${c.y}`).join(" ") +
        ` L ${coordinates[coordinates.length - 1].x},${padTop + plotH} Z`
      : "";

  const activePoint = hoveredIdx !== null ? coordinates[hoveredIdx] ?? null : null;

  return (
    <Card className="bg-white border border-gray-200 shadow-xs">
      <CardHeader className="border-b border-gray-100 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base font-bold text-gray-900 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#194611]" />
              {title}
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          {activePoint && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-xs">
              <span className="font-semibold text-[#194611]">{activePoint.clampedScore.toFixed(1)}%</span>
              <span className="text-gray-600">• {formatShortDate(activePoint.date)}</span>
              {activePoint.label && <span className="text-gray-600 hidden sm:inline">• {activePoint.label}</span>}
              {activePoint.competencyLevel && (
                <Badge variant="outline" className="text-[10px] bg-white border-emerald-200 text-emerald-800 capitalize">
                  {activePoint.competencyLevel}
                </Badge>
              )}
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-5">
        {coordinates.length === 0 ? (
          <div className="h-56 rounded-xl border border-dashed border-gray-200 bg-gray-50/60 flex flex-col items-center justify-center text-center px-4">
            <TrendingUp className="h-7 w-7 text-gray-400 mb-2" />
            <p className="text-sm font-medium text-gray-700">No trend data available</p>
            <p className="text-xs text-gray-500 mt-1">
              Knowledge-score snapshots recorded over time will be plotted here.
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full min-w-[420px] h-auto select-none"
              role="img"
              aria-label={title}
            >
              <defs>
                <linearGradient id="progressAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#194611" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#194611" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Y-Axis gridlines */}
              {[0, 25, 50, 75, 100].map((tick) => {
                const y = padTop + plotH - (tick / 100) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      x2={width - padRight}
                      y1={y}
                      y2={y}
                      stroke="#e5e7eb"
                      strokeDasharray={tick === 0 ? undefined : "3 3"}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-gray-400 text-[10px]"
                    >
                      {tick}%
                    </text>
                  </g>
                );
              })}

              {/* Area fill */}
              {areaPath && <path d={areaPath} fill="url(#progressAreaGrad)" />}

              {/* Trend line */}
              {coordinates.length >= 2 && (
                <polyline
                  fill="none"
                  stroke="#194611"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={polylinePoints}
                />
              )}

              {/* Data points & X-axis labels */}
              {coordinates.map((pt, idx) => {
                const isHovered = hoveredIdx === idx;
                const showLabel =
                  coordinates.length <= 8 ||
                  idx === 0 ||
                  idx === coordinates.length - 1 ||
                  idx % Math.ceil(coordinates.length / 6) === 0;

                return (
                  <g key={`${pt.date}-${idx}`}>
                    {showLabel && (
                      <text
                        x={pt.x}
                        y={height - 10}
                        textAnchor="middle"
                        className="fill-gray-500 text-[10px]"
                      >
                        {formatShortDate(pt.date)}
                      </text>
                    )}

                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isHovered ? 7 : 4.5}
                      fill={isHovered ? "#FDD028" : "#194611"}
                      stroke="#ffffff"
                      strokeWidth="2"
                      className="cursor-pointer transition-all"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
