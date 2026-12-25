import type { LucideIcon } from "lucide-react";
import { StatCard } from "@/components/common/StatCard";

export interface StatCardProps {
  title: string;
  value: string | number;
  trend?: string;
  subtext?: string;
  badge?: string;
  icon: LucideIcon;
  iconColor?: string;
}

export interface UserStatsCardsProps {
  stats: StatCardProps[];
}

export function UserStatsCards({ stats }: UserStatsCardsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {stats.map((stat, idx) => (
        <StatCard
          key={`${stat.title}-${idx}`}
          title={stat.title}
          value={stat.value}
          subtext={stat.subtext || stat.badge || stat.trend}
          icon={stat.icon}
          iconColor="text-current"
          iconBgColor={stat.iconColor || "bg-blue-50 text-blue-600"}
        />
      ))}
    </div>
  );
}

export default UserStatsCards;
