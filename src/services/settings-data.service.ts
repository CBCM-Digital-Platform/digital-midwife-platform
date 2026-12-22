import { apiClient, ApiError } from "@/lib/api-client";
import type {
    AdminProfile,
    ChangePasswordInput,
    ProfileData,
    UpdateProfileInput,
} from "@/types/settings";
import { getFacility } from "@/services/facilities.service";

function getRoleLabel(role: unknown): string {
    const normalizedRole = String(role || "").toLowerCase();
    const roleLabels: Record<string, string> = {
        admin: "System Administrator",
        system_admin: "System Administrator",
        super_admin: "Super Administrator",
        facility_admin: "Facility Administrator",
        mentor: "Mentor",
        mentee: "Mentee",
    };
    return roleLabels[normalizedRole] || "Administrator";
}

/**
 * Fetches the current user profile from the backend API (GET /api/v1/users/me).
 */
export async function getProfileData(): Promise<ProfileData> {
    const res = await apiClient<any>("/api/v1/users/me");
    const user = res?.data || res?.user || res;

    if (!user || !user.id) {
        throw new ApiError("Unable to load user profile from the server.", 401);
    }

    const userFacilityId = user.facility_id ?? user.facilityId;
    let facilityName =
        user.facility?.name ||
        user.facility_name ||
        user.facilityName ||
        "";
    if (!facilityName && userFacilityId !== undefined && userFacilityId !== null) {
        const facilityRecord = await getFacility(String(userFacilityId)).catch(() => null);
        facilityName = facilityRecord?.name || "";
    }
    if (!facilityName) {
        facilityName = "Assigned Facility";
    }

    return {
        profile: {
            id: String(user.id),
            fullName: user.full_name || user.name || "Administrator",
            position: getRoleLabel(user.role),
            email: user.email || "",
            phone: user.phone || "",
            facilityName,
            username: user.email?.split("@")[0] || "admin",
            status: (String(user.status || "ACTIVE").toUpperCase() as any) || "ACTIVE",
            memberSince: user.created_at ? String(user.created_at).slice(0, 10) : "",
            avatarUrl: user.avatar_url || null,
        },
        lastLogin: new Date().toISOString(),
        sessions: [
            {
                id: "s1",
                label: "Current Device",
                os: "Web Browser",
                browser: "Active Session",
                location: facilityName,
                current: true,
            },
        ],
    };
}

/**
 * Updates the authenticated user's profile in the live backend database (PATCH /api/v1/users/me).
 * Only the user's full name and phone number are editable from settings.
 */
export async function updateProfile(input: UpdateProfileInput): Promise<AdminProfile> {
    const payload: { full_name: string; phone?: string } = {
        full_name: input.fullName.trim(),
    };
    if (input.phone.trim()) payload.phone = input.phone.trim();

    const res = await apiClient<any>("/api/v1/users/me", {
        method: "PATCH",
        body: payload,
    });

    const updatedUser = res?.data || res?.user || res;

    const userFacilityId = updatedUser?.facility_id ?? updatedUser?.facilityId;
    let facilityName =
        updatedUser?.facility?.name ||
        updatedUser?.facility_name ||
        updatedUser?.facilityName ||
        "";
    if (!facilityName && userFacilityId !== undefined && userFacilityId !== null) {
        const facilityRecord = await getFacility(String(userFacilityId)).catch(() => null);
        facilityName = facilityRecord?.name || "";
    }
    if (!facilityName) {
        facilityName = "Assigned Facility";
    }

    return {
        id: String(updatedUser?.id || "u1"),
        fullName: updatedUser?.full_name || input.fullName || "Administrator",
        position: getRoleLabel(updatedUser?.role),
        email: updatedUser?.email || "",
        phone: updatedUser?.phone || input.phone || "",
        facilityName,
        username: (updatedUser?.email || "").split("@")[0] || "admin",
        status: "ACTIVE",
        memberSince: updatedUser?.created_at ? String(updatedUser.created_at).slice(0, 10) : "2024-01-01",
        avatarUrl: updatedUser?.avatar_url || null,
    };
}

/**
 * Changes the authenticated user's password in the backend (POST /api/v1/auth/change-password).
 */
export async function changePassword(input: ChangePasswordInput): Promise<void> {
    await apiClient("/api/v1/auth/change-password", {
        method: "POST",
        body: {
            currentPassword: input.currentPassword,
            newPassword: input.newPassword,
        },
    });
}