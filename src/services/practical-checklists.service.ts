import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";

export type PracticalEvaluationItemStatus =
  | "performed_correctly"
  | "needs_improvement"
  | "not_observed"
  | "not_applicable";

export type PracticalEvaluationRating =
  | "EXCELLENT"
  | "VERY_GOOD"
  | "GOOD"
  | "SATISFACTORY"
  | "POOR";

export const PRACTICAL_RATING_POINTS: Record<PracticalEvaluationRating, number> = {
  EXCELLENT: 5,
  VERY_GOOD: 4,
  GOOD: 3,
  SATISFACTORY: 2,
  POOR: 1,
};

export interface PracticalChecklistItem {
  id?: number;
  item_text: string;
  is_required?: boolean;
  is_critical?: boolean;
  weight?: number;
  sort_order?: number;
}

export interface CreatePracticalChecklistPayload {
  thematic_area_id: number;
  module_id: number;
  procedure: string;
  title: string;
  description?: string;
  reference_file_id?: number | null;
  items: PracticalChecklistItem[];
}

export interface UpdatePracticalChecklistPayload {
  thematic_area_id?: number;
  module_id?: number;
  procedure?: string;
  title?: string;
  description?: string;
  reference_file_id?: number | null;
  items?: PracticalChecklistItem[];
}

export interface PracticalEvaluationResponseRecord {
  checklist_item_id: number;
  rating?: PracticalEvaluationRating;
  status?: PracticalEvaluationItemStatus;
  score?: number;
  points?: number;
  comment?: string;
  not_applicable_reason?: string;
}

export interface PracticalEvaluationSummary {
  id?: number;
  checklist_id?: number;
  checklist_version?: number;
  practical_score?: number | null;
  total_earned_points?: number | null;
  maximum_possible_points?: number | null;
  practical_percentage?: number | null;
  submitted_at?: string | null;
  status?: string;
  responses: PracticalEvaluationResponseRecord[];
}

export interface PracticalChecklist {
  id: number;
  thematic_area_id: number;
  module_id?: number | null;
  procedure: string;
  title: string;
  description?: string;
  version?: number;
  status?: string;
  reference_file_id?: number | null;
  items: PracticalChecklistItem[];
  evaluation?: PracticalEvaluationSummary | null;
  created_at?: string;
  updated_at?: string;
}

export interface SubmitPracticalEvaluationPayload {
  checklist_id: number;
  module_id?: number | null;
  responses: PracticalEvaluationResponseRecord[];
  practical_score?: number;
  practical_feedback?: string;
  submit?: boolean;
}

type ApiRecord = Record<string, unknown>;

function asRecord(value: unknown): ApiRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as ApiRecord)
    : {};
}

function unwrap(value: unknown): unknown {
  let current = value;
  for (let i = 0; i < 5; i++) {
    if (current && typeof current === "object" && !Array.isArray(current)) {
      const rec = current as Record<string, unknown>;
      if (rec.data !== undefined) {
        current = rec.data;
        continue;
      }
      if (rec.result !== undefined) {
        current = rec.result;
        continue;
      }
      if (rec.payload !== undefined) {
        current = rec.payload;
        continue;
      }
    }
    break;
  }
  return current;
}

function extractChecklistList(unwrapped: unknown): ApiRecord[] {
  if (Array.isArray(unwrapped)) return unwrapped.map(asRecord);
  const rec = asRecord(unwrapped);
  const candidates = [
    rec.checklists,
    rec.practical_checklists,
    rec.items,
    rec.rows,
    rec.results,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate.map(asRecord);
    }
  }
  if (rec.checklist && typeof rec.checklist === "object") {
    return [asRecord(rec.checklist)];
  }
  if (rec.id !== undefined) {
    return [rec];
  }
  return [];
}

function normalizeChecklistItem(rawItem: unknown): PracticalChecklistItem {
  const rec = asRecord(rawItem);
  const idNum = Number(rec.id ?? rec.checklist_item_id);
  const sortOrderNum = Number(rec.sort_order ?? rec.order ?? rec.position);
  return {
    id: Number.isFinite(idNum) && idNum > 0 ? idNum : undefined,
    item_text: String(rec.item_text ?? rec.item ?? rec.text ?? rec.title ?? ""),
    is_required:
      rec.is_required !== undefined ? Boolean(rec.is_required) : true,
    is_critical: Boolean(rec.is_critical),
    weight:
      rec.weight !== undefined && Number.isFinite(Number(rec.weight))
        ? Number(rec.weight)
        : undefined,
    sort_order: Number.isFinite(sortOrderNum) ? sortOrderNum : undefined,
  };
}

