import { ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/common/ThemeToggle";
import { LanguageToggle } from "@/components/common/LanguageToggle";

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#faf7f4] dark:bg-[#171d1b] transition-colors">
      <header className="flex items-center justify-between px-8 py-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-800 dark:text-[#4ade80]" />
          <span className="font-semibold text-emerald-950 dark:text-emerald-100">
            MidwifeConnect
          </span>
        </div>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle showLabel />
        </div>
      </header>

      <div className="flex items-center justify-center px-4 pb-16">{children}</div>
    </div>
  );
}