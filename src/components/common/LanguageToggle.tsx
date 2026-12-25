"use client";

import { Languages } from "lucide-react";
import { useLanguage } from "@/providers/language-provider";
import { cn } from "@/lib/utils";

interface LanguageToggleProps {
  className?: string;
  showLabel?: boolean;
}

export function LanguageToggle({ className, showLabel = true }: LanguageToggleProps) {
  const { isAmharic, toggleLang, mounted, t } = useLanguage();

  const label = mounted && isAmharic ? "አማርኛ" : "EN";
  const aria = isAmharic ? t("Switch to English") : t("Switch to Amharic");

  return (
    <button
      type="button"
      onClick={toggleLang}
      aria-label={aria}
      title={aria}
      data-no-translate="true"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-100 hover:text-[#194611] cursor-pointer dark:border-[#2c3732] dark:bg-[#222b27] dark:text-slate-200 dark:hover:bg-[#2c3833] dark:hover:text-[#4ade80]",
        className
      )}
    >
      <Languages className="h-4 w-4 shrink-0 text-[#194611] dark:text-[#4ade80]" />
      {showLabel && <span>{label}</span>}
    </button>
  );
}
