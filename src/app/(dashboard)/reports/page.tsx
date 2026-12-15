import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import ReportsView from "@/components/Reports/ReportsView";
import { SuperAdminReportsView } from "@/components/SuperAdmin/SuperAdminReportsView";
import { getReportsData } from "@/services/report-data.service";
import { getFacilities } from "@/services/facilities.service";
import { getFacilityAdmins } from "@/services/facility-admins.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
import { getSuperAdminReportData } from "@/services/super-admin-reports.service";

export default async function ReportsPage() {
  const session = await getServerSession(authOptions);
  const rawRole = (session?.user?.role || "").toLowerCase();
  const isSuperAdmin =
    rawRole === "super_admin" ||
    (rawRole.includes("admin") && !rawRole.includes("facility"));

  // 1. SUPER ADMIN TAILORED REPORTS VIEW
  if (isSuperAdmin) {
    const [facilities, thematicAreas, reportData] = await Promise.all([
      getFacilities({ useFallback: false }),
      getThematicAreas({ useFallback: false }),
      getSuperAdminReportData(),
    ]);
    const facilityAdmins = await getFacilityAdmins(facilities, { strict: true });

    return (
      <SuperAdminReportsView
        facilities={facilities}
        facilityAdmins={facilityAdmins}
        thematicAreas={thematicAreas}
        reportData={reportData}
      />
    );
  }

  // 2. FACILITY ADMIN / CLINICAL MENTORSHIP REPORTS VIEW (UNALTERED)
  const reportsData = await getReportsData();
  return <ReportsView data={reportsData} />;
}
