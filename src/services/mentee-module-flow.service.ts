import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import {
  getAvailableExams,
  getMyExamResults,
  type AvailableExamStage,
  type AvailableExamSummary,
  type ExamStage,
} from "@/services/exams.service";
import { normalizeModuleContent, parsePositiveInt } from "@/services/learning.service";
import type { ModuleContent } from "@/types/learning";

export type MenteeModuleStage = 1 | 2 | 3 | 4;

export interface StageExamOption {
  id: number;
  label: string;
  text: string;
}

export interface StageExamQuestion {
  id: number;
  prompt: string;
  order: number;
  marks: number;
  options: StageExamOption[];
}

export interface StageExamBank {
  id: number;
  stage: ExamStage;
  title: string;
  cycleId: number;
  thematicAreaId: number;
  version: number;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes?: number | null;
  activeAttempt?: boolean;
  canSubmit: boolean;
  questions: StageExamQuestion[];
}

export interface MenteeModuleFlowContext {
  moduleId: number;
  cycleId: number | null;
  thematicAreaId: number | null;
  menteeId: number | null;
  assessmentId: number | null;
  stage: MenteeModuleStage;
  pretestExam: StageExamBank | null;
  postTestExam: StageExamBank | null;
  pretestScore: number | null;
  postTestScore: number | null;
  pretestCompletedAt: string | null;
  postTestCompletedAt: string | null;
  trainingConfirmed: boolean;
  postTestUnlocked: boolean;
  isTheoryLocked: boolean;
  readyForPractical: boolean;
  practicalScore: number | null;
  completedContentIds: string[];
  assignedResourceIds: string[];
  progressResources: ModuleContent[];
  completionPercentage: number;
  examsNotice: string | null;
}

export interface MenteeCourseModuleProgress {
  moduleId: number;
  status: string;
  completionPercentage: number;
  completed: boolean;
  nextResourceId?: number | null;
  nextResourceTitle?: string | null;
}

export interface MenteeCourseFlowContext {
  thematicAreaId: number;
  cycleId: number | null;
  menteeId: number | null;
  stage: MenteeModuleStage;
  pretestExam: StageExamBank | null;
  postTestExam: StageExamBank | null;
  pretestScore: number | null;
  postTestScore: number | null;
  pretestCompletedAt: string | null;
  postTestCompletedAt: string | null;
  totalModules: number;
  completedModuleIds: number[];
  allModulesCompleted: boolean;
  postTestUnlocked: boolean;
  isTheoryLocked: boolean;
  readyForPractical: boolean;
  practicalScore: number | null;
  moduleProgressMap: Record<string, MenteeCourseModuleProgress>;
  examsNotice: string | null;
}

const COURSE_FLOW_CACHE_PREFIX = "cbcm_mentee_course_flow_v1_";
const MODULE_FLOW_CACHE_PREFIX = "cbcm_mentee_module_flow_v1_";
const FLOW_CACHE_OWNER_KEY = "cbcm_mentee_flow_owner_v1";

function ensureSessionFlowOwner(menteeId?: number | null): void {
  if (typeof window === "undefined" || !menteeId) return;
  try {
    const nextOwner = String(menteeId);
    const prevOwner = window.sessionStorage.getItem(FLOW_CACHE_OWNER_KEY);
    if (prevOwner && prevOwner !== nextOwner) {
      clearAllMenteeFlowCache();
    }
    window.sessionStorage.setItem(FLOW_CACHE_OWNER_KEY, nextOwner);
  } catch {
    // Ignore sessionStorage errors
  }
}

