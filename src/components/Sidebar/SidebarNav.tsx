"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useLanguage } from "@/providers/language-provider";
import {
  LayoutDashboard,
  Users,
  UserCheck,
  GraduationCap,
  ClipboardList,
  RefreshCw,
  Activity,
  BarChart3,
  FileText,
  Settings,
  BookOpen,
  Stethoscope,
  User,
  TrendingUp,
  Bot,
  Building2,
  Library,
  Calendar,
  MessageSquare,
  Layers,
  Newspaper,
  PanelsTopLeft,
  SlidersHorizontal,
  Award,
  type LucideIcon,
} from "lucide-react";
import { NavItem } from "@/types/navigation";

// Map string identifiers to Lucide components so data across the Server/Client boundary stays serializable
const iconMap: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  users: Users,
  mentor: UserCheck,
  mentee: GraduationCap,
  assignments: ClipboardList,
  assessments: ClipboardList,
  cycles: RefreshCw,
  monitoring: Activity,
  analytics: BarChart3,
  reports: FileText,
  settings: Settings,
  learning: BookOpen,
  "clinical-skills": Stethoscope,
  profile: User,
  progress: TrendingUp,
  assistant: Bot,
  facilities: Building2,
  thematic: Layers,
  "thematic-areas": Layers,
  resources: Library,
  sessions: Calendar,
  messages: MessageSquare,
  news: Newspaper,
  "landing-page": PanelsTopLeft,
  "passing-rules": SlidersHorizontal,
  "assessment-passing-rules": SlidersHorizontal,
  certificates: Award,
};

interface SidebarNavProps {
  items: NavItem[];
  onNavigate?: () => void;
}

function SidebarNavContent({ items, onNavigate }: SidebarNavProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { t } = useLanguage();

  const isItemActive = (href: string) => {
    const [targetPath, targetQuery] = href.split("?");

    // 1. Exact match for the root dashboard
    if (targetPath === "/dashboard") {
      return pathname === "/dashboard";
    }

    // 2. Path matching for subpages
    if (pathname === targetPath || pathname.startsWith(`${targetPath}/`)) {
      // If the link has query parameters (e.g. ?role=mentor), ensure search params match
      if (targetQuery) {
        const expectedParams = new URLSearchParams(targetQuery);
        for (const [key, expectedValue] of expectedParams.entries()) {
          if (searchParams.get(key) !== expectedValue) {
            return false;
          }
        }
        return true;
      }

      return true;
    }

    return false;
  };

  return (
    <nav className="mt-4 flex flex-col gap-1 px-4 text-sm font-medium text-gray-700">
      {items.map((item) => {
        const active = isItemActive(item.href);
        const IconComponent = item.icon ? iconMap[item.icon] : null;

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${active
                ? "bg-[#FDD028] text-black dark:text-[#111827] font-semibold shadow-sm"
                : "text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-[#2a3530] hover:text-black dark:hover:text-white"
              }`}
          >
            {IconComponent && (
              <IconComponent
                className={`h-4 w-4 ${active ? "text-black dark:text-[#111827]" : "text-gray-500 dark:text-slate-400"
                  }`}
              />
            )}
            <span>{t(item.name)}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function SidebarNav({ items, onNavigate }: SidebarNavProps) {
  return (
    <Suspense
      fallback={
        <nav className="mt-4 flex flex-col gap-1 px-4 text-sm font-medium text-gray-400">
          {items.map((item) => (
            <div
              key={item.href}
              className="h-10 rounded-lg bg-gray-100 animate-pulse"
            />
          ))}
        </nav>
      }
    >
      <SidebarNavContent items={items} onNavigate={onNavigate} />
    </Suspense>
  );
}