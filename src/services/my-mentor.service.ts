import { apiClient, ApiError } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";

export interface MentorFacilityInfo {
  id: string | null;
  name: string | null;
  type: string | null;
  region: string | null;
  zone: string | null;
  woreda: string | null;
  address: string | null;
  phone: string | null;
}

export interface AssignedMentorProfile {
  id: string;
  systemId: string | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  initials: string;
  role: string;
  status: string | null;
  profession: string | null;
  highestQualification: string | null;
  specialty: string | null;
  department: string | null;
  yearsOfExperience: number | null;
  bio: string | null;
  facility: MentorFacilityInfo | null;
}

export interface MentorshipCycleInfo {
  id: string;
  name: string;
  status: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface MentorshipAssignmentDetail {
  id: string;
  status: string;
  assignedAt: string | null;
  matchingReason: string | null;
  thematicDomain: string | null;
  cycle: MentorshipCycleInfo | null;
  mentor: AssignedMentorProfile;
}

export interface MentorSessionSummary {
  id: string;
  assignmentId: string | null;
  mentorId: string | null;
  mentorName: string | null;
  title: string;
  mode: string;
  scheduledAt: string;
  durationMinutes: number | null;
  clinicalSetting: string | null;
  sessionGoals: string | null;
  preparationNotes: string | null;
  status: string;
  joinUrl: string | null;
}

export interface MentorAssessmentSummary {
  id: string;
  assignmentId: string | null;
  mentorId: string | null;
  mentorName: string | null;
  title: string;
  type: string;
  status: string;
  dueDate: string | null;
  scorePct: number | null;
}

export interface MyMentorPageData {
  mentee: {
    id: string | null;
    name: string | null;
    email: string | null;
    facilityName: string | null;
  };
  primaryAssignment: MentorshipAssignmentDetail | null;
  assignments: MentorshipAssignmentDetail[];
  sessions: MentorSessionSummary[];
  assessments: MentorAssessmentSummary[];
  error: string | null;
}

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RawRecord)
    : {};
}

function asString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof value === "number" && !Number.isNaN(value)) {
    return String(value);
  }
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function unwrapObject(res: unknown): RawRecord {
  const root = asRecord(res);
  if (root.data && typeof root.data === "object" && !Array.isArray(root.data)) {
    const dataRec = asRecord(root.data);
    if (dataRec.user && typeof dataRec.user === "object") return asRecord(dataRec.user);
    return dataRec;
  }
  if (root.user && typeof root.user === "object") return asRecord(root.user);
  return root;
}

function unwrapList(res: unknown): RawRecord[] {
  if (Array.isArray(res)) return res.map(asRecord);
  const root = asRecord(res);
  const data = root.data;

  const candidates = [
    data,
    asRecord(data).items,
    asRecord(data).assignments,
    asRecord(data).users,
    asRecord(data).sessions,
    asRecord(data).assessments,
    asRecord(data).facilities,
    asRecord(data).cycles,
    asRecord(data).contacts,
    asRecord(data).thematic_areas,
    asRecord(data).thematicAreas,
    root.items,
    root.assignments,
    root.users,
    root.sessions,
    root.assessments,
    root.facilities,
    root.cycles,
    root.contacts,
    root.thematic_areas,
    root.thematicAreas,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate.map(asRecord);
    }
  }
  return [];
}