export function clearAllMenteeFlowCache(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (
        k &&
        (k.startsWith(COURSE_FLOW_CACHE_PREFIX) ||
          k.startsWith(MODULE_FLOW_CACHE_PREFIX) ||
          k === FLOW_CACHE_OWNER_KEY)
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

export function invalidateMenteeFlowCache(opts?: {
  thematicAreaId?: string | number | null;
  moduleId?: string | number | null;
}): void {
  if (typeof window === "undefined") return;
  try {
    if (!opts || (!opts.thematicAreaId && !opts.moduleId)) {
      clearAllMenteeFlowCache();
      return;
    }
    if (opts.thematicAreaId) {
      window.sessionStorage.removeItem(
        `${COURSE_FLOW_CACHE_PREFIX}${String(opts.thematicAreaId)}`
      );
    }
    if (opts.moduleId) {
      window.sessionStorage.removeItem(
        `${MODULE_FLOW_CACHE_PREFIX}${String(opts.moduleId)}`
      );
    }
  } catch {
    // Ignore storage errors
  }
}

export function saveCachedMenteeCourseFlow(
  ctx: MenteeCourseFlowContext | null | undefined
): void {
  if (typeof window === "undefined" || !ctx || !ctx.thematicAreaId) return;
  try {
    ensureSessionFlowOwner(ctx.menteeId);
    window.sessionStorage.setItem(
      `${COURSE_FLOW_CACHE_PREFIX}${String(ctx.thematicAreaId)}`,
      JSON.stringify(ctx)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedMenteeCourseFlow(
  thematicAreaId?: string | number | null
): MenteeCourseFlowContext | null {
  if (typeof window === "undefined" || !thematicAreaId) return null;
  try {
    const raw = window.sessionStorage.getItem(
      `${COURSE_FLOW_CACHE_PREFIX}${String(thematicAreaId)}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MenteeCourseFlowContext;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCachedMenteeModuleFlow(
  ctx: MenteeModuleFlowContext | null | undefined
): void {
  if (typeof window === "undefined" || !ctx || !ctx.moduleId) return;
  try {
    ensureSessionFlowOwner(ctx.menteeId);
    window.sessionStorage.setItem(
      `${MODULE_FLOW_CACHE_PREFIX}${String(ctx.moduleId)}`,
      JSON.stringify(ctx)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedMenteeModuleFlow(
  moduleId?: string | number | null
): MenteeModuleFlowContext | null {
  if (typeof window === "undefined" || !moduleId) return null;
  try {
    const raw = window.sessionStorage.getItem(
      `${MODULE_FLOW_CACHE_PREFIX}${String(moduleId)}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MenteeModuleFlowContext;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RawRecord)
    : {};
}

function asArray(value: unknown): RawRecord[] {
  return Array.isArray(value) ? value.map((item) => asRecord(item)) : [];
}

function asString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1) return true;
  if (value === "false" || value === 0) return false;
  return null;
}

function unwrapData(payload: unknown): unknown {
  const rec = asRecord(payload);
  if (rec.data !== undefined) {
    const inner = asRecord(rec.data);
    if (inner.data !== undefined && Object.keys(inner).length <= 3) {
      return inner.data;
    }
    return rec.data;
  }
  return payload;
}

function extractList(payload: unknown): RawRecord[] {
  const unwrapped = unwrapData(payload);
  if (Array.isArray(unwrapped)) return asArray(unwrapped);
  const rec = asRecord(unwrapped);
  if (Array.isArray(rec.items)) return asArray(rec.items);
  if (Array.isArray(rec.results)) return asArray(rec.results);
  if (Array.isArray(rec.assignments)) return asArray(rec.assignments);
  if (Array.isArray(rec.resources)) return asArray(rec.resources);
  return [];
}

async function resolveSubmittedExamScores(params: {
  candidateExamIds: Array<number | null | undefined>;
}): Promise<{
  pretestScore: number | null;
  postTestScore: number | null;
  pretestCompletedAt: string | null;
  postTestCompletedAt: string | null;
}> {
  const idsToCheck = Array.from(
    new Set(
      params.candidateExamIds.filter(
        (id): id is number => typeof id === "number" && id > 0
      )
    )
  );

  let pretestScore: number | null = null;
  let postTestScore: number | null = null;
  let pretestCompletedAt: string | null = null;
  let postTestCompletedAt: string | null = null;

  if (idsToCheck.length > 0) {
    const outcomes = await Promise.allSettled(
      idsToCheck.map((id) => getMyExamResults(id))
    );
    for (const outcome of outcomes) {
      if (outcome.status !== "fulfilled") continue;
      for (const r of outcome.value) {
        if (r.stage === "PRE_TEST") {
          pretestScore = pretestScore ?? Math.round(r.percentage);
          pretestCompletedAt = pretestCompletedAt ?? (r.submittedAt || "submitted");
        } else if (r.stage === "POST_TEST") {
          postTestScore = postTestScore ?? Math.round(r.percentage);
          postTestCompletedAt = postTestCompletedAt ?? (r.submittedAt || "submitted");
        }
      }
    }
  }

  return { pretestScore, postTestScore, pretestCompletedAt, postTestCompletedAt };
}

async function resolveMenteeContextScope(
  moduleId: number,
  initialThematicAreaId: number | null
): Promise<{
  menteeId: number | null;
  cycleId: number | null;
  candidateCycleIds: number[];
  thematicAreaId: number | null;
}> {
  try {
    const [meRes, myModulesRes] = await Promise.all([
      apiClient.get<unknown>("/api/v1/users/me"),
      apiClient
        .get<unknown>(ENDPOINTS.LEARNING.MY_MODULES)
        .catch(() => null),
    ]);
    const meUnwrapped = asRecord(unwrapData(meRes));
    const meRec = asRecord(meUnwrapped.user ?? meUnwrapped.profile ?? meUnwrapped);
    const menteeId = parsePositiveInt(
      meRec.id ?? meRec.userId ?? meRec.user_id ?? meRec.menteeId ?? meRec.mentee_id
    );

    // Check module grant / progress record for exact granted cycleId & thematicAreaId
    let moduleGrantedCycleId: number | null = null;
    let moduleAreaId: number | null = initialThematicAreaId;
    if (myModulesRes) {
      const myModulesList = extractList(myModulesRes);
      const matchedMod = myModulesList.find((row) => {
        const modObj = asRecord(row.module);
        const rModId = parsePositiveInt(row.moduleId ?? row.module_id ?? modObj.id ?? row.id);
        if (moduleId > 0) return rModId === moduleId;
        const rAreaId = parsePositiveInt(
          row.thematicAreaId ??
            row.thematic_area_id ??
            modObj.thematicAreaId ??
            modObj.thematic_area_id
        );
        return Boolean(initialThematicAreaId && rAreaId === initialThematicAreaId);
      });
      if (matchedMod) {
        const modObj = asRecord(matchedMod.module);
        moduleGrantedCycleId = parsePositiveInt(
          matchedMod.cycleId ?? matchedMod.cycle_id ?? modObj.cycleId ?? modObj.cycle_id
        );
        moduleAreaId =
          moduleAreaId ??
          parsePositiveInt(
            matchedMod.thematicAreaId ??
              matchedMod.thematic_area_id ??
              modObj.thematicAreaId ??
              modObj.thematic_area_id
          );
      }
    }

    if (moduleId > 0 && (!moduleGrantedCycleId || !moduleAreaId)) {
      const modProgRes = await apiClient
        .get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(moduleId))
        .catch(() => null);
      if (modProgRes) {
        const pData = asRecord(unwrapData(modProgRes));
        const pMod = asRecord(pData.module);
        moduleGrantedCycleId =
          moduleGrantedCycleId ??
          parsePositiveInt(
            pData.cycleId ?? pData.cycle_id ?? pMod.cycleId ?? pMod.cycle_id
          );
        moduleAreaId =
          moduleAreaId ??
          parsePositiveInt(
            pData.thematicAreaId ??
              pData.thematic_area_id ??
              pMod.thematicAreaId ??
              pMod.thematic_area_id
          );
      }
    }

    if (!menteeId) {
      const candidates = moduleGrantedCycleId ? [moduleGrantedCycleId] : [];
      return {
        menteeId: null,
        cycleId: moduleGrantedCycleId,
        candidateCycleIds: candidates,
        thematicAreaId: moduleAreaId,
      };
    }

    const assignRes = await apiClient
      .get<unknown>(ENDPOINTS.ASSIGNMENTS.MENTEE_ASSIGNMENTS(menteeId))
      .catch(() => null);
    const assignments = assignRes ? extractList(assignRes) : [];

    const exactAreaCycles: number[] = [];
    const activeFallbackCycles: number[] = [];
    const otherCycles: number[] = [];
    let resolvedAreaId: number | null = moduleAreaId;

    for (const assignment of assignments) {
      const status = String(assignment.status ?? "").toLowerCase();
      const isActive =
        status === "assigned" ||
        status === "active" ||
        status === "in_progress" ||
        status === "approved" ||
        status === "";
      const cycle = asRecord(
        assignment.cycle ?? assignment.mentorshipCycle ?? assignment.mentorship_cycle
      );
      const areaObj = asRecord(assignment.thematicArea ?? assignment.thematic_area);
      const cId = parsePositiveInt(
        assignment.cycleId ?? assignment.cycle_id ?? assignment.mentorship_cycle_id ?? cycle.id
      );

      // Extract scalar or array thematic area IDs
      const scalarAreaId = parsePositiveInt(
        assignment.thematicAreaId ?? assignment.thematic_area_id ?? areaObj.id
      );
      const arrayAreaIds = asArray(
        assignment.thematicAreas ?? assignment.thematic_areas
      )
        .map((a) => parsePositiveInt(a.id ?? a.thematicAreaId ?? a.thematic_area_id))
        .filter((n): n is number => n !== null);
      const areaIdsOnAssignment = [
        ...(scalarAreaId ? [scalarAreaId] : []),
        ...arrayAreaIds,
      ];

      resolvedAreaId = resolvedAreaId ?? areaIdsOnAssignment[0] ?? null;

      if (!cId) continue;

      const matchesTargetArea =
        Boolean(resolvedAreaId) && areaIdsOnAssignment.includes(resolvedAreaId as number);

      if (matchesTargetArea && isActive) {
        exactAreaCycles.push(cId);
      } else if (isActive) {
        activeFallbackCycles.push(cId);
      } else {
        otherCycles.push(cId);
      }
    }

    const orderedCandidates = Array.from(
      new Set([
        ...(moduleGrantedCycleId ? [moduleGrantedCycleId] : []),
        ...exactAreaCycles,
        ...activeFallbackCycles,
        ...otherCycles,
      ])
    );

    return {
      menteeId,
      cycleId: orderedCandidates[0] ?? null,
      candidateCycleIds: orderedCandidates,
      thematicAreaId: resolvedAreaId,
    };
  } catch {
    return {
      menteeId: null,
      cycleId: null,
      candidateCycleIds: [],
      thematicAreaId: initialThematicAreaId,
    };
  }
}

function isAvailableStageSubmitted(stageEntry: AvailableExamStage): boolean {
  const status = (stageEntry.status ?? "").trim().toUpperCase();
  return Boolean(
    stageEntry.submitted ||
      stageEntry.submittedAt ||
      (stageEntry.percentage !== null && stageEntry.percentage !== undefined) ||
      status === "SUBMITTED" ||
      status === "COMPLETED"
  );
}

function buildBankFromAvailableExam(
  exam: AvailableExamSummary,
  stage: ExamStage
): StageExamBank | null {
  const stageEntry = exam.stages.find((s) => s.stage === stage);
  if (!stageEntry || isAvailableStageSubmitted(stageEntry)) return null;
  return {
    id: exam.id,
    stage,
    title: exam.title,
    cycleId: exam.cycleId,
    thematicAreaId: exam.thematicAreaId,
    version: stageEntry.version,
    totalQuestions: stageEntry.totalQuestions,
    totalMarks: stageEntry.totalMarks,
    durationMinutes: stageEntry.durationMinutes,
    activeAttempt: stageEntry.activeAttempt,
    canSubmit: false,
    questions: [],
  };
}

/**
 * Resolves PRE_TEST and POST_TEST availability from GET /api/v1/exams/available
 * and extracts any submission metadata already attached to those stages.
 */
function resolveCourseStageExams(params: {
  thematicAreaId: number | null;
  candidateCycleIds: number[];
  availableExams: AvailableExamSummary[];
  availableExamsError?: unknown;
}): {
  pretestExam: StageExamBank | null;
  postTestExam: StageExamBank | null;
  matchedCycleId: number | null;
  examsNotice: string | null;
  discoveredExamIds: number[];
  availablePretestScore: number | null;
  availablePretestCompletedAt: string | null;
  availablePostTestScore: number | null;
  availablePostTestCompletedAt: string | null;
} {
  const { thematicAreaId, candidateCycleIds, availableExams, availableExamsError } = params;
  const areaMatches = availableExams.filter(
    (ex) =>
      !thematicAreaId ||
      ex.thematicAreaId === thematicAreaId ||
      (ex.thematicAreaId === 0 && candidateCycleIds.includes(ex.cycleId))
  );

  // Prioritize exams matching the mentee's active candidate cycles in order
  const orderedMatches: AvailableExamSummary[] = [];
  const seenIds = new Set<number>();
  for (const cId of candidateCycleIds) {
    for (const ex of areaMatches) {
      if (ex.cycleId === cId && !seenIds.has(ex.id)) {
        seenIds.add(ex.id);
        orderedMatches.push(ex);
      }
    }
  }
  for (const ex of areaMatches) {
    if (!seenIds.has(ex.id)) {
      seenIds.add(ex.id);
      orderedMatches.push(ex);
    }
  }

  let pretestExam: StageExamBank | null = null;
  let postTestExam: StageExamBank | null = null;
  let matchedCycleId: number | null = null;
  let availablePretestScore: number | null = null;
  let availablePretestCompletedAt: string | null = null;
  let availablePostTestScore: number | null = null;
  let availablePostTestCompletedAt: string | null = null;

  for (const ex of orderedMatches) {
    const preStage = ex.stages.find((s) => s.stage === "PRE_TEST");
    if (preStage && isAvailableStageSubmitted(preStage)) {
      availablePretestScore =
        availablePretestScore ??
        (typeof preStage.percentage === "number" ? Math.round(preStage.percentage) : null);
      availablePretestCompletedAt =
        availablePretestCompletedAt ?? (preStage.submittedAt || "submitted");
      matchedCycleId = matchedCycleId ?? ex.cycleId;
    } else if (!pretestExam) {
      const bank = buildBankFromAvailableExam(ex, "PRE_TEST");
      if (bank) {
        pretestExam = bank;
        matchedCycleId = matchedCycleId ?? ex.cycleId;
      }
    }

    const postStage = ex.stages.find((s) => s.stage === "POST_TEST");
    if (postStage && isAvailableStageSubmitted(postStage)) {
      availablePostTestScore =
        availablePostTestScore ??
        (typeof postStage.percentage === "number" ? Math.round(postStage.percentage) : null);
      availablePostTestCompletedAt =
        availablePostTestCompletedAt ?? (postStage.submittedAt || "submitted");
      matchedCycleId = matchedCycleId ?? ex.cycleId;
    } else if (!postTestExam) {
      const bank = buildBankFromAvailableExam(ex, "POST_TEST");
      if (bank) {
        postTestExam = bank;
        matchedCycleId = matchedCycleId ?? ex.cycleId;
      }
    }
  }

  let examsNotice: string | null = null;
  if (!pretestExam && !postTestExam && !availablePretestCompletedAt) {
    if (availableExamsError instanceof Error && availableExamsError.message) {
      examsNotice = availableExamsError.message;
    } else if (availableExams.length > 0 && thematicAreaId) {
      const summary = availableExams
        .map(
          (ex) =>
            `"${ex.title}" (Cycle #${ex.cycleId}, Area #${ex.thematicAreaId})`
        )
        .join(", ");
      examsNotice = `The server returned ${summary}, which does not match this course (Thematic Area #${thematicAreaId}).`;
    } else if (!thematicAreaId || candidateCycleIds.length === 0) {
      examsNotice =
        "Assign this mentee to a mentorship cycle and thematic area to retrieve available examinations.";
    } else {
      examsNotice = `No startable Pre-Exam was returned by /api/v1/exams/available for this mentee (Cycle #${candidateCycleIds.join(", ")}, Area #${thematicAreaId}). Check in Manage Exams that the latest published Pre-Test version has a Duration saved, is in Cycle #${candidateCycleIds.join("/")} & Area #${thematicAreaId}, and only one version is published.`;
    }
  }

  return {
    pretestExam,
    postTestExam,
    matchedCycleId,
    examsNotice,
    discoveredExamIds: Array.from(
      new Set(orderedMatches.map((ex) => ex.id).filter((id) => id > 0))
    ),
    availablePretestScore,
    availablePretestCompletedAt,
    availablePostTestScore,
    availablePostTestCompletedAt,
  };
}

interface ExtractedAssessmentDetails {
  assessmentId: number | null;
  examIds: number[];
  pretestScore: number | null;
  postTestScore: number | null;
  practicalScore: number | null;
  assessmentLifecycle: string | null;
  pretestCompletedAt: string | null;
  postTestCompletedAt: string | null;
}

function getRecordAreaId(rec: RawRecord): number | null {
  const areaObj = asRecord(rec.thematicArea ?? rec.thematic_area);
  return parsePositiveInt(rec.thematicAreaId ?? rec.thematic_area_id ?? areaObj.id);
}

function getRecordCycleId(rec: RawRecord): number | null {
  const cycleObj = asRecord(rec.cycle ?? rec.mentorshipCycle ?? rec.mentorship_cycle);
  return parsePositiveInt(
    rec.cycleId ?? rec.cycle_id ?? rec.mentorship_cycle_id ?? cycleObj.id
  );
}

function isSubmittedCompStatus(status: string | null): boolean {
  if (!status) return false;
  const s = status.trim().toLowerCase();
  return s === "submitted" || s === "passed" || s === "completed" || s === "done" || s === "graded";
}

/**
 * Matches the mentee's assessment record for the active cycle/area (handling both
 * flat and nested IDs and cycle fallbacks) and optionally hydrates pre/post completion
 * from GET /api/v1/assessments/{id}/certificate-eligibility.
 */
async function extractAssessmentAndEligibilityDetails(params: {
  assessmentsOutcome: PromiseSettledResult<unknown>;
  cycleId: number | null;
  candidateCycleIds: number[];
  thematicAreaId: number | null;
}): Promise<ExtractedAssessmentDetails> {
  const { assessmentsOutcome, cycleId, candidateCycleIds, thematicAreaId } = params;
  const empty: ExtractedAssessmentDetails = {
    assessmentId: null,
    examIds: [],
    pretestScore: null,
    postTestScore: null,
    practicalScore: null,
    assessmentLifecycle: null,
    pretestCompletedAt: null,
    postTestCompletedAt: null,
  };

  if (assessmentsOutcome.status !== "fulfilled") {
    return empty;
  }

  const list = extractList(assessmentsOutcome.value);
  if (list.length === 0) return empty;

  const matched =
    (cycleId && thematicAreaId
      ? list.find((a) => getRecordCycleId(a) === cycleId && getRecordAreaId(a) === thematicAreaId)
      : undefined) ??
    (candidateCycleIds.length > 0 && thematicAreaId
      ? list.find((a) => {
          const c = getRecordCycleId(a);
          return c !== null && candidateCycleIds.includes(c) && getRecordAreaId(a) === thematicAreaId;
        })
      : undefined) ??
    (thematicAreaId ? list.find((a) => getRecordAreaId(a) === thematicAreaId) : undefined) ??
    (cycleId ? list.find((a) => getRecordCycleId(a) === cycleId) : undefined) ??
    (!thematicAreaId ? list[0] : undefined);

  if (!matched) return empty;

  const assessmentId = parsePositiveInt(matched.id);
  const examObj = asRecord(matched.exam);
  const examIdCandidates = [
    matched.examId,
    matched.exam_id,
    matched.preTestExamId,
    matched.pre_test_exam_id,
    matched.postTestExamId,
    matched.post_test_exam_id,
    examObj.id,
  ]
    .map((v) => parsePositiveInt(v))
    .filter((n): n is number => n !== null && n > 0);

  let pretestScore = asNumber(
    matched.preTestScore ?? matched.pre_test_score ?? matched.pretestScore ?? matched.pretest_score
  );
  let postTestScore = asNumber(
    matched.postTestScore ??
      matched.post_test_score ??
      matched.posttestScore ??
      matched.posttest_score ??
      matched.theoryScore ??
      matched.theory_score
  );
  let practicalScore = asNumber(matched.practicalScore ?? matched.practical_score);
  let assessmentLifecycle = asString(matched.status ?? matched.lifecycle_state);
  let pretestCompletedAt =
    asString(matched.preTestCompletedAt ?? matched.pre_test_completed_at) ??
    (asBoolean(matched.preTestSubmitted ?? matched.pre_test_submitted) ? "submitted" : null);
  let postTestCompletedAt =
    asString(matched.postTestCompletedAt ?? matched.post_test_completed_at) ??
    (asBoolean(matched.postTestSubmitted ?? matched.post_test_submitted) ? "submitted" : null);

  if (assessmentId) {
    try {
      const eligRes = await apiClient.get<unknown>(
        ENDPOINTS.ASSESSMENTS.CERTIFICATE_ELIGIBILITY(assessmentId)
      );
      const eligData = asRecord(unwrapData(eligRes));
      const comps = asRecord(eligData.components);
      const preComp = asRecord(comps.pre_test);
      const postComp = asRecord(comps.post_test);
      const pracComp = asRecord(comps.practical);
      const preResObj = asRecord(preComp.exam_result);
      const postResObj = asRecord(postComp.exam_result);

      for (const extraId of [
        preResObj.exam_id,
        preResObj.examId,
        preComp.exam_id,
        preComp.examId,
        postResObj.exam_id,
        postResObj.examId,
        postComp.exam_id,
        postComp.examId,
      ]) {
        const parsed = parsePositiveInt(extraId);
        if (parsed) examIdCandidates.push(parsed);
      }

      pretestScore =
        asNumber(preComp.score ?? preResObj.percentage ?? preResObj.score) ?? pretestScore;
      postTestScore =
        asNumber(postComp.score ?? postResObj.percentage ?? postResObj.score) ?? postTestScore;
      const resolvedPracPct = asNumber(
        pracComp.practical_percentage ??
          pracComp.practicalPercentage ??
          matched.practical_percentage ??
          matched.practicalPercentage
      );
      const legacyPracScore = asNumber(pracComp.score) ?? practicalScore;
      practicalScore =
        resolvedPracPct ??
        (legacyPracScore !== null && legacyPracScore <= 5
          ? legacyPracScore * 20
          : legacyPracScore);
      assessmentLifecycle = asString(eligData.lifecycle_state) ?? assessmentLifecycle;

      if (
        !pretestCompletedAt &&
        (isSubmittedCompStatus(asString(preComp.status)) ||
          asBoolean(preComp.submitted ?? preComp.completed) ||
          asString(preComp.submitted_at ?? preComp.completed_at ?? preResObj.submitted_at))
      ) {
        pretestCompletedAt =
          asString(preComp.submitted_at ?? preComp.completed_at ?? preResObj.submitted_at) ??
          "submitted";
      }
      if (
        !postTestCompletedAt &&
        (isSubmittedCompStatus(asString(postComp.status)) ||
          asBoolean(postComp.submitted ?? postComp.completed) ||
          asString(postComp.submitted_at ?? postComp.completed_at ?? postResObj.submitted_at))
      ) {
        postTestCompletedAt =
          asString(postComp.submitted_at ?? postComp.completed_at ?? postResObj.submitted_at) ??
          "submitted";
      }
    } catch {
      // Certificate eligibility is optional
    }
  }

  return {
    assessmentId,
    examIds: Array.from(new Set(examIdCandidates)),
    pretestScore,
    postTestScore,
    practicalScore,
    assessmentLifecycle,
    pretestCompletedAt,
    postTestCompletedAt,
  };
}

/**
 * Reads any Pre-Exam / Post-Exam submission hints returned inside
 * /learning/my/modules or /learning/my/modules/{id}/progress records.
 */
function extractLearningRecordExamSignals(records: RawRecord[]): {
  examIds: number[];
  pretestScore: number | null;
  pretestCompletedAt: string | null;
  postTestScore: number | null;
  postTestCompletedAt: string | null;
} {
  const examIds: number[] = [];
  let pretestScore: number | null = null;
  let pretestCompletedAt: string | null = null;
  let postTestScore: number | null = null;
  let postTestCompletedAt: string | null = null;

  for (const rec of records) {
    for (const key of [
      rec.examId,
      rec.exam_id,
      rec.preTestExamId,
      rec.pre_test_exam_id,
      rec.postTestExamId,
      rec.post_test_exam_id,
    ]) {
      const id = parsePositiveInt(key);
      if (id) examIds.push(id);
    }

    pretestScore =
      pretestScore ??
      asNumber(rec.preTestScore ?? rec.pre_test_score ?? rec.pretestScore ?? rec.pretest_score);
    postTestScore =
      postTestScore ??
      asNumber(rec.postTestScore ?? rec.post_test_score ?? rec.posttestScore ?? rec.posttest_score);

    const preAt =
      asString(
        rec.preTestCompletedAt ??
          rec.pre_test_completed_at ??
          rec.preTestSubmittedAt ??
          rec.pre_test_submitted_at
      ) ??
      (asBoolean(
        rec.preTestSubmitted ??
          rec.pre_test_submitted ??
          rec.preTestCompleted ??
          rec.pre_test_completed
      )
        ? "submitted"
        : isSubmittedCompStatus(asString(rec.preTestStatus ?? rec.pre_test_status))
          ? "submitted"
          : null);
    if (!pretestCompletedAt && preAt) {
      pretestCompletedAt = preAt;
    }

    const postAt =
      asString(
        rec.postTestCompletedAt ??
          rec.post_test_completed_at ??
          rec.postTestSubmittedAt ??
          rec.post_test_submitted_at
      ) ??
      (asBoolean(
        rec.postTestSubmitted ??
          rec.post_test_submitted ??
          rec.postTestCompleted ??
          rec.post_test_completed
      )
        ? "submitted"
        : isSubmittedCompStatus(asString(rec.postTestStatus ?? rec.post_test_status))
          ? "submitted"
          : null);
    if (!postTestCompletedAt && postAt) {
      postTestCompletedAt = postAt;
    }
  }

  return {
    examIds: Array.from(new Set(examIds)),
    pretestScore,
    pretestCompletedAt,
    postTestScore,
    postTestCompletedAt,
  };
}

function classifyContentStage(
  item: ModuleContent
):
  | "PRETEST"
  | "POST_TEST"
  | "ANSWER_KEY"
  | "PARTICIPANT_MANUAL"
  | "PRACTICAL_ASSESSMENT"
  | "FACILITATOR_GUIDE"
  | "TRAINING" {
  const cat = String(item.category ?? "").toUpperCase();
  const stage = String(item.examinationStage ?? "").toUpperCase();
  const title = String(item.title ?? "").toLowerCase();

  if (cat === "FACILITATOR_GUIDE" || title.includes("facilitator guide")) {
    return "FACILITATOR_GUIDE";
  }
  if (cat === "PARTICIPANT_MANUAL" || title.includes("participant manual")) {
    return "PARTICIPANT_MANUAL";
  }
  if (cat === "ANSWER_KEY" || title.includes("answer key")) {
    return "ANSWER_KEY";
  }
  if (
    cat === "PRACTICAL_ASSESSMENT" ||
    title.includes("practical assessment") ||
    title.includes("osce")
  ) {
    return "PRACTICAL_ASSESSMENT";
  }
  if (
    stage === "PRE_TEST" ||
    cat === "PRETEST" ||
    title.includes("pre-test") ||
    title.includes("pretest") ||
    title.includes("pre-exam")
  ) {
    return "PRETEST";
  }
  if (
    stage === "POST_TEST" ||
    cat === "POST_TEST" ||
    title.includes("post-test") ||
    title.includes("posttest") ||
    title.includes("post-exam")
  ) {
    return "POST_TEST";
  }
  return "TRAINING";
}

export async function getMenteeModuleFlowContext(
  moduleIdInput: string | number,
  options?: {
    thematicAreaId?: string | number | null;
    contentItems?: ModuleContent[];
    knownExamIds?: number[];
  }
): Promise<MenteeModuleFlowContext> {
  const moduleId = parsePositiveInt(moduleIdInput) ?? 0;
  const initialThematicAreaId = parsePositiveInt(options?.thematicAreaId);

  const {
    menteeId,
    cycleId: initialCycleId,
    candidateCycleIds,
    thematicAreaId,
  } = await resolveMenteeContextScope(moduleId, initialThematicAreaId);
  let cycleId = initialCycleId;
  const cycleParams = cycleId ? { cycleId } : undefined;

  const [
    progressOutcome,
    resourcesProgressOutcome,
    myResourcesOutcome,
    assessmentsOutcome,
    availableExamsOutcome,
  ] = await Promise.allSettled([
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(moduleId), {
      params: cycleParams,
    }),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_RESOURCES_PROGRESS(moduleId), {
      params: cycleParams,
    }),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_RESOURCES),
    apiClient.get<unknown>(ENDPOINTS.ASSESSMENTS.BASE),
    getAvailableExams(),
  ]);

  // Fallback to MY_MODULE_RESOURCES_PROGRESS or MY_MODULE_DETAIL if MY_MODULE_PROGRESS lacked resources
  let progressData = asRecord(
    progressOutcome.status === "fulfilled" ? unwrapData(progressOutcome.value) : {}
  );
  const resProgData = asRecord(
    resourcesProgressOutcome.status === "fulfilled"
      ? unwrapData(resourcesProgressOutcome.value)
      : {}
  );
  if (Object.keys(progressData).length === 0 && Object.keys(resProgData).length > 0) {
    progressData = resProgData;
  } else if (
    asArray(progressData.resources).length === 0 &&
    asArray(resProgData.resources).length > 0
  ) {
    progressData = { ...progressData, resources: resProgData.resources };
  }

  if (Object.keys(progressData).length === 0 || asArray(progressData.resources).length === 0) {
    try {
      const fallbackProgress = await apiClient.get<unknown>(
        ENDPOINTS.LEARNING.MY_MODULE_DETAIL(moduleId),
        { params: cycleParams }
      );
      const detailObj = asRecord(unwrapData(fallbackProgress));
      if (Object.keys(progressData).length === 0) {
        progressData = detailObj;
      } else if (asArray(detailObj.resources).length > 0) {
        progressData = { ...progressData, resources: detailObj.resources };
      }
    } catch {
      // No prior progress recorded
    }
  }

  // If MY_MODULE_PROGRESS returned a cycleId not yet checked, try PRE_TEST/POST_TEST with it too
  const progressCycleId = parsePositiveInt(
    progressData.cycleId ?? progressData.cycle_id
  );
  if (progressCycleId && !candidateCycleIds.includes(progressCycleId)) {
    cycleId = cycleId ?? progressCycleId;
  }

  const completedIdsSet = new Set<string>();
  const progressResources = asArray(progressData.resources);
  const normalizedProgressResources: ModuleContent[] = [];
  for (const res of progressResources) {
    const resId = parsePositiveInt(res.id ?? res.resourceId ?? res.resource_id);
    if (resId && asBoolean(res.completed) === true) {
      completedIdsSet.add(String(resId));
    }
    if (resId) {
      normalizedProgressResources.push(normalizeModuleContent(res, moduleId));
    }
  }

  const assignedResourceIdsSet = new Set<string>();
  if (myResourcesOutcome.status === "fulfilled") {
    const assignedList = extractList(myResourcesOutcome.value);
    for (const item of assignedList) {
      const rId = parsePositiveInt(
        item.resourceId ?? item.resource_id ?? asRecord(item.resource).id ?? item.id
      );
      if (rId) {
        assignedResourceIdsSet.add(String(rId));
        if (
          asBoolean(item.completed ?? item.isCompleted ?? item.is_completed) === true ||
          String(item.status ?? "").toLowerCase() === "completed"
        ) {
          completedIdsSet.add(String(rId));
        }
      }
    }
  }

  const availableExamsList =
    availableExamsOutcome.status === "fulfilled" ? availableExamsOutcome.value : [];
  const examResolution = resolveCourseStageExams({
    thematicAreaId,
    candidateCycleIds,
    availableExams: availableExamsList,
    availableExamsError:
      availableExamsOutcome.status === "rejected"
        ? availableExamsOutcome.reason
        : undefined,
  });
  const pretestExam = examResolution.pretestExam;
  const postTestExam = examResolution.postTestExam;
  let examsNotice = examResolution.examsNotice;
  if (examResolution.matchedCycleId) {
    cycleId = examResolution.matchedCycleId;
  }

  // Resolve assessments, certificate eligibility & progress-level exam signals
  const assessmentDetails = await extractAssessmentAndEligibilityDetails({
    assessmentsOutcome,
    cycleId,
    candidateCycleIds,
    thematicAreaId,
  });
  const learningSignals = extractLearningRecordExamSignals([progressData, resProgData]);

  let {
    pretestScore,
    postTestScore,
    pretestCompletedAt,
    postTestCompletedAt,
  } = await resolveSubmittedExamScores({
    candidateExamIds: [
      pretestExam?.id,
      postTestExam?.id,
      ...examResolution.discoveredExamIds,
      ...assessmentDetails.examIds,
      ...learningSignals.examIds,
      ...(options?.knownExamIds ?? []),
    ],
  });

  const assessmentId = assessmentDetails.assessmentId;
  pretestScore =
    pretestScore ??
    examResolution.availablePretestScore ??
    assessmentDetails.pretestScore ??
    learningSignals.pretestScore;
  postTestScore =
    postTestScore ??
    examResolution.availablePostTestScore ??
    assessmentDetails.postTestScore ??
    learningSignals.postTestScore;
  const practicalScore = assessmentDetails.practicalScore;
  const assessmentLifecycle = assessmentDetails.assessmentLifecycle;
  pretestCompletedAt =
    pretestCompletedAt ??
    examResolution.availablePretestCompletedAt ??
    assessmentDetails.pretestCompletedAt ??
    learningSignals.pretestCompletedAt;
  postTestCompletedAt =
    postTestCompletedAt ??
    examResolution.availablePostTestCompletedAt ??
    assessmentDetails.postTestCompletedAt ??
    learningSignals.postTestCompletedAt;

  const progressStatus = String(progressData.status ?? "").toLowerCase();
  const completionPercentage =
    asNumber(progressData.completionPercentage ?? progressData.completion_percentage) ?? 0;
  const backendTrainingConfirmed =
    progressStatus === "completed" ||
    asString(progressData.completedAt ?? progressData.completed_at) !== null;

  const contentItems = options?.contentItems ?? [];
  const postTestContentItems = contentItems.filter(
    (item) => classifyContentStage(item) === "POST_TEST"
  );
  const hasExplicitPostTestResource = postTestContentItems.length > 0;
  const postTestResourceAssigned = postTestContentItems.some((item) =>
    assignedResourceIdsSet.has(String(item.id))
  );

  const hasPretestDone = pretestScore !== null || pretestCompletedAt !== null;
  const hasPostTestDone = postTestScore !== null || postTestCompletedAt !== null;
  if (hasPretestDone && examsNotice) {
    examsNotice = null;
  }
  const trainingConfirmed = backendTrainingConfirmed || hasPostTestDone;

  // Stage 3 unlock detection using live Exams endpoint or assigned POST_TEST resource
  const postTestUnlocked = hasPostTestDone
    ? true
    : hasPretestDone &&
      trainingConfirmed &&
      (hasExplicitPostTestResource ? postTestResourceAssigned : postTestExam !== null);

  const isTheoryLocked = hasPostTestDone;
  const readyForPractical =
    hasPostTestDone ||
    practicalScore !== null ||
    assessmentLifecycle === "finalized" ||
    assessmentLifecycle === "reviewed";

  let stage: MenteeModuleStage = 1;
  if (hasPostTestDone) {
    stage = 4;
  } else if (postTestUnlocked) {
    stage = 3;
  } else if (hasPretestDone) {
    stage = 2;
  }

  const moduleFlowResult: MenteeModuleFlowContext = {
    moduleId,
    cycleId,
    thematicAreaId,
    menteeId,
    assessmentId,
    stage,
    pretestExam,
    postTestExam,
    pretestScore,
    postTestScore,
    pretestCompletedAt,
    postTestCompletedAt,
    trainingConfirmed,
    postTestUnlocked,
    isTheoryLocked,
    readyForPractical,
    practicalScore,
    completedContentIds: Array.from(completedIdsSet),
    assignedResourceIds: Array.from(assignedResourceIdsSet),
    progressResources: normalizedProgressResources,
    completionPercentage,
    examsNotice,
  };
  saveCachedMenteeModuleFlow(moduleFlowResult);
  return moduleFlowResult;
}

