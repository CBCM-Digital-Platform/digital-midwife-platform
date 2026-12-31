import Link from "next/link";
import type { ResumeTarget } from "@/types/mentee-dashboard";

export function HeroBanner({
  displayName,
  resume,
}: {
  displayName: string;
  resume: ResumeTarget | null;
}) {
  const firstName = displayName.trim().split(/\s+/)[0] || displayName;

  return (
    <section className="rounded-2xl bg-gradient-to-br from-[#194611] to-[#2F5D2A] p-5 text-white shadow-sm sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0 flex-1 max-w-2xl">
          {resume && (
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FDD028]" />
              {`${resume.chapterTitle} • Area ${resume.chapterNumber} of ${resume.chaptersTotal}`}
            </p>
          )}

          <h1 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight">
            {`Welcome back, ${firstName}!`}
          </h1>

          <p className="mt-2 text-sm text-white/80">
            {resume
              ? resume.headline ||
                `Currently taking "${resume.moduleTitle}". Continue below to complete your resources and assessments.`
              : "Explore your assigned learning modules below or check back when your mentor grants you module access."}
          </p>

          {resume && (
            <div className="mt-5 space-y-2.5 rounded-xl bg-black/25 px-4 py-3.5 border border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#FDD028]">
                    {resume.stepLabel || `Currently Taking in ${resume.moduleTitle}`}
                  </p>
                  <p className="mt-0.5 truncate text-sm font-semibold text-white">
                    {resume.lessonTitle}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="rounded-full bg-[#FDD028] px-2.5 py-0.5 text-xs font-bold text-gray-900">
                    {resume.progressPct}%
                  </span>
                  {resume.minutesLeft > 0 && (
                    <span className="rounded bg-white/10 px-2 py-0.5 text-xs text-white/90">
                      ~{resume.minutesLeft} min
                    </span>
                  )}
                </div>
              </div>

              <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#FDD028] transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, resume.progressPct))}%` }}
                />
              </div>

              <p className="text-[11px] text-white/75">
                {resume.currentStage === "PRE_EXAM"
                  ? `Pre-Exam required before unlocking ${resume.moduleTitle} materials`
                  : resume.currentStage === "POST_EXAM"
                    ? `${resume.lessonsDone} of ${resume.lessonsTotal} resources completed · Final Post-Exam stage`
                    : resume.currentStage === "PRACTICAL"
                      ? "Theoretical exams completed · Practical checklist evaluation pending"
                      : resume.lessonsTotal > 0
                        ? `${resume.lessonsDone} of ${resume.lessonsTotal} resources completed in ${resume.moduleTitle}`
                        : "Module progress synced with learning pathway"}
              </p>
            </div>
          )}
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-52">
          {resume && (
            <Link
              href={resume.href || "/learning/modules"}
              className="rounded-lg bg-[#FDD028] px-5 py-3 text-center text-sm font-bold text-gray-900 hover:bg-[#f0c41f]"
            >
              {resume.ctaLabel || "Continue Resource"}
            </Link>
          )}
          <Link
            href="/learning/modules"
            className="rounded-lg bg-white/10 px-5 py-3 text-center text-sm font-semibold text-white hover:bg-white/20"
          >
            View All Modules
          </Link>
        </div>
      </div>
    </section>
  );
}
