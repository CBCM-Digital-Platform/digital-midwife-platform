import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getSessions } from "@/services/sessions.service";
import { getMyMentees } from "@/services/my-mentees.service";
import { getUpcomingSessions, type MenteeSessionItem } from "@/services/mentee.service";
import { SessionsView } from "@/components/Sessions/SessionsView";
import { MenteeSessionsView } from "@/components/MenteeLearning/MenteeSessionsView";
import type { ClinicalSession, SessionMode } from "@/types/clinical-session";
import type { MyMentee } from "@/types/my-mentee";

export const metadata = {
  title: "Clinical Sessions | Digital Midwife Mentorship Platform",
  description:
    "Manage, observe, and document clinical preceptor encounters with assigned midwives.",
};

function firstQueryValue(
  val: string | string[] | undefined
): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

export default async function SessionsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getServerSession(authOptions);
  const rawRole = String((session?.user as { role?: string } | undefined)?.role || "")
    .toLowerCase()
    .replace(/[-_\s]/g, "");

  if (rawRole === "mentee") {
    let sessions: MenteeSessionItem[] = [];
    let loadError: string | null = null;
    try {
      sessions = await getUpcomingSessions();
    } catch (error) {
      console.error("Could not load mentee sessions:", error);
      loadError = "Unable to load sessions from the backend. Please try again later.";
    }
    return <MenteeSessionsView sessions={sessions} loadError={loadError} />;
  }

  const resolvedSearchParams = searchParams ? await searchParams : {};
  const scheduleFlag = firstQueryValue(resolvedSearchParams.schedule);
  const modeParam = firstQueryValue(resolvedSearchParams.mode);
  const fromAssessmentParam = firstQueryValue(resolvedSearchParams.fromAssessment);
  const assessmentIdParam = firstQueryValue(resolvedSearchParams.assessmentId);
  const initialScheduleRequest =
    scheduleFlag === "1" || scheduleFlag === "true"
      ? {
          open: true,
          fromAssessment: fromAssessmentParam === "1" || fromAssessmentParam === "true",
          assessmentId: assessmentIdParam,
          menteeId: firstQueryValue(resolvedSearchParams.menteeId),
          mode: (modeParam === "virtual" ? "virtual" : "in_person") as SessionMode,
          clinicalSetting: firstQueryValue(resolvedSearchParams.setting),
          sessionGoals: firstQueryValue(resolvedSearchParams.goals),
        }
      : undefined;

  let sessions: ClinicalSession[] = [];
  let loadError: string | null = null;
  let mentees: MyMentee[] = [];
  try {
    mentees = await getMyMentees();
  } catch (error) {
    console.error("Could not load mentor's assigned mentees:", error);
    loadError = "Unable to load your assigned mentees from the backend.";
  }
  try {
    sessions = await getSessions();
    const menteeNames = new Map(mentees.map((mentee) => [mentee.id, mentee.name]));
    sessions = sessions.map((item) => ({
      ...item,
      menteeName: menteeNames.get(String(item.menteeId)) || item.menteeName,
    }));
  } catch (error) {
    console.error("Could not load clinical sessions:", error);
    loadError = [
      loadError,
      "Unable to load sessions from the backend. Check your connection and try again.",
    ]
      .filter(Boolean)
      .join(" ");
  }

  return (
    <SessionsView
      initialSessions={sessions}
      mentees={mentees}
      loadError={loadError}
      initialScheduleRequest={initialScheduleRequest}
    />
  );
}