export async function markModuleMaterialComplete(
  moduleId: string | number,
  contentId: string | number,
  cycleIdInput?: number | null
): Promise<{ success: boolean }> {
  const numericModuleId = parsePositiveInt(moduleId);
  const numericContentId = parsePositiveInt(contentId);

  let resolvedCycleId = parsePositiveInt(cycleIdInput);
  if (!resolvedCycleId) {
    const scope = await resolveMenteeContextScope(numericModuleId ?? 0, null);
    resolvedCycleId = scope.cycleId;
  }
  if (!resolvedCycleId) {
    const myRes = await apiClient
      .get<unknown>(ENDPOINTS.LEARNING.MY_RESOURCES)
      .catch(() => null);
    if (myRes) {
      const items = extractList(myRes);
      const matched = items.find((item) => {
        const resObj = asRecord(item.resource);
        const rId = parsePositiveInt(item.resourceId ?? item.resource_id ?? resObj.id ?? item.id);
        return numericContentId ? rId === numericContentId : false;
      }) ?? items[0];
      if (matched) {
        resolvedCycleId = parsePositiveInt(
          matched.cycleId ??
            matched.cycle_id ??
            asRecord(matched.assignment).cycleId ??
            asRecord(matched.assignment).cycle_id
        );
      }
    }
  }
  if (!resolvedCycleId) {
    throw new Error("Unable to determine your active mentorship cycle to mark this material done.");
  }

  const targetResourceId = numericContentId ?? contentId;
  const reqOpts = { params: { cycle_id: resolvedCycleId } };
  try {
    await apiClient.post<unknown>(
      ENDPOINTS.LEARNING.MY_RESOURCE_COMPLETE(targetResourceId),
      { cycle_id: resolvedCycleId },
      reqOpts
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("should not exist") || msg.includes("unexpected")) {
      await apiClient.post<unknown>(
        ENDPOINTS.LEARNING.MY_RESOURCE_COMPLETE(targetResourceId),
        undefined,
        reqOpts
      );
      invalidateMenteeFlowCache({ moduleId: numericModuleId ?? undefined });
      return { success: true };
    }
    throw err;
  }
  invalidateMenteeFlowCache({ moduleId: numericModuleId ?? undefined });
  return { success: true };
}

