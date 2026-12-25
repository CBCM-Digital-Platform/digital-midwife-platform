"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/providers/theme-provider";
import { useLanguage } from "@/providers/language-provider";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  className?: string;
  showLabel?: boolean;
}

export function ThemeToggle({ className, showLabel = false }: ThemeToggleProps) {
  const { isDark, toggleTheme, mounted } = useTheme();
  const { t } = useLanguage();
  const labelText = mounted && isDark ? t("Light") : t("Dark");
  const titleText = isDark ? t("Switch to light mode") : t("Switch to dark mode");

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={titleText}
      title={titleText}
      className={cn(
        "inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-100 hover:text-[#194611] cursor-pointer dark:border-[#2c3732] dark:bg-[#222b27] dark:text-slate-200 dark:hover:bg-[#2c3833] dark:hover:text-[#4ade80]",
        className
      )}
    >
      {mounted && isDark ? (
        <Sun className="h-4 w-4 text-[#FDD028] shrink-0" />
      ) : (
        <Moon className="h-4 w-4 text-gray-600 dark:text-slate-300 shrink-0" />
      )}
      {showLabel && <span className="hidden md:inline">{labelText}</span>}
    </button>
  );
}
