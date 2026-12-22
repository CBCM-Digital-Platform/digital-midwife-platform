import { apiClient, ApiError } from "@/lib/api-client";
import { getFacilities, getFacility } from "@/services/facilities.service";
import {
  getStoredUserMeta,
  saveUserMeta,
} from "@/services/users.service";
import type { Facility } from "@/types/facility";
import type {
  FacilityAdmin,
  CreateFacilityAdminInput,
  UpdateFacilityAdminInput,
  FacilityAdminStatus,
} from "@/types/facility-admin";

function extractField(raw: any, ...keys: string[]): string | undefined {
  const sources = [
    raw,
    raw?.user,
    raw?.profile,
    raw?.user_profile,
    raw?.userProfile,
    raw?.details,
    raw?.meta,
    raw?.metadata,
  ];

  for (const src of sources) {
    if (!src || typeof src !== "object") continue;
    for (const key of keys) {
      const val = src[key];
      if (
        typeof val === "string" &&
        val.trim() !== "" &&
        val.trim().toLowerCase() !== "null" &&
        val.trim().toLowerCase() !== "undefined"
      ) {
        return val.trim();
      }
    }
  }
  return undefined;
}

/**
 * Normalizes a raw backend user record into a strongly-typed FacilityAdmin object.
 */
export function normalizeFacilityAdmin(
  raw: any,
  facilityLookup?: Map<number, string>
): FacilityAdmin {
  if (!raw) return {} as FacilityAdmin;

  const id = String(raw.id ?? raw._id ?? `fadmin-${Date.now()}`);
  const name =
    raw.full_name ||
    raw.name ||
    raw.fullName ||
    (raw.firstName && raw.lastName ? `${raw.firstName} ${raw.lastName}` : "") ||
    raw.email?.split("@")[0] ||
    "Facility Admin";

  const initials =
    raw.avatarInitials ||
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part: string) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() ||
    "FA";

  const facilityId =
    raw.facility_id !== undefined && raw.facility_id !== null
      ? Number(raw.facility_id)
      : raw.facilityId !== undefined && raw.facilityId !== null
      ? Number(raw.facilityId)
      : undefined;

  let facilityName = "Unassigned Facility";
  if (facilityId !== undefined) {
    if (facilityLookup?.has(facilityId)) {
      facilityName = facilityLookup.get(facilityId)!;
    } else if (raw.facility?.name) {
      facilityName = raw.facility.name;
    } else if (raw.facility_name || raw.facilityName) {
      facilityName = raw.facility_name || raw.facilityName;
    } else {
      facilityName = "Assigned Facility";
    }
  }

  const rawStatus = String(raw.status || "").toLowerCase().trim();
  let status: FacilityAdminStatus = "active";
  if (rawStatus === "inactive" || rawStatus === "disabled" || rawStatus === "deactivated") {
    status = "inactive";
  } else if (rawStatus === "suspended") {
    status = "suspended";
  } else if (rawStatus === "pending") {
    status = "pending";
  }

  const storedMeta =
    getStoredUserMeta(id) ||
    getStoredUserMeta(String(raw.email || "")) ||
    getStoredUserMeta(name);

  const phone =
    extractField(
      raw,
      "phone",
      "phone_number",
      "phoneNumber",
      "mobile",
      "contact_phone",
      "contactPhone"
    ) || storedMeta?.phone;

  const highestQualification =
    extractField(
      raw,
      "highest_qualification",
      "highestQualification",
      "qualification",
      "qualifications",
      "degree",
      "title"
    ) || storedMeta?.highestQualification;

  return {
    id,
    name,
    email: raw.email || "",
    phone,
    role: "facility_admin",
    facilityId,
    facilityName,
    highestQualification,
    trainingStatus: raw.training_status || undefined,
    status,
    avatarInitials: initials,
    avatarBgColor: "bg-emerald-100 text-emerald-800",
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updated_at || raw.updatedAt,
  };
}