function normalizeEvaluationStatus(
  value: unknown
): PracticalEvaluationItemStatus {
  const s = String(value ?? "").toLowerCase();
  if (
    s === "performed_correctly" ||
    s === "needs_improvement" ||
    s === "not_observed" ||
    s === "not_applicable"
  ) {
    return s;
  }
  return "not_observed";
}

function normalizeEvaluationRating(
  value: unknown
): PracticalEvaluationRating | undefined {
  const s = String(value ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (
    s === "EXCELLENT" ||
    s === "VERY_GOOD" ||
    s === "GOOD" ||
    s === "SATISFACTORY" ||
    s === "POOR"
  ) {
    return s;
  }
  return undefined;
}

function normalizeEvaluationSummary(raw: unknown): PracticalEvaluationSummary | null {
  const rec = asRecord(raw);
  const rawResponses = Array.isArray(rec.responses)
    ? rec.responses
    : Array.isArray(rec.items)
    ? rec.items
    : null;
  if (!rawResponses) return null;

  const responses: PracticalEvaluationResponseRecord[] = rawResponses
    .map((entry): PracticalEvaluationResponseRecord | null => {
      const r = asRecord(entry);
      const itemId = Number(r.checklist_item_id ?? r.item_id ?? r.id);
      if (!Number.isFinite(itemId) || itemId < 1) return null;
      const ratingVal = normalizeEvaluationRating(r.rating);
      const pointsVal = Number(r.points ?? r.earned_points);
      const scoreVal = Number(r.score);
      const record: PracticalEvaluationResponseRecord = {
        checklist_item_id: itemId,
        status: normalizeEvaluationStatus(r.status),
      };
      if (ratingVal) record.rating = ratingVal;
      if (Number.isFinite(pointsVal)) record.points = pointsVal;
      if (Number.isFinite(scoreVal)) record.score = scoreVal;
      if (typeof r.comment === "string" && r.comment) record.comment = r.comment;
      if (typeof r.not_applicable_reason === "string" && r.not_applicable_reason) {
        record.not_applicable_reason = r.not_applicable_reason;
      }
      return record;
    })
    .filter((item): item is PracticalEvaluationResponseRecord => item !== null);

  const practicalScoreNum = Number(rec.practical_score);
  const totalEarnedNum = Number(rec.total_earned_points);
  const maxPossibleNum = Number(rec.maximum_possible_points);
  const pctNum = Number(rec.practical_percentage);
  return {
    id: Number.isFinite(Number(rec.id)) ? Number(rec.id) : undefined,
    checklist_id: Number.isFinite(Number(rec.checklist_id))
      ? Number(rec.checklist_id)
      : undefined,
    checklist_version: Number.isFinite(Number(rec.checklist_version))
      ? Number(rec.checklist_version)
      : undefined,
    practical_score: Number.isFinite(practicalScoreNum) ? practicalScoreNum : null,
    total_earned_points: Number.isFinite(totalEarnedNum) ? totalEarnedNum : null,
    maximum_possible_points: Number.isFinite(maxPossibleNum) ? maxPossibleNum : null,
    practical_percentage: Number.isFinite(pctNum) ? pctNum : null,
    submitted_at: typeof rec.submitted_at === "string" ? rec.submitted_at : null,
    status: typeof rec.status === "string" ? rec.status : undefined,
    responses,
  };
}

function normalizeChecklist(
  raw: unknown,
  fallback?: Partial<PracticalChecklist>
): PracticalChecklist {
  const outer = asRecord(raw);
  const rec =
    outer.checklist && typeof outer.checklist === "object"
      ? asRecord(outer.checklist)
      : outer;

  const rawItems = Array.isArray(rec.items)
    ? rec.items
    : Array.isArray(outer.items)
    ? outer.items
    : [];

  const items = rawItems
    .map(normalizeChecklistItem)
    .filter((i) => i.item_text.trim().length > 0);

  const evalCandidate =
    rec.evaluation ??
    outer.evaluation ??
    rec.latest_evaluation ??
    outer.latest_evaluation ??
    (Array.isArray(rec.responses) || Array.isArray(outer.responses)
      ? {
          responses: rec.responses ?? outer.responses,
          practical_score: rec.practical_score ?? outer.practical_score,
          submitted_at: rec.submitted_at ?? outer.submitted_at,
          status: rec.evaluation_status ?? outer.evaluation_status,
        }
      : null);

  const idNum = Number(rec.id ?? fallback?.id ?? 0);
  const areaNum = Number(
    rec.thematic_area_id ?? rec.thematicAreaId ?? fallback?.thematic_area_id ?? 0
  );
  const versionNum = Number(rec.version ?? fallback?.version ?? 1);
  const refFileId =
    rec.reference_file_id !== undefined && rec.reference_file_id !== null
      ? Number(rec.reference_file_id)
      : fallback?.reference_file_id ?? null;

  const modNumRaw = rec.module_id ?? rec.moduleId ?? asRecord(rec.module).id ?? fallback?.module_id;
  const modNum =
    modNumRaw !== undefined && modNumRaw !== null && Number.isFinite(Number(modNumRaw)) && Number(modNumRaw) > 0
      ? Number(modNumRaw)
      : null;

  return {
    id: idNum,
    thematic_area_id: areaNum,
    module_id: modNum,
    procedure: String(rec.procedure ?? fallback?.procedure ?? ""),
    title: String(rec.title ?? fallback?.title ?? "Practical OSCE Checklist"),
    description: rec.description
      ? String(rec.description)
      : fallback?.description,
    version: Number.isFinite(versionNum) ? versionNum : 1,
    status: String(rec.status ?? fallback?.status ?? "published"),
    reference_file_id: refFileId,
    items: items.length > 0 ? items : fallback?.items ?? [],
    evaluation: evalCandidate ? normalizeEvaluationSummary(evalCandidate) : null,
    created_at: typeof rec.created_at === "string" ? rec.created_at : undefined,
    updated_at: typeof rec.updated_at === "string" ? rec.updated_at : undefined,
  };
}

/**
 * POST /api/v1/practical-checklists/{id}/publish
 * Publishes a draft practical checklist so mentors and assessments can use it.
 */
export async function publishPracticalChecklist(
  id: string | number
): Promise<PracticalChecklist> {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId < 1) {
    throw new Error("A valid practical checklist ID is required to publish.");
  }
  const response = await apiClient.post<unknown>(
    ENDPOINTS.PRACTICAL_CHECKLISTS.PUBLISH(numericId)
  );
  return normalizeChecklist(unwrap(response), { id: numericId, status: "published" });
}