function getInitials(name: string): string {
  const cleaned = name.replace(/^(dr|mr|mrs|ms|prof|sr)\.?\s+/i, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CM";
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function firstNonEmpty(...values: (string | null | undefined)[]): string | null {
  for (const v of values) {
    if (typeof v === "string" && v.trim() !== "") {
      return v.trim();
    }
  }
  return null;
}

function buildFullName(obj: RawRecord): string | null {
  const direct = firstNonEmpty(
    asString(obj.full_name),
    asString(obj.fullName),
    asString(obj.name),
  );
  if (direct) return direct;

  const first = asString(obj.first_name ?? obj.firstName);
  const last = asString(obj.last_name ?? obj.lastName);
  const combined = [first, last].filter(Boolean).join(" ").trim();
  return combined || null;
}

async function resolveSessionUser(): Promise<{
  id: string | null;
  name: string | null;
  email: string | null;
  facilityId: string | null;
}> {
  try {
    if (typeof window === "undefined") {
      const { getServerSession } = await import("next-auth/next");
      const { authOptions } = await import("@/app/api/auth/[...nextauth]/route");
      const session = await getServerSession(authOptions);
      const user = asRecord(session?.user);
      return {
        id: asString(user.id ?? user.userId),
        name: asString(user.name),
        email: asString(user.email),
        facilityId: asString(user.facility_id ?? user.facilityId),
      };
    }

    const { getSession } = await import("next-auth/react");
    const session = await getSession();
    const user = asRecord(session?.user);
    return {
      id: asString(user.id ?? user.userId),
      name: asString(user.name),
      email: asString(user.email),
      facilityId: asString(user.facility_id ?? user.facilityId),
    };
  } catch {
    return { id: null, name: null, email: null, facilityId: null };
  }
}

function extractFacilityInfo(
  rawFacility: RawRecord | null,
  facilityLookup: Map<string, RawRecord>,
  fallbackId: string | null,
): MentorFacilityInfo | null {
  const id = firstNonEmpty(asString(rawFacility?.id), fallbackId);
  const matched = id ? facilityLookup.get(id) ?? null : null;
  const merged = { ...(matched ?? {}), ...(rawFacility ?? {}) };

  const name = firstNonEmpty(
    asString(merged.name),
    asString(merged.facility_name),
  );
  const type = firstNonEmpty(
    asString(merged.type),
    asString(merged.facility_type),
    asString(merged.level),
  );
  const region = asString(merged.region);
  const zone = asString(merged.zone);
  const woreda = asString(merged.woreda);
  const address = firstNonEmpty(asString(merged.street_address), asString(merged.address));
  const phone = firstNonEmpty(
    asString(merged.contact_phone),
    asString(merged.contactPhone),
    asString(merged.phone),
  );

  if (!id && !name) return null;

  return {
    id,
    name,
    type,
    region,
    zone,
    woreda,
    address,
    phone,
  };
}

/**
 * Fetches the authenticated mentee's assigned clinical mentor(s), cycle info,
 * facility details, scheduled sessions, and competency assessments strictly from
 * live backend endpoints. Returns no dummy or fabricated data.
 */
export async function getMyMentorData(): Promise<MyMentorPageData> {
  const sessionUser = await resolveSessionUser();

  let meRaw: RawRecord = {};
  let meError: string | null = null;
  try {
    const meRes = await apiClient.get<unknown>("/api/v1/users/me");
    meRaw = unwrapObject(meRes);
  } catch (err) {
    if (err instanceof ApiError && err.status !== 404) {
      meError = err.message;
    } else if (err instanceof Error) {
      meError = err.message;
    }
  }

  const menteeId = firstNonEmpty(asString(meRaw.id), sessionUser.id);
  const menteeName = firstNonEmpty(buildFullName(meRaw), sessionUser.name);
  const menteeEmail = firstNonEmpty(asString(meRaw.email), sessionUser.email);
  const menteeFacilityId = firstNonEmpty(
    asString(meRaw.facility_id ?? meRaw.facilityId ?? asRecord(meRaw.facility).id),
    sessionUser.facilityId,
  );

  if (!menteeId) {
    return {
      mentee: {
        id: null,
        name: menteeName,
        email: menteeEmail,
        facilityName: null,
      },
      primaryAssignment: null,
      assignments: [],
      sessions: [],
      assessments: [],
      error: meError || "Unable to verify your user account with the backend.",
    };
  }

  const [
    menteeAssignmentsResult,
    allAssignmentsResult,
    mentorsDirectoryResult,
    sessionsResult,
    assessmentsResult,
    contactsResult,
    facilitiesResult,
    cyclesResult,
    thematicAreasResult,
  ] = await Promise.allSettled([
    apiClient.get<unknown>(ENDPOINTS.ASSIGNMENTS.MENTEE_ASSIGNMENTS(menteeId)),
    apiClient.get<unknown>(`${ENDPOINTS.ASSIGNMENTS.BASE}?limit=100`),
    apiClient.get<unknown>("/api/v1/users?role=mentor&limit=100"),
    apiClient.get<unknown>(`${ENDPOINTS.SESSIONS.BASE}?limit=50`),
    apiClient.get<unknown>(`${ENDPOINTS.ASSESSMENTS.BASE}?limit=50`),
    apiClient.get<unknown>(ENDPOINTS.MESSAGES.CONTACTS),
    apiClient.get<unknown>(`${ENDPOINTS.FACILITIES.BASE}?limit=100`),
    apiClient.get<unknown>(`${ENDPOINTS.CYCLES.BASE}?limit=50`),
    apiClient.get<unknown>(`${ENDPOINTS.THEMATIC_AREAS.BASE}?limit=100`),
  ]);

  // Build mentor directory lookup (many roles allow GET /users?role=mentor even if /users/:id is restricted)
  const mentorDirectoryLookup = new Map<string, RawRecord>();
  if (mentorsDirectoryResult.status === "fulfilled") {
    for (const u of unwrapList(mentorsDirectoryResult.value)) {
      const uId = asString(u.id);
      if (uId) mentorDirectoryLookup.set(uId, u);
    }
  }

  // Build facility and cycle lookup maps from real backend lists
  const facilityLookup = new Map<string, RawRecord>();
  if (facilitiesResult.status === "fulfilled") {
    for (const f of unwrapList(facilitiesResult.value)) {
      const fId = asString(f.id);
      if (fId) facilityLookup.set(fId, f);
    }
  }

  const cycleLookup = new Map<string, RawRecord>();
  if (cyclesResult.status === "fulfilled") {
    for (const c of unwrapList(cyclesResult.value)) {
      const cId = asString(c.id);
      if (cId) cycleLookup.set(cId, c);
    }
  }

  const thematicAreaLookup = new Map<string, string>();
  if (thematicAreasResult.status === "fulfilled") {
    for (const ta of unwrapList(thematicAreasResult.value)) {
      const taId = asString(ta.id);
      const taCode = asString(ta.code);
      const taName = firstNonEmpty(asString(ta.name), asString(ta.title));
      if (taId && taName) thematicAreaLookup.set(taId, taName);
      if (taCode && taName) thematicAreaLookup.set(taCode.toLowerCase(), taName);
    }
  }

  const contactLookup = new Map<string, RawRecord>();
  if (contactsResult.status === "fulfilled") {
    for (const c of unwrapList(contactsResult.value)) {
      const cId = asString(c.id);
      if (cId) contactLookup.set(cId, c);
    }
  }

  const menteeFacilityName = firstNonEmpty(
    asString(asRecord(meRaw.facility).name),
    asString(meRaw.facility_name),
    menteeFacilityId ? asString(facilityLookup.get(menteeFacilityId)?.name) : null,
  );

  // Combine mentee-specific assignment calls and general assignments filtered to this mentee
  const rawAssignmentsMap = new Map<string, RawRecord>();

  if (menteeAssignmentsResult.status === "fulfilled") {
    for (const row of unwrapList(menteeAssignmentsResult.value)) {
      const aId = asString(row.id) ?? `${asString(row.mentor_id ?? row.mentorId)}-${asString(row.cycle_id ?? row.cycleId)}`;
      rawAssignmentsMap.set(aId, row);
    }
  }

  if (allAssignmentsResult.status === "fulfilled") {
    for (const row of unwrapList(allAssignmentsResult.value)) {
      const rowMenteeId = asString(
        row.mentee_id ?? row.menteeId ?? asRecord(row.mentee).id,
      );
      if (rowMenteeId && rowMenteeId === menteeId) {
        const aId = asString(row.id) ?? `${asString(row.mentor_id ?? row.mentorId)}-${asString(row.cycle_id ?? row.cycleId)}`;
        if (!rawAssignmentsMap.has(aId)) {
          rawAssignmentsMap.set(aId, row);
        } else {
          rawAssignmentsMap.set(aId, { ...row, ...rawAssignmentsMap.get(aId) });
        }
      }
    }
  }

  // Also check if /api/v1/users/me itself directly references a mentor
  if (rawAssignmentsMap.size === 0) {
    const directMentor = asRecord(meRaw.mentor ?? meRaw.assignedMentor);
    const directMentorId = firstNonEmpty(
      asString(meRaw.mentor_id ?? meRaw.mentorId),
      asString(directMentor.id),
    );
    if (directMentorId) {
      rawAssignmentsMap.set(`user-mentor-${directMentorId}`, {
        id: `user-mentor-${directMentorId}`,
        mentor_id: directMentorId,
        mentee_id: menteeId,
        facility_id: menteeFacilityId,
        status: asString(meRaw.assignment_status) ?? "active",
        mentor: Object.keys(directMentor).length > 0 ? directMentor : undefined,
      });
    }
  }

  // Record error only if BOTH assignment endpoints failed with non-404/403 server/network errors
  let assignmentError: string | null = null;
  if (
    rawAssignmentsMap.size === 0 &&
    menteeAssignmentsResult.status === "rejected" &&
    allAssignmentsResult.status === "rejected"
  ) {
    const firstErr = menteeAssignmentsResult.reason;
    const secondErr = allAssignmentsResult.reason;
    const errToReport =
      firstErr instanceof ApiError && firstErr.status !== 404 ? firstErr : secondErr;
    if (errToReport instanceof Error) {
      assignmentError = errToReport.message;
    } else {
      assignmentError = "Failed to load mentor assignment from the backend.";
    }
  }

  // Index sessions and assessments early so we can also extract embedded mentor details if needed
  const rawSessions = sessionsResult.status === "fulfilled" ? unwrapList(sessionsResult.value) : [];
  const rawAssessments =
    assessmentsResult.status === "fulfilled" ? unwrapList(assessmentsResult.value) : [];

  const sessionMentorLookup = new Map<string, RawRecord>();
  for (const s of rawSessions) {
    const sMentor = asRecord(s.mentor);
    const mId = firstNonEmpty(asString(s.mentor_id ?? s.mentorId), asString(sMentor.id));
    if (mId && Object.keys(sMentor).length > 0) {
      sessionMentorLookup.set(mId, sMentor);
    }
  }

  // Fetch /api/v1/users/{mentorId} for each unique assigned mentor in parallel
  const rawAssignments = Array.from(rawAssignmentsMap.values());
  const uniqueMentorIds = Array.from(
    new Set(
      rawAssignments
        .map((a) =>
          firstNonEmpty(
            asString(a.mentor_id ?? a.mentorId),
            asString(asRecord(a.mentor).id),
          ),
        )
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const userProfileLookup = new Map<string, RawRecord>();
  await Promise.all(
    uniqueMentorIds.map(async (mId) => {
      try {
        const res = await apiClient.get<unknown>(`/api/v1/users/${mId}`);
        const obj = unwrapObject(res);
        if (Object.keys(obj).length > 0) {
          userProfileLookup.set(mId, obj);
        }
      } catch {
        // Mentee RBAC may restrict /api/v1/users/:id on some deployments; fall back to assignment & contact fields.
      }
    }),
  );

  // Fetch individual facility records for any facility IDs not already present in the list response
  const unresolvedFacilityIds = Array.from(
    new Set(
      rawAssignments
        .flatMap((a) => {
          const embeddedMentor = asRecord(a.mentor);
          const mId = firstNonEmpty(asString(a.mentor_id ?? a.mentorId), asString(embeddedMentor.id));
          const userRec = mId ? userProfileLookup.get(mId) ?? {} : {};
          return [
            asString(userRec.facility_id ?? userRec.facilityId),
            asString(embeddedMentor.facility_id ?? embeddedMentor.facilityId),
            asString(a.facility_id ?? a.facilityId),
          ];
        })
        .filter((fId): fId is string => fId !== null && fId !== "" && !facilityLookup.has(fId)),
    ),
  );

  await Promise.all(
    unresolvedFacilityIds.map(async (fId) => {
      try {
        const res = await apiClient.get<unknown>(ENDPOINTS.FACILITIES.DETAIL(fId));
        const obj = unwrapObject(res);
        if (Object.keys(obj).length > 0) {
          facilityLookup.set(fId, obj);
        }
      } catch {
        // Ignore if individual facility lookup is unavailable
      }
    }),
  );

  // Build normalized assignments
  const assignments: MentorshipAssignmentDetail[] = rawAssignments.map((a) => {
    const embeddedMentor = asRecord(a.mentor);
    const mentorId =
      firstNonEmpty(asString(a.mentor_id ?? a.mentorId), asString(embeddedMentor.id)) || "";

    const userRecord = mentorId ? userProfileLookup.get(mentorId) ?? {} : {};
    const directoryRecord = mentorId ? mentorDirectoryLookup.get(mentorId) ?? {} : {};
    const contactRecord = mentorId ? contactLookup.get(mentorId) ?? {} : {};
    const sessionMentorRecord = mentorId ? sessionMentorLookup.get(mentorId) ?? {} : {};

    // Merge highest-detail sources cleanly
    const mergedMentor: RawRecord = {
      ...sessionMentorRecord,
      ...contactRecord,
      ...directoryRecord,
      ...embeddedMentor,
      ...userRecord,
    };

    const fullName =
      buildFullName(mergedMentor) ||
      firstNonEmpty(asString(a.mentor_name ?? a.mentorName)) ||
      (mentorId ? `Mentor #${mentorId}` : "Assigned Mentor");

    const mentorFacilityId = firstNonEmpty(
      asString(mergedMentor.facility_id ?? mergedMentor.facilityId),
      asString(asRecord(mergedMentor.facility).id),
      asString(a.facility_id ?? a.facilityId),
      asString(asRecord(a.facility).id),
    );

    const rawFacilityObj =
      Object.keys(asRecord(mergedMentor.facility)).length > 0
        ? asRecord(mergedMentor.facility)
        : Object.keys(asRecord(a.facility)).length > 0
        ? asRecord(a.facility)
        : null;

    const facilityInfo = extractFacilityInfo(rawFacilityObj, facilityLookup, mentorFacilityId);

    const cycleId = firstNonEmpty(
      asString(a.cycle_id ?? a.cycleId),
      asString(asRecord(a.cycle).id),
    );
    const embeddedCycle = asRecord(a.cycle);
    const lookedUpCycle = cycleId ? cycleLookup.get(cycleId) ?? {} : {};
    const mergedCycle: RawRecord = { ...lookedUpCycle, ...embeddedCycle };

    const cycle: MentorshipCycleInfo | null =
      cycleId || asString(mergedCycle.name)
        ? {
            id: cycleId || asString(mergedCycle.id) || "",
            name: asString(mergedCycle.name) || `Cycle #${cycleId}`,
            status: asString(mergedCycle.status),
            startDate: asString(mergedCycle.start_date ?? mergedCycle.startDate),
            endDate: asString(mergedCycle.end_date ?? mergedCycle.endDate),
          }
        : null;

    const mentorProfile: AssignedMentorProfile = {
      id: mentorId,
      systemId: firstNonEmpty(asString(mergedMentor.code), asString(mergedMentor.system_id ?? mergedMentor.systemId)),
      fullName,
      email: firstNonEmpty(
        asString(mergedMentor.email),
        asString(mergedMentor.contact_email ?? mergedMentor.contactEmail),
      ),
      phone: firstNonEmpty(
        asString(mergedMentor.phone),
        asString(mergedMentor.phone_number ?? mergedMentor.phoneNumber),
        asString(mergedMentor.mobile),
        asString(mergedMentor.contact_phone ?? mergedMentor.contactPhone),
      ),
      avatarUrl: asString(mergedMentor.avatar_url ?? mergedMentor.avatarUrl),
      initials: getInitials(fullName),
      role: asString(mergedMentor.role) || "mentor",
      status: asString(mergedMentor.status),
      profession: asString(mergedMentor.profession ?? mergedMentor.title),
      highestQualification: firstNonEmpty(
        asString(mergedMentor.highest_qualification ?? mergedMentor.highestQualification),
        asString(mergedMentor.qualification),
      ),
      specialty: firstNonEmpty(
        asString(mergedMentor.specialty),
        asString(mergedMentor.specialization),
        asString(mergedMentor.thematic_area ?? mergedMentor.thematicArea),
        asString(mergedMentor.thematic_area_name ?? mergedMentor.thematicAreaName),
      ),
      department: asString(mergedMentor.department ?? mergedMentor.unit),
      yearsOfExperience: asNumber(
        mergedMentor.years_of_experience ?? mergedMentor.yearsOfExperience,
      ),
      bio: asString(mergedMentor.bio),
      facility: facilityInfo,
    };

    const assignmentThematicAreaObj = asRecord(a.thematic_area ?? a.thematicArea);
    const cycleThematicAreaObj = asRecord(mergedCycle.thematic_area ?? mergedCycle.thematicArea);
    const thematicAreaId = firstNonEmpty(
      asString(a.thematic_area_id ?? a.thematicAreaId),
      asString(assignmentThematicAreaObj.id),
      asString(mergedCycle.thematic_area_id ?? mergedCycle.thematicAreaId),
      asString(cycleThematicAreaObj.id),
    );
    const cycleThematicAreasArr = Array.isArray(mergedCycle.thematic_areas)
      ? mergedCycle.thematic_areas
          .map((item) => {
            const rec = asRecord(item);
            return firstNonEmpty(
              asString(rec.name),
              asString(rec.title),
              asString(rec.id) ? thematicAreaLookup.get(asString(rec.id)!) ?? null : null,
            );
          })
          .filter((val): val is string => Boolean(val))
      : [];

    const resolvedThematicDomain = firstNonEmpty(
      asString(a.thematic_area_name ?? a.thematicAreaName),
      asString(a.thematic_area_title ?? a.thematicAreaTitle),
      asString(a.thematic_domain ?? a.thematicDomain),
      asString(assignmentThematicAreaObj.name ?? assignmentThematicAreaObj.title),
      asString(a.thematic_area ?? a.thematicArea),
      thematicAreaId ? thematicAreaLookup.get(thematicAreaId) ?? null : null,
      asString(cycleThematicAreaObj.name ?? cycleThematicAreaObj.title),
      cycleThematicAreasArr.length > 0 ? cycleThematicAreasArr.join(", ") : null,
      mentorProfile.specialty,
    );

    return {
      id: asString(a.id) || `assignment-${mentorId}`,
      status: (asString(a.status) || "active").toLowerCase(),
      assignedAt: firstNonEmpty(
        asString(a.assigned_at ?? a.assignedAt),
        asString(a.created_at ?? a.createdAt),
      ),
      matchingReason: firstNonEmpty(
        asString(a.matching_reason ?? a.matchingReason),
        asString(a.notes),
      ),
      thematicDomain: resolvedThematicDomain,
      cycle,
      mentor: mentorProfile,
    };
  });

  // Sort active assignments first, then newest assignedAt
  assignments.sort((a, b) => {
    const aActive = a.status === "active" ? 0 : 1;
    const bActive = b.status === "active" ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    const aTime = a.assignedAt ? new Date(a.assignedAt).getTime() : 0;
    const bTime = b.assignedAt ? new Date(b.assignedAt).getTime() : 0;
    return bTime - aTime;
  });

  const primaryAssignment = assignments[0] ?? null;
  const assignmentIdSet = new Set(assignments.map((a) => a.id));
  const mentorIdSet = new Set(assignments.map((a) => a.mentor.id).filter(Boolean));

  // Real sessions from backend scoped to the mentee's mentor/assignment (or backend-scoped sessions)
  const sessions: MentorSessionSummary[] = rawSessions
    .filter((s) => {
      if (assignments.length === 0) return false;
      const sAssignId = asString(s.assignment_id ?? s.assignmentId);
      const sMentorId = firstNonEmpty(asString(s.mentor_id ?? s.mentorId), asString(asRecord(s.mentor).id));
      if (sAssignId && assignmentIdSet.has(sAssignId)) return true;
      if (sMentorId && mentorIdSet.has(sMentorId)) return true;
      // If backend scoped the /sessions response to this mentee without embedding mentor/assignment IDs, keep it
      return !sAssignId && !sMentorId;
    })
    .map((s) => {
      const mRec = asRecord(s.mentor);
      return {
        id: asString(s.id ?? s._id) || "",
        assignmentId: asString(s.assignment_id ?? s.assignmentId),
        mentorId: firstNonEmpty(asString(s.mentor_id ?? s.mentorId), asString(mRec.id)),
        mentorName: firstNonEmpty(
          asString(s.mentor_name ?? s.mentorName),
          buildFullName(mRec),
          primaryAssignment?.mentor.fullName,
        ),
        title:
          firstNonEmpty(
            asString(s.title),
            asString(s.session_goals ?? s.sessionGoals),
            asString(s.clinical_setting ?? s.clinicalSetting),
          ) || "Mentorship Session",
        mode: (asString(s.mode) || "in_person").toLowerCase(),
        scheduledAt:
          asString(s.scheduled_at ?? s.scheduledAt ?? s.created_at ?? s.createdAt) || "",
        durationMinutes: asNumber(s.duration_minutes ?? s.durationMinutes),
        clinicalSetting: asString(s.clinical_setting ?? s.clinicalSetting),
        sessionGoals: asString(s.session_goals ?? s.sessionGoals),
        preparationNotes: asString(s.preparation_notes ?? s.preparationNotes),
        status: (asString(s.status) || "scheduled").toLowerCase(),
        joinUrl: asString(s.join_url ?? s.joinUrl),
      };
    });

  // Real assessments from backend scoped to the mentee/mentor
  const assessments: MentorAssessmentSummary[] = rawAssessments
    .filter((item) => {
      if (assignments.length === 0) return false;
      const aAssignId = asString(item.assignment_id ?? item.assignmentId);
      const aMentorId = firstNonEmpty(
        asString(item.mentor_id ?? item.mentorId),
        asString(asRecord(item.mentor).id),
      );
      if (aAssignId && assignmentIdSet.has(aAssignId)) return true;
      if (aMentorId && mentorIdSet.has(aMentorId)) return true;
      return !aAssignId && !aMentorId;
    })
    .map((item) => {
      const mRec = asRecord(item.mentor);
      return {
        id: asString(item.id ?? item._id) || "",
        assignmentId: asString(item.assignment_id ?? item.assignmentId),
        mentorId: firstNonEmpty(asString(item.mentor_id ?? item.mentorId), asString(mRec.id)),
        mentorName: firstNonEmpty(
          asString(item.mentor_name ?? item.mentorName),
          buildFullName(mRec),
          primaryAssignment?.mentor.fullName,
        ),
        title:
          firstNonEmpty(asString(item.title), asString(item.type)) ||
          "Clinical Competency Assessment",
        type: asString(item.type) || "Clinical Assessment",
        status: (asString(item.status) || "PENDING").toUpperCase(),
        dueDate: asString(item.due_date ?? item.dueDate),
        scorePct: asNumber(item.score_pct ?? item.scorePct ?? item.total_score),
      };
    });

  return {
    mentee: {
      id: menteeId,
      name: menteeName,
      email: menteeEmail,
      facilityName: menteeFacilityName,
    },
    primaryAssignment,
    assignments,
    sessions,
    assessments,
    error: assignmentError,
  };
}

/**
 * Retrieves a live virtual session join URL/token from POST /api/v1/sessions/{id}/join-token.
 * Throws if the backend does not provide a join token or URL.
 */
export async function joinMentorSession(
  sessionId: string,
): Promise<{ joinUrl: string; token?: string }> {
  const res = await apiClient.post<unknown>(ENDPOINTS.SESSIONS.JOIN_TOKEN(sessionId), {});
  const data = unwrapObject(res);
  const joinUrl = firstNonEmpty(
    asString(data.joinUrl),
    asString(data.join_url),
    asString(data.url),
  );
  const token = asString(data.token) ?? undefined;

  if (!joinUrl) {
    throw new Error("No virtual meeting URL was returned by the backend for this session.");
  }

  return { joinUrl, token };
}
