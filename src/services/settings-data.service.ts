import { apiClient } from "@/lib/api-client";
import type {
    AdminProfile,
    ChangePasswordInput,
    ProfileData,
    UpdateProfileInput,
} from "@/types/settings";
import { FACILITY_ID_MAP } from "@/services/users.service";

const MOCK_PROFILE: AdminProfile = {
    id: "",
    fullName: "Administrator",
    position: "Facility Administrator",
    email: "",
    phone: "",
    facilityName: "Assigned Facility",
    username: "admin",
    status: "ACTIVE",
    memberSince: "",
    avatarUrl: null,
};

const MOCK_DATA: ProfileData = {
    profile: MOCK_PROFILE,
    lastLogin: new Date().toISOString(),
    sessions: [
        {
            id: "s1",
            label: "Current Device",
            os: "Web Browser",
            browser: "Active Session",
            location: "Regional Medical Center",
            current: true,
        },
    ],
};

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
 * Fetches the current user profile from the backend API (GET /api/v1/users/me),
 * with graceful fallback to server session or cached data.
 */
export async function getProfileData(): Promise<ProfileData> {
    try {
        const res = await apiClient<any>("/api/v1/users/me").catch(() => null);
        const user = res?.data || res?.user || res;

        if (user && user.id) {
            const userFacilityId = user.facility_id ?? user.facilityId;
            const facilityName =
                (userFacilityId && FACILITY_ID_MAP[Number(userFacilityId)]) ||
                (userFacilityId ? `Facility #${userFacilityId}` : "Assigned Facility");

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
                    memberSince: user.created_at ? String(user.created_at).slice(0, 10) : "2024-01-01",
                    avatarUrl: user.avatar_url || null,
                },
                lastLogin: new Date().toISOString(),
                sessions: [
                    {
                        id: "s1",
                        label: "Current Device",
                        os: "Web Browser",
                        browser: "Active Session",
                        location: "Regional Medical Center",
                        current: true,
                    },
                ],
            };
        }
    } catch (err) {
        console.warn("Could not fetch user profile from /api/v1/users/me, reading from session:", err);
    }

    if (typeof window === "undefined") {
        try {
            const { getServerSession } = await import("next-auth/next");
            const { authOptions } = await import("@/app/api/auth/[...nextauth]/route");
            const session = await getServerSession(authOptions);
            if (session?.user) {
                const user = session.user as any;
                const userFacilityId = user.facility_id ?? user.facilityId;
                const facilityName =
                    (userFacilityId && FACILITY_ID_MAP[Number(userFacilityId)]) ||
                    (userFacilityId ? `Facility #${userFacilityId}` : "Assigned Facility");

                return {
                    profile: {
                        id: String(user.id || "u1"),
                        fullName: user.name || "Facility Administrator",
                        position: getRoleLabel(user.role),
                        email: user.email || "",
                        phone: user.phone || "",
                        facilityName,
                        username: user.email?.split("@")[0] || "admin",
                        status: "ACTIVE",
                        memberSince: "2024-01-01",
                        avatarUrl: null,
                    },
                    lastLogin: new Date().toISOString(),
                    sessions: [
                        {
                            id: "s1",
                            label: "Current Device",
                            os: "Web Browser",
                            browser: "Active Session",
                            location: "Regional Medical Center",
                            current: true,
                        },
                    ],
                };
            }
        } catch {
            // Ignore session resolution failure
        }
    }

    return MOCK_DATA;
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
    const facilityName =
        (userFacilityId && FACILITY_ID_MAP[Number(userFacilityId)]) ||
        (userFacilityId ? `Facility #${userFacilityId}` : "Assigned Facility");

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