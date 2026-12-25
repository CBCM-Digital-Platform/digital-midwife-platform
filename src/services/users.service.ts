import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { getFacility, getFacilityNameMap } from "@/services/facilities.service";
import { getThematicAreas, THEMATIC_AREA_ID_MAP, resolveThematicAreaName } from "@/services/thematic-areas.service";
import type { MentorUser, MenteeUser, ClinicalUser, MentorSummaryStats, MenteeSummaryStats } from "@/types/user";

export { THEMATIC_AREA_ID_MAP, resolveThematicAreaName };

export const USER_META_STORAGE_KEY = "cbcm_user_meta_store";

export interface StoredUserMeta {
  phone?: string;
  highestQualification?: string;
  thematicArea?: string;
  thematicAreaId?: number | string;
}

export function getStoredUserMeta(key?: string): StoredUserMeta | undefined {
  if (typeof window === "undefined" || !key || !key.trim()) return undefined;
  try {
    const raw = localStorage.getItem(USER_META_STORAGE_KEY);
    if (!raw) return undefined;
    const store = JSON.parse(raw);
    const cleanKey = key.trim().toLowerCase();
    return store[cleanKey] || store[key.trim()];
  } catch {
    return undefined;
  }
}

export function saveUserMeta(key: string, meta: StoredUserMeta): void {
  if (typeof window === "undefined" || !key || !key.trim()) return;
  try {
    const raw = localStorage.getItem(USER_META_STORAGE_KEY);
    const store = raw ? JSON.parse(raw) : {};
    const cleanKey = key.trim().toLowerCase();
    store[cleanKey] = { ...(store[cleanKey] || {}), ...meta };
    store[key.trim()] = { ...(store[key.trim()] || {}), ...meta };
    localStorage.setItem(USER_META_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Normalizes raw backend user models (snake_case full_name, facility_id, highest_qualification, etc.)
 * into strongly-typed frontend ClinicalUser (MentorUser | MenteeUser) domain models.
 */
export function normalizeUser(
  raw: any,
  defaultRole: "mentor" | "mentee",
  facilityLookup?: Map<string, string>
): ClinicalUser {
  if (!raw) return {} as ClinicalUser;

  const id = String(raw.id ?? raw._id ?? `user-${Date.now()}`);
  const role = (raw.role || defaultRole) as "mentor" | "mentee";

  const firstName = raw.first_name || raw.firstName || "";
  const lastName = raw.last_name || raw.lastName || "";
  const fullName = `${firstName} ${lastName}`.trim();
  const rawName = typeof raw.name === "string" ? raw.name.trim() : "";
  const isGenericName = ["mentee", "mentor", "clinician", "user", "resident midwife"].includes(
    rawName.toLowerCase()
  );
  const name =
    raw.full_name ||
    raw.fullName ||
    fullName ||
    raw.username ||
    raw.user_name ||
    raw.email?.split("@")[0] ||
    (!isGenericName ? rawName : "") ||
    "Clinician";

  const initials =
    raw.avatarInitials ||
    name
      .trim()
      .split(" ")
      .filter(Boolean)
      .map((part: string) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() ||
    "CP";

  const facilityId =
    raw.facility_id !== undefined && raw.facility_id !== null
      ? Number(raw.facility_id)
      : raw.facilityId !== undefined && raw.facilityId !== null
      ? Number(raw.facilityId)
      : undefined;

  const lookedUpFacility =
    facilityId !== undefined ? facilityLookup?.get(String(facilityId)) : undefined;

  const facility =
    (typeof raw.facility === "object" ? raw.facility?.name : raw.facility) ||
    raw.facility_name ||
    raw.facilityName ||
    lookedUpFacility ||
    (facilityId !== undefined ? "Assigned Facility" : "Unassigned Facility");

  // Deep extractor searching raw root and nested objects (user, profile, mentor, details, etc.)
  const extractValue = (...keys: string[]): string | undefined => {
    const sources = [
      raw,
      raw?.user,
      raw?.profile,
      raw?.user_profile,
      raw?.userProfile,
      raw?.mentor,
      raw?.mentor_profile,
      raw?.mentorProfile,
      raw?.mentee,
      raw?.mentee_profile,
      raw?.menteeProfile,
      raw?.details,
      raw?.meta,
      raw?.metadata,
      raw?.attributes,
    ];

    for (const src of sources) {
      if (!src || typeof src !== "object") continue;
      for (const k of keys) {
        const val = src[k];
        if (
          val !== undefined &&
          val !== null &&
          typeof val === "string" &&
          val.trim() !== "" &&
          val.trim().toLowerCase() !== "null" &&
          val.trim().toLowerCase() !== "undefined" &&
          val.trim().toLowerCase() !== "not specified" &&
          val.trim().toLowerCase() !== "notspecified"
        ) {
          return val.trim();
        }
      }
    }
    return undefined;
  };

  const storedMeta =
    getStoredUserMeta(String(raw.id ?? raw._id ?? "")) ||
    getStoredUserMeta(String(raw.email ?? "")) ||
    getStoredUserMeta(rawName || "");

  const highestQualification =
    extractValue(
      "highest_qualification",
      "highestQualification",
      "qualification",
      "qualifications",
      "degree",
      "highest_degree",
      "highestDegree",
      "education",
      "education_level",
      "educationLevel",
      "educational_level",
      "educationalLevel",
      "academic_qualification",
      "academicQualification",
      "credentials",
      "credential",
      "specialty",
      "specialization",
      "title",
      "role_title",
      "cadre",
      "cadre_level"
    ) ||
    storedMeta?.highestQualification ||
    undefined;

  const phone =
    extractValue(
      "phone",
      "phone_number",
      "phoneNumber",
      "telephone",
      "mobile",
      "mobile_phone",
      "contact_phone",
      "contactPhone",
      "contact_number",
      "contactNumber",
      "phone_no",
      "phoneNo",
      "tel",
      "cell"
    ) ||
    storedMeta?.phone ||
    "";

  const thematicAreaId =
    raw.thematic_area_id !== undefined && raw.thematic_area_id !== null
      ? Number(raw.thematic_area_id)
      : raw.thematicAreaId !== undefined && raw.thematicAreaId !== null
      ? Number(raw.thematicAreaId)
      : raw.thematic_area?.id !== undefined && raw.thematic_area?.id !== null
      ? Number(raw.thematic_area.id)
      : raw.thematicArea?.id !== undefined && raw.thematicArea?.id !== null
      ? Number(raw.thematicArea.id)
      : storedMeta?.thematicAreaId !== undefined
      ? Number(storedMeta.thematicAreaId)
      : undefined;

  const rawThematicAreaName =
    (typeof raw.thematic_area === "object" ? raw.thematic_area?.name : raw.thematic_area) ||
    (typeof raw.thematicArea === "object" ? raw.thematicArea?.name : raw.thematicArea) ||
    raw.thematicAreaName ||
    raw.thematic_area_name ||
    storedMeta?.thematicArea;

  const thematicArea =
    resolveThematicAreaName(rawThematicAreaName) ||
    (thematicAreaId !== undefined ? resolveThematicAreaName(thematicAreaId) : undefined) ||
    (typeof rawThematicAreaName === "string" && rawThematicAreaName.trim() && !/^\d+$/.test(rawThematicAreaName.trim())
      ? rawThematicAreaName.trim()
      : undefined) ||
    storedMeta?.thematicArea;

  const rawStatus = String(raw.status || "").toLowerCase().trim();
  const rawTrainingStatus = String(raw.training_status || "").toLowerCase().trim();

  let status: "active" | "pending" | "inactive" | "on_leave" | "suspended" = "active";

  if (rawStatus === "inactive" || rawStatus === "disabled" || rawStatus === "deactivated") {
    status = "inactive";
  } else if (rawStatus === "suspended") {
    status = "suspended";
  } else if (rawStatus === "on_leave") {
    status = "on_leave";
  } else if (rawStatus === "pending" || rawStatus === "pending_start" || rawStatus === "pending_review") {
    status = "pending";
  } else if (rawStatus === "active") {
    status = "active";
  } else if (rawTrainingStatus === "in_training" || rawTrainingStatus === "pending_start") {
    status = "pending";
  } else {
    status = "active";
  }

  const systemId =
    raw.systemId ||
    (role === "mentor"
      ? `MEN-2024-${String(id).padStart(3, "0").slice(-3)}`
      : `MNT-2024-${String(id).padStart(3, "0").slice(-3)}`);

  if (role === "mentor") {
    const mentor: MentorUser = {
      id,
      systemId,
      name,
      email: raw.email || "",
      phone,
      role: "mentor",
      facility,
      facilityId,
      thematicArea,
      thematicAreaId,
      avatarInitials: initials,
      avatarBgColor: raw.avatarBgColor || "bg-emerald-100 text-emerald-800",
      highestQualification,
      assignedMenteesCount: Number(raw.assignedMenteesCount || raw.assigned_mentees_count) || 0,
      status: status as any,
    };
    return mentor;
  } else {
    const rawScore = raw.knowledgeScore ?? raw.knowledge_score;
    const menteeScore =
      rawScore !== undefined && rawScore !== null && !isNaN(Number(rawScore))
        ? Number(rawScore)
        : undefined;

    const menteeTier =
      raw.scoreTier ||
      (menteeScore !== undefined ? (menteeScore >= 80 ? "Tier 1" : "Tier 2") : undefined);

    const mentee: MenteeUser = {
      id,
      systemId,
      name,
      email: raw.email || "",
      phone,
      role: "mentee",
      facility,
      facilityId,
      thematicArea: thematicArea || undefined,
      thematicAreaId,
      avatarInitials: initials,
      avatarBgColor: raw.avatarBgColor || "bg-blue-100 text-blue-800",
      highestQualification,
      assignedMentor: raw.assignedMentor || {
        name: raw.mentor_name || undefined,
        status: raw.mentor_id || raw.mentor_name ? "assigned" : "unassigned",
      },
      knowledgeScore: menteeScore,
      scoreTier: menteeTier as any,
      status: status as any,
    };
    return mentee;
  }
}

/**
 * Fetches mentors directly from backend API without mock fallbacks.
 * Automatically respects facilityId for Facility Admins.
 */
export async function getMentors(facilityId?: number | string): Promise<MentorUser[]> {
  let activeFacilityId = facilityId;
  if (!activeFacilityId) {
    if (typeof window === "undefined") {
      try {
        const { getServerSession } = await import("next-auth/next");
        const { authOptions } = await import("@/app/api/auth/[...nextauth]/route");
        const session = await getServerSession(authOptions);
        activeFacilityId = (session?.user as any)?.facility_id ?? (session?.user as any)?.facilityId;
      } catch {
        // Ignore session resolution failure
      }
    } else {
      try {
        const { getSession } = await import("next-auth/react");
        const session = await getSession();
        activeFacilityId = (session?.user as any)?.facility_id ?? (session?.user as any)?.facilityId;
      } catch {
        // Ignore session resolution failure
      }
    }
  }

  const query = new URLSearchParams({ role: "mentor", page: "1", limit: "100" });

  try {
    const { getAssignments, getStoredCreatedAssignments, groupAssignmentsByMentor } = await import("@/services/assignments.service");
    const [res, assignmentsList, thematicAreasList, facilityLookup] = await Promise.all([
      apiClient<any>(`/api/v1/users?${query.toString()}`),
      getAssignments(activeFacilityId).catch(() => []),
      getThematicAreas().catch(() => []),
      getFacilityNameMap().catch(() => new Map<string, string>()),
    ]);

    const thematicAreaLookup = new Map<string, string>();
    for (const ta of thematicAreasList) {
      if (ta.id && ta.name) thematicAreaLookup.set(String(ta.id).trim(), ta.name.trim());
    }

    const storedAssignments = typeof window !== "undefined" ? getStoredCreatedAssignments() : [];
    const facilityStoredAssignments = activeFacilityId
      ? storedAssignments.filter((a) => !a.facilityId || String(a.facilityId) === String(activeFacilityId))
      : storedAssignments;
    const allAssignments = [...assignmentsList, ...facilityStoredAssignments];
    const groupedAssignments = groupAssignmentsByMentor(allAssignments);

    // Count real unique assigned mentees per mentor from grouped assignments
    const mentorMenteesCountMap = new Map<string, number>();

    for (const a of groupedAssignments) {
      const mentorId = String(a.mentor?.id ?? "").trim();
      const mentorName = String(a.mentor?.name ?? "").trim().toLowerCase();
      const count = a.mentees && a.mentees.length > 0 ? a.mentees.length : (a.mentee?.id ? 1 : 0);

      if (mentorId) {
        mentorMenteesCountMap.set(mentorId, count);
      }
      if (mentorName) {
        mentorMenteesCountMap.set(mentorName, count);
      }
    }

    const rawList = Array.isArray(res) ? res : res?.data?.users || res?.data || res?.users || [];
    let list = (rawList || []).map((u: any) => {
      const mentor = normalizeUser(u, "mentor", facilityLookup) as MentorUser;
      const countById = mentorMenteesCountMap.get(String(mentor.id).trim());
      const countByName = mentorMenteesCountMap.get(String(mentor.name).trim().toLowerCase());
      const count = countById !== undefined ? countById : countByName;
      mentor.assignedMenteesCount = count !== undefined ? count : 0;

      // Ensure mentor's thematic area name is resolved to a human-readable title
      if (mentor.thematicAreaId && (!mentor.thematicArea || /^\d+$/.test(mentor.thematicArea))) {
        const liveName = thematicAreaLookup.get(String(mentor.thematicAreaId));
        mentor.thematicArea = liveName || resolveThematicAreaName(mentor.thematicAreaId);
      } else if (mentor.thematicArea) {
        mentor.thematicArea = resolveThematicAreaName(mentor.thematicArea) || mentor.thematicArea;
      }

      return mentor;
    }) as MentorUser[];

    // Ensure users are filtered to the active facility
    if (activeFacilityId !== undefined && activeFacilityId !== null && String(activeFacilityId).trim() !== "") {
      list = list.filter((u) => String(u.facilityId ?? "") === String(activeFacilityId));
    }

    return list;
  } catch (error: any) {
    console.warn("Failed to fetch mentors from API (session expired or unauthenticated):", error?.message || error);
    return [];
  }
}

/**
 * Fetches mentees directly from backend API without mock fallbacks.
 * Automatically links real assigned mentors from /api/v1/assignments.
 * Automatically respects facilityId for Facility Admins.
 */
export async function getMentees(facilityId?: number | string): Promise<MenteeUser[]> {
  let activeFacilityId = facilityId;
  if (!activeFacilityId && typeof window === "undefined") {
    try {
      const { getServerSession } = await import("next-auth/next");
      const { authOptions } = await import("@/app/api/auth/[...nextauth]/route");
      const session = await getServerSession(authOptions);
      activeFacilityId = (session?.user as any)?.facility_id ?? (session?.user as any)?.facilityId;
    } catch {
      // Ignore session resolution failure
    }
  }

  const query = new URLSearchParams({ role: "mentee", page: "1", limit: "100" });

  try {
    const { getAssignments, getStoredCreatedAssignments, groupAssignmentsByMentor } = await import("@/services/assignments.service");
    const [res, assignmentsList, thematicAreasList, facilityLookup] = await Promise.all([
      apiClient<any>(`/api/v1/users?${query.toString()}`),
      getAssignments(activeFacilityId).catch(() => []),
      getThematicAreas().catch(() => []),
      getFacilityNameMap().catch(() => new Map<string, string>()),
    ]);

    const thematicAreaLookup = new Map<string, string>();
    for (const ta of thematicAreasList) {
      if (ta.id && ta.name) thematicAreaLookup.set(String(ta.id).trim(), ta.name.trim());
    }

    const storedAssignments = typeof window !== "undefined" ? getStoredCreatedAssignments() : [];
    const facilityStoredAssignments = activeFacilityId
      ? storedAssignments.filter((a) => !a.facilityId || String(a.facilityId) === String(activeFacilityId))
      : storedAssignments;
    const allAssignments = [...assignmentsList, ...facilityStoredAssignments];
    const groupedAssignments = groupAssignmentsByMentor(allAssignments);

    // Build assignment lookup map: menteeId / menteeName -> AssignedMentorInfo
    const assignmentMap = new Map<string, { name: string; title: string; avatarInitials: string; status: "assigned" }>();

    for (const a of groupedAssignments) {
      const mentorName = a.mentor?.name;
      const mentorTitle = a.mentor?.subtitle || "Clinical Mentor";
      const mentorInitials = a.mentor?.initials || "CM";

      if (mentorName) {
        const info = {
          name: mentorName,
          title: mentorTitle,
          avatarInitials: mentorInitials,
          status: "assigned" as const,
        };

        if (a.mentee?.id) {
          assignmentMap.set(String(a.mentee.id).trim(), info);
        }
        if (a.mentee?.name) {
          assignmentMap.set(String(a.mentee.name).trim().toLowerCase(), info);
        }

        if (Array.isArray(a.mentees)) {
          for (const m of a.mentees) {
            if (m?.id) {
              assignmentMap.set(String(m.id).trim(), info);
            }
            if (m?.name) {
              assignmentMap.set(String(m.name).trim().toLowerCase(), info);
            }
          }
        }
      }
    }

    const rawList = Array.isArray(res) ? res : res?.data?.users || res?.data || res?.users || [];
    let list = (rawList || []).map((u: any) => {
      const mentee = normalizeUser(u, "mentee", facilityLookup) as MenteeUser;
      const assignedById = assignmentMap.get(String(mentee.id).trim());
      const assignedByName = assignmentMap.get(String(mentee.name).trim().toLowerCase());
      const assigned = assignedById || assignedByName;
      if (assigned) {
        mentee.assignedMentor = assigned;
      }
      if (mentee.thematicAreaId && (!mentee.thematicArea || /^\d+$/.test(mentee.thematicArea))) {
        const liveName = thematicAreaLookup.get(String(mentee.thematicAreaId));
        mentee.thematicArea = liveName || resolveThematicAreaName(mentee.thematicAreaId);
      } else if (mentee.thematicArea) {
        mentee.thematicArea = resolveThematicAreaName(mentee.thematicArea) || mentee.thematicArea;
      }
      return mentee;
    }) as MenteeUser[];

    // Ensure users are filtered to the active facility
    if (activeFacilityId !== undefined && activeFacilityId !== null && String(activeFacilityId).trim() !== "") {
      list = list.filter((u) => String(u.facilityId ?? "") === String(activeFacilityId));
    }

    return list;
  } catch (error: any) {
    console.warn("Failed to fetch mentees from API (session expired or unauthenticated):", error?.message || error);
    return [];
  }
}

export async function getMentorStats(facilityId?: number | string): Promise<MentorSummaryStats> {
  try {
    const [analyticsRes, mentors] = await Promise.all([
      apiClient<any>(ENDPOINTS.ANALYTICS.DASHBOARD).catch(() => null),
      getMentors(facilityId),
    ]);
    const analytics = analyticsRes?.data ?? analyticsRes;
    const totalMentors = Number(analytics?.mentors?.total ?? mentors.length);
    const activeCount = Number(
      analytics?.mentors?.active ?? mentors.filter((m) => m.status === "active").length
    );
    const pendingCount = mentors.filter((m) => m.status === "pending").length;
    const inactiveCount = mentors.filter((m) => m.status === "inactive" || m.status === "suspended").length;

    return {
      totalMentors,
      activeCount,
      pendingCount,
      inactiveCount,
      quarterTrend: "+0%",
      completionPercentage: totalMentors > 0 ? Math.round((activeCount / totalMentors) * 100) : 0,
      completionTrend: "+0%",
      completionTarget: totalMentors,
    };
  } catch {
    return {
      totalMentors: 0,
      activeCount: 0,
      pendingCount: 0,
      inactiveCount: 0,
      quarterTrend: "+0%",
      completionPercentage: 0,
      completionTrend: "+0%",
      completionTarget: 0,
    };
  }
}

export async function getMenteeStats(facilityId?: number | string): Promise<MenteeSummaryStats> {
  try {
    const [analyticsRes, progressRes, mentees] = await Promise.all([
      apiClient<any>(ENDPOINTS.ANALYTICS.DASHBOARD).catch(() => null),
      apiClient<any>(
        ENDPOINTS.PROGRESS.SUMMARY,
        facilityId !== undefined && facilityId !== null && String(facilityId).trim() !== ""
          ? { params: { facility_id: facilityId } }
          : undefined
      ).catch(() => null),
      getMentees(facilityId),
    ]);
    const analytics = analyticsRes?.data ?? analyticsRes;
    const progress = progressRes?.data ?? progressRes;
    const totalMentees = Number(analytics?.mentees?.total ?? mentees.length);
    const activeInRotation = Number(
      analytics?.mentees?.active ?? mentees.filter((m) => m.status === "active").length
    );
    const pendingOrientation = mentees.filter((m) => m.status === "pending").length;
    const operationalPercentage = totalMentees > 0 ? `${Math.round((activeInRotation / totalMentees) * 100)}%` : "0%";
    const avgKnowledgeMastery =
      typeof progress?.average_score === "number" ? Math.round(progress.average_score) : 0;

    return {
      totalMentees,
      termTrend: "+0%",
      activeInRotation,
      operationalPercentage,
      pendingOrientation,
      pendingStage: pendingOrientation > 0 ? "Orientation Pending" : "None",
      avgKnowledgeMastery,
      cohortTrend: "+0%",
    };
  } catch {
    return {
      totalMentees: 0,
      termTrend: "+0%",
      activeInRotation: 0,
      operationalPercentage: "0%",
      pendingOrientation: 0,
      pendingStage: "None",
      avgKnowledgeMastery: 0,
      cohortTrend: "+0%",
    };
  }
}

export async function createUser(data: Partial<ClinicalUser>): Promise<ClinicalUser> {
  return apiClient.post<ClinicalUser>("/api/v1/users", data);
}

/**
 * Fetches a single user by ID and normalizes into a strongly typed ClinicalUser model.
 * Automatically links real assigned mentor or mentee load within the user's facility.
 */
export async function getUserById(id: string, facilityId?: number | string): Promise<ClinicalUser> {
  const { getAssignments, getStoredCreatedAssignments, groupAssignmentsByMentor } = await import("@/services/assignments.service");
  const [res, facilityLookup] = await Promise.all([
    apiClient.get<any>(`/api/v1/users/${id}`).catch(() => null),
    getFacilityNameMap().catch(() => new Map<string, string>()),
  ]);
  const rawData = res?.data?.user || res?.data?.users?.[0] || res?.data || res?.user || res;
  const raw = Array.isArray(rawData) ? rawData[0] : rawData;
  if (raw) {
    const rawFacId = raw.facility_id ?? raw.facilityId;
    if (rawFacId !== undefined && rawFacId !== null && !facilityLookup.has(String(rawFacId))) {
      const fac = await getFacility(String(rawFacId)).catch(() => null);
      if (fac?.name) facilityLookup.set(String(rawFacId), fac.name);
    }
  }
  const user = raw
    ? normalizeUser(raw, raw?.role || "mentee", facilityLookup)
    : ({ id, role: "mentor" } as any);

  const storedMeta =
    getStoredUserMeta(String(id)) ||
    getStoredUserMeta(String(user.id)) ||
    getStoredUserMeta(String(user.email)) ||
    getStoredUserMeta(user.name);

  if (storedMeta) {
    if ((!user.phone || user.phone === "Not specified") && storedMeta.phone) {
      user.phone = storedMeta.phone;
    }
    if ((!user.highestQualification || user.highestQualification === "Not specified") && storedMeta.highestQualification) {
      user.highestQualification = storedMeta.highestQualification;
    }
    if ((!user.thematicArea || /^\d+$/.test(user.thematicArea)) && storedMeta.thematicArea) {
      user.thematicArea = storedMeta.thematicArea;
    }
  }

  let targetFacilityId = facilityId ?? user.facilityId;
  if (!targetFacilityId && typeof window === "undefined") {
    try {
      const { getServerSession } = await import("next-auth/next");
      const { authOptions } = await import("@/app/api/auth/[...nextauth]/route");
      const session = await getServerSession(authOptions);
      targetFacilityId = (session?.user as any)?.facility_id ?? (session?.user as any)?.facilityId;
    } catch {
      // Ignore
    }
  } else if (!targetFacilityId && typeof window !== "undefined") {
    try {
      const { getSession } = await import("next-auth/react");
      const session = await getSession();
      targetFacilityId = (session?.user as any)?.facility_id ?? (session?.user as any)?.facilityId;
    } catch {
      // Ignore
    }
  }

  const assignmentsList = await getAssignments(targetFacilityId).catch(() => []);
  const storedAssignments = typeof window !== "undefined" ? getStoredCreatedAssignments() : [];
  const facilityStoredAssignments = targetFacilityId
    ? storedAssignments.filter((a) => !a.facilityId || String(a.facilityId) === String(targetFacilityId))
    : storedAssignments;

  const allAssignments = [...assignmentsList, ...facilityStoredAssignments];
  const groupedAssignments = groupAssignmentsByMentor(allAssignments);

  if (user.role === "mentee") {
    const targetId = String(id).trim();
    const targetName = String(user.name).trim().toLowerCase();

    const matched = groupedAssignments.find((a) => {
      const mId = String(a.mentee?.id ?? "").trim();
      const mName = String(a.mentee?.name ?? "").trim().toLowerCase();
      if (mId === targetId || (mName && mName === targetName)) return true;
      if (Array.isArray(a.mentees)) {
        return a.mentees.some(
          (m) =>
            String(m?.id ?? "").trim() === targetId ||
            (m?.name && String(m.name).trim().toLowerCase() === targetName)
        );
      }
      return false;
    });

    if (matched && matched.mentor?.name) {
      (user as MenteeUser).assignedMentor = {
        name: matched.mentor.name,
        title: matched.mentor.subtitle || "Clinical Mentor",
        avatarInitials: matched.mentor.initials || "CM",
        status: "assigned",
      };
    }
  } else if (user.role === "mentor") {
    const mentorId = String(id).trim();
    const mentorName = String(user.name).trim().toLowerCase();

    const matched = groupedAssignments.find(
      (a) =>
        String(a.mentor?.id ?? "").trim() === mentorId ||
        (a.mentor?.name && String(a.mentor.name).trim().toLowerCase() === mentorName)
    );

    const count = matched
      ? (matched.mentees && matched.mentees.length > 0 ? matched.mentees.length : (matched.mentee?.id ? 1 : 0))
      : 0;

    (user as MentorUser).assignedMenteesCount = count;

    const mentor = user as MentorUser;
    if (mentor.thematicAreaId && (!mentor.thematicArea || /^\d+$/.test(mentor.thematicArea))) {
      mentor.thematicArea = resolveThematicAreaName(mentor.thematicAreaId);
    } else if (mentor.thematicArea) {
      mentor.thematicArea = resolveThematicAreaName(mentor.thematicArea) || mentor.thematicArea;
    }
  }

  return user;
}

export interface ChangeUserStatusResult {
  success: boolean;
  message?: string;
  user?: ClinicalUser;
  status: string;
}

export interface UpdateClinicalUserInput {
  fullName?: string;
  email?: string;
  phone?: string | null;
  highestQualification?: string | null;
  thematicAreaId?: number | null;
  facilityId?: number | null;
  password?: string;
}

/**
 * Updates a mentor or mentee account via PATCH /api/v1/users/{id}.
 */
export async function updateUser(
  id: string,
  data: UpdateClinicalUserInput
): Promise<ClinicalUser> {
  const payload: Record<string, any> = {};
  if (data.fullName !== undefined && data.fullName.trim()) {
    payload.full_name = data.fullName.trim();
  }
  if (data.email !== undefined && data.email.trim()) {
    payload.email = data.email.trim().toLowerCase();
  }
  if (data.phone !== undefined) {
    payload.phone = data.phone === null ? null : data.phone.trim();
  }
  if (data.highestQualification !== undefined) {
    payload.highest_qualification =
      data.highestQualification === null ? null : data.highestQualification.trim();
  }
  if (data.thematicAreaId !== undefined) {
    payload.thematic_area_id = data.thematicAreaId;
  }
  if (data.facilityId !== undefined) {
    payload.facility_id = data.facilityId;
  }
  if (data.password?.trim()) {
    payload.password = data.password.trim();
  }

  const res = await apiClient.patch<any>(`/api/v1/users/${id}`, payload);
  const raw = res?.data?.user || res?.data || res?.user || res;

  let facilityLookup: Map<string, string> | undefined;
  const rawFacId = raw?.facility_id ?? raw?.facilityId ?? payload.facility_id;
  if (rawFacId !== undefined && rawFacId !== null && !raw?.facility?.name && !raw?.facility_name) {
    const fac = await getFacility(String(rawFacId)).catch(() => null);
    if (fac?.name) {
      facilityLookup = new Map([[String(rawFacId), fac.name]]);
    }
  }

  const updated = normalizeUser(raw, raw?.role || "mentee", facilityLookup);

  if (typeof window !== "undefined") {
    const meta: StoredUserMeta = {
      phone: updated.phone,
      highestQualification: updated.highestQualification,
      thematicArea: updated.thematicArea,
      thematicAreaId: updated.thematicAreaId,
    };
    if (updated.id) saveUserMeta(String(updated.id), meta);
    if (updated.email) saveUserMeta(String(updated.email).toLowerCase(), meta);
    if (updated.name) saveUserMeta(updated.name.toLowerCase(), meta);
  }

  return updated;
}

/**
 * Updates a user's status via PATCH /api/v1/users/{id}/status.
 */
export async function changeUserStatus(
  id: string,
  status: string
): Promise<ChangeUserStatusResult> {
  const res = await apiClient.patch<any>(`/api/v1/users/${id}/status`, { status });
  const raw = res?.data?.user || res?.data || res?.user;
  let facilityLookup: Map<string, string> | undefined;
  const rawFacId = raw?.facility_id ?? raw?.facilityId;
  if (rawFacId !== undefined && rawFacId !== null && !raw?.facility?.name && !raw?.facility_name) {
    const fac = await getFacility(String(rawFacId)).catch(() => null);
    if (fac?.name) {
      facilityLookup = new Map([[String(rawFacId), fac.name]]);
    }
  }

  return {
    success: res?.success ?? true,
    message: res?.message,
    user: raw ? normalizeUser(raw, raw?.role || "mentee", facilityLookup) : undefined,
    status,
  };
}