/**
 * GET /api/v1/users?role=facility_admin
 * Fetches the master list of facility administrators.
 */
export async function getFacilityAdmins(
  facilityRecords?: Facility[],
  options: { strict?: boolean } = {}
): Promise<FacilityAdmin[]> {
  try {
    const [usersRes, facilities] = await Promise.all([
      apiClient.get<any>("/api/v1/users?role=facility_admin&limit=100"),
      facilityRecords !== undefined
        ? Promise.resolve(facilityRecords)
        : getFacilities(),
    ]);

    const facilityLookup = new Map<number, string>();
    facilities.forEach((f) => {
      const numId = Number(f.id);
      if (!isNaN(numId)) {
        facilityLookup.set(numId, f.name);
      }
    });

    const rawList = Array.isArray(usersRes?.data?.users)
      ? usersRes.data.users
      : Array.isArray(usersRes?.data)
      ? usersRes.data
      : Array.isArray(usersRes?.users)
      ? usersRes.users
      : Array.isArray(usersRes)
      ? usersRes
      : [];

    const admins = rawList.map((u: any) => normalizeFacilityAdmin(u, facilityLookup));

    // Hydrate phone or highest_qualification from user detail endpoint if list response omits them
    const missingDetail = admins.filter(
      (a: FacilityAdmin) => /^\d+$/.test(a.id) && (!a.phone || !a.highestQualification)
    );
    if (missingDetail.length > 0) {
      const detailResults = await Promise.allSettled(
        missingDetail.map((a: FacilityAdmin) =>
          apiClient.get<any>(`/api/v1/users/${a.id}`).then((res) => ({
            id: a.id,
            raw: res?.data?.user || res?.data || res?.user || res,
          }))
        )
      );

      const detailById = new Map<string, FacilityAdmin>();
      for (const result of detailResults) {
        if (result.status === "fulfilled" && result.value?.raw) {
          detailById.set(
            result.value.id,
            normalizeFacilityAdmin(result.value.raw, facilityLookup)
          );
        }
      }

      return admins.map((a: FacilityAdmin) => {
        const detailed = detailById.get(a.id);
        if (!detailed) return a;
        return {
          ...a,
          phone: a.phone || detailed.phone,
          highestQualification: a.highestQualification || detailed.highestQualification,
        };
      });
    }

    return admins;
  } catch (error: any) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      throw error;
    }
    if (options.strict) throw error;
    throw error;
  }
}

/**
 * GET /api/v1/users/{id}
 * Fetches a single facility administrator by ID.
 */
export async function getFacilityAdmin(id: string): Promise<FacilityAdmin | null> {
  try {
    const res = await apiClient.get<any>(`/api/v1/users/${id}`);
    const raw = res?.data?.user || res?.data || res?.user || res;
    if (!raw || (!raw.id && !raw.email)) return null;

    const facilityLookup = new Map<number, string>();
    const facId = raw.facility_id ?? raw.facilityId;
    if (facId !== undefined && facId !== null && !raw.facility?.name) {
      const fac = await getFacility(String(facId)).catch(() => null);
      if (fac?.name) {
        facilityLookup.set(Number(facId), fac.name);
      }
    }

    return normalizeFacilityAdmin(raw, facilityLookup);
  } catch (error: any) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      throw error;
    }
    console.warn(`Failed to fetch facility admin ${id}:`, error);
    return null;
  }
}

/**
 * POST /api/v1/users
 * Registers a new facility administrator in the system.
 */
