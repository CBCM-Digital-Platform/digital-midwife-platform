import React from "react";
import { LucideIcon, ArrowUpRight } from "lucide-react";

export interface StatCardProps {
  title: string;
  value: string | number;
  trend?: string;
  trendIcon?: boolean;
  subtext?: string;
  badge?: string;
  badgeColor?: string;
  icon: LucideIcon;
  iconColor?: string;
  accentBarColor?: string;
  accentBarWidth?: string;
  progress?: {
    percentage: number;
    target?: number;
    barColor?: string;
  };
}

export function StatCard({
  title,
  value,
  trend,
  trendIcon = false,
  subtext,
  badge,
  badgeColor = "bg-amber-100 text-amber-800",
  icon: Icon,
  iconColor = "bg-blue-50 text-blue-600",
  accentBarColor = "bg-[#194611]",
  accentBarWidth = "w-24",
  progress,
}: StatCardProps) {
  return (
    <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider truncate">
          {title}
        </p>
        <p className="text-2xl font-bold text-gray-900 mt-1">{value}</p>
        {(subtext || trend || badge) && (
          <p className="text-xs text-gray-400 mt-0.5 truncate">
            {subtext || badge || trend}
          </p>
        )}
      </div>
      <div className={`h-10 w-10 rounded-lg ${iconColor} flex items-center justify-center shrink-0`}>
        <Icon className="h-5 w-5" />
      </div>
    </div>
  );
}

export interface UserStatsCardsProps {
  stats: StatCardProps[];
}

export function UserStatsCards({ stats }: UserStatsCardsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {stats.map((stat, idx) => (
        <StatCard key={`${stat.title}-${idx}`} {...stat} />
      ))}
    </div>
  );
}

export default UserStatsCards;
