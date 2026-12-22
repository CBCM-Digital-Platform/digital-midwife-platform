import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import type {
  Facility,
  CreateFacilityInput,
  UpdateFacilityInput,
  FacilityStatus,
} from "@/types/facility";

function cleanContactInfo(contactInfo?: string): string | undefined {
  if (!contactInfo) return undefined;
  const cleaned = contactInfo.replace(/\[Status:\s*(active|inactive|pending)\]\s*\|?\s*/i, "").trim();
  return cleaned || undefined;
}

function normalizeFacilityTypeForApi(type?: string): string {
  const trimmed = (type || "").trim();
  if (!trimmed) return "health_center";
  return trimmed.toLowerCase().replace(/\s+/g, "_");
}

function parseStatus(raw: any): FacilityStatus {
  if (raw?.status) {
    const s = String(raw.status).toLowerCase();
    if (s === "active" || s === "inactive" || s === "pending") {
      return s as FacilityStatus;
    }
  }
  return "active";
}

/**
 * Normalizes raw API response into a standard Facility object.
 */
function normalizeFacility(raw: any): Facility {
  if (!raw) return {} as Facility;
  const cleanedContact = cleanContactInfo(raw.contact_info);
  const streetAddress = raw.street_address || raw.address || undefined;

  return {
    id: String(raw.id ?? raw._id ?? ""),
    name: raw.name || raw.facility_name || "Unnamed Facility",
    type: raw.type || raw.facility_type || "health_center",
    level: raw.level || undefined,
    region: raw.region || undefined,
    zone: raw.zone || undefined,
    woreda: raw.woreda || undefined,
    kebele: raw.kebele || undefined,
    streetAddress,
    address: streetAddress,
    contactInfo: cleanedContact,
    contactPerson: raw.contactPerson || raw.contact_person || undefined,
    contactEmail: raw.contactEmail || raw.contact_email || raw.email || undefined,
    contactPhone: raw.contactPhone || raw.contact_phone || raw.phone || undefined,
    status: parseStatus(raw),
    activeMentorsCount: Number(raw.activeMentorsCount ?? raw.active_mentors_count ?? raw.mentorsCount ?? 0),
    activeMenteesCount: Number(raw.activeMenteesCount ?? raw.active_mentees_count ?? raw.menteesCount ?? 0),
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.updated_at,
  };
}

/**
 * GET /api/v1/facilities
 * Fetches the master list of all clinical facilities from the backend database.
 */
export async function getFacilities(_options: { useFallback?: boolean } = {}): Promise<Facility[]> {
  const res = await apiClient.get<any>(`${ENDPOINTS.FACILITIES.BASE}?limit=100`);
  const list = Array.isArray(res?.data)
    ? res.data
    : Array.isArray(res)
    ? res
    : Array.isArray(res?.items)
    ? res.items
    : [];

  return list.map(normalizeFacility);
}


/**
 * Builds a live ID -> Name lookup map from backend facilities.
 */
export async function getFacilityNameMap(): Promise<Map<string, string>> {
  const facilities = await getFacilities();
  const map = new Map<string, string>();
  for (const facility of facilities) {
    if (facility.id && facility.name) {
      map.set(String(facility.id), facility.name);
    }
  }
  return map;
}

/**
 * GET /api/v1/facilities/{id}
 * Fetches a single facility by its ID from the backend database.
 */
export async function getFacility(id: string): Promise<Facility | null> {
  try {
    const res = await apiClient.get<any>(ENDPOINTS.FACILITIES.DETAIL(id));
    const raw = res?.data ?? res;
    if (raw && (raw.id || raw.name)) {
      return normalizeFacility(raw);
    }
    return null;
  } catch (error) {
    console.warn(`Failed to fetch facility ${id} from API:`, error);
    return null;
  }
}

/**
 * POST /api/v1/facilities
 * Creates a new facility in the backend database matching CreateFacilityRequest.
 */
export async function createFacility(data: CreateFacilityInput): Promise<Facility> {
  const streetAddress = (data.streetAddress ?? data.address)?.trim() || null;

  const payload: Record<string, string | null> = {
    name: data.name.trim(),
    type: normalizeFacilityTypeForApi(data.type),
    level: data.level?.trim() ? data.level.trim().toLowerCase() : null,
    region: data.region?.trim() || null,
    zone: data.zone?.trim() || null,
    woreda: data.woreda?.trim() || null,
    kebele: data.kebele?.trim() || null,
    street_address: streetAddress,
    contact_info: data.contactInfo?.trim() || null,
  };

  const res = await apiClient.post<any>(ENDPOINTS.FACILITIES.BASE, payload);
  const raw = res?.data ?? res;
  return normalizeFacility(raw);
}

/**
 * PATCH /api/v1/facilities/{id}
 * Updates an existing facility in the backend database matching UpdateFacilityRequest.
 */
export async function updateFacility(
  id: string,
  data: UpdateFacilityInput
): Promise<Facility> {
  const payload: Record<string, string | null> = {};

  if (data.name !== undefined) payload.name = data.name.trim();
  if (data.type !== undefined) payload.type = normalizeFacilityTypeForApi(data.type);
  if (data.level !== undefined) payload.level = data.level.trim() ? data.level.trim().toLowerCase() : null;
  if (data.region !== undefined) payload.region = data.region.trim() || null;
  if (data.zone !== undefined) payload.zone = data.zone.trim() || null;
  if (data.woreda !== undefined) payload.woreda = data.woreda.trim() || null;
  if (data.kebele !== undefined) payload.kebele = data.kebele.trim() || null;
  if (data.streetAddress !== undefined || data.address !== undefined) {
    payload.street_address = (data.streetAddress ?? data.address)?.trim() || null;
  }
  if (data.contactInfo !== undefined) {
    payload.contact_info = data.contactInfo.trim() || null;
  }

  const res = await apiClient.patch<any>(ENDPOINTS.FACILITIES.DETAIL(id), payload);
  const raw = res?.data ?? res;
  return normalizeFacility(raw);
}

/**
 * DELETE /api/v1/facilities/{id}
 * Permanently deletes a facility (System Admin only).
 */
export async function deleteFacility(id: string | number): Promise<void> {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId < 1) {
    throw new Error("Facility ID must be a positive integer.");
  }
  await apiClient.delete(ENDPOINTS.FACILITIES.DETAIL(numericId));
  if (typeof window !== "undefined") {
    localStorage.removeItem(`cbcm_facility_status_${id}`);
  }
}
