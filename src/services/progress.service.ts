import { apiClient, ApiError } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import type {
  AggregateTrendPoint,
  CompetencyBreakdownItem,
  CreateKnowledgeSnapshotInput,
  KnowledgeSnapshot,
  MenteeCompetencyBreakdown,
  MenteeProgressTrends,
  MenteeTrendPoint,
  PaginatedSnapshots,
  ProgressFilterOption,
  ProgressLookupMaps,
  ProgressPageData,
  ProgressSummary,
  ProgressTrends,
} from "@/types/progress";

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

function unwrapData(res: unknown): unknown {
  const root = asRecord(res);
  if (root.data !== undefined) return root.data;
  return res;
}

function unwrapList(res: unknown): RawRecord[] {
  const unwrapped = unwrapData(res);
  if (Array.isArray(unwrapped)) return unwrapped.map(asRecord);
  const rec = asRecord(unwrapped);
  const root = asRecord(res);
  const candidates = [
    rec.items,
    rec.snapshots,
    rec.users,
    rec.facilities,
    rec.cycles,
    rec.thematic_areas,
    rec.thematicAreas,
    root.items,
    root.snapshots,
    root.users,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate.map(asRecord);
  }
  return [];
}

function normalizeSnapshot(
  raw: unknown,
  lookups?: ProgressLookupMaps,
): KnowledgeSnapshot {
  const rec = asRecord(raw);
  const thematicId = asNumber(rec.thematic_area_id ?? rec.thematicAreaId);
  const cycleId = asNumber(rec.cycle_id ?? rec.cycleId) ?? 0;
  const facilityId = asNumber(rec.facility_id ?? rec.facilityId) ?? 0;

  const embeddedArea = asRecord(rec.thematic_area ?? rec.thematicArea);
  const embeddedCycle = asRecord(rec.cycle);
  const embeddedFacility = asRecord(rec.facility);

  const thematicAreaName =
    asString(embeddedArea.name) ??
    asString(rec.thematic_area_name ?? rec.thematicAreaName) ??
    (thematicId !== null ? lookups?.thematicAreas[String(thematicId)] ?? null : null);

  const cycleName =
    asString(embeddedCycle.name) ??
    asString(rec.cycle_name ?? rec.cycleName) ??
    (cycleId > 0 ? lookups?.cycles[String(cycleId)] ?? null : null);

  const facilityName =
    asString(embeddedFacility.name) ??
    asString(rec.facility_name ?? rec.facilityName) ??
    (facilityId > 0 ? lookups?.facilities[String(facilityId)] ?? null : null);

  return {
    id: asNumber(rec.id) ?? 0,
    mentee_id: asNumber(rec.mentee_id ?? rec.menteeId) ?? 0,
    facility_id: facilityId,
    cycle_id: cycleId,
    thematic_area_id: thematicId,
    score: asNumber(rec.score) ?? 0,
    competency_level: asString(rec.competency_level ?? rec.competencyLevel),
    triggered_by: asNumber(rec.triggered_by ?? rec.triggeredBy),
    recorded_at: asString(rec.recorded_at ?? rec.recordedAt ?? rec.created_at) ?? "",
    thematicAreaName,
    cycleName,
    facilityName,
  };
}

/**
 * GET /api/v1/progress/mentees/{menteeId}/knowledge-snapshots
 * Retrieves all snapshots for a specific mentee in chronological order.
 * Falls back to GET /api/v1/progress/knowledge-snapshots?mentee_id=... if the
 * mentee-specific route fails with a server error.
 */
export async function getMenteeKnowledgeSnapshots(
  menteeId: string | number,
  lookups?: ProgressLookupMaps,
): Promise<KnowledgeSnapshot[]> {
  try {
    const res = await apiClient.get<unknown>(ENDPOINTS.PROGRESS.MENTEE_SNAPSHOTS(menteeId));
    const unwrapped = unwrapData(res);
    const list = Array.isArray(unwrapped)
      ? unwrapped
      : Array.isArray(asRecord(unwrapped).items)
      ? (asRecord(unwrapped).items as unknown[])
      : Array.isArray(asRecord(unwrapped).snapshots)
      ? (asRecord(unwrapped).snapshots as unknown[])
      : [];

    return list.map((item) => normalizeSnapshot(item, lookups));
  } catch (primaryErr) {
    try {
      const paginated = await getKnowledgeSnapshots(
        { mentee_id: Number(menteeId), limit: 100 },
        lookups,
      );
      return paginated.items;
    } catch {
      throw primaryErr;
    }
  }
}

