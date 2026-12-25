import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import type {
    Cycle,
    CycleStatus,
    CycleFacility,
    CycleThematicArea,
    CycleMentor,
    CycleMentee,
} from "@/types/cycle";
import type { CreateCycleInput, Facility } from "@/types/newCycle";
import { getThematicAreas } from "@/services/thematic-areas.service";

export const CREATED_CYCLES_STORAGE_KEY = "cbcm_created_cycles";

/**
 * Retrieves newly created cycles stored locally in the browser.
 */
export function getLocallyCreatedCycles(facilityId?: string | number | null): Cycle[] {
    if (typeof window === "undefined") return [];
    try {
        const raw = localStorage.getItem(CREATED_CYCLES_STORAGE_KEY);
        if (!raw) return [];
        const parsed: Cycle[] = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        if (facilityId !== undefined && facilityId !== null) {
            const targetId = String(facilityId);
            return parsed.filter((c) => {
                if (c.ownerFacilityId !== undefined && c.ownerFacilityId !== null) {
                    return String(c.ownerFacilityId) === targetId;
                }
                return c.facilityList?.length === 1 && String(c.facilityList[0].id) === targetId;
            });
        }
        return parsed;
    } catch (e) {
        console.error("Error reading locally created cycles:", e);
        return [];
    }
}

/**
 * Saves a newly created cycle to localStorage.
 */
