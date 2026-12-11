import Link from "next/link";
import { getMenteeDashboard } from "@/services/mentee-dashboard.service";
import { HeroBanner } from "@/components/MenteeDashboard/HeroBanner";
import { SummaryCards } from "@/components/MenteeDashboard/SummaryCards";
import { CurriculumBreakdown } from "@/components/MenteeDashboard/CurriculumBreakdown";
import { SidePanel } from "@/components/MenteeDashboard/SidePanel";
import { ActivityAndSchedule } from "@/components/MenteeDashboard/ActivityAndSchedule";

export interface MenteeDashboardViewProps {
  displayName: string;
}

export async function MenteeDashboardView({ displayName }: MenteeDashboardViewProps) {
  const data = await getMenteeDashboard();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <HeroBanner displayName={displayName} resume={data.resume} />

      <SummaryCards
        summary={data.summary}
        modulePassRate={data.modulePassRate}
        assessmentsPassed={data.assessmentsPassed}
        assessmentsTotal={data.assessmentsTotal}
        upcomingSessionsCount={data.upcomingSessionsCount}
        completedSessionsCount={data.completedSessionsCount}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <CurriculumBreakdown chapters={data.chapters} summary={data.summary} />
        <SidePanel
          mentors={data.mentors}
          mentorLoadError={data.mentorLoadError}
          handbook={data.handbook}
        />
      </div>

      <ActivityAndSchedule
        recentActivities={data.recentActivities}
        upcomingSessions={data.upcomingSessions}
      />

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-4 text-xs text-gray-500">
        <p>
          © {new Date().getFullYear()} Digital Midwife Mentorship Platform
        </p>
        <div className="flex gap-4">
          <Link href="/learning/modules" className="hover:text-gray-800">
            Learning Materials
          </Link>
          <Link href="/mentee/resources" className="hover:text-gray-800">
            Resources
          </Link>
          <Link href="/assessments" className="hover:text-gray-800">
            Assessments
          </Link>
        </div>
      </footer>
    </div>
  );
}
