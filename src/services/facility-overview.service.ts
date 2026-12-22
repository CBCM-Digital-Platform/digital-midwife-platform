import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import type { FacilityCardItem, FacilityOverviewStats, AvailableMenteeOption } from "@/types/facility-overview";

const IMAGES = [
    "/facilities/city-general-medical.jpg",
    "/facilities/st-jude-maternity.jpg",
    "/facilities/riverside-birth-center.jpg",
    "/facilities/saint-paul-medical.jpg",
];

/**
 * Fetches facility cards and overall KPIs directly from the backend API.
 */
export async function getFacilityOverviewData(): Promise<{
    stats: FacilityOverviewStats;
    facilities: FacilityCardItem[];
}> {
    const [facRes, usersRes] = await Promise.all([
        apiClient<any>(`${ENDPOINTS.FACILITIES.BASE}?limit=100`),
        apiClient<any>("/api/v1/users?role=mentee&limit=100"),
    ]);

    const rawList = Array.isArray(facRes?.data)
        ? facRes.data
        : Array.isArray(facRes)
        ? facRes
        : [];

    if (!rawList || rawList.length === 0) {
        return {
            stats: {
                activeFacilities: 0,
                totalMenteesPlaced: 0,
                avgComplianceScore: 0,
            },
            facilities: [],
        };
    }

    const menteesList = Array.isArray(usersRes?.data?.users)
        ? usersRes.data.users
        : Array.isArray(usersRes?.data)
        ? usersRes.data
        : [];

    const facilities: FacilityCardItem[] = rawList.map((f: any, idx: number) => {
        const id = String(f.id);
        const name = f.name || "Unnamed Facility";
        const status: "ACTIVE" | "UNDER_REVIEW" | "INACTIVE" =
            f.status?.toLowerCase() === "inactive"
                ? "INACTIVE"
                : f.status?.toLowerCase() === "pending"
                ? "UNDER_REVIEW"
                : "ACTIVE";

        const facMentees = menteesList.filter(
            (m: any) => String(m.facility_id ?? m.facilityId ?? "") === id
        );
        const count = facMentees.length;
        const trend: "up" | "flat" | "down" = "flat";
        const imageUrl = IMAGES[idx % IMAGES.length];

        const cleanContact =
            typeof f.contact_info === "string"
                ? f.contact_info.replace(/\[Status:\s*(active|inactive|pending)\]\s*\|?\s*/i, "").trim()
                : "";
        const locationParts = [f.region, f.zone, f.woreda].filter(Boolean);

        return {
            id,
            name,
            district: locationParts.join(" • ") || "Unassigned",
            distance: "",
            status,
            menteesCount: count,
            menteesTrend: trend,
            complianceScore: 0,
            imageUrl,
            type: f.type || "health_center",
            level: f.level || undefined,
            region: f.region || undefined,
            zone: f.zone || undefined,
            woreda: f.woreda || undefined,
            kebele: f.kebele || undefined,
            address: f.street_address || f.address || undefined,
            contactInfo: cleanContact || undefined,
            activeMentorsCount: 0,
            departments: [],
            accreditationDate: f.created_at ? new Date(f.created_at).getFullYear().toString() : "2024",
        };
    });

    const activeCount = facilities.filter((f) => f.status === "ACTIVE").length;
    const totalMentees = facilities.reduce((sum, f) => sum + f.menteesCount, 0);

    return {
        stats: {
            activeFacilities: activeCount,
            totalMenteesPlaced: totalMentees,
            avgComplianceScore: 0,
        },
        facilities,
    };
}

/**
 * Fetches real active mentees from the backend API for placement/assignment.
 */
export async function getAvailableMenteesForAssignment(): Promise<AvailableMenteeOption[]> {
    const res = await apiClient<any>("/api/v1/users?role=mentee&limit=100");
    const list = Array.isArray(res?.data?.users)
        ? res.data.users
        : Array.isArray(res?.data)
        ? res.data
        : [];

    return list.map((u: any) => ({
        id: String(u.id),
        name: u.full_name || u.name || "Resident Mentee",
        title: u.highest_qualification || u.training_status || "Midwife Resident",
        code: u.code || `M-${String(u.id).padStart(4, "0")}`,
        facilityId: u.facility_id ? String(u.facility_id) : undefined,
        facilityName: u.facility_name,
    }));
}

/**
 * Assigns a mentee to a facility in the backend database via POST /api/v1/assignments.
 */
export async function assignMenteeToFacility(payload: {
    menteeId: string | number;
    facilityId: string | number;
    department?: string;
}): Promise<{ success: boolean }> {
    const [meRes, cyclesRes] = await Promise.all([
        apiClient<any>("/api/v1/users/me"),
        apiClient<any>("/api/v1/mentorship-cycles?limit=10"),
    ]);

    const myUser = meRes?.data || meRes;
    const mentorId = Number(myUser?.id);

    const rawCycles = Array.isArray(cyclesRes?.data) ? cyclesRes.data : [];
    const activeCycle =
        rawCycles.find((c: any) => c.status === "active" || c.status === "planned") ||
        rawCycles[0];
    const cycleId = Number(activeCycle?.id);

    const numericMenteeId = Number(payload.menteeId);
    const numericFacilityId = Number(payload.facilityId);

    if (!Number.isInteger(mentorId) || !Number.isInteger(cycleId) || !Number.isInteger(numericMenteeId) || !Number.isInteger(numericFacilityId)) {
        throw new Error("Missing valid mentor, cycle, mentee, or facility identifier.");
    }

    await apiClient("/api/v1/assignments", {
        method: "POST",
        body: {
            mentor_id: mentorId,
            mentee_id: numericMenteeId,
            facility_id: numericFacilityId,
            cycle_id: cycleId,
            matching_reason: `Clinical Placement in ${payload.department || "Midwifery Ward"}`,
        },
    });

    return { success: true };
}