/**
 * GET /api/v1/progress/mentees/{menteeId}/competencies
 * Returns the latest competency scores by thematic area for a specific mentee.
 */
export async function getMenteeCompetencies(
  menteeId: string | number,
  lookups?: ProgressLookupMaps,
): Promise<MenteeCompetencyBreakdown> {
  const res = await apiClient.get<unknown>(ENDPOINTS.PROGRESS.MENTEE_COMPETENCIES(menteeId));
  const data = asRecord(unwrapData(res));
  const rawList = Array.isArray(data.latest_competencies)
    ? data.latest_competencies
    : Array.isArray(data.competencies)
    ? data.competencies
    : [];

  const latest_competencies: CompetencyBreakdownItem[] = rawList.map((item) => {
    const rec = asRecord(item);
    const thematicId = asNumber(rec.thematic_area_id ?? rec.thematicAreaId);
    const embeddedArea = asRecord(rec.thematic_area ?? rec.thematicArea);
    const thematicAreaName =
      asString(embeddedArea.name) ??
      asString(rec.thematic_area_name ?? rec.thematicAreaName) ??
      (thematicId !== null ? lookups?.thematicAreas[String(thematicId)] ?? null : null);

    return {
      thematic_area_id: thematicId,
      thematicAreaName,
      score: asNumber(rec.score) ?? 0,
      competency_level: asString(rec.competency_level ?? rec.competencyLevel),
      recorded_at: asString(rec.recorded_at ?? rec.recordedAt) ?? "",
    };
  });

  return {
    mentee_id: asNumber(data.mentee_id) ?? Number(menteeId),
    latest_competencies,
  };
}

/**
 * GET /api/v1/progress/mentees/{menteeId}/trends
 * Returns historical progress trends for a specific mentee grouped by thematic area and date.
 */
export async function getMenteeProgressTrends(
  menteeId: string | number,
  params?: { start_date?: string; end_date?: string },
  lookups?: ProgressLookupMaps,
): Promise<MenteeProgressTrends> {
  const res = await apiClient.get<unknown>(ENDPOINTS.PROGRESS.MENTEE_TRENDS(menteeId), {
    params: {
      start_date: params?.start_date || undefined,
      end_date: params?.end_date || undefined,
    },
  });
  const data = asRecord(unwrapData(res));
  const rawTrends = Array.isArray(data.trends) ? data.trends : [];

  const trends: MenteeTrendPoint[] = rawTrends.map((item) => {
    const rec = asRecord(item);
    const thematicId = asNumber(rec.thematic_area_id ?? rec.thematicAreaId);
    const embeddedArea = asRecord(rec.thematic_area ?? rec.thematicArea);
    const thematicAreaName =
      asString(embeddedArea.name) ??
      asString(rec.thematic_area_name ?? rec.thematicAreaName) ??
      (thematicId !== null ? lookups?.thematicAreas[String(thematicId)] ?? null : null);

    return {
      thematic_area_id: thematicId,
      thematicAreaName,
      date: asString(rec.date) ?? "",
      score: asNumber(rec.score) ?? 0,
      competency_level: asString(rec.competency_level ?? rec.competencyLevel),
    };
  });

  return {
    mentee_id: asNumber(data.mentee_id) ?? Number(menteeId),
    trends,
    total_snapshots: asNumber(data.total_snapshots) ?? trends.length,
  };
}

/**
 * GET /api/v1/progress/trends
 * Returns historical aggregate progress trends grouped by date (Admin / Facility Admin scope).
 */
export async function getProgressTrends(params?: {
  facility_id?: number;
  cycle_id?: number;
  thematic_area_id?: number;
  start_date?: string;
  end_date?: string;
}): Promise<ProgressTrends> {
  const res = await apiClient.get<unknown>(ENDPOINTS.PROGRESS.TRENDS, {
    params: {
      facility_id: params?.facility_id,
      cycle_id: params?.cycle_id,
      thematic_area_id: params?.thematic_area_id,
      start_date: params?.start_date || undefined,
      end_date: params?.end_date || undefined,
    },
  });
  const data = asRecord(unwrapData(res));
  const rawTrends = Array.isArray(data.trends) ? data.trends : [];

  const trends: AggregateTrendPoint[] = rawTrends.map((item) => {
    const rec = asRecord(item);
    return {
      date: asString(rec.date) ?? "",
      average_score: asNumber(rec.average_score) ?? 0,
      snapshot_count: asNumber(rec.snapshot_count) ?? 0,
    };
  });

  const dateRangeRec = asRecord(data.date_range);

  return {
    trends,
    total_snapshots: asNumber(data.total_snapshots) ?? 0,
    date_range: {
      start: asString(dateRangeRec.start),
      end: asString(dateRangeRec.end),
    },
  };
}