/**
 * POST /api/v1/practical-checklists/{id}/archive
 * Archives a practical checklist so it no longer appears in active Mentor Assessments.
 */
export async function archivePracticalChecklist(
  id: string | number
): Promise<void> {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId < 1) {
    throw new Error("A valid practical checklist ID is required to archive.");
  }
  await apiClient.post<unknown>(ENDPOINTS.PRACTICAL_CHECKLISTS.ARCHIVE(numericId));
}

/**
 * Uploads an optional reference document to POST /api/v1/uploads and returns its file_id.
 */
export async function uploadChecklistReferenceFile(file: File): Promise<number> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("context", "resource");

  const uploadRes = await apiClient.post<any>(ENDPOINTS.UPLOADS.BASE, formData, {
    timeout: 300_000,
  });
  const uploaded = uploadRes?.data ?? uploadRes;
  const uploadedId = Number(uploaded?.id ?? uploaded?.file?.id ?? uploaded?.upload?.id);
  if (!Number.isInteger(uploadedId) || uploadedId < 1) {
    throw new Error("Reference file upload succeeded without returning a valid file ID.");
  }
  return uploadedId;
}

/**
 * POST /api/v1/practical-checklists
 * Creates a versioned practical assessment checklist template tied to a thematic area & module,
 * and publishes it by default so it is immediately available in Mentor Assessments.
 */
