import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { FacilityAdminReportsView } from "@/components/Reports/FacilityAdminReportsView";
import { SuperAdminReportsView } from "@/components/SuperAdmin/SuperAdminReportsView";
import { getAdminReportsBundle } from "@/services/admin-reports.service";
import { getCycles } from "@/services/cycle-data.service";
import { getFacilities, getFacility } from "@/services/facilities.service";
import { getFacilityReportsBundle } from "@/services/facility-reports.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
import { getMentors } from "@/services/users.service";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const session = await getServerSession(authOptions);
  const accessToken = (session as { accessToken?: string } | null)?.accessToken;
  const rawRole = String(session?.user?.role || "")
    .toLowerCase()
    .replace(/[-_\s]/g, "");

  const isSuperAdmin =
    rawRole === "superadmin" ||
    (rawRole.includes("admin") && !rawRole.includes("facility"));
  const isFacilityAdmin =
    rawRole.includes("facilityadmin") || rawRole === "facility";

  if (!isSuperAdmin && !isFacilityAdmin) {
    redirect("/dashboard");
  }

  // 1. SUPER ADMIN REPORTS (Organization-wide Admin Reports APIs)
  if (isSuperAdmin) {
    const [facilities, thematicAreas, initialBundle] = await Promise.all([
      getFacilities({ useFallback: false }).catch(() => []),
      getThematicAreas({ useFallback: false }).catch(() => []),
      getAdminReportsBundle({}, { token: accessToken }),
    ]);

    return (
      <SuperAdminReportsView
        facilities={facilities}
        thematicAreas={thematicAreas}
        initialBundle={initialBundle}
      />
    );
  }

  // 2. FACILITY ADMIN REPORTS (Facility-scoped Reports APIs)
  const userObj = session?.user as
    | { facility_id?: number | string; facilityId?: number | string; facilityName?: string; facility_name?: string }
    | undefined;
  const userFacilityId = userObj?.facility_id ?? userObj?.facilityId;

  const [thematicAreas, rawCycles, mentors, initialBundle, facilityObj] = await Promise.all([
    getThematicAreas({ useFallback: false }).catch(() => []),
    getCycles({ facilityId: userFacilityId }).catch(() => []),
    getMentors(userFacilityId).catch(() => []),
    getFacilityReportsBundle({}, { token: accessToken }),
    userFacilityId ? getFacility(String(userFacilityId)).catch(() => null) : Promise.resolve(null),
  ]);

  const cycles = userFacilityId
    ? rawCycles.filter(
        (c) =>
          (c.ownerFacilityId !== undefined &&
            c.ownerFacilityId !== null &&
            String(c.ownerFacilityId) === String(userFacilityId)) ||
          c.facilityList?.some((f) => String(f.id) === String(userFacilityId))
      )
    : rawCycles;

  return (
    <FacilityAdminReportsView
      facilityName={facilityObj?.name || userObj?.facilityName || userObj?.facility_name}
      thematicAreas={thematicAreas}
      cycles={cycles}
      mentors={mentors}
      initialBundle={initialBundle}
    />
  );
}