/**
 * GET /api/v1/progress/knowledge-snapshots
 * Lists paginated knowledge-score snapshots (Admin / Facility Admin scope).
 */
export async function getKnowledgeSnapshots(
  params?: {
    page?: number;
    limit?: number;
    mentee_id?: number;
    facility_id?: number;
    cycle_id?: number;
    thematic_area_id?: number;
  },
  lookups?: ProgressLookupMaps,
): Promise<PaginatedSnapshots> {
  const res = await apiClient.get<unknown>(ENDPOINTS.PROGRESS.KNOWLEDGE_SNAPSHOTS, {
    params: {
      page: params?.page ?? 1,
      limit: params?.limit ?? 20,
      mentee_id: params?.mentee_id,
      facility_id: params?.facility_id,
      cycle_id: params?.cycle_id,
      thematic_area_id: params?.thematic_area_id,
    },
  });
  const data = asRecord(unwrapData(res));
  const rawItems = Array.isArray(data.items)
    ? data.items
    : Array.isArray(unwrapData(res))
    ? (unwrapData(res) as unknown[])
    : [];

  return {
    items: rawItems.map((item) => normalizeSnapshot(item, lookups)),
    total: asNumber(data.total) ?? rawItems.length,
    page: asNumber(data.page) ?? params?.page ?? 1,
    limit: asNumber(data.limit) ?? params?.limit ?? 20,
    totalPages: asNumber(data.totalPages) ?? 1,
  };
}

/**
 * POST /api/v1/progress/knowledge-snapshots
 * Records a new knowledge-score snapshot for a mentee.
 */
export async function createKnowledgeSnapshot(
  payload: CreateKnowledgeSnapshotInput,
  lookups?: ProgressLookupMaps,
): Promise<KnowledgeSnapshot> {
  const res = await apiClient.post<unknown>(ENDPOINTS.PROGRESS.KNOWLEDGE_SNAPSHOTS, payload);
  return normalizeSnapshot(unwrapData(res), lookups);
}

/**
 * GET /api/v1/progress/knowledge-snapshots/{id}
 * Retrieves a specific snapshot by ID.
 */
export async function getKnowledgeSnapshotById(
  id: string | number,
  lookups?: ProgressLookupMaps,
): Promise<KnowledgeSnapshot> {
  const res = await apiClient.get<unknown>(ENDPOINTS.PROGRESS.KNOWLEDGE_SNAPSHOT_DETAIL(id));
  return normalizeSnapshot(unwrapData(res), lookups);
}

/**
 * GET /api/v1/progress/summary
 * Returns aggregated progress metrics including average score and competency distribution.
 */
export async function getProgressSummary(params?: {
  facility_id?: number;
  cycle_id?: number;
  thematic_area_id?: number;
}): Promise<ProgressSummary> {
  const res = await apiClient.get<unknown>(ENDPOINTS.PROGRESS.SUMMARY, {
    params: {
      facility_id: params?.facility_id,
      cycle_id: params?.cycle_id,
      thematic_area_id: params?.thematic_area_id,
    },
  });
  const data = asRecord(unwrapData(res));
  const rawDist = asRecord(data.competency_distribution);
  const competency_distribution: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawDist)) {
    const num = asNumber(v);
    if (num !== null) competency_distribution[k] = num;
  }

  return {
    total_snapshots: asNumber(data.total_snapshots) ?? 0,
    average_score: asNumber(data.average_score) ?? 0,
    competency_distribution,
  };
}

async function resolveSessionContext(): Promise<{
  id: number | null;
  name: string | null;
  role: string;
  facilityId: number | null;
}> {
  try {
    if (typeof window === "undefined") {
      const { getServerSession } = await import("next-auth/next");
      const { authOptions } = await import("@/app/api/auth/[...nextauth]/route");
      const session = await getServerSession(authOptions);
      const user = asRecord(session?.user);
      return {
        id: asNumber(user.id ?? user.userId),
        name: asString(user.name),
        role: asString(user.role) ?? "mentee",
        facilityId: asNumber(user.facility_id ?? user.facilityId),
      };
    }

    const { getSession } = await import("next-auth/react");
    const session = await getSession();
    const user = asRecord(session?.user);
    return {
      id: asNumber(user.id ?? user.userId),
      name: asString(user.name),
      role: asString(user.role) ?? "mentee",
      facilityId: asNumber(user.facility_id ?? user.facilityId),
    };
  } catch {
    return { id: null, name: null, role: "mentee", facilityId: null };
  }
}