export async function createPracticalChecklist(
  payload: CreatePracticalChecklistPayload,
  options?: { autoPublish?: boolean }
): Promise<PracticalChecklist> {
  if (!payload.thematic_area_id || payload.thematic_area_id < 1) {
    throw new Error("A valid clinical thematic area is required for the practical checklist.");
  }
  if (!payload.module_id || payload.module_id < 1) {
    throw new Error("A valid learning module is required for the practical checklist.");
  }
  if (!payload.procedure || !payload.procedure.trim()) {
    throw new Error("Clinical procedure name is required.");
  }
  if (!payload.title || !payload.title.trim()) {
    throw new Error("Checklist title is required.");
  }
  const cleanItems = (payload.items || [])
    .map((item) => ({
      ...item,
      item_text: item.item_text.trim(),
    }))
    .filter((item) => item.item_text.length > 0);

  if (cleanItems.length === 0) {
    throw new Error("At least one checklist step / item is required.");
  }

  const hasAnyRequired = cleanItems.some((item) => Boolean(item.is_required));
  const normalizedItems = cleanItems.map((item) => ({
    item_text: item.item_text,
    is_required: hasAnyRequired ? Boolean(item.is_required) : true,
    is_critical: Boolean(item.is_critical),
  }));

  const requestBody = {
    thematic_area_id: Number(payload.thematic_area_id),
    module_id: Number(payload.module_id),
    procedure: payload.procedure.trim(),
    title: payload.title.trim(),
    ...(payload.description && payload.description.trim()
      ? { description: payload.description.trim() }
      : {}),
    ...(payload.reference_file_id ? { reference_file_id: Number(payload.reference_file_id) } : {}),
    items: normalizedItems,
  };

  const response = await apiClient.post<unknown>(ENDPOINTS.PRACTICAL_CHECKLISTS.BASE, requestBody);
  const created = normalizeChecklist(unwrap(response), {
    thematic_area_id: Number(payload.thematic_area_id),
    module_id: Number(payload.module_id),
    procedure: payload.procedure.trim(),
    title: payload.title.trim(),
    description: payload.description,
    reference_file_id: payload.reference_file_id ?? null,
    status: "draft",
    items: normalizedItems,
  });

  if (!created.id || created.id < 1) {
    throw new Error("Practical checklist was created, but the backend did not return a valid checklist ID.");
  }

  if (options?.autoPublish !== false) {
    const published = await publishPracticalChecklist(created.id);
    return {
      ...created,
      ...published,
      module_id: published.module_id ?? Number(payload.module_id),
      items: published.items.length > 0 ? published.items : created.items,
      status: published.status || "published",
    };
  }

  return created;
}

/**
 * PATCH /api/v1/practical-checklists/{id}
 * Updates a draft practical checklist template.
 */
export async function updatePracticalChecklist(
  id: string | number,
  payload: UpdatePracticalChecklistPayload
): Promise<PracticalChecklist> {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId < 1) {
    throw new Error("A valid practical checklist ID is required.");
  }
  const response = await apiClient.patch<unknown>(
    ENDPOINTS.PRACTICAL_CHECKLISTS.DETAIL(numericId),
    payload
  );
  return normalizeChecklist(unwrap(response), { id: numericId });
}

/**
 * DELETE /api/v1/practical-checklists/{id}
 * Permanently deletes a draft practical checklist and its items (System Admin only).
 */
export async function deletePracticalChecklist(id: string | number): Promise<void> {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId < 1) {
    throw new Error("A valid practical checklist ID is required.");
  }
  await apiClient.delete(ENDPOINTS.PRACTICAL_CHECKLISTS.DETAIL(numericId));
}

/**
 * GET /api/v1/practical-checklists
 * Lists practical checklists filtered optionally by thematic area, module, procedure, or status.
 */
export async function getPracticalChecklists(params?: {
  thematic_area_id?: number;
  module_id?: number;
  procedure?: string;
  status?: string;
  limit?: number;
}): Promise<PracticalChecklist[]> {
  const query = new URLSearchParams();
  if (params?.thematic_area_id) query.set("thematic_area_id", String(params.thematic_area_id));
  if (params?.module_id) query.set("module_id", String(params.module_id));
  if (params?.procedure) query.set("procedure", params.procedure);
  if (params?.status) query.set("status", params.status);
  query.set("limit", String(params?.limit ?? 100));

  const endpoint = `${ENDPOINTS.PRACTICAL_CHECKLISTS.BASE}${query.toString() ? `?${query.toString()}` : ""}`;
  const response = await apiClient.get<unknown>(endpoint);
  const list = extractChecklistList(unwrap(response));
  return list.map((item) => normalizeChecklist(item)).filter((c) => c.id > 0);
}

/**
 * GET /api/v1/practical-checklists/{id}
 * Retrieves a checklist with its ordered items.
 */
export async function getPracticalChecklistById(
  id: string | number
): Promise<PracticalChecklist> {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId < 1) {
    throw new Error("A valid checklist ID is required.");
  }
  const response = await apiClient.get<unknown>(
    ENDPOINTS.PRACTICAL_CHECKLISTS.DETAIL(numericId)
  );
  return normalizeChecklist(unwrap(response), { id: numericId });
}

/**
 * Loads applicable published practical checklists (with items) for an assessment.
 */