export function saveCreatedCycleLocally(cycle: Cycle): void {
    if (typeof window === "undefined") return;
    try {
        const existing = getLocallyCreatedCycles();
        const filtered = existing.filter((c) => String(c.id) !== String(cycle.id));
        const updated = [cycle, ...filtered];
        localStorage.setItem(CREATED_CYCLES_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
        console.error("Error saving cycle to localStorage:", e);
    }
}

/**
 * Removes a created cycle from localStorage.
 */
export function removeLocallyCreatedCycle(id: string | number): void {
    if (typeof window === "undefined") return;
    try {
        const existing = getLocallyCreatedCycles();
        const updated = existing.filter((c) => String(c.id) !== String(id));
        localStorage.setItem(CREATED_CYCLES_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
        console.error("Error removing cycle from localStorage:", e);
    }
}

/**
 * Retrieves a single locally created cycle by its ID.
 */
export function getLocallyCreatedCycle(id: string | number): Cycle | null {
    if (typeof window === "undefined") return null;
    try {
        const existing = getLocallyCreatedCycles();
        return existing.find((c) => String(c.id) === String(id)) || null;
    } catch {
        return null;
    }
}

/**
 * Normalizes backend cycle status into the frontend CycleStatus enum.
 */
function normalizeCycleStatus(rawStatus?: string): CycleStatus {
    switch (rawStatus?.toLowerCase()) {
        case "active":
            return "ACTIVE";
        case "planned":
            return "PLANNING";
        case "draft":
            return "DRAFT";
        case "completed":
            return "COMPLETED";
        case "cancelled":
            return "CANCELLED";
        default:
            return "PLANNING";
    }
}

/**
 * Calculates real progress from completed assignments when present, or elapsed schedule window.
 */
function calculateCycleProgress(
    status: CycleStatus,
    startDate?: string,
    endDate?: string,
    assignments: any[] = []
): number {
    if (status === "COMPLETED") return 100;
    if (status === "CANCELLED" || status === "DRAFT") return 0;

    if (assignments.length > 0) {
        const completedCount = assignments.filter(
            (a) => String(a?.status || "").toLowerCase() === "completed"
        ).length;
        if (completedCount > 0) {
            return Math.min(100, Math.round((completedCount / assignments.length) * 100));
        }
    }

    if (status === "PLANNING") return 0;

    if (startDate && endDate) {
        const start = new Date(startDate).getTime();
        const end = new Date(endDate).getTime();
        const now = Date.now();

        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
        if (now <= start) return 0;
        if (now >= end) return 100;
        const total = end - start;
        const elapsed = now - start;
        return Math.min(100, Math.max(0, Math.round((elapsed / total) * 100)));
    }

    return 0;
}

/**
 * Extracts real list items across wrapped API envelopes.
 */
function extractList(payload: any, keys: string[] = []): any[] {
    if (Array.isArray(payload)) return payload;
    const candidates = [payload?.data, ...keys.map((k) => payload?.[k]), ...keys.map((k) => payload?.data?.[k])];
    for (const c of candidates) {
        if (Array.isArray(c)) return c;
    }
    return [];
}

/**
 * Computes real average assessment score from backend assessment records linked to a cycle.
 */
function computeCycleAverageScore(assessments: any[]): number {
    const scores = assessments
        .map((a) => {
            const val =
                a?.aggregate_score ??
                a?.aggregateScore ??
                a?.percentage ??
                a?.overall_score ??
                a?.score ??
                a?.practical_score ??
                a?.theory_score;
            const num = Number(val);
            return val !== null && val !== undefined && val !== "" && Number.isFinite(num) ? num : null;
        })
        .filter((s): s is number => s !== null);

    if (scores.length === 0) return 0;
    const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
    return Math.round(avg);
}

/**
 * Fetches all mentorship cycles from the backend API,
 * enriched with live facility counts, and active mentors/mentees from real users.
 */
export async function getCycles(options?: {
    status?: string;
    page?: number;
    limit?: number;
    facilityId?: string | number | null;
}): Promise<Cycle[]> {
    try {
        const limit = options?.limit ?? 100;
        const baseParams: Record<string, string | number> = {
            limit,
            page: options?.page ?? 1,
        };
        if (options?.status) {
            baseParams.status = options.status.toLowerCase();
        }

        const [firstRes, assignmentsRes, assessmentsRes] = await Promise.all([
            apiClient<any>(ENDPOINTS.CYCLES.BASE, { params: baseParams }),
            apiClient<any>("/api/v1/assignments?limit=100").catch(() => null),
            apiClient<any>("/api/v1/assessments?limit=100").catch(() => null),
        ]);

        let rawCycles = extractList(firstRes, ["items", "cycles"]);
        const totalPages = Number(firstRes?.meta?.totalPages ?? firstRes?.totalPages ?? 1);
        if (!options?.page && Number.isFinite(totalPages) && totalPages > 1) {
            const pageRequests: Promise<any>[] = [];
            for (let p = 2; p <= Math.min(totalPages, 10); p += 1) {
                pageRequests.push(
                    apiClient<any>(ENDPOINTS.CYCLES.BASE, {
                        params: { ...baseParams, page: p },
                    }).catch(() => null)
                );
            }
            const extraResponses = await Promise.all(pageRequests);
            for (const extra of extraResponses) {
                if (extra) {
                    rawCycles = rawCycles.concat(extractList(extra, ["items", "cycles"]));
                }
            }
        }

        if (rawCycles.length === 0) {
            return [];
        }

        const allAssignments = extractList(assignmentsRes, ["items", "assignments"]);
        const allAssessments = extractList(assessmentsRes, ["items", "assessments"]);

        // Enrich cycles with their assigned facilities and live assignment-based clinician counts
        const enrichedCycles = await Promise.all(
            rawCycles.map(async (raw: any): Promise<Cycle> => {
                const cycleId = String(raw.id);
                const status = normalizeCycleStatus(raw.status);

                // Fetch facilities assigned to this cycle
                let facilitiesCount = 0;
                let facilityList: CycleFacility[] = [];
                try {
                    const facRes = await apiClient<any>(ENDPOINTS.CYCLES.FACILITIES(raw.id)).catch(() => null);
                    const rawFacs = extractList(facRes, ["items", "facilities"]);
                    facilitiesCount = rawFacs.length;
                    facilityList = rawFacs.map((f: any) => ({
                        id: Number(f.id),
                        name: f.name,
                        type: f.type,
                        region: f.region,
                    }));
                } catch {
                    facilitiesCount = 0;
                }

                // Only include clinicians explicitly assigned to this cycle in /api/v1/assignments
                const cycleAssignments = allAssignments.filter(
                    (a: any) => String(a.cycle_id ?? a.cycleId ?? "") === cycleId
                );
                const cycleAssessments = allAssessments.filter(
                    (a: any) => String(a.cycle_id ?? a.cycleId ?? "") === cycleId
                );

                const assignedMentorIds = new Set(
                    cycleAssignments.map((a: any) => String(a.mentor_id ?? a.mentorId ?? "")).filter(Boolean)
                );
                const assignedMenteeIds = new Set(
                    cycleAssignments.map((a: any) => String(a.mentee_id ?? a.menteeId ?? "")).filter(Boolean)
                );

                const startDate = raw.start_date || raw.startDate || "";
                const endDate = raw.end_date || raw.endDate || "";
                const progress = calculateCycleProgress(status, startDate, endDate, cycleAssignments);
                const averageScore =
                    raw.average_score !== undefined || raw.averageScore !== undefined
                        ? Number(raw.average_score ?? raw.averageScore ?? 0)
                        : computeCycleAverageScore(cycleAssessments);

                return {
                    id: cycleId,
                    name: raw.name || `Mentorship Cycle ${cycleId}`,
                    ownerFacilityId:
                        raw.owner_facility_id ??
                        raw.ownerFacilityId ??
                        raw.facility_id ??
                        raw.facilityId ??
                        raw.facility?.id,
                    status,
                    startDate,
                    endDate,
                    facilities: facilitiesCount,
                    mentors: assignedMentorIds.size,
                    mentees: assignedMenteeIds.size,
                    progress,
                    assignmentsLinked: cycleAssignments.length,
                    averageScore,
                    milestones: [],
                    rawStatus: raw.status,
                    facilityList,
                    createdAt: raw.created_at,
                    updatedAt: raw.updated_at,
                };
            })
        );

        return enrichedCycles;
    } catch (error) {
        console.error("Failed to fetch cycles from backend API:", error);
        throw error;
    }
}

/**
 * Fetches a single cycle by its ID along with its assigned facilities, thematic areas,
 * and live assigned mentors and mentees from real backend records.
 */
export async function getCycleById(id: string | number): Promise<Cycle | null> {
    try {
        const [cycleRes, facRes, areaRes, assignmentsRes, assessmentsRes, mentorsRes, menteesRes, facilitiesRes, allAreasRes] = await Promise.all([
            apiClient<any>(ENDPOINTS.CYCLES.DETAIL(id)),
            apiClient<any>(ENDPOINTS.CYCLES.FACILITIES(id)).catch(() => null),
            apiClient<any>(ENDPOINTS.CYCLES.THEMATIC_AREAS(id)).catch(() => null),
            apiClient<any>(`/api/v1/assignments?cycle_id=${id}&limit=100`).catch(() => null),
            apiClient<any>(`/api/v1/assessments?cycle_id=${id}&limit=100`).catch(() => null),
            apiClient<any>("/api/v1/users?role=mentor&limit=100").catch(() => null),
            apiClient<any>("/api/v1/users?role=mentee&limit=100").catch(() => null),
            apiClient<any>("/api/v1/facilities?limit=100").catch(() => null),
            apiClient<any>(ENDPOINTS.THEMATIC_AREAS.BASE, { params: { limit: 100 } }).catch(() => null),
        ]);

        const raw = cycleRes?.data || cycleRes;
        if (!raw || !raw.id) return null;

        const rawFacList = extractList(facRes, ["items", "facilities"]);
        const facilityList: CycleFacility[] = rawFacList.map((f: any) => ({
            id: Number(f.id),
            name: f.name || "Unnamed Facility",
            type: f.type || "Health Facility",
            region: f.region || "",
        }));

        const allFacilities = extractList(facilitiesRes, ["items", "facilities"]);
        const facilityNameMap = new Map<string, string>();
        allFacilities.forEach((f: any) => {
            if (f?.id !== undefined && f?.name) {
                facilityNameMap.set(String(f.id), String(f.name));
            }
        });
        facilityList.forEach((f) => {
            if (f.id && f.name) {
                facilityNameMap.set(String(f.id), f.name);
            }
        });

        const allThematicAreas = extractList(allAreasRes, ["items", "thematic_areas", "thematicAreas"]);
        const areaNameMap = new Map<string, string>();
        allThematicAreas.forEach((ta: any) => {
            if (ta?.id !== undefined && (ta?.name || ta?.title)) {
                areaNameMap.set(String(ta.id), String(ta.name || ta.title));
            }
        });

        const rawAreaList = extractList(areaRes, ["items", "thematic_areas"]);
        const thematicAreaList: CycleThematicArea[] = rawAreaList
            .map((a: any) => {
                const nested = a.thematic_area || a.thematicArea || {};
                const areaId = Number(nested.id || a.thematic_area_id || a.thematicAreaId || a.id);
                const name = String(
                    nested.name || a.thematic_area_name || a.name || a.title || areaNameMap.get(String(areaId)) || "Clinical Thematic Area"
                );
                const code = String(nested.code || a.thematic_area_code || a.code || "");
                return { id: areaId, name, code };
            })
            .filter((a: any) => !isNaN(a.id) && a.id > 0);

        const cycleIdStr = String(raw.id);
        const rawAssignments = extractList(assignmentsRes, ["items", "assignments"]).filter(
            (a: any) => String(a.cycle_id ?? a.cycleId ?? "") === cycleIdStr
        );
        const rawAssessments = extractList(assessmentsRes, ["items", "assessments"]).filter(
            (a: any) => String(a.cycle_id ?? a.cycleId ?? "") === cycleIdStr
        );
        const allMentors = extractList(mentorsRes, ["users", "items"]);
        const allMentees = extractList(menteesRes, ["users", "items"]);

        // Build mentor map
        const mentorMap = new Map<string, any>();
        allMentors.forEach((m: any) => mentorMap.set(String(m.id), m));

        // Build mentee map
        const menteeMap = new Map<string, any>();
        allMentees.forEach((m: any) => menteeMap.set(String(m.id), m));

        // Mentors explicitly assigned to this cycle via /api/v1/assignments
        const mentorIdsInCycle = new Set<string>();
        rawAssignments.forEach((a: any) => {
            const mId = a.mentor_id ?? a.mentorId;
            if (mId) mentorIdsInCycle.add(String(mId));
        });

        const mentorList: CycleMentor[] = Array.from(mentorIdsInCycle)
            .map((mentorId) => {
                const assignmentMatch = rawAssignments.find(
                    (a: any) => String(a.mentor_id ?? a.mentorId) === mentorId
                );
                const u = mentorMap.get(mentorId) || assignmentMatch?.mentor;
                const assignedCount = new Set(
                    rawAssignments
                        .filter((a: any) => String(a.mentor_id ?? a.mentorId) === mentorId && (a.mentee_id ?? a.menteeId))
                        .map((a: any) => String(a.mentee_id ?? a.menteeId))
                ).size;
                const facId = u?.facility_id ?? u?.facilityId ?? assignmentMatch?.facility_id ?? assignmentMatch?.facilityId;
                const facilityName =
                    (facId !== undefined && facId !== null ? facilityNameMap.get(String(facId)) : undefined) ||
                    u?.facility?.name ||
                    "";

                return {
                    id: u?.id ?? mentorId,
                    name: u?.full_name || u?.name || assignmentMatch?.mentor_name || assignmentMatch?.mentorName || "Assigned Mentor",
                    email: u?.email || "",
                    phone: u?.phone || u?.phone_number || "",
                    highestQualification: u?.highest_qualification || u?.highestQualification || "",
                    thematicArea: u?.thematic_area || u?.thematicArea || "",
                    facility: facilityName,
                    assignedMenteesCount: assignedCount,
                    status: u?.status || "active",
                };
            }) as CycleMentor[];

        // Mentees explicitly assigned to this cycle via /api/v1/assignments
        const menteeIdsInCycle = new Set<string>();
        rawAssignments.forEach((a: any) => {
            const mId = a.mentee_id ?? a.menteeId;
            if (mId) menteeIdsInCycle.add(String(mId));
        });

        const menteeList: CycleMentee[] = Array.from(menteeIdsInCycle)
            .map((menteeId) => {
                const pairing = rawAssignments.find(
                    (a: any) => String(a.mentee_id ?? a.menteeId) === menteeId
                );
                const u = menteeMap.get(menteeId) || pairing?.mentee;
                const pairedMentorId = pairing?.mentor_id ?? pairing?.mentorId;
                const pairedMentor = pairedMentorId ? mentorMap.get(String(pairedMentorId)) : undefined;

                const facId = u?.facility_id ?? u?.facilityId ?? pairing?.facility_id ?? pairing?.facilityId;
                const facilityName =
                    (facId !== undefined && facId !== null ? facilityNameMap.get(String(facId)) : undefined) ||
                    u?.facility?.name ||
                    "";

                return {
                    id: u?.id ?? menteeId,
                    name: u?.full_name || u?.name || pairing?.mentee_name || pairing?.menteeName || "Assigned Mentee",
                    email: u?.email || "",
                    phone: u?.phone || u?.phone_number || "",
                    cadreLevel: u?.highest_qualification || u?.highestQualification || u?.training_status || "",
                    facility: facilityName,
                    mentorName: pairedMentor?.full_name || pairedMentor?.name || pairing?.mentor_name || pairing?.mentorName,
                    status: u?.status || "active",
                };
            }) as CycleMentee[];

        const status = normalizeCycleStatus(raw.status);
        const startDate = raw.start_date || raw.startDate || "";
        const endDate = raw.end_date || raw.endDate || "";

        const durationWeeks =
            startDate && endDate && endDate > startDate
                ? Math.ceil(
                    (new Date(endDate).getTime() - new Date(startDate).getTime()) /
                    (7 * 24 * 60 * 60 * 1000)
                )
                : undefined;

        const averageScore =
            raw.average_score !== undefined || raw.averageScore !== undefined
                ? Number(raw.average_score ?? raw.averageScore ?? 0)
                : computeCycleAverageScore(rawAssessments);

        return {
            id: String(raw.id),
            name: raw.name,
            ownerFacilityId:
                raw.owner_facility_id ??
                raw.ownerFacilityId ??
                raw.facility_id ??
                raw.facilityId ??
                raw.facility?.id,
            code: raw.code || undefined,
            description: raw.description || undefined,
            status,
            startDate,
            endDate,
            durationWeeks,
            facilities: facilityList.length,
            mentors: mentorList.length,
            mentees: menteeList.length,
            targetMentors: raw.target_mentors ?? raw.targetMentors,
            targetMentees: raw.target_mentees ?? raw.targetMentees,
            maxMenteesPerMentor: raw.max_mentees_per_mentor ?? raw.maxMenteesPerMentor,
            maxFacilitiesPerMentor: raw.max_facilities_per_mentor ?? raw.maxFacilitiesPerMentor,
            assessmentFrequency: raw.assessment_frequency ?? raw.assessmentFrequency,
            notes: raw.notes ?? raw.special_instructions ?? undefined,
            progress: calculateCycleProgress(status, startDate, endDate, rawAssignments),
            assignmentsLinked: rawAssignments.length,
            averageScore,
            milestones: [],
            rawStatus: raw.status,
            facilityList,
            thematicAreaList,
            mentorList,
            menteeList,
            createdAt: raw.created_at,
            updatedAt: raw.updated_at,
        };
    } catch (error) {
        console.warn(`Failed to fetch cycle ${id}:`, error);
        return null;
    }
}

/**
 * Fetches the master list of clinical facilities from the backend API.
 */
export async function getFacilities(): Promise<Facility[]> {
    try {
        const res = await apiClient<any>(`${ENDPOINTS.FACILITIES.BASE}?limit=100`);
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];

        if (list.length > 0) {
            return list.map((f: any) => ({
                id: String(f.id),
                name: f.name || "Unnamed Facility",
            }));
        }

        return [];
    } catch (error) {
        console.error("Failed to fetch facilities from backend API:", error);
        throw error;
    }
}

/**
 * Creates a new mentorship cycle in the backend, reliably links selected facilities,
 * and links selected thematic areas.
 */
export async function createCycle(input: CreateCycleInput & { ownerFacilityId?: string | number | null }): Promise<{ id: string }> {
    const ownerFacId = input.ownerFacilityId != null ? String(input.ownerFacilityId) : null;
    if (ownerFacId && (!Number.isInteger(Number(ownerFacId)) || Number(ownerFacId) <= 0)) {
        throw new Error("A valid facility must be assigned before creating this cycle.");
    }

    // 1. Backend POST /api/v1/mentorship-cycles has strict schema: { name, start_date?, end_date? }
    const payload: { name: string; start_date?: string | null; end_date?: string | null } = {
        name: input.name.trim(),
    };

    if (input.startDate) {
        payload.start_date = input.startDate;
    }
    if (input.endDate) {
        payload.end_date = input.endDate;
    }

    const cycleRes = await apiClient<any>(ENDPOINTS.CYCLES.BASE, {
        method: "POST",
        body: payload,
    });
    const createdCycle = cycleRes?.data || cycleRes;
    const cycleId = createdCycle?.id ? String(createdCycle.id) : null;
    if (!cycleId) {
        throw new Error("The backend did not return an ID for the created cycle.");
    }

    // 2. Build the list of facilities to link.
    // Facility-admin-created cycles belong only to their own facility.
    const selectedIds: string[] = Array.isArray(input.facilityIds) ? input.facilityIds : [];

    const facilityIdSet = ownerFacId ? new Set([ownerFacId]) : new Set(selectedIds);

    // If still empty (super admin creating without selecting any), skip linking
    const targetFacilityIds = Array.from(facilityIdSet);

    for (const facId of targetFacilityIds) {
        const numericId = Number(facId);
        if (!Number.isInteger(numericId) || numericId <= 0) {
            throw new Error(`Cycle ${cycleId} was created, but facility ID "${facId}" is invalid.`);
        }
        try {
            await apiClient(ENDPOINTS.CYCLES.FACILITIES(cycleId), {
                method: "POST",
                body: { facility_id: numericId },
            });
        } catch (error) {
            throw new Error(
                `Cycle ${cycleId} was created, but facility ${numericId} could not be linked.`,
                { cause: error }
            );
        }
    }

    // 3. Link selected thematic areas via POST /api/v1/mentorship-cycles/{cycleId}/thematic-areas
    const allAreas = await getThematicAreas().catch(() => []);
    if (Array.isArray(input.thematicAreas) && input.thematicAreas.length > 0) {
        for (const areaId of input.thematicAreas) {
            let numericId = Number(areaId);
            if (isNaN(numericId) || numericId <= 0) {
                const found = (allAreas as any[]).find(
                    (a) => a.name.toLowerCase() === String(areaId).toLowerCase() ||
                           (a.code && a.code.toLowerCase() === String(areaId).toLowerCase())
                );
                if (found) {
                    numericId = Number(found.id);
                }
            }
            if (!isNaN(numericId) && numericId > 0) {
                try {
                    await apiClient(ENDPOINTS.CYCLES.THEMATIC_AREAS(cycleId), {
                        method: "POST",
                        body: { thematic_area_id: numericId },
                    });
                } catch (error) {
                    throw new Error(
                        `Cycle ${cycleId} was created, but thematic area ${areaId} could not be linked.`,
                        { cause: error }
                    );
                }
            } else {
                throw new Error(
                    `Cycle ${cycleId} was created, but thematic area "${areaId}" could not be matched to a backend record.`
                );
            }
        }
    }

    // 4. If dates are provided, transition status to planned
    if (input.startDate && input.endDate) {
        try {
            await apiClient(ENDPOINTS.CYCLES.STATUS(cycleId), {
                method: "PATCH",
                body: { status: "planned" },
            });
        } catch (error) {
            throw new Error(
                `Cycle ${cycleId} was created, but its status could not be set to planned.`,
                { cause: error }
            );
        }
    }

    return { id: cycleId };
}

/**
 * Permanently deletes a mentorship cycle without assignments, assessments, or exams.
 * Uses DELETE /api/v1/mentorship-cycles/{id}.
 */
export async function deleteCycle(id: string | number): Promise<boolean> {
    await apiClient(`${ENDPOINTS.CYCLES.BASE}/${id}`, {
        method: "DELETE",
    });
    removeLocallyCreatedCycle(id);
    return true;
}

/**
 * Cancels a mentorship cycle that already has operational records (PATCH /status -> "cancelled").
 */
export async function cancelCycle(id: string | number): Promise<boolean> {
    await apiClient(ENDPOINTS.CYCLES.STATUS(id), {
        method: "PATCH",
        body: { status: "cancelled" },
    });
    return true;
}

/**
 * Transitions a cycle's lifecycle status.
 * Allowed backend transitions:
 * draft -> planned | cancelled
 * planned -> active | cancelled
 * active -> completed | cancelled
 */
export async function transitionCycleStatus(
    id: string | number,
    status: "draft" | "planned" | "active" | "completed" | "cancelled"
): Promise<any> {
    return apiClient(ENDPOINTS.CYCLES.STATUS(id), {
        method: "PATCH",
        body: { status },
    });
}

/**
 * Updates basic cycle metadata (name, dates).
 */
export async function updateCycle(
    id: string | number,
    data: { name?: string; startDate?: string; endDate?: string }
): Promise<any> {
    const body: any = {};
    if (data.name) body.name = data.name.trim();
    if (data.startDate) body.start_date = data.startDate;
    if (data.endDate) body.end_date = data.endDate;

    return apiClient(ENDPOINTS.CYCLES.DETAIL(id), {
        method: "PATCH",
        body,
    });
}