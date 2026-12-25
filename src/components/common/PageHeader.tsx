import React from "react";
import { LocalizedText } from "@/components/common/LocalizedText";

export interface PageHeaderProps {
  title: string;
  description?: string;
  badge?: React.ReactNode;
  eyebrow?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  badge,
  eyebrow,
  actions,
  className = "",
}: PageHeaderProps) {
  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-gray-100 dark:border-transparent ${className}`}
    >
      <div className="space-y-1 min-w-0">
        {eyebrow && <div className="mb-1">{eyebrow}</div>}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#194611]">
            <LocalizedText text={title} />
          </h1>
          {badge}
        </div>
        {description && (
          <p className="text-sm text-gray-500 max-w-2xl">
            <LocalizedText text={description} />
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}