export async function createFacilityAdmin(
  data: CreateFacilityAdminInput
): Promise<FacilityAdmin> {
  const fullName =
    data.name?.trim() ||
    `${data.firstName?.trim() || ""} ${data.lastName?.trim() || ""}`.trim();

  // Construct payload strictly matching the backend OpenAPI CreateUserRequest schema
  const payload: Record<string, any> = {
    full_name: fullName,
    email: data.email.trim().toLowerCase(),
    password: data.password || "TemporaryPass1!",
    role: "facility_admin",
    facility_id: Number(data.facilityId),
    must_change_password: true,
  };

  if (data.phone?.trim()) {
    payload.phone = data.phone.trim();
  }

  if (data.highestQualification?.trim()) {
    payload.highest_qualification = data.highestQualification.trim();
  }

  const res = await apiClient.post<any>("/api/v1/users", payload);
  const raw = res?.data?.user || res?.data || res?.user || res;
  const created = normalizeFacilityAdmin({
    ...raw,
    phone: raw?.phone ?? payload.phone,
    highest_qualification:
      raw?.highest_qualification ??
      raw?.highestQualification ??
      payload.highest_qualification,
  });

  if (typeof window !== "undefined") {
    const meta = {
      phone: created.phone || payload.phone,
      highestQualification:
        created.highestQualification || payload.highest_qualification,
    };
    if (created.id) saveUserMeta(created.id, meta);
    if (created.email) saveUserMeta(created.email, meta);
    if (created.name) saveUserMeta(created.name, meta);
  }

  return created;
}

/**
 * PATCH /api/v1/users/{id}
 * Updates an existing facility administrator's profile and facility assignment.
 */
export async function updateFacilityAdmin(
  id: string,
  data: UpdateFacilityAdminInput
): Promise<FacilityAdmin> {
  const fullName =
    data.name?.trim() ||
    `${data.firstName?.trim() || ""} ${data.lastName?.trim() || ""}`.trim();

  const payload: Record<string, any> = {};
  if (fullName) payload.full_name = fullName;
  if (data.email?.trim()) payload.email = data.email.trim().toLowerCase();
  if (data.facilityId !== undefined && Number.isInteger(Number(data.facilityId)) && Number(data.facilityId) >= 1) {
    payload.facility_id = Number(data.facilityId);
  }
  if (data.phone !== undefined) {
    payload.phone = data.phone === null ? null : data.phone.trim();
  }
  if (data.highestQualification !== undefined) {
    payload.highest_qualification =
      data.highestQualification === null ? null : data.highestQualification.trim();
  }
  if (data.password?.trim()) {
    payload.password = data.password.trim();
  }

  const res = await apiClient.patch<any>(`/api/v1/users/${id}`, payload);
  const raw = res?.data?.user || res?.data || res?.user || res;

  const facilityLookup = new Map<number, string>();
  const facId = raw?.facility_id ?? raw?.facilityId ?? payload.facility_id;
  if (facId !== undefined && facId !== null && !raw?.facility?.name) {
    const fac = await getFacility(String(facId)).catch(() => null);
    if (fac?.name) {
      facilityLookup.set(Number(facId), fac.name);
    }
  }

  const updated = normalizeFacilityAdmin(raw, facilityLookup);

  if (typeof window !== "undefined") {
    const meta = {
      phone: updated.phone,
      highestQualification: updated.highestQualification,
    };
    if (updated.id) saveUserMeta(updated.id, meta);
    if (updated.email) saveUserMeta(updated.email, meta);
    if (updated.name) saveUserMeta(updated.name, meta);
  }

  return updated;
}

/**
 * PATCH /api/v1/users/{id}/status
 * Updates the operational status of a facility administrator (active, inactive, suspended).
 */
export async function updateFacilityAdminStatus(
  id: string,
  status: FacilityAdminStatus
): Promise<{ success: boolean; message?: string; status: FacilityAdminStatus }> {
  try {
    const res = await apiClient.patch<any>(`/api/v1/users/${id}/status`, { status });
    return {
      success: res?.success ?? true,
      message: res?.message || `Status updated to ${status}`,
      status,
    };
  } catch (error: any) {
    return {
      success: false,
      message: error?.message || "Failed to update admin status",
      status,
    };
  }
}
