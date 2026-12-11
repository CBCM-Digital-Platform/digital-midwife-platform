import Link from "next/link";
import { BookOpen } from "lucide-react";
import type { Chapter, CurriculumSummary } from "@/types/mentee-dashboard";
import { ChapterCard } from "./ChapterCard";

export function CurriculumBreakdown({
  chapters,
  summary,
}: {
  chapters: Chapter[];
  summary: CurriculumSummary;
}) {
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">
            Curriculum Breakdown by Thematic Area &amp; Modules
          </h2>
          <p className="mt-1 max-w-xl text-sm text-gray-600">
            Your assigned clinical learning modules grouped by thematic area.
          </p>
        </div>
        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">
          {summary.chaptersTotal} {summary.chaptersTotal === 1 ? "Area" : "Areas"} •{" "}
          {summary.modulesTotal} {summary.modulesTotal === 1 ? "Module" : "Modules"}
        </span>
      </div>

      {chapters.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center space-y-3">
          <BookOpen className="mx-auto h-9 w-9 text-gray-300" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-gray-800">
              No Learning Modules Assigned Yet
            </p>
            <p className="mx-auto max-w-md text-xs text-gray-500">
              Once your assigned clinical mentor grants you access to a learning module, it will appear here alongside your Pre-Exam and study materials.
            </p>
          </div>
          <Link
            href="/learning/modules"
            className="inline-block rounded-lg bg-[#194611] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0f2f0b]"
          >
            Browse Learning Materials
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {chapters.map((chapter) => (
            <ChapterCard key={chapter.id} chapter={chapter} />
          ))}
        </div>
      )}
    </section>
  );
}
