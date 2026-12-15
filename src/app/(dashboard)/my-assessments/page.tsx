import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getAssessments } from "@/services/mentor-assessments.service";
import { getSessions } from "@/services/sessions.service";
import { AssessmentsView } from "@/components/MentorAssessments/AssessmentsView";
import type { ClinicalSession } from "@/types/clinical-session";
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
  const session = await getServerSession(authOptions);
  const normalizedRole = String((session?.user as { role?: string } | undefined)?.role ?? "")
    .toLowerCase()
    .replace(/[-_\s]/g, "");
  if (normalizedRole.includes("mentee")) {
    redirect("/dashboard");
  }

  const params = searchParams ? await searchParams : {};
  const scheduled = firstParam(params.scheduled);
  const assessmentId = firstParam(params.assessmentId);
  const tabParam = firstParam(params.tab);
  const stageParam = firstParam(params.stage);
  const menteeIdParam = firstParam(params.menteeId);
  const thematicAreaIdParam = firstParam(params.thematicAreaId);
  const moduleIdParam = firstParam(params.moduleId);

  const initialStage =
    stageParam === "POST_TEST" ? "POST_TEST" : stageParam === "PRETEST" ? "PRETEST" : undefined;

  const initialSection =
    tabParam === "theory" || tabParam === "theoretical"
      ? "theoretical"
      : tabParam === "practical"
      ? "practical"
      : "overview";

  let assessments: MentorAssessment[] = [];
  let sessions: ClinicalSession[] = [];
  let loadError: string | null = null;
  try {
    const [assessmentList, sessionList] = await Promise.all([
      getAssessments(),
      getSessions(undefined, 100).catch(() => [] as ClinicalSession[]),
    ]);
    assessments = assessmentList;
    sessions = sessionList;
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
      key={`${assessments.map((a) => a.id).join(",")}-${sessions.length}-${initialSection}-${thematicAreaIdParam ?? ""}-${moduleIdParam ?? ""}-${initialStage ?? ""}-${menteeIdParam ?? ""}`}
      assessments={assessments}
      sessions={sessions}
      loadError={loadError}
      initialNotice={initialNotice}
      initialSection={initialSection}
      initialThematicAreaId={thematicAreaIdParam}
      initialModuleId={moduleIdParam}
      initialStage={initialStage}
      initialMenteeId={menteeIdParam}
    />
  );
}