export async function confirmModuleTrainingCompletion(
  moduleId: string | number,
  cycleId?: number | null
): Promise<{ success: boolean; message: string }> {
  const numericModuleId = parsePositiveInt(moduleId);
  if (!numericModuleId) {
    throw new Error("Invalid module ID.");
  }

  let resolvedCycleId = parsePositiveInt(cycleId);
  if (!resolvedCycleId) {
    const scope = await resolveMenteeContextScope(numericModuleId, null);
    resolvedCycleId = scope.cycleId;
  }

  const callConfirm = async () =>
    apiClient.post<unknown>(
      ENDPOINTS.LEARNING.MY_MODULE_CONFIRM_COMPLETION(numericModuleId),
      resolvedCycleId ? { cycle_id: resolvedCycleId } : undefined,
      {
        params: resolvedCycleId
          ? { cycleId: resolvedCycleId, cycle_id: resolvedCycleId }
          : undefined,
      }
    );

  try {
    const res = await callConfirm();
    const rec = asRecord(res);
    invalidateMenteeFlowCache({ moduleId: numericModuleId });
    return {
      success: true,
      message:
        asString(rec.message) ??
        "Module training completion confirmed. Your mentor has been notified to grant access to your next module or Post-Exam.",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (!/required\s*resource/i.test(msg)) {
      throw err;
    }

    // Inspect backend progress resources to see which resource(s) are blocking confirmation
    const progRes = await apiClient
      .get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(numericModuleId), {
        params: resolvedCycleId ? { cycleId: resolvedCycleId, cycle_id: resolvedCycleId } : undefined,
      })
      .catch(() => null);

    const progData = progRes ? asRecord(unwrapData(progRes)) : {};
    const progResources = asArray(progData.resources);
    const incompleteItems = progResources.filter((r) => !Boolean(r.completed));

    const isNonModuleCourseItem = (r: RawRecord) => {
      const cat = String(r.category ?? r.resource_type ?? r.type ?? "").toUpperCase();
      const stage = String(r.examination_stage ?? r.examinationStage ?? "").toUpperCase();
      const title = String(r.title ?? r.name ?? "").toLowerCase();
      return (
        cat === "PARTICIPANT_MANUAL" ||
        cat === "FACILITATOR_GUIDE" ||
        cat === "PRACTICAL_ASSESSMENT" ||
        cat === "EXAMINATION" ||
        cat === "PRETEST" ||
        cat === "POST_TEST" ||
        cat === "ANSWER_KEY" ||
        stage === "PRE_TEST" ||
        stage === "PRETEST" ||
        stage === "POST_TEST" ||
        title.includes("participant manual") ||
        title.includes("facilitator guide") ||
        title.includes("answer key") ||
        title.includes("practical assessment") ||
        title.includes("osce")
      );
    };

    const blockingCourseItems = incompleteItems.filter(isNonModuleCourseItem);
    const blockingTrainingItems = incompleteItems.filter((r) => !isNonModuleCourseItem(r));

    // If the backend only counted a course-wide item (such as Participant Manual) as an
    // incomplete required resource on this module, try completing it and retrying confirm-completion.
    if (blockingTrainingItems.length === 0 && blockingCourseItems.length > 0) {
      let resolvedAny = false;
      for (const item of blockingCourseItems) {
        const resId = parsePositiveInt(item.id ?? item.resourceId ?? item.resource_id);
        if (!resId) continue;
        try {
          await markModuleMaterialComplete(numericModuleId, resId, resolvedCycleId);
          resolvedAny = true;
        } catch {
          // May fail if not individually assigned to mentee
        }
      }
      if (resolvedAny) {
        const retryRes = await callConfirm();
        const rec = asRecord(retryRes);
        return {
          success: true,
          message:
            asString(rec.message) ??
            "Module training completion confirmed. Your mentor has been notified.",
        };
      }
    }

    if (blockingTrainingItems.length > 0) {
      const names = blockingTrainingItems
        .map((r) => asString(r.title ?? r.name))
        .filter((t): t is string => Boolean(t));
      if (names.length > 0) {
        throw new Error(
          `Complete these required module resources first: ${names.join(", ")}.`
        );
      }
    }

    if (blockingCourseItems.length > 0) {
      const names = blockingCourseItems
        .map((r) => asString(r.title ?? r.name))
        .filter((t): t is string => Boolean(t));
      throw new Error(
        `The backend is requiring "${names.join('", "')}" inside this module before confirming completion. Mark it done or ask your backend/admin team to unmark course manuals as module-required.`
      );
    }

    throw err;
  }
}

