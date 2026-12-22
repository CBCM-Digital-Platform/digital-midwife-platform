import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { formatWelcomeName } from "@/lib/utils";
import { getFacilities } from "@/services/facilities.service";
import { getFacilityAdmins } from "@/services/facility-admins.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
import {
  SuperAdminDashboardView,
  FacilityAdminDashboardView,
  MentorDashboardView,
  MenteeDashboardView,
} from "@/components/Dashboard";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  const rawRole = ((session?.user as any)?.role || "").toLowerCase();
  const isSuperAdmin =
    rawRole === "super_admin" ||
    (rawRole.includes("admin") && !rawRole.includes("facility"));
  const isFacilityAdmin =
    rawRole === "facility_admin" || rawRole.includes("facility");
  const isMentor = rawRole.includes("mentor");
  const userName = session?.user?.name || "Administrator";
  const displayName = formatWelcomeName(userName);
  const userRoleLabel = isFacilityAdmin
    ? "Facility Administrator"
    : "System Administrator";

  // =========================================================================
  // 1. SUPER ADMIN (SYSTEM ADMINISTRATOR) DASHBOARD
  // =========================================================================
  const handleAuthOrNull = (err: unknown) => {
    if ((err as any)?.status === 401) {
      redirect("/login?error=SessionExpired");
    }
    return null;
  };

  if (isSuperAdmin) {
    const [facilities, facilityAdmins, thematicAreas, analyticsRes] =
      await Promise.all([
        getFacilities().catch((err) => {
          handleAuthOrNull(err);
          return [];
        }),
        getFacilityAdmins().catch((err) => {
          handleAuthOrNull(err);
          return [];
        }),
        getThematicAreas().catch((err) => {
          handleAuthOrNull(err);
          return [];
        }),
        apiClient<any>(ENDPOINTS.ANALYTICS.DASHBOARD).catch(handleAuthOrNull),
      ]);

    const analytics = analyticsRes?.data ?? analyticsRes;

    return (
      <SuperAdminDashboardView
        userName={userName}
        facilities={facilities}
        facilityAdmins={facilityAdmins}
        thematicAreas={thematicAreas}
        totalMentors={Number(analytics?.mentors?.total ?? 0)}
        totalMentees={Number(analytics?.mentees?.total ?? 0)}
        activeMentors={Number(analytics?.mentors?.active ?? 0)}
        activeMentees={Number(analytics?.mentees?.active ?? 0)}
        facilitiesTotal={
          analytics?.facilities?.total !== undefined
            ? Number(analytics.facilities.total)
            : facilities.length
        }
        facilitiesActive={
          analytics?.facilities?.active !== undefined
            ? Number(analytics.facilities.active)
            : undefined
        }
      />
    );
  }

  // =========================================================================
  // 2. FACILITY ADMIN DASHBOARD (CONNECTED TO LIVE BACKEND)
  // =========================================================================
  if (isFacilityAdmin || rawRole.includes("admin")) {
    let mentors: any[] = [];
    let mentees: any[] = [];
    let cycles: any[] = [];
    let facilities: any[] = [];
    let analytics: any = null;

    try {
      const [analyticsRes, mentorsRes, menteesRes, cyclesRes, facilitiesRes] = await Promise.all([
        apiClient<any>(ENDPOINTS.ANALYTICS.DASHBOARD).catch(handleAuthOrNull),
        apiClient<any>("/api/v1/users?role=mentor&limit=100").catch(handleAuthOrNull),
        apiClient<any>("/api/v1/users?role=mentee&limit=100").catch(handleAuthOrNull),
        apiClient<any>("/api/v1/mentorship-cycles?limit=100").catch(handleAuthOrNull),
        apiClient<any>("/api/v1/facilities?limit=100").catch(handleAuthOrNull),
      ]);

      analytics = analyticsRes?.data ?? analyticsRes;
      mentors = Array.isArray(mentorsRes?.data?.users)
        ? mentorsRes.data.users
        : Array.isArray(mentorsRes?.data)
        ? mentorsRes.data
        : Array.isArray(mentorsRes?.users)
        ? mentorsRes.users
        : Array.isArray(mentorsRes)
        ? mentorsRes
        : [];
      mentees = Array.isArray(menteesRes?.data?.users)
        ? menteesRes.data.users
        : Array.isArray(menteesRes?.data)
        ? menteesRes.data
        : Array.isArray(menteesRes?.users)
        ? menteesRes.users
        : Array.isArray(menteesRes)
        ? menteesRes
        : [];
      cycles = Array.isArray(cyclesRes?.data)
        ? cyclesRes.data
        : Array.isArray(cyclesRes?.cycles)
        ? cyclesRes.cycles
        : Array.isArray(cyclesRes)
        ? cyclesRes
        : [];
      facilities = Array.isArray(facilitiesRes?.data)
        ? facilitiesRes.data
        : Array.isArray(facilitiesRes?.facilities)
        ? facilitiesRes.facilities
        : Array.isArray(facilitiesRes)
        ? facilitiesRes
        : [];
    } catch (err) {
      console.warn("Failed to fetch live admin dashboard metrics:", err);
    }

    const cyclesCount =
      Number(analytics?.cycles?.total) > 0 ? Number(analytics.cycles.total) : cycles.length;
    const activeCyclesCount =
      Number(analytics?.cycles?.active) > 0
        ? Number(analytics.cycles.active)
        : cycles.filter((c: any) => String(c?.status || "").toLowerCase() === "active").length;

    const userFacilityId =
      (session?.user as any)?.facility_id ?? (session?.user as any)?.facilityId;

    const assignedFacility = userFacilityId
      ? facilities.find((f: any) => String(f.id) === String(userFacilityId))
      : null;

    const resolvedFacility = assignedFacility || (!userFacilityId ? facilities[0] : null);
    const primaryFacility = {
      name: resolvedFacility?.name || (userFacilityId ? "Unassigned Facility" : "No Facility"),
      region: resolvedFacility?.region || "",
      type: resolvedFacility?.type || "",
    };

    const facilityMentors = userFacilityId
      ? mentors.filter((m: any) => {
          const mFacId = m.facility_id ?? m.facilityId ?? m.facility?.id;
          return String(mFacId ?? "") === String(userFacilityId);
        })
      : mentors;

    const facilityMentees = userFacilityId
      ? mentees.filter((m: any) => {
          const mFacId = m.facility_id ?? m.facilityId ?? m.facility?.id;
          return String(mFacId ?? "") === String(userFacilityId);
        })
      : mentees;

    const listActiveMentors = facilityMentors.filter((m) => m.status === "active").length;
    const listActiveMentees = facilityMentees.filter((m) => m.status === "active").length;

    const totalMentorsCount =
      Number(analytics?.mentors?.total) > 0
        ? Number(analytics.mentors.total)
        : facilityMentors.length;
    const activeMentors =
      Number(analytics?.mentors?.active) > 0
        ? Number(analytics.mentors.active)
        : listActiveMentors;
    const totalMenteesCount =
      Number(analytics?.mentees?.total) > 0
        ? Number(analytics.mentees.total)
        : facilityMentees.length;
    const activeMentees =
      Number(analytics?.mentees?.active) > 0
        ? Number(analytics.mentees.active)
        : listActiveMentees;
    const totalClinicians = totalMentorsCount + totalMenteesCount;

    return (
      <FacilityAdminDashboardView
        displayName={displayName}
        userRoleLabel={userRoleLabel}
        primaryFacility={primaryFacility}
        cyclesCount={cyclesCount}
        activeCyclesCount={activeCyclesCount}
        facilityMentors={facilityMentors}
        facilityMentees={facilityMentees}
        totalMentorsCount={totalMentorsCount}
        totalMenteesCount={totalMenteesCount}
        totalClinicians={totalClinicians}
        activeMentors={activeMentors}
        activeMentees={activeMentees}
        facilities={facilities}
        userFacilityId={userFacilityId}
      />
    );
  }

  // =========================================================================
  // 3. MENTOR DASHBOARD
  // =========================================================================
  if (isMentor) {
    const mentorId = (session?.user as any)?.id;
    return <MentorDashboardView displayName={displayName} mentorId={mentorId} />;
  }

  // =========================================================================
  // 4. MENTEE STUDENT DASHBOARD
  // =========================================================================
  return <MenteeDashboardView displayName={displayName} />;
}