/**
 * Fetches live Progress data scoped appropriately to the signed-in user's role.
 * Strictly backend-backed with zero dummy or fallback mock records.
 */
export async function getProgressPageData(options?: {
  menteeId?: number | null;
  startDate?: string;
  endDate?: string;
  facilityId?: number;
  cycleId?: number;
  thematicAreaId?: number;
  page?: number;
}): Promise<ProgressPageData> {
  const sessionCtx = await resolveSessionContext();

  let meRecord: RawRecord = {};
  try {
    const meRes = await apiClient.get<unknown>("/api/v1/users/me");
    const unwrapped = asRecord(unwrapData(meRes));
    meRecord = Object.keys(asRecord(unwrapped.user)).length > 0 ? asRecord(unwrapped.user) : unwrapped;
  } catch {
    // Use session context if /users/me is unavailable
  }

  const userRole = asString(meRecord.role) ?? sessionCtx.role;
  const normalizedRole = userRole.toLowerCase().replace(/[-_\s]/g, "");
  const isAdminScope = normalizedRole.includes("admin");
  const isMentor = normalizedRole === "mentor";
  const selfUserId = asNumber(meRecord.id) ?? sessionCtx.id;
  const selfName = asString(meRecord.full_name ?? meRecord.name) ?? sessionCtx.name;
  const selfFacilityId = asNumber(meRecord.facility_id ?? meRecord.facilityId) ?? sessionCtx.facilityId;

  // Load lookup catalogs in parallel from live backend
  const [areasRes, cyclesRes, facilitiesRes, menteesRes] = await Promise.allSettled([
    apiClient.get<unknown>("/api/v1/thematic-areas?limit=100"),
    apiClient.get<unknown>("/api/v1/mentorship-cycles?limit=50"),
    apiClient.get<unknown>("/api/v1/facilities?limit=100"),
    isAdminScope || isMentor
      ? apiClient.get<unknown>("/api/v1/users?role=mentee&limit=100")
      : Promise.resolve(null),
  ]);

  const lookups: ProgressLookupMaps = {
    thematicAreas: {},
    cycles: {},
    facilities: {},
  };

  const thematicAreaOptions: ProgressFilterOption[] = [];
  if (areasRes.status === "fulfilled") {
    for (const a of unwrapList(areasRes.value)) {
      const id = asNumber(a.id);
      const name = asString(a.name ?? a.title);
      if (id !== null && name) {
        lookups.thematicAreas[String(id)] = name;
        thematicAreaOptions.push({ id, name });
      }
    }
  }

  const cycleOptions: ProgressFilterOption[] = [];
  if (cyclesRes.status === "fulfilled") {
    for (const c of unwrapList(cyclesRes.value)) {
      const id = asNumber(c.id);
      const name = asString(c.name);
      if (id !== null && name) {
        lookups.cycles[String(id)] = name;
        cycleOptions.push({ id, name });
      }
    }
  }

  const facilityOptions: ProgressFilterOption[] = [];
  if (facilitiesRes.status === "fulfilled") {
    for (const f of unwrapList(facilitiesRes.value)) {
      const id = asNumber(f.id);
      const name = asString(f.name);
      if (id !== null && name) {
        lookups.facilities[String(id)] = name;
        facilityOptions.push({ id, name });
      }
    }
  }

  const menteeOptions: ProgressFilterOption[] = [];
  if (menteesRes.status === "fulfilled" && menteesRes.value) {
    for (const m of unwrapList(menteesRes.value)) {
      const id = asNumber(m.id);
      const name = asString(m.full_name ?? m.name ?? m.email);
      if (id !== null && name) {
        menteeOptions.push({
          id,
          name,
          facility_id: asNumber(m.facility_id ?? m.facilityId),
        });
      }
    }
  }

  // Determine target menteeId for mentee-scoped calls
  const targetMenteeId = isAdminScope || isMentor ? options?.menteeId ?? null : selfUserId;
  const targetMenteeName =
    targetMenteeId === selfUserId
      ? selfName
      : menteeOptions.find((m) => m.id === targetMenteeId)?.name ?? null;

  const errors: string[] = [];
  let snapshots: KnowledgeSnapshot[] = [];
  let competencies: CompetencyBreakdownItem[] = [];
  let menteeTrends: MenteeProgressTrends | null = null;
  let summary: ProgressSummary | null = null;
  let aggregateTrends: ProgressTrends | null = null;
  let paginatedSnapshots: PaginatedSnapshots | null = null;

  const scopedFacilityId =
    options?.facilityId ??
    (normalizedRole.includes("facilityadmin") ? selfFacilityId ?? undefined : undefined);

  if (targetMenteeId) {
    const [snapRes, compRes, trendsRes] = await Promise.allSettled([
      getMenteeKnowledgeSnapshots(targetMenteeId, lookups),
      getMenteeCompetencies(targetMenteeId, lookups),
      getMenteeProgressTrends(
        targetMenteeId,
        { start_date: options?.startDate, end_date: options?.endDate },
        lookups,
      ),
    ]);

    if (compRes.status === "fulfilled") {
      competencies = compRes.value.latest_competencies;
    } else if (compRes.reason instanceof Error && !(compRes.reason instanceof ApiError && compRes.reason.status === 404)) {
      errors.push(compRes.reason.message);
    }

    if (trendsRes.status === "fulfilled") {
      menteeTrends = trendsRes.value;
    } else if (trendsRes.reason instanceof Error && !(trendsRes.reason instanceof ApiError && trendsRes.reason.status === 404)) {
      errors.push(trendsRes.reason.message);
    }

    if (snapRes.status === "fulfilled") {
      snapshots = snapRes.value;
    } else if (trendsRes.status === "fulfilled" && compRes.status === "fulfilled") {
      // Backend /mentees/{id}/knowledge-snapshots failed (e.g. TypeError: snapshots.map is not a function);
      // reconstruct chronological snapshot rows from live /mentees/{id}/trends without failing the page.
      snapshots = trendsRes.value.trends.map((t) => ({
        id: 0,
        mentee_id: Number(targetMenteeId),
        facility_id: selfFacilityId ?? 0,
        cycle_id: 0,
        thematic_area_id: t.thematic_area_id,
        score: t.score,
        competency_level: t.competency_level,
        triggered_by: null,
        recorded_at: t.date,
        thematicAreaName: t.thematicAreaName ?? null,
        cycleName: null,
        facilityName: null,
      }));
    } else if (snapRes.reason instanceof Error) {
      errors.push(snapRes.reason.message);
    }
  } else if (!isAdminScope && !isMentor) {
    errors.push("Unable to identify your mentee user ID from the active session.");
  }

  if (isAdminScope) {
    const [sumRes, aggTrendsRes, listRes] = await Promise.allSettled([
      getProgressSummary({
        facility_id: scopedFacilityId,
        cycle_id: options?.cycleId,
        thematic_area_id: options?.thematicAreaId,
      }),
      getProgressTrends({
        facility_id: scopedFacilityId,
        cycle_id: options?.cycleId,
        thematic_area_id: options?.thematicAreaId,
        start_date: options?.startDate,
        end_date: options?.endDate,
      }),
      getKnowledgeSnapshots(
        {
          page: options?.page ?? 1,
          limit: 20,
          mentee_id: options?.menteeId ?? undefined,
          facility_id: scopedFacilityId,
          cycle_id: options?.cycleId,
          thematic_area_id: options?.thematicAreaId,
        },
        lookups,
      ),
    ]);

    if (sumRes.status === "fulfilled") summary = sumRes.value;
    else if (sumRes.reason instanceof Error) errors.push(sumRes.reason.message);

    if (aggTrendsRes.status === "fulfilled") aggregateTrends = aggTrendsRes.value;
    else if (aggTrendsRes.reason instanceof Error) errors.push(aggTrendsRes.reason.message);

    if (listRes.status === "fulfilled") {
      paginatedSnapshots = listRes.value;
      if (!targetMenteeId) snapshots = listRes.value.items;
    } else if (listRes.reason instanceof Error) {
      errors.push(listRes.reason.message);
    }
  }

  return {
    role: userRole,
    isAdminScope,
    menteeId: targetMenteeId,
    menteeName: targetMenteeName,
    snapshots,
    competencies,
    menteeTrends,
    summary,
    aggregateTrends,
    paginatedSnapshots,
    lookups,
    menteeOptions,
    cycleOptions,
    facilityOptions,
    thematicAreaOptions,
    error: errors.length > 0 ? errors[0] : null,
  };
}