/**
 * Resolves Thematic-Area (Course) progression for a Mentee:
 * Stage 1: Baseline Pre-Exam (Course-Wide) + Participant Manual unlocked
 * Stage 2: Pre-Exam done -> Complete ALL modules in this Thematic Area (Participant Manual stays unlocked)
 * Stage 3: All modules completed + Mentor unlocked -> Post-Exam
 * Stage 4: Post-Exam submitted -> Answer Key unlocked & Practical OSCEs ready
 */
export async function getMenteeCourseFlowContext(
  thematicAreaIdInput: string | number,
  areaModuleIdsInput: Array<string | number>,
  options?: {
    knownExamIds?: number[];
  }
): Promise<MenteeCourseFlowContext> {
  const initialThematicAreaId = parsePositiveInt(thematicAreaIdInput);
  const moduleIds = areaModuleIdsInput
    .map((id) => parsePositiveInt(id))
    .filter((id): id is number => id !== null && id > 0);
  const anchorModuleId = moduleIds[0] ?? 0;

  const {
    menteeId,
    cycleId: initialCycleId,
    candidateCycleIds,
    thematicAreaId: scopeAreaId,
  } = await resolveMenteeContextScope(anchorModuleId, initialThematicAreaId ?? null);
  const thematicAreaId = initialThematicAreaId ?? scopeAreaId ?? 0;
  let cycleId = initialCycleId;
  const cycleParams = cycleId ? { cycleId } : undefined;
  const [
    myModulesOutcome,
    assessmentsOutcome,
    availableExamsOutcome,
    ...moduleProgressOutcomes
  ] = await Promise.allSettled([
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULES),
    apiClient.get<unknown>(ENDPOINTS.ASSESSMENTS.BASE),
    getAvailableExams(),
    ...moduleIds.map((mId) =>
      apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(mId), {
        params: cycleParams,
      })
    ),
  ]);

  const moduleProgressMap: Record<string, MenteeCourseModuleProgress> = {};
  for (const mId of moduleIds) {
    moduleProgressMap[String(mId)] = {
      moduleId: mId,
      status: "not_started",
      completionPercentage: 0,
      completed: false,
    };
  }

  const courseLearningRecords: RawRecord[] = [];
  if (myModulesOutcome.status === "fulfilled") {
    for (const row of extractList(myModulesOutcome.value)) {
      const modObj = asRecord(row.module);
      const rModId = parsePositiveInt(row.moduleId ?? row.module_id ?? modObj.id ?? row.id);
      const rAreaId = getRecordAreaId(row) ?? getRecordAreaId(modObj);
      if (
        (rModId && moduleProgressMap[String(rModId)]) ||
        (thematicAreaId > 0 && rAreaId === thematicAreaId)
      ) {
        courseLearningRecords.push(row);
      }
      if (!rModId || !moduleProgressMap[String(rModId)]) continue;
      const pct = asNumber(row.completionPercentage ?? row.completion_percentage) ?? 0;
      const status = String(row.status ?? "").toLowerCase();
      const completed =
        status === "completed" ||
        asString(row.completedAt ?? row.completed_at) !== null ||
        pct >= 100;
      moduleProgressMap[String(rModId)] = {
        moduleId: rModId,
        status: completed ? "completed" : status || "active",
        completionPercentage: completed ? 100 : pct,
        completed,
      };
    }
  }

  const isCourseModuleTrainingResource = (r: RawRecord): boolean => {
    const cat = String(r.category ?? r.resource_type ?? r.type ?? "").toUpperCase();
    const stage = String(r.examination_stage ?? r.examinationStage ?? "").toUpperCase();
    const title = String(r.title ?? r.name ?? "").toLowerCase();
    return !(
      cat === "PARTICIPANT_MANUAL" ||
      cat === "FACILITATOR_GUIDE" ||
      cat === "PRACTICAL_ASSESSMENT" ||
      cat === "EXAMINATION" ||
      cat === "PRETEST" ||
      cat === "POST_TEST" ||
      cat === "ANSWER_KEY" ||
      stage === "PRE_TEST" ||
      stage === "PRETEST" ||
      stage === "POST_TEST" ||
      title.includes("participant manual") ||
      title.includes("facilitator guide") ||
      title.includes("answer key") ||
      title.includes("practical assessment") ||
      title.includes("osce") ||
      title.includes("pre-test") ||
      title.includes("post-test") ||
      title.includes("pretest") ||
      title.includes("posttest")
    );
  };

  moduleIds.forEach((mId, idx) => {
    const outcome = moduleProgressOutcomes[idx];
    if (!outcome || outcome.status !== "fulfilled") return;
    const pData = asRecord(unwrapData(outcome.value));
    courseLearningRecords.push(pData);
    const allRes = asArray(pData.resources);
    const trainingRes = allRes.filter(isCourseModuleTrainingResource);
    const firstPending = trainingRes.find((r) => !Boolean(r.completed)) ?? trainingRes[0];
    const nextResourceId = firstPending
      ? parsePositiveInt(firstPending.id ?? firstPending.resourceId ?? firstPending.resource_id)
      : null;
    const nextResourceTitle = firstPending
      ? asString(firstPending.title ?? firstPending.name)
      : null;

    const totalTraining = trainingRes.length;
    const doneTraining = trainingRes.filter((r) => Boolean(r.completed)).length;
    const pct =
      allRes.length > 0
        ? totalTraining > 0
          ? Math.round((doneTraining / totalTraining) * 100)
          : 0
        : asNumber(pData.completionPercentage ?? pData.completion_percentage) ?? 0;
    const status = String(pData.status ?? "").toLowerCase();
    const completed =
      allRes.length > 0 && totalTraining > 0
        ? doneTraining >= totalTraining
        : status === "completed" ||
          asString(pData.completedAt ?? pData.completed_at) !== null ||
          pct >= 100;
    const existing = moduleProgressMap[String(mId)];
    moduleProgressMap[String(mId)] = {
      moduleId: mId,
      status: completed ? "completed" : status || existing?.status || "active",
      completionPercentage: Math.max(existing?.completionPercentage ?? 0, completed ? 100 : pct),
      completed: Boolean(existing?.completed || completed),
      nextResourceId,
      nextResourceTitle,
    };
  });

  const availableExamsList =
    availableExamsOutcome.status === "fulfilled" ? availableExamsOutcome.value : [];
  const examResolution = resolveCourseStageExams({
    thematicAreaId: thematicAreaId > 0 ? thematicAreaId : null,
    candidateCycleIds,
    availableExams: availableExamsList,
    availableExamsError:
      availableExamsOutcome.status === "rejected"
        ? availableExamsOutcome.reason
        : undefined,
  });
  const pretestExam = examResolution.pretestExam;
  const postTestExam = examResolution.postTestExam;
  let examsNotice = examResolution.examsNotice;
  if (examResolution.matchedCycleId) {
    cycleId = examResolution.matchedCycleId;
  }

  const assessmentDetails = await extractAssessmentAndEligibilityDetails({
    assessmentsOutcome,
    cycleId,
    candidateCycleIds,
    thematicAreaId: thematicAreaId > 0 ? thematicAreaId : null,
  });
  const learningSignals = extractLearningRecordExamSignals(courseLearningRecords);

  let {
    pretestScore,
    postTestScore,
    pretestCompletedAt,
    postTestCompletedAt,
  } = await resolveSubmittedExamScores({
    candidateExamIds: [
      pretestExam?.id,
      postTestExam?.id,
      ...examResolution.discoveredExamIds,
      ...assessmentDetails.examIds,
      ...learningSignals.examIds,
      ...(options?.knownExamIds ?? []),
    ],
  });

  pretestScore =
    pretestScore ??
    examResolution.availablePretestScore ??
    assessmentDetails.pretestScore ??
    learningSignals.pretestScore;
  postTestScore =
    postTestScore ??
    examResolution.availablePostTestScore ??
    assessmentDetails.postTestScore ??
    learningSignals.postTestScore;
  const practicalScore = assessmentDetails.practicalScore;
  const assessmentLifecycle = assessmentDetails.assessmentLifecycle;
  pretestCompletedAt =
    pretestCompletedAt ??
    examResolution.availablePretestCompletedAt ??
    assessmentDetails.pretestCompletedAt ??
    learningSignals.pretestCompletedAt;
  postTestCompletedAt =
    postTestCompletedAt ??
    examResolution.availablePostTestCompletedAt ??
    assessmentDetails.postTestCompletedAt ??
    learningSignals.postTestCompletedAt;

  const completedModuleIds = Object.values(moduleProgressMap)
    .filter((m) => m.completed)
    .map((m) => m.moduleId);
  const totalModules = moduleIds.length;
  const allModulesCompleted = totalModules > 0 ? completedModuleIds.length >= totalModules : false;

  const hasPretestDone = pretestScore !== null || pretestCompletedAt !== null;
  const hasPostTestDone = postTestScore !== null || postTestCompletedAt !== null;
  if (hasPretestDone && examsNotice) {
    examsNotice = null;
  }

  // Course-wide rule: Post-Exam ONLY unlocks after Pre-Exam AND ALL modules in this Thematic Area are completed
  const postTestUnlocked = hasPostTestDone
    ? true
    : hasPretestDone && allModulesCompleted && postTestExam !== null;
  const isTheoryLocked = hasPostTestDone;
  const readyForPractical =
    hasPostTestDone ||
    practicalScore !== null ||
    assessmentLifecycle === "finalized" ||
    assessmentLifecycle === "reviewed";

  let stage: MenteeModuleStage = 1;
  if (hasPostTestDone) {
    stage = 4;
  } else if (postTestUnlocked) {
    stage = 3;
  } else if (hasPretestDone) {
    stage = 2;
  }

  const courseFlowResult: MenteeCourseFlowContext = {
    thematicAreaId,
    cycleId,
    menteeId,
    stage,
    pretestExam,
    postTestExam,
    pretestScore,
    postTestScore,
    pretestCompletedAt,
    postTestCompletedAt,
    totalModules,
    completedModuleIds,
    allModulesCompleted,
    postTestUnlocked,
    isTheoryLocked,
    readyForPractical,
    practicalScore,
    moduleProgressMap,
    examsNotice,
  };
  saveCachedMenteeCourseFlow(courseFlowResult);
  return courseFlowResult;
}