export async function getAssessmentPracticalChecklists(
  assessmentId: string | number,
  options?: { thematicAreaId?: string | number; procedure?: string }
): Promise<PracticalChecklist[]> {
  const numericId = Number(assessmentId);
  if (!Number.isInteger(numericId) || numericId < 1) {
    throw new Error("Assessment ID must be a positive integer.");
  }

  const endpoint = options?.procedure
    ? `${ENDPOINTS.ASSESSMENTS.PRACTICAL_CHECKLIST(numericId)}?procedure=${encodeURIComponent(options.procedure)}`
    : ENDPOINTS.ASSESSMENTS.PRACTICAL_CHECKLIST(numericId);

  const areaNum = Number(options?.thematicAreaId);
  const hasArea = Number.isInteger(areaNum) && areaNum > 0;

  const [assessmentChkOutcome, areaPublishedOutcome] = await Promise.allSettled([
    apiClient.get<unknown>(endpoint),
    hasArea
      ? getPracticalChecklists({
          thematic_area_id: areaNum,
          status: "published",
          limit: 100,
        })
      : Promise.resolve([] as PracticalChecklist[]),
  ]);

  let assessmentChecklists: PracticalChecklist[] = [];
  if (assessmentChkOutcome.status === "fulfilled") {
    const unwrapped = unwrap(assessmentChkOutcome.value);
    assessmentChecklists = extractChecklistList(unwrapped)
      .map((item) => normalizeChecklist(item))
      .filter((c) => c.id > 0);
  } else if (!hasArea) {
    throw assessmentChkOutcome.reason;
  }

  let areaChecklists: PracticalChecklist[] =
    areaPublishedOutcome.status === "fulfilled" ? areaPublishedOutcome.value : [];

  // Fallback without status filter if published query returned empty
  if (hasArea && areaChecklists.length === 0 && assessmentChecklists.length === 0) {
    areaChecklists = await getPracticalChecklists({
      thematic_area_id: areaNum,
      limit: 100,
    }).catch(() => []);
  }

  // Merge both lists by ID so newly created Super Admin checklists under the thematic area
  // are never hidden by an older seeded list on /assessments/{id}/practical-checklist,
  // while preserving any saved evaluation responses from /assessments/{id}/practical-checklist.
  const mergedMap = new Map<number, PracticalChecklist>();
  for (const chk of areaChecklists) {
    mergedMap.set(chk.id, chk);
  }
  for (const chk of assessmentChecklists) {
    const existing = mergedMap.get(chk.id);
    if (existing) {
      mergedMap.set(chk.id, {
        ...existing,
        ...chk,
        module_id: chk.module_id ?? existing.module_id ?? null,
        items: chk.items.length > 0 ? chk.items : existing.items,
        evaluation: chk.evaluation ?? existing.evaluation ?? null,
      });
    } else {
      mergedMap.set(chk.id, chk);
    }
  }

  const checklists = Array.from(mergedMap.values()).sort((a, b) => b.id - a.id);

  const enriched = await Promise.all(
    checklists.map(async (chk) => {
      if (chk.items.length > 0 && chk.module_id) return chk;
      try {
        const detailed = await getPracticalChecklistById(chk.id);
        return {
          ...chk,
          ...detailed,
          module_id: detailed.module_id ?? chk.module_id ?? null,
          items: chk.items.length > 0 ? chk.items : detailed.items,
          evaluation: chk.evaluation ?? detailed.evaluation ?? null,
        };
      } catch {
        return chk;
      }
    })
  );

  return enriched;
}

/**
 * Selects the practical checklist(s) relevant to a given assessment, prioritizing:
 * 1. Explicit `[Checklist #<id>]` tag
 * 2. Exact title match in instructions/feedback
 * 3. Checklists that already have saved evaluation responses
 * 4. Matching procedure/topic
 */
