import { getAssessments } from "@/services/mentor-assessments.service";
import { AssessmentsView } from "@/components/MentorAssessments/AssessmentsView";
import type { MentorAssessment } from "@/types/mentor-assessment";

export const dynamic = "force-dynamic";

function firstParam(val: string | string[] | undefined): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

export default async function MyAssessmentsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = searchParams ? await searchParams : {};
  const scheduled = firstParam(params.scheduled);
  const assessmentId = firstParam(params.assessmentId);
  const tabParam = firstParam(params.tab);
  const thematicAreaIdParam = firstParam(params.thematicAreaId);
  const moduleIdParam = firstParam(params.moduleId);

  const initialSection =
    tabParam === "theory" || tabParam === "theoretical"
      ? "theoretical"
      : tabParam === "practical"
      ? "practical"
      : "overview";

  let assessments: MentorAssessment[] = [];
  let loadError: string | null = null;
  try {
    assessments = await getAssessments();
  } catch (error) {
    console.error("Could not load assessments:", error);
    loadError = "Unable to load assessments from the backend. Please try again later.";
  }

  const initialNotice =
    scheduled === "1"
      ? {
          text: "Practical assessment created and session scheduled. Click Evaluate in the list below when ready.",
          assessmentId: assessmentId || String(assessments[0]?.id ?? ""),
        }
      : null;

  return (
    <AssessmentsView
      key={`${assessments.map((a) => a.id).join(",")}-${initialSection}-${thematicAreaIdParam ?? ""}-${moduleIdParam ?? ""}`}
      assessments={assessments}
      loadError={loadError}
      initialNotice={initialNotice}
      initialSection={initialSection}
      initialThematicAreaId={thematicAreaIdParam}
      initialModuleId={moduleIdParam}
    />
  );
}
