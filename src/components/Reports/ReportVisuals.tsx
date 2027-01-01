"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Search,
} from "lucide-react";
import type {
  ReportFunnelStage,
  ReportPaginationMeta,
  ReportTrendInterval,
  ReportTrendPoint,
  SortOrder,
} from "@/types/report";

function parseFiniteNum(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export function fmtInt(val: number | string | null | undefined, fallback = 0): string {
  const num = parseFiniteNum(val);
  if (num === null) return fallback.toLocaleString();
  return Math.round(num).toLocaleString();
}

export function fmtPct(val: number | string | null | undefined, fallback = "—"): string {
  const num = parseFiniteNum(val);
  if (num === null) return fallback;
  return `${num.toFixed(1)}%`;
}

export function fmtNum(
  val: number | string | null | undefined,
  decimals = 1,
  fallback = "—"
): string {
  const num = parseFiniteNum(val);
  if (num === null) return fallback;
  return num.toFixed(decimals);
}

export function fmtSignedLift(val: number | string | null | undefined): string {
  const num = parseFiniteNum(val);
  if (num === null) return "—";
  const rounded = num.toFixed(1);
  return num > 0 ? `+${rounded} pts` : `${rounded} pts`;
}

export function fmtDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function triggerCsvDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const FUNNEL_STAGE_LABELS: Record<string, string> = {
  enrolled: "Enrolled",
  paired: "Assigned a Mentor",
  pre_exam_done: "Completed Pre-Exam",
  modules_done: "Completed All Modules",
  modules_complete: "Completed All Modules",
  post_exam_done: "Completed Post-Exam",
  osce_evaluated: "Practical Assessment Done",
  certified: "Certified",
  cert_ready: "Ready for Certificate",
};

function formatStageLabel(raw: string): string {
  const key = String(raw || "").trim().toLowerCase();
  if (FUNNEL_STAGE_LABELS[key]) return FUNNEL_STAGE_LABELS[key];
  return String(raw || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function FunnelStageList({
  stages,
  cohortSize,
  title = "Mentee Progress Step by Step",
  subtitle,
}: {
  stages: ReportFunnelStage[];
  cohortSize: number;
  title?: string;
  subtitle?: string;
}) {
  const denom = Math.max(cohortSize, stages[0]?.count ?? 0, 1);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
        <div>
          <h3 className="text-sm font-bold text-gray-900">{title}</h3>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
        <span className="text-xs font-semibold text-[#194611] bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
          Total Mentees: {fmtInt(cohortSize)}
        </span>
      </div>

      {stages.length === 0 ? (
        <p className="text-xs text-gray-400 py-8 text-center">
          No progress data available for the selected filters.
        </p>
      ) : (
        <div className="space-y-3">
          {stages.map((st, idx) => {
            const pct = Math.min(100, Math.round((st.count / denom) * 100));
            return (
              <div key={`${st.stage}-${idx}`} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-full bg-emerald-50 text-[#194611] text-[10px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-gray-800 truncate">
                      {formatStageLabel(st.stage)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-gray-600">
                    {st.avg_days_from_previous !== null &&
                      st.avg_days_from_previous !== undefined && (
                        <span className="text-[11px] text-gray-400">
                          {fmtNum(st.avg_days_from_previous, 1)} days avg
                        </span>
                      )}
                    <span className="font-bold text-gray-900">
                      {fmtInt(st.count)} ({pct}%)
                    </span>
                  </div>
                </div>
                <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="h-2 rounded-full bg-[#194611] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TrendSeriesTable({
  series,
  interval,
  onIntervalChange,
  title = "Monthly & Quarterly Performance",
}: {
  series: ReportTrendPoint[];
  interval: ReportTrendInterval;
  onIntervalChange: (next: ReportTrendInterval) => void;
  title?: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100">
        <div>
          <h3 className="text-sm font-bold text-gray-900">{title}</h3>
          <p className="text-xs text-gray-500 mt-0.5">
            How many exams were submitted, passed, and finished over time.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
          {(["month", "quarter"] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => onIntervalChange(opt)}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                interval === opt
                  ? "bg-[#194611] text-white shadow-2xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {opt === "month" ? "Monthly" : "Quarterly"}
            </button>
          ))}
        </div>
      </div>

      {series.length === 0 ? (
        <p className="text-xs text-gray-400 py-8 text-center">
          No monthly or quarterly records found for the selected filters.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50/60 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                <th className="px-3 py-2.5">Month / Quarter</th>
                <th className="px-3 py-2.5 text-right">Exams Submitted</th>
                <th className="px-3 py-2.5 text-right">Pass Rate</th>
                <th className="px-3 py-2.5 text-right">Started</th>
                <th className="px-3 py-2.5 text-right">Finished</th>
                <th className="px-3 py-2.5 text-right">Completion Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {series.map((pt, idx) => (
                <tr key={`${pt.period}-${idx}`} className="hover:bg-gray-50/80">
                  <td className="px-3 py-2.5 font-semibold text-gray-900">{pt.period}</td>
                  <td className="px-3 py-2.5 text-right text-gray-700">
                    {fmtInt(pt.submissions)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold text-[#194611]">
                    {fmtPct(pt.pass_rate)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-gray-600">
                    {fmtInt(pt.assessments_created)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-gray-700">
                    {fmtInt(pt.assessments_completed)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                    {fmtPct(pt.completion_rate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function SortableHeader({
  label,
  field,
  activeSort,
  order,
  onSort,
  align = "left",
}: {
  label: string;
  field: string;
  activeSort?: string;
  order: SortOrder;
  onSort: (field: string) => void;
  align?: "left" | "right";
}) {
  const isActive = activeSort === field;
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className={`inline-flex items-center gap-1 font-bold uppercase tracking-wider text-[11px] hover:text-[#194611] cursor-pointer ${
        align === "right" ? "justify-end w-full" : ""
      } ${isActive ? "text-[#194611]" : "text-gray-500"}`}
    >
      <span>{label}</span>
      {isActive ? (
        order === "asc" ? (
          <ArrowUp className="w-3 h-3 shrink-0" />
        ) : (
          <ArrowDown className="w-3 h-3 shrink-0" />
        )
      ) : (
        <ArrowUpDown className="w-3 h-3 opacity-50 shrink-0" />
      )}
    </button>
  );
}

export function PaginationBar({
  meta,
  onPageChange,
}: {
  meta?: Partial<ReportPaginationMeta> | null;
  onPageChange: (page: number) => void;
}) {
  const page = Math.max(1, Number(meta?.page) || 1);
  const total = Math.max(0, Number(meta?.total) || 0);
  const totalPages = Math.max(1, Number(meta?.totalPages) || 1);
  if (total === 0 && totalPages <= 1) return null;

  return (
    <div className="px-4 py-3 bg-gray-50/70 border-t border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
      <span>
        Page <strong className="text-gray-900">{page}</strong> of{" "}
        <strong className="text-gray-900">{totalPages}</strong> ·{" "}
        <strong className="text-gray-900">{fmtInt(total)}</strong> total records
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Previous</span>
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function TableSearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative w-full sm:w-72">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-8 pr-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#194611]/20 focus:border-[#194611]"
      />
    </div>
  );
}

/** Single dropdown button that immediately exports the chosen report as CSV. */
export function ReportExportMenu<T extends string>({
  options,
  isExporting,
  onExport,
}: {
  options: Array<{ value: T; label: string }>;
  isExporting: boolean;
  onExport: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        disabled={isExporting}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
      >
        {isExporting ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Download className="h-3.5 w-3.5" />
        )}
        <span>{isExporting ? "Exporting..." : "Export CSV"}</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-60 rounded-xl border border-gray-200 bg-white py-1.5 shadow-lg z-40"
        >
          <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
            Download Report as CSV
          </p>
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onExport(opt.value);
              }}
              className="w-full px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-gray-50 hover:text-[#194611] flex items-center justify-between gap-2 transition cursor-pointer"
            >
              <span>{opt.label}</span>
              <Download className="h-3 w-3 text-gray-400 shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