export function selectPracticalChecklistsForAssessment(
  list: PracticalChecklist[],
  meta: { feedback?: string | null; instructions?: string | null; type?: string | null }
): { scoped: PracticalChecklist[]; preferred: PracticalChecklist | null } {
  if (list.length === 0) {
    return { scoped: [], preferred: null };
  }

  const combinedText = `${meta.instructions ?? ""} | ${meta.feedback ?? ""}`;
  const combinedLower = combinedText.toLowerCase();

  // 1. Deterministic checklist ID tag match
  const idMatch = combinedText.match(/\[Checklist\s*#(\d+)\]/i);
  if (idMatch) {
    const targetId = Number(idMatch[1]);
    const byId = list.find((c) => c.id === targetId);
    if (byId) {
      return { scoped: [byId], preferred: byId };
    }
  }

  // Extract parsed title and topic if structured summary was used
  let parsedTitle = "";
  let parsedTopic = "";
  for (const part of combinedText.split("|")) {
    const trimmed = part.trim();
    const lower = trimmed.toLowerCase();
    if (lower.startsWith("practical assessment:")) {
      parsedTitle = trimmed.slice("practical assessment:".length).trim().toLowerCase();
    } else if (lower.startsWith("practical osce:")) {
      parsedTitle = trimmed.slice("practical osce:".length).trim().toLowerCase();
    } else if (lower.startsWith("topic:")) {
      parsedTopic = trimmed.slice("topic:".length).trim().toLowerCase();
    }
  }

  // 2. Title match BEFORE procedure match (exact match first, then substring)
  const byTitle =
    (parsedTitle
      ? list.find((c) => c.title.trim().toLowerCase() === parsedTitle)
      : undefined) ??
    list.find(
      (c) =>
        c.title &&
        c.title.trim().length > 0 &&
        (parsedTitle
          ? parsedTitle.includes(c.title.trim().toLowerCase()) ||
            c.title.trim().toLowerCase().includes(parsedTitle)
          : combinedLower.includes(c.title.trim().toLowerCase()))
    );
  if (byTitle) {
    return { scoped: [byTitle], preferred: byTitle };
  }

  // 3. Any checklist that already carries saved evaluation responses for this assessment
  const withEval = list.filter(
    (c) => Boolean(c.evaluation?.submitted_at) || (c.evaluation?.responses.length ?? 0) > 0
  );
  if (withEval.length === 1) {
    return { scoped: [withEval[0]], preferred: withEval[0] };
  }

  // 4. Procedure / topic fallback
  const byProc = list.filter(
    (c) =>
      c.procedure &&
      c.procedure.trim().length > 0 &&
      (parsedTopic
        ? c.procedure.trim().toLowerCase() === parsedTopic ||
          parsedTopic.includes(c.procedure.trim().toLowerCase())
        : combinedLower.includes(c.procedure.trim().toLowerCase()))
  );
  if (byProc.length > 0) {
    const preferred =
      byProc.find((c) => (c.evaluation?.responses.length ?? 0) > 0) ?? byProc[0];
    return { scoped: byProc, preferred };
  }

  const preferred =
    list.find((c) => !c.evaluation?.submitted_at) ?? withEval[0] ?? list[0];
  return { scoped: list, preferred };
}

/**
 * POST /api/v1/assessments/{id}/practical-evaluation
 * Submits (or saves draft) mentor evaluation responses against a published practical checklist.
 */
export async function submitAssessmentPracticalEvaluation(
  assessmentId: string | number,
  payload: SubmitPracticalEvaluationPayload
): Promise<unknown> {
  const numericId = Number(assessmentId);
  if (!Number.isInteger(numericId) || numericId < 1) {
    throw new Error("Assessment ID must be a positive integer.");
  }
  if (!Number.isInteger(Number(payload.checklist_id)) || Number(payload.checklist_id) < 1) {
    throw new Error("A valid practical checklist ID is required.");
  }

  const requestBody = {
    checklist_id: Number(payload.checklist_id),
    ...(payload.module_id && Number(payload.module_id) > 0
      ? { module_id: Number(payload.module_id) }
      : {}),
    responses: payload.responses.map((res) => ({
      checklist_item_id: Number(res.checklist_item_id),
      ...(res.rating
        ? { rating: res.rating }
        : {
            ...(res.status ? { status: res.status } : {}),
            ...(res.score !== undefined ? { score: Number(res.score) } : {}),
          }),
      ...(res.comment && res.comment.trim() ? { comment: res.comment.trim() } : {}),
      ...(res.not_applicable_reason && res.not_applicable_reason.trim()
        ? { not_applicable_reason: res.not_applicable_reason.trim() }
        : {}),
    })),
    ...(payload.practical_score !== undefined
      ? { practical_score: Number(payload.practical_score) }
      : {}),
    ...(payload.practical_feedback && payload.practical_feedback.trim()
      ? { practical_feedback: payload.practical_feedback.trim() }
      : {}),
    ...(payload.submit !== undefined ? { submit: Boolean(payload.submit) } : {}),
  };

  return apiClient.post<unknown>(
    ENDPOINTS.ASSESSMENTS.PRACTICAL_EVALUATION(numericId),
    requestBody
  );
}
