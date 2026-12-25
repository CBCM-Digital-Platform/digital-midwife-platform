import React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { LocalizedText } from "@/components/common/LocalizedText";

export interface StatCardProps {
  title: string;
  value: string | number;
  subtext?: React.ReactNode | string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor?: string;
  iconBgColor?: string;
  trend?: string | null;
  alert?: string | null;
  action?: {
    label: string;
    href: string;
  };
  statusBadge?: {
    label: string;
    className?: string;
  };
  valueClassName?: string;
  className?: string;
}

export function StatCard({
  title,
  value,
  subtext,
  icon: Icon,
  iconColor = "text-emerald-700",
  iconBgColor = "bg-emerald-50",
  trend,
  alert,
  action,
  statusBadge,
  valueClassName,
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        "bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex flex-col justify-between hover:border-emerald-300 transition group",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider truncate">
            <LocalizedText text={title} />
          </p>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <p
              className={cn(
                "text-xl sm:text-2xl font-bold text-gray-900 tracking-tight truncate",
                valueClassName
              )}
            >
              {typeof value === "string" ? <LocalizedText text={value} /> : value}
            </p>
            {trend && (
              <span className="text-xs font-medium bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full shrink-0">
                <LocalizedText text={trend} />
              </span>
            )}
            {alert && (
              <span className="text-xs font-semibold bg-red-50 text-red-600 px-2 py-0.5 rounded-full shrink-0">
                <LocalizedText text={alert} />
              </span>
            )}
          </div>
        </div>
        <span
          className={cn(
            "p-2 rounded-lg transition shrink-0",
            iconBgColor,
            iconColor
          )}
        >
          <Icon className="w-5 h-5" />
        </span>
      </div>

      {statusBadge && (
        <span
          className={cn(
            "inline-block self-start px-2 py-0.5 rounded text-xs font-semibold uppercase tracking-wide mt-1.5",
            statusBadge.className || "bg-amber-100 text-amber-800"
          )}
        >
          <LocalizedText text={statusBadge.label} />
        </span>
      )}

      {(subtext || action) && (
        <div className="flex items-center justify-between gap-2 mt-2 text-xs text-gray-500">
          {typeof subtext === "string" ? (
            <p className="font-medium truncate">
              <LocalizedText text={subtext} />
            </p>
          ) : (
            subtext
          )}
          {action && (
            <Link
              href={action.href}
              className="font-semibold text-gray-500 hover:text-[#194611] inline-flex items-center gap-0.5 shrink-0 transition"
            >
              <LocalizedText text={action.label} /> <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
