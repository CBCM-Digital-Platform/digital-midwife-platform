import { apiClient, ApiError } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { parsePositiveInt } from "@/services/learning.service";

export type ExamStage = "PRE_TEST" | "POST_TEST";

export interface ExamOption {
  id: number;
  label: string;
  text: string;
}

export interface ExamCycleOption {
  id: number;
  name: string;
  status?: string;
}

export interface ExamQuestion {
  id: number;
  text: string;
  type?: string;
  order: number;
  marks: number;
  options: ExamOption[];
}

export interface ExamSummary {
  id: number;
  title: string;
  description: string | null;
  stage: ExamStage;
  cycleId: number | null;
  thematicAreaId: number | null;
  questionSetId?: number | null;
  durationMinutes?: number | null;
  version: number;
  totalQuestions: number;
  totalMarks: number;
  isPublished: boolean;
  isAuthorized: boolean;
  isMentorSummary?: boolean;
  createdAt: string | null;
}

export interface ExamDetail extends ExamSummary {
  questions: ExamQuestion[];
}

export interface ExamQuestionsBank {
  id: number;
  title: string;
  stage: ExamStage;
  cycleId: number;
  thematicAreaId: number;
  version: number;
  totalQuestions: number;
  totalMarks: number;
  questions: ExamQuestion[];
}

export interface ImportExamCsvInput {
  title: string;
  description?: string;
  stage: ExamStage;
  thematicAreaId?: number;
  thematic_area_id?: number;
  cycleId?: number;
  cycle_id?: number;
  version?: number;
  file: File;
}

export interface ImportExamCsvResult extends ExamSummary {
  questionsCreated: number;
  optionsPerQuestion: number;
}

export interface ExamAnswerKeyQuestion {
  questionId: number;
  text: string;
  order: number;
  marks: number;
  correctOptionId: number | null;
  correctAnswerLabel?: string | null;
  correctAnswerText?: string | null;
  options: ExamOption[];
}

export interface ExamAnswerKeyPayload {
  examId: number;
  stage: ExamStage;
  questions: ExamAnswerKeyQuestion[];
}

export interface ExamSubmissionAnswer {
  questionId: number;
  optionId: number;
}

export interface ExamSubmittedQuestionResult {
  questionId: number;
  selectedOptionId: number | null;
  correctOptionId: number | null;
  correctAnswerLabel: string | null;
  correctAnswerText: string | null;
  isCorrect: boolean | null;
  earnedMarks: number | null;
  maxMarks: number | null;
}

export interface ExamStageResult {
  examId?: number;
  stage: ExamStage;
  earnedMarks: number;
  totalMarks: number;
  percentage: number;
  passed?: boolean;
  submittedAt: string;
  questionResults?: ExamSubmittedQuestionResult[];
}

export interface ExamDurationResult {
  examId: number;
  questionSetId: number;
  stage: ExamStage;
  version: number;
  durationMinutes: number;
}

export interface ExamAttemptQuestion extends ExamQuestion {
  answer: {
    optionId: number;
    revision: number;
  } | null;
}

export interface ExamAttemptSession {
  id: number;
  examId: number;
  menteeId: number;
  stage: ExamStage;
  questionSetId: number;
  questionSetVersion: number;
  status: "IN_PROGRESS" | "SUBMITTED" | "EXPIRED";
  durationMinutes: number;
  startedAt: string;
  deadlineAt: string;
  serverNow: string;
  remainingSeconds: number;
  submittedAt: string | null;
  finalizedAt: string | null;
  timeSpentSeconds: number | null;
}

export interface ExamAttemptResponsePayload {
  attempt: ExamAttemptSession;
  questions: ExamAttemptQuestion[];
  result: ExamStageResult | null;
}

export interface ExamAttemptAnswerSaveResult {
  attemptId: number;
  questionId: number;
  optionId: number;
  revision: number;
  savedAt: string;
}

export interface ExamAttemptStatusPayload {
  attemptId: number;
  status: "IN_PROGRESS" | "SUBMITTED" | "EXPIRED";
  deadlineAt: string;
  remainingSeconds: number;
  submittedAt: string | null;
  timeSpentSeconds: number | null;
  result: ExamStageResult | null;
}

export interface AvailableExamStage {
  stage: ExamStage;
  version: number;
  totalQuestions: number;
  totalMarks: number;
  durationMinutes: number | null;
  activeAttempt: boolean;
  submitted?: boolean;
  submittedAt?: string | null;
  status?: string | null;
  percentage?: number | null;
}

export interface AvailableExamSummary {
  id: number;
  title: string;
  description: string | null;
  cycleId: number;
  thematicAreaId: number;
  cycleName: string | null;
  thematicAreaName: string | null;
  stages: AvailableExamStage[];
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

function asBoolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  return value === "true" || value === 1;
}

function unwrapData(payload: unknown): unknown {
  let current = payload;
  for (let i = 0; i < 3; i++) {
    if (Array.isArray(current) || current === null || typeof current !== "object") {
      return current;
    }
    const rec = current as RawRecord;
    if (rec.data !== undefined && rec.data !== current) {
      current = rec.data;
      continue;
    }
    break;
  }
  return current;
}

function normalizeStage(value: unknown): ExamStage {
  const raw = String(value ?? "").toUpperCase().replace(/[\s-]+/g, "_");
  return raw === "POST_TEST" || raw.includes("POST") ? "POST_TEST" : "PRE_TEST";
}

function normalizeOptionLabel(raw: unknown, fallbackIdx: number): string {
  const s = asString(raw);
  if (!s) return String.fromCharCode(65 + fallbackIdx);
  const upper = s.trim().toUpperCase();
  const optionPrefix = upper.match(/^OPTION[_\s-]*([A-Z0-9]+)$/);
  if (optionPrefix) return optionPrefix[1];
  return upper;
}

function mergeQuestionSource(entry: RawRecord): RawRecord {
  const nestedQ = asRecord(entry.question);
  if (Object.keys(nestedQ).length === 0) return entry;
  const merged: RawRecord = { ...nestedQ };
  for (const [k, v] of Object.entries(entry)) {
    if (v !== undefined && v !== null) {
      merged[k] = v;
    }
  }
  return merged;
}

function tryParseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("[") && trimmed.endsWith("]")) ||
    (trimmed.startsWith("{") && trimmed.endsWith("}"))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return value;
    }
  }
  return value;
}

function normalizeOptions(rawQuestion: RawRecord): ExamOption[] {
  const candidateRaw =
    rawQuestion.options ??
    rawQuestion.choices ??
    rawQuestion.questionOptions ??
    rawQuestion.question_options ??
    rawQuestion.examOptions ??
    rawQuestion.exam_options ??
    rawQuestion.examQuestionOptions ??
    rawQuestion.exam_question_options ??
    rawQuestion.answerOptions ??
    rawQuestion.answer_options ??
    rawQuestion.optionItems ??
    rawQuestion.option_items ??
    rawQuestion.answers;

  const candidate = tryParseJson(candidateRaw);

  if (Array.isArray(candidate)) {
    return candidate
      .map((item, idx): ExamOption | null => {
        if (typeof item === "string") {
          const text = item.trim();
          return text ? { id: idx + 1, label: String.fromCharCode(65 + idx), text } : null;
        }
        const opt = asRecord(item);
        const label = normalizeOptionLabel(
          opt.label ?? opt.option_key ?? opt.optionKey ?? opt.key ?? opt.code ?? opt.letter,
          idx
        );
        const text =
          asString(
            opt.text ??
              opt.option_text ??
              opt.optionText ??
              opt.content ??
              opt.value ??
              opt.title ??
              opt.body ??
              opt.name ??
              opt.answer ??
              opt.answerText ??
              opt.answer_text ??
              opt.choice ??
              opt.choiceText ??
              opt.choice_text ??
              opt.option ??
              opt.description
          ) ?? "";
        if (!text && !asString(opt.label ?? opt.option_key ?? opt.optionKey)) {
          return null;
        }
        return {
          id: parsePositiveInt(opt.id ?? opt.optionId ?? opt.option_id) ?? idx + 1,
          label,
          text,
        };
      })
      .filter((opt): opt is ExamOption => opt !== null);
  }

  // Handle dictionary/object map like { A: "...", B: "..." } or { option_a: "...", ... }
  if (candidate && typeof candidate === "object") {
    const objEntries = Object.entries(candidate as Record<string, unknown>);
    const mapped = objEntries
      .map(([k, v], idx): ExamOption | null => {
        const text = asString(v);
        if (!text) return null;
        return {
          id: idx + 1,
          label: normalizeOptionLabel(k, idx),
          text,
        };
      })
      .filter((opt): opt is ExamOption => opt !== null);
    if (mapped.length > 0) return mapped;
  }

  // Fallback for flat option_a..option_e / choice_a..choice_d / a..e schemas
  const flatPairs: Array<[string, unknown]> = [
    ["A", rawQuestion.option_a ?? rawQuestion.optionA ?? rawQuestion.choice_a ?? rawQuestion.choiceA ?? rawQuestion.a],
    ["B", rawQuestion.option_b ?? rawQuestion.optionB ?? rawQuestion.choice_b ?? rawQuestion.choiceB ?? rawQuestion.b],
    ["C", rawQuestion.option_c ?? rawQuestion.optionC ?? rawQuestion.choice_c ?? rawQuestion.choiceC ?? rawQuestion.c],
    ["D", rawQuestion.option_d ?? rawQuestion.optionD ?? rawQuestion.choice_d ?? rawQuestion.choiceD ?? rawQuestion.d],
    ["E", rawQuestion.option_e ?? rawQuestion.optionE ?? rawQuestion.choice_e ?? rawQuestion.choiceE ?? rawQuestion.e],
  ];
  return flatPairs
    .map(([label, val], idx) => {
      const text = asString(val);
      return text ? { id: idx + 1, label, text } : null;
    })
    .filter((opt): opt is ExamOption => opt !== null);
}

function extractQuestionText(raw: RawRecord): string {
  const nestedQ = asRecord(raw.question);
  return (
    asString(
      raw.text ??
        raw.prompt ??
        raw.questionText ??
        raw.question_text ??
        (typeof raw.question === "string" ? raw.question : null) ??
        nestedQ.text ??
        nestedQ.prompt ??
        raw.title
    ) ?? ""
  );
}

function normalizeQuestions(rawQuestions: unknown): ExamQuestion[] {
  return asArray(rawQuestions)
    .map((entry, idx) => {
      const source = mergeQuestionSource(entry);
      const text = extractQuestionText(source);
      return {
        id:
          parsePositiveInt(
            source.id ?? source.questionId ?? source.question_id ?? source.examQuestionId
          ) ?? idx + 1,
        text,
        type: asString(source.type) ?? undefined,
        order: asNumber(source.order ?? source.orderNumber ?? source.order_number) ?? idx + 1,
        marks: asNumber(source.marks) ?? 1,
        options: normalizeOptions(source),
      };
    })
    .filter((q) => q.text.length > 0)
    .sort((a, b) => a.order - b.order);
}

function normalizeExamSummary(rawPayload: unknown): ExamSummary | null {
  const raw = asRecord(rawPayload);
  const id = parsePositiveInt(raw.id ?? raw.examId ?? raw.exam_id);
  if (!id) return null;

  const thematicObj = asRecord(raw.thematicArea ?? raw.thematic_area);
  const cycleObj = asRecord(raw.cycle);

  return {
    id,
    title: asString(raw.title) ?? `Examination #${id}`,
    description: asString(raw.description),
    stage: normalizeStage(raw.stage),
    cycleId: parsePositiveInt(raw.cycleId ?? raw.cycle_id ?? cycleObj.id),
    thematicAreaId: parsePositiveInt(raw.thematicAreaId ?? raw.thematic_area_id ?? thematicObj.id),
    questionSetId: parsePositiveInt(raw.questionSetId ?? raw.question_set_id),
    durationMinutes: asNumber(raw.durationMinutes ?? raw.duration_minutes),
    version: asNumber(raw.version) ?? 1,
    totalQuestions: asNumber(raw.totalQuestions ?? raw.total_questions) ?? 0,
    totalMarks: asNumber(raw.totalMarks ?? raw.total_marks) ?? 0,
    isPublished: asBoolean(raw.isPublished ?? raw.is_published),
    isAuthorized: asBoolean(raw.isAuthorized ?? raw.is_authorized),
    createdAt: asString(raw.createdAt ?? raw.created_at),
  };
}

function normalizeExamEntries(rawPayload: unknown): ExamSummary[] {
  const base = normalizeExamSummary(rawPayload);
  if (!base) return [];

  const raw = asRecord(rawPayload);
  const rawSets =
    raw.questionSets ??
    raw.question_sets ??
    raw.stages ??
    raw.stageSummaries ??
    raw.stage_summaries;
  const sets = asArray(rawSets);
  if (sets.length === 0) {
    const postTestRaw = asRecord(raw.postTest ?? raw.post_test);
    const hasMentorPostTestShape = Object.keys(postTestRaw).length > 0;
    if (!hasMentorPostTestShape) {
      return [base];
    }

    const preEntry: ExamSummary = {
      ...base,
      stage: "PRE_TEST",
      isMentorSummary: true,
    };
    const entries: ExamSummary[] = [preEntry];
    const postExists =
      postTestRaw.exists === undefined ? true : asBoolean(postTestRaw.exists);
    if (postExists) {
      entries.push({
        ...base,
        stage: "POST_TEST",
        isPublished: asBoolean(postTestRaw.isPublished ?? postTestRaw.is_published),
        isAuthorized: asBoolean(postTestRaw.isAuthorized ?? postTestRaw.is_authorized),
        isMentorSummary: true,
      });
    }
    return entries;
  }

  const byStage = new Map<ExamStage, ExamSummary>();
  for (const s of sets) {
    const stageVal = normalizeStage(s.stage ?? s.examStage ?? base.stage);
    const questionsArr = Array.isArray(s.questions) ? s.questions : [];
    const qsCount =
      asNumber(s.totalQuestions ?? s.total_questions ?? s.questionsCount) ??
      (questionsArr.length > 0 ? questionsArr.length : base.totalQuestions);
    const marksCount =
      asNumber(s.totalMarks ?? s.total_marks) ?? base.totalMarks;
    const ver = asNumber(s.version) ?? base.version;
    const isPub =
      s.isPublished !== undefined || s.is_published !== undefined
        ? asBoolean(s.isPublished ?? s.is_published)
        : base.isPublished;
    const isAuth =
      s.isAuthorized !== undefined || s.is_authorized !== undefined
        ? asBoolean(s.isAuthorized ?? s.is_authorized)
        : base.isAuthorized;
    const setId = parsePositiveInt(s.id ?? s.questionSetId ?? s.question_set_id);
    if (!setId && qsCount <= 0) {
      continue;
    }
    const durationMin = asNumber(s.durationMinutes ?? s.duration_minutes) ?? base.durationMinutes ?? null;

    const existing = byStage.get(stageVal);
    if (!existing || ver >= existing.version) {
      byStage.set(stageVal, {
        ...base,
        stage: stageVal,
        questionSetId: setId ?? base.questionSetId ?? null,
        durationMinutes: durationMin,
        version: ver,
        totalQuestions: qsCount,
        totalMarks: marksCount,
        isPublished: isPub,
        isAuthorized: isAuth,
      });
    }
  }

  return byStage.size > 0 ? Array.from(byStage.values()) : [base];
}

/**
 * GET /api/v1/exams
 * Lists examinations (Admin / Facility Admin scope).
 */
export async function listExams(): Promise<ExamSummary[]> {
  const res = await apiClient.get<unknown>(ENDPOINTS.EXAMS.BASE, {
    params: { limit: 100 },
  });
  const unwrapped = unwrapData(res);
  const rec = asRecord(unwrapped);
  const list = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(rec.items)
      ? (rec.items as unknown[])
      : Array.isArray(rec.exams)
        ? (rec.exams as unknown[])
        : Array.isArray(rec.results)
          ? (rec.results as unknown[])
          : [];

  const results: ExamSummary[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    for (const entry of normalizeExamEntries(item)) {
      const key = `${entry.id}:${entry.stage}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push(entry);
      }
    }
  }
  return results;
}

/**
 * GET /api/v1/exams/{examId}
 * Retrieves examination metadata, ordered questions, and ordered options by ID.
 */
export async function getExam(
  examId: string | number,
  stage?: ExamStage
): Promise<ExamDetail> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  const res = await apiClient.get<unknown>(ENDPOINTS.EXAMS.DETAIL(numericId), {
    params: stage ? { stage } : undefined,
  });
  const data = unwrapData(res);
  const summary = normalizeExamSummary(data);
  if (!summary) {
    throw new Error("Examination record not found.");
  }
  const targetStage = stage ?? summary.stage;
  const rec = asRecord(data);
  const questionSet = asRecord(rec.questionSet ?? rec.question_set);
  const questionSetsArr = asArray(rec.questionSets ?? rec.question_sets);
  const matchingStageSets = stage
    ? questionSetsArr.filter((s) => normalizeStage(s.stage) === targetStage)
    : questionSetsArr;
  const matchingStageSet = matchingStageSets.reduce<RawRecord | undefined>(
    (best, candidate) => {
      if (!best) return candidate;
      const bestVer = asNumber(best.version) ?? 1;
      const candVer = asNumber(candidate.version) ?? 1;
      return candVer >= bestVer ? candidate : best;
    },
    undefined
  );
  const questionSetMatchesStage =
    Object.keys(questionSet).length > 0 &&
    (!stage || !questionSet.stage || normalizeStage(questionSet.stage) === targetStage);
  const topLevelMatchesStage =
    !stage ||
    (rec.stage !== undefined && normalizeStage(rec.stage) === targetStage);

  const rawQuestions =
    matchingStageSet && Array.isArray(matchingStageSet.questions)
      ? matchingStageSet.questions
      : questionSetMatchesStage && Array.isArray(questionSet.questions)
        ? questionSet.questions
        : topLevelMatchesStage && Array.isArray(rec.questions)
          ? rec.questions
          : topLevelMatchesStage && Array.isArray(rec.items)
            ? rec.items
            : [];
  const questions = normalizeQuestions(rawQuestions);
  const stageVersion = asNumber(matchingStageSet?.version ?? questionSet.version) ?? summary.version;
  const stageQuestionSetId =
    parsePositiveInt(matchingStageSet?.id ?? questionSet.id) ?? summary.questionSetId ?? null;
  const stageDurationMinutes =
    asNumber(
      matchingStageSet?.durationMinutes ??
        matchingStageSet?.duration_minutes ??
        questionSet.durationMinutes ??
        questionSet.duration_minutes
    ) ??
    summary.durationMinutes ??
    null;
  const stageMarks =
    asNumber(
      matchingStageSet?.totalMarks ??
        matchingStageSet?.total_marks ??
        questionSet.totalMarks ??
        questionSet.total_marks
    ) ?? summary.totalMarks;
  return {
    ...summary,
    stage: targetStage,
    questionSetId: stageQuestionSetId,
    durationMinutes: stageDurationMinutes,
    version: stageVersion,
    totalMarks: stageMarks,
    totalQuestions: questions.length > 0 ? questions.length : summary.totalQuestions,
    questions,
  };
}

export const getExamDetails = getExam;

/**
 * DELETE /api/v1/exams/{examId}
 * Super Admin only. Deletes an examination when it has no submission history.
 */
export async function deleteExam(examId: string | number): Promise<{ examId: number; deleted: boolean }> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  const res = await apiClient.delete<unknown>(ENDPOINTS.EXAMS.DETAIL(numericId));
  const data = asRecord(unwrapData(res));
  return {
    examId: parsePositiveInt(data.examId) ?? numericId,
    deleted: data.deleted === undefined ? true : Boolean(data.deleted),
  };
}

/**
 * GET /api/v1/exams/available
 * Discovers examinations and startable/resumable stages currently available to the authenticated mentee.
 */
export async function getAvailableExams(): Promise<AvailableExamSummary[]> {
  const res = await apiClient.get<unknown>(ENDPOINTS.EXAMS.AVAILABLE);
  const unwrapped = unwrapData(res);
  const recRoot = asRecord(unwrapped);
  const list = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(recRoot.items)
      ? (recRoot.items as unknown[])
      : Array.isArray(recRoot.exams)
        ? (recRoot.exams as unknown[])
        : Array.isArray(recRoot.availableExams)
          ? (recRoot.availableExams as unknown[])
          : Array.isArray(recRoot.results)
            ? (recRoot.results as unknown[])
            : [];

  return list
    .map((entry): AvailableExamSummary | null => {
      const rec = asRecord(entry);
      const id = parsePositiveInt(rec.id ?? rec.examId ?? rec.exam_id);
      if (!id) return null;

      const cycleRec = asRecord(rec.cycle);
      const areaRec = asRecord(rec.thematicArea ?? rec.thematic_area);
      const cycleId =
        parsePositiveInt(rec.cycleId ?? rec.cycle_id ?? cycleRec.id) ?? 0;
      const thematicAreaId =
        parsePositiveInt(
          rec.thematicAreaId ?? rec.thematic_area_id ?? areaRec.id
        ) ?? 0;

      const rawStageList = asArray(
        rec.stages ?? rec.questionSets ?? rec.question_sets
      );
      const stageSources =
        rawStageList.length > 0
          ? rawStageList
          : rec.stage !== undefined
            ? [rec]
            : [];
      const stages: AvailableExamStage[] = stageSources.map(
        (st): AvailableExamStage => {
          const stResult =
            st.result && typeof st.result === "object"
              ? (st.result as Record<string, unknown>)
              : null;
          const rawStatus =
            typeof st.status === "string" && st.status.trim()
              ? st.status.trim()
              : null;
          const rawSubmittedAt =
            typeof (st.submittedAt ?? st.submitted_at) === "string" &&
            String(st.submittedAt ?? st.submitted_at).trim()
              ? String(st.submittedAt ?? st.submitted_at).trim()
              : null;
          const submittedFlag =
            asBoolean(
              st.submitted ?? st.isSubmitted ?? st.is_submitted ?? st.hasSubmitted ?? st.has_submitted
            ) ||
            rawStatus?.toUpperCase() === "SUBMITTED" ||
            Boolean(rawSubmittedAt);
          const percentage =
            asNumber(stResult?.percentage ?? st.percentage) ?? null;

          return {
            stage: normalizeStage(st.stage ?? st.examStage),
            version: asNumber(st.version) ?? 1,
            totalQuestions:
              asNumber(st.totalQuestions ?? st.total_questions) ?? 0,
            totalMarks: asNumber(st.totalMarks ?? st.total_marks) ?? 0,
            durationMinutes:
              asNumber(st.durationMinutes ?? st.duration_minutes) ?? null,
            activeAttempt: asBoolean(st.activeAttempt ?? st.active_attempt),
            submitted: submittedFlag,
            submittedAt: rawSubmittedAt,
            status: rawStatus,
            percentage,
          };
        }
      );

      return {
        id,
        title: asString(rec.title) ?? `Examination #${id}`,
        description: asString(rec.description),
        cycleId,
        thematicAreaId,
        cycleName: asString(cycleRec.name),
        thematicAreaName: asString(areaRec.name),
        stages,
      };
    })
    .filter((item): item is AvailableExamSummary => item !== null);
}

/**
 * GET /api/v1/exams/questions?stage=PRE_TEST|POST_TEST&cycle_id=...&thematic_area_id=...
 * Retrieves published and authorized examination questions for the authenticated mentee.
 */
export async function getExamQuestions(params: {
  stage: ExamStage;
  cycleId: number;
  thematicAreaId: number;
}): Promise<ExamQuestionsBank> {
  let res: unknown;
  try {
    res = await apiClient.get<unknown>(ENDPOINTS.EXAMS.QUESTIONS, {
      params: {
        stage: params.stage,
        cycle_id: params.cycleId,
        thematic_area_id: params.thematicAreaId,
      },
    });
  } catch (err) {
    rethrowWithAttemptContext("GET", ENDPOINTS.EXAMS.QUESTIONS, err);
  }
  const data = asRecord(unwrapData(res));
  const id = parsePositiveInt(data.id);
  if (!id) {
    throw new Error("No examination questions returned by server.");
  }
  const questions = normalizeQuestions(data.questions);
  return {
    id,
    title: asString(data.title) ?? `Examination #${id}`,
    stage: normalizeStage(data.stage ?? params.stage),
    cycleId: parsePositiveInt(data.cycleId ?? data.cycle_id) ?? params.cycleId,
    thematicAreaId:
      parsePositiveInt(data.thematicAreaId ?? data.thematic_area_id) ?? params.thematicAreaId,
    version: asNumber(data.version) ?? 1,
    totalQuestions: asNumber(data.totalQuestions ?? data.total_questions) ?? questions.length,
    totalMarks: asNumber(data.totalMarks ?? data.total_marks) ?? questions.length,
    questions,
  };
}

/**
 * POST /api/v1/exams/{examId}/publish?stage=PRE_TEST|POST_TEST
 * Super Admin only. Publishes the latest question set for the selected stage.
 */
export async function publishExam(
  examId: string | number,
  stage: ExamStage
): Promise<ExamSummary> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  const res = await apiClient.post<unknown>(ENDPOINTS.EXAMS.PUBLISH(numericId), undefined, {
    params: { stage },
  });
  const summary = normalizeExamSummary(unwrapData(res));
  if (!summary) {
    throw new Error("Failed to parse published examination response.");
  }
  return summary;
}

/**
 * POST /api/v1/exams/{examId}/authorize?stage=PRE_TEST|POST_TEST
 * Super Admin only. Authorizes the latest question set for the selected stage.
 */
export async function authorizeExam(
  examId: string | number,
  stage: ExamStage
): Promise<ExamSummary> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  const res = await apiClient.post<unknown>(ENDPOINTS.EXAMS.AUTHORIZE(numericId), undefined, {
    params: { stage },
  });
  const summary = normalizeExamSummary(unwrapData(res));
  if (!summary) {
    throw new Error("Failed to parse authorized examination response.");
  }
  return summary;
}

/**
 * POST /api/v1/exams/import
 * Super Admin only. Imports an examination from CSV (multipart/form-data).
 */
export async function importExamFromCsv(input: ImportExamCsvInput): Promise<ImportExamCsvResult> {
  const resolvedAreaId = input.thematicAreaId ?? input.thematic_area_id;
  const resolvedCycleId = input.cycleId ?? input.cycle_id;
  if (!resolvedAreaId || !resolvedCycleId) {
    throw new Error("thematic_area_id and cycle_id are required to import an examination.");
  }

  const formData = new FormData();
  formData.append("title", input.title.trim());
  if (input.description && input.description.trim().length > 0) {
    formData.append("description", input.description.trim());
  }
  formData.append("stage", input.stage);
  formData.append("thematic_area_id", String(resolvedAreaId));
  formData.append("cycle_id", String(resolvedCycleId));
  if (input.version && input.version > 0) {
    formData.append("version", String(input.version));
  }
  formData.append("file", input.file);

  const res = await apiClient.post<unknown>(ENDPOINTS.EXAMS.IMPORT, formData);
  const data = unwrapData(res);
  const rec = asRecord(data);
  const examRec = asRecord(rec.exam);
  const qSetRec = asRecord(rec.questionSet ?? rec.question_set);
  const importSummary = asRecord(rec.importSummary);

  const summarySource = Object.keys(examRec).length > 0
    ? examRec
    : {
        ...rec,
        id: rec.examId ?? rec.exam_id ?? rec.id,
      };
  const summary = normalizeExamSummary(summarySource);
  if (!summary) {
    throw new Error("Failed to parse imported examination response.");
  }

  const importedStage = qSetRec.stage
    ? normalizeStage(qSetRec.stage)
    : input.stage;
  const questionsCreated =
    asNumber(importSummary.questionsCreated ?? qSetRec.totalQuestions ?? qSetRec.total_questions) ??
    summary.totalQuestions;

  return {
    ...summary,
    stage: importedStage,
    questionSetId: parsePositiveInt(qSetRec.id) ?? summary.questionSetId ?? null,
    durationMinutes:
      asNumber(qSetRec.durationMinutes ?? qSetRec.duration_minutes) ??
      summary.durationMinutes ??
      null,
    version: asNumber(qSetRec.version) ?? summary.version,
    totalQuestions: questionsCreated || summary.totalQuestions,
    totalMarks: asNumber(qSetRec.totalMarks ?? qSetRec.total_marks) ?? summary.totalMarks,
    isPublished:
      qSetRec.isPublished !== undefined || qSetRec.is_published !== undefined
        ? asBoolean(qSetRec.isPublished ?? qSetRec.is_published)
        : summary.isPublished,
    isAuthorized:
      qSetRec.isAuthorized !== undefined || qSetRec.is_authorized !== undefined
        ? asBoolean(qSetRec.isAuthorized ?? qSetRec.is_authorized)
        : summary.isAuthorized,
    questionsCreated,
    optionsPerQuestion: asNumber(importSummary.optionsPerQuestion) ?? 4,
  };
}

/**
 * GET /api/v1/exams/{examId}/{stage}/answer-key
 * Retrieves the stage-specific Exam Answer Key.
 */
export async function getExamAnswerKey(
  examId: string | number,
  stage: ExamStage
): Promise<ExamAnswerKeyPayload> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  const res = await apiClient.get<unknown>(ENDPOINTS.EXAMS.ANSWER_KEY(numericId, stage));
  const unwrapped = unwrapData(res);
  const data = asRecord(unwrapped);
  const nestedQuestionSet = asRecord(data.questionSet ?? data.question_set);
  const rawList: unknown[] = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(data.questions)
      ? data.questions
      : Array.isArray(data.answers)
        ? data.answers
        : Array.isArray(data.answerKey)
          ? data.answerKey
          : Array.isArray(data.answer_key)
            ? data.answer_key
            : Array.isArray(nestedQuestionSet.questions)
              ? nestedQuestionSet.questions
              : Array.isArray(data.items)
                ? data.items
                : Array.isArray(data.rows)
                  ? data.rows
                  : Array.isArray(data.results)
                    ? data.results
                    : [];

  const questions: ExamAnswerKeyQuestion[] = rawList
    .map((entry, idx): ExamAnswerKeyQuestion => {
      const source = mergeQuestionSource(asRecord(entry));
      const qId =
        parsePositiveInt(
          source.questionId ??
            source.question_id ??
            source.examQuestionId ??
            source.exam_question_id ??
            source.id
        ) ?? idx + 1;
      const options = normalizeOptions(source);
      const correctObj = asRecord(
        source.correctOption ?? source.correct_option ?? source.answer
      );
      const explicitCorrectId = parsePositiveInt(
        source.correctOptionId ??
          source.correct_option_id ??
          source.correctAnswerId ??
          source.correct_answer_id ??
          source.optionId ??
          source.option_id ??
          source.answerOptionId ??
          source.answer_option_id ??
          correctObj.id ??
          correctObj.optionId ??
          correctObj.option_id ??
          (typeof source.correctOption === "number" ? source.correctOption : null)
      );
      const rawLabelCandidate =
        source.correctAnswer ??
        source.correct_answer ??
        source.correctLabel ??
        source.correct_label ??
        source.correctKey ??
        source.correct_key ??
        source.answerKey ??
        source.answer_key ??
        correctObj.label ??
        correctObj.option_key ??
        correctObj.optionKey ??
        (typeof source.correctOption === "string" ? source.correctOption : null) ??
        (typeof source.answer === "string" ? source.answer : null);
      const rawAnswerString = asString(rawLabelCandidate);
      const normalizedLabel = rawAnswerString
        ? normalizeOptionLabel(rawAnswerString, 0)
        : null;
      const explicitLabel =
        normalizedLabel && /^[A-E]$/.test(normalizedLabel) ? normalizedLabel : null;

      const explicitAnswerText =
        asString(
          correctObj.text ??
            correctObj.option_text ??
            correctObj.optionText ??
            source.correctAnswerText ??
            source.correct_answer_text
        ) ??
        (rawAnswerString && !/^[A-E]$/i.test(rawAnswerString) && !/^option[_\s-]*[a-e]$/i.test(rawAnswerString)
          ? rawAnswerString
          : null);

      const matchedByLabel = explicitLabel
        ? options.find((opt) => opt.label === explicitLabel)?.id ?? null
        : null;
      const matchedByText =
        !matchedByLabel && explicitAnswerText
          ? options.find(
              (opt) => opt.text.toLowerCase() === explicitAnswerText.toLowerCase()
            )?.id ?? null
          : null;
      const rawOptionList = asArray(
        source.options ?? source.choices ?? source.questionOptions ?? source.answers
      );
      const flaggedOption = rawOptionList.find((opt) =>
        asBoolean(opt.isCorrect ?? opt.is_correct ?? opt.correct)
      );
      const flaggedCorrectId = flaggedOption
        ? parsePositiveInt(flaggedOption.id ?? flaggedOption.optionId ?? flaggedOption.option_id)
        : null;
      const resolvedCorrectId =
        explicitCorrectId ?? matchedByLabel ?? matchedByText ?? flaggedCorrectId;
      const resolvedOpt = resolvedCorrectId
        ? options.find((o) => o.id === resolvedCorrectId)
        : null;

      return {
        questionId: qId,
        text: extractQuestionText(source) || `Question #${qId}`,
        order: asNumber(source.order ?? source.orderNumber ?? source.order_number) ?? idx + 1,
        marks: asNumber(source.marks) ?? 1,
        correctOptionId: resolvedCorrectId,
        correctAnswerLabel: resolvedOpt?.label ?? explicitLabel ?? null,
        correctAnswerText: resolvedOpt?.text ?? explicitAnswerText ?? null,
        options,
      };
    })
    .sort((a, b) => a.order - b.order);

  // Fallback if endpoint returned a dictionary map like { correctAnswers: { "101": 1002 } }
  if (questions.length === 0) {
    const dict = asRecord(data.correctAnswers ?? data.correct_answers ?? data.answerKey ?? data.answers);
    for (const [key, val] of Object.entries(dict)) {
      const qId = parsePositiveInt(key);
      if (!qId) continue;
      const optId = parsePositiveInt(val);
      const valStr = asString(val);
      const lbl = valStr ? normalizeOptionLabel(valStr, 0) : null;
      questions.push({
        questionId: qId,
        text: `Question #${qId}`,
        order: questions.length + 1,
        marks: 1,
        correctOptionId: optId ?? null,
        correctAnswerLabel: lbl && /^[A-E]$/.test(lbl) ? lbl : null,
        correctAnswerText: !optId && valStr && !/^[A-E]$/i.test(valStr) ? valStr : null,
        options: [],
      });
    }
  }

  return {
    examId: parsePositiveInt(data.examId ?? data.exam_id) ?? numericId,
    stage: normalizeStage(data.stage ?? stage),
    questions,
  };
}

/**
 * PUT /api/v1/exams/{examId}/{stage}/answer-key
 * Replaces correct answers for a stage question set.
 */
export async function updateExamAnswerKey(
  examId: string | number,
  stage: ExamStage,
  answers: Array<{ questionId: number; correctOptionId: number }>
): Promise<unknown> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  return apiClient.put<unknown>(ENDPOINTS.EXAMS.ANSWER_KEY(numericId, stage), {
    answers,
  });
}

/**
 * GET /api/v1/exams/{examId}/my-results
 * Retrieves the authenticated mentee's examination results.
 */
export async function getMyExamResults(
  examId: string | number
): Promise<ExamStageResult[]> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  const res = await apiClient.get<unknown>(ENDPOINTS.EXAMS.MY_RESULTS(numericId));
  const unwrapped = unwrapData(res);
  const data = asRecord(unwrapped);
  const resultsRaw = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(data.results)
      ? data.results
      : Array.isArray(data.items)
        ? data.items
        : [];
  return resultsRaw.map((entry) => {
    const r = asRecord(entry);
    return {
      examId: parsePositiveInt(data.examId ?? data.exam_id ?? r.examId ?? r.exam_id) ?? numericId,
      stage: normalizeStage(r.stage),
      earnedMarks: asNumber(r.earnedMarks ?? r.earned_marks) ?? 0,
      totalMarks: asNumber(r.totalMarks ?? r.total_marks) ?? 0,
      percentage: asNumber(r.percentage) ?? 0,
      submittedAt: asString(r.submittedAt ?? r.submitted_at) ?? "",
    };
  });
}

export interface MenteePostTestAccessModuleStatus {
  moduleId: number;
  title: string;
  required: boolean;
  confirmed: boolean;
  completed: boolean;
  requiredResourceCount: number;
  completedRequiredResources: number;
}

export interface PostTestScoreSummary {
  earnedMarks: number;
  totalMarks: number;
  percentage: number;
}

export interface MenteePostTestAccessStatus {
  examId: number;
  menteeId: number;
  facilityId: number | null;
  cycleId: number | null;
  thematicAreaId: number | null;
  preTestSubmitted: boolean;
  requiredModules: {
    complete: boolean;
    requiredModuleCount: number;
    completedRequiredModuleCount: number;
    modules: MenteePostTestAccessModuleStatus[];
  };
  postTestPublished: boolean;
  postTestAuthorized: boolean;
  accessGranted: boolean;
  grantedAt: string | null;
  grantedByMentorId: number | null;
  eligibleToGrant: boolean;
  postTestSubmitted?: boolean;
  postTestScore?: PostTestScoreSummary | null;
  postTestCompletedAt?: string | null;
}

/**
 * GET /api/v1/exams/{examId}/mentees/{menteeId}/post-test-access
 * Reviews a mentee's PRE_TEST status and required module completion for POST_TEST unlocking.
 */
export async function getMenteePostTestAccessStatus(
  examId: string | number,
  menteeId: string | number
): Promise<MenteePostTestAccessStatus> {
  const numericExamId = parsePositiveInt(examId);
  const numericMenteeId = parsePositiveInt(menteeId);
  if (!numericExamId || !numericMenteeId) {
    throw new Error("Invalid examination or mentee ID.");
  }
  const res = await apiClient.get<unknown>(
    ENDPOINTS.EXAMS.POST_TEST_ACCESS(numericExamId, numericMenteeId)
  );
  const data = asRecord(unwrapData(res));
  const reqMods = asRecord(data.requiredModules);
  const modsList = asArray(reqMods.modules).map((m) => ({
    moduleId: parsePositiveInt(m.moduleId) ?? 0,
    title: asString(m.title) ?? "",
    required: asBoolean(m.required),
    confirmed: asBoolean(m.confirmed),
    completed: asBoolean(m.completed),
    requiredResourceCount: asNumber(m.requiredResourceCount) ?? 0,
    completedRequiredResources: asNumber(m.completedRequiredResources) ?? 0,
  }));

  return {
    examId: parsePositiveInt(data.examId) ?? numericExamId,
    menteeId: parsePositiveInt(data.menteeId) ?? numericMenteeId,
    facilityId: parsePositiveInt(data.facilityId),
    cycleId: parsePositiveInt(data.cycleId),
    thematicAreaId: parsePositiveInt(data.thematicAreaId),
    preTestSubmitted: asBoolean(data.preTestSubmitted),
    requiredModules: {
      complete: asBoolean(reqMods.complete),
      requiredModuleCount: asNumber(reqMods.requiredModuleCount) ?? modsList.length,
      completedRequiredModuleCount:
        asNumber(reqMods.completedRequiredModuleCount) ?? 0,
      modules: modsList,
    },
    postTestPublished: asBoolean(data.postTestPublished),
    postTestAuthorized: asBoolean(data.postTestAuthorized),
    accessGranted: asBoolean(data.accessGranted),
    grantedAt: asString(data.grantedAt),
    grantedByMentorId: parsePositiveInt(data.grantedByMentorId),
    eligibleToGrant: asBoolean(data.eligibleToGrant),
    postTestSubmitted:
      typeof (data.postTestSubmitted ?? data.post_test_submitted) === "boolean"
        ? asBoolean(data.postTestSubmitted ?? data.post_test_submitted)
        : undefined,
    postTestScore: (() => {
      const rawScore = data.postTestScore ?? data.post_test_score;
      if (rawScore && typeof rawScore === "object" && !Array.isArray(rawScore)) {
        const s = asRecord(rawScore);
        const pct = asNumber(s.percentage);
        if (pct === null) return null;
        return {
          earnedMarks: asNumber(s.earnedMarks ?? s.earned_marks) ?? 0,
          totalMarks: asNumber(s.totalMarks ?? s.total_marks) ?? 0,
          percentage: pct,
        };
      }
      const scalar = asNumber(rawScore);
      return scalar !== null
        ? { earnedMarks: scalar, totalMarks: 100, percentage: scalar }
        : null;
    })(),
    postTestCompletedAt: asString(
      data.postTestCompletedAt ?? data.post_test_completed_at
    ),
  };
}

/**
 * POST /api/v1/exams/{examId}/mentees/{menteeId}/grant-post-test-access
 * Grants an eligible mentee one-time access to take the POST_TEST exam.
 */
export async function grantMenteePostTestAccess(
  examId: string | number,
  menteeId: string | number
): Promise<{
  examId: number;
  menteeId: number;
  mentorId: number | null;
  grantedAt: string | null;
}> {
  const numericExamId = parsePositiveInt(examId);
  const numericMenteeId = parsePositiveInt(menteeId);
  if (!numericExamId || !numericMenteeId) {
    throw new Error("Invalid examination or mentee ID.");
  }
  const res = await apiClient.post<unknown>(
    ENDPOINTS.EXAMS.GRANT_POST_TEST_ACCESS(numericExamId, numericMenteeId)
  );
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("notifications:refresh"));
  }
  const data = asRecord(unwrapData(res));
  return {
    examId: parsePositiveInt(data.examId) ?? numericExamId,
    menteeId: parsePositiveInt(data.menteeId) ?? numericMenteeId,
    mentorId: parsePositiveInt(data.mentorId),
    grantedAt: asString(data.grantedAt),
  };
}

/**
 * POST / PUT /api/v1/exams/{examId}/question-sets/{questionSetId}/duration
 * Super Admin only. Configures (1-180 min) or updates duration for future attempts.
 */
export async function setExamQuestionSetDuration(
  examId: string | number,
  questionSetId: string | number,
  durationMinutes: number,
  options?: { isUpdate?: boolean }
): Promise<ExamDurationResult> {
  const numericExamId = parsePositiveInt(examId);
  const numericSetId = parsePositiveInt(questionSetId);
  if (!numericExamId || !numericSetId) {
    throw new Error("Valid examination and question-set IDs are required.");
  }
  const mins = Math.round(Number(durationMinutes));
  if (!Number.isInteger(mins) || mins < 1 || mins > 180) {
    throw new Error("Duration must be a whole number between 1 and 180 minutes.");
  }

  const endpoint = ENDPOINTS.EXAMS.QUESTION_SET_DURATION(numericExamId, numericSetId);
  const body = { durationMinutes: mins };

  let res: unknown;
  if (options?.isUpdate) {
    res = await apiClient.put<unknown>(endpoint, body);
  } else {
    try {
      res = await apiClient.post<unknown>(endpoint, body);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        res = await apiClient.put<unknown>(endpoint, body);
      } else {
        throw err;
      }
    }
  }

  const data = asRecord(unwrapData(res));
  return {
    examId: parsePositiveInt(data.examId) ?? numericExamId,
    questionSetId: parsePositiveInt(data.questionSetId) ?? numericSetId,
    stage: normalizeStage(data.stage),
    version: asNumber(data.version) ?? 1,
    durationMinutes: asNumber(data.durationMinutes) ?? mins,
  };
}

function normalizeAttemptStatus(value: unknown): "IN_PROGRESS" | "SUBMITTED" | "EXPIRED" {
  const upper = String(value ?? "").toUpperCase();
  if (upper === "SUBMITTED") return "SUBMITTED";
  if (upper === "EXPIRED") return "EXPIRED";
  return "IN_PROGRESS";
}

function isAttemptIdValidationError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status >= 400 &&
    err.status < 500 &&
    /attempt[_ ]?id/i.test(err.message)
  );
}

function rethrowWithAttemptContext(
  action: string,
  endpoint: string,
  err: unknown
): never {
  if (err instanceof ApiError && /attempt[_ ]?id/i.test(err.message)) {
    throw new ApiError(
      `${err.message} (Failed at ${action} ${endpoint})`,
      err.status,
      err.data
    );
  }
  throw err;
}

function normalizeAttemptPayload(
  rawPayload: unknown,
  fallbackExamId: number,
  fallbackStage?: ExamStage
): ExamAttemptResponsePayload {
  const data = asRecord(unwrapData(rawPayload));
  const nestedAttempt = asRecord(data.attempt);
  const rawAttempt =
    Object.keys(nestedAttempt).length > 0 ? nestedAttempt : data;
  const attemptId = parsePositiveInt(
    rawAttempt.id ??
      rawAttempt.attemptId ??
      rawAttempt.attempt_id ??
      data.attemptId ??
      data.attempt_id ??
      data.id
  );
  if (!attemptId) {
    throw new Error(
      "The server started the examination without returning a valid attempt ID."
    );
  }
  const stage = normalizeStage(rawAttempt.stage ?? data.stage ?? fallbackStage);

  const attempt: ExamAttemptSession = {
    id: attemptId,
    examId:
      parsePositiveInt(rawAttempt.examId ?? rawAttempt.exam_id ?? data.examId) ??
      fallbackExamId,
    menteeId:
      parsePositiveInt(rawAttempt.menteeId ?? rawAttempt.mentee_id) ?? 0,
    stage,
    questionSetId:
      parsePositiveInt(rawAttempt.questionSetId ?? rawAttempt.question_set_id) ??
      0,
    questionSetVersion:
      asNumber(rawAttempt.questionSetVersion ?? rawAttempt.question_set_version) ??
      1,
    status: normalizeAttemptStatus(rawAttempt.status),
    durationMinutes:
      asNumber(rawAttempt.durationMinutes ?? rawAttempt.duration_minutes) ?? 30,
    startedAt:
      asString(rawAttempt.startedAt ?? rawAttempt.started_at) ??
      new Date().toISOString(),
    deadlineAt:
      asString(rawAttempt.deadlineAt ?? rawAttempt.deadline_at) ??
      new Date().toISOString(),
    serverNow:
      asString(rawAttempt.serverNow ?? rawAttempt.server_now) ??
      new Date().toISOString(),
    remainingSeconds: Math.max(
      0,
      Math.floor(
        asNumber(rawAttempt.remainingSeconds ?? rawAttempt.remaining_seconds) ?? 0
      )
    ),
    submittedAt: asString(rawAttempt.submittedAt ?? rawAttempt.submitted_at),
    finalizedAt: asString(rawAttempt.finalizedAt ?? rawAttempt.finalized_at),
    timeSpentSeconds: asNumber(
      rawAttempt.timeSpentSeconds ?? rawAttempt.time_spent_seconds
    ),
  };

  const questions: ExamAttemptQuestion[] = asArray(data.questions)
    .map((entry, idx): ExamAttemptQuestion | null => {
      const qId = parsePositiveInt(entry.id ?? entry.questionId);
      const text = extractQuestionText(entry);
      if (!qId || !text) return null;
      const rawAns = entry.answer && typeof entry.answer === "object" ? asRecord(entry.answer) : null;
      const optId = rawAns ? parsePositiveInt(rawAns.optionId ?? rawAns.option_id) : null;
      const rev = rawAns ? asNumber(rawAns.revision) : null;

      return {
        id: qId,
        text,
        order: asNumber(entry.order) ?? idx + 1,
        marks: asNumber(entry.marks) ?? 1,
        options: normalizeOptions(entry),
        answer: optId
          ? { optionId: optId, revision: rev !== null ? Math.max(0, rev) : 1 }
          : null,
      };
    })
    .filter((q): q is ExamAttemptQuestion => q !== null)
    .sort((a, b) => a.order - b.order);

  const rawResult =
    data.result && typeof data.result === "object" ? asRecord(data.result) : null;
  const result: ExamStageResult | null = rawResult
    ? {
        examId: attempt.examId,
        stage,
        earnedMarks: asNumber(rawResult.earnedMarks) ?? 0,
        totalMarks: asNumber(rawResult.totalMarks) ?? 0,
        percentage: asNumber(rawResult.percentage) ?? 0,
        passed:
          typeof rawResult.passed === "boolean" ? rawResult.passed : undefined,
        submittedAt:
          attempt.submittedAt ?? attempt.finalizedAt ?? new Date().toISOString(),
      }
    : null;

  return { attempt, questions, result };
}

/**
 * POST /api/v1/exams/{examId}/attempts
 * Starts a new randomized attempt or resumes the existing in-progress attempt.
 */
export async function startExamAttempt(
  examId: string | number,
  stage: ExamStage
): Promise<ExamAttemptResponsePayload> {
  const numericExamId = parsePositiveInt(examId);
  if (!numericExamId) {
    throw new Error("Invalid examination ID.");
  }
  const endpoint = ENDPOINTS.EXAMS.ATTEMPTS(numericExamId);
  try {
    const res = await apiClient.post<unknown>(endpoint, {
      stage,
    });
    return normalizeAttemptPayload(res, numericExamId, stage);
  } catch (err) {
    rethrowWithAttemptContext("POST", endpoint, err);
  }
}

/**
 * GET /api/v1/exams/{examId}/attempts/{attemptId}
 * Retrieves/resumes an active attempt with persisted question/option order and saved answers.
 */
export async function getExamAttempt(
  examId: string | number,
  attemptId: string | number
): Promise<ExamAttemptResponsePayload> {
  const numericExamId = parsePositiveInt(examId);
  const numericAttemptId = parsePositiveInt(attemptId);
  if (!numericExamId || !numericAttemptId) {
    throw new Error("Invalid examination or attempt ID.");
  }
  const endpoint = ENDPOINTS.EXAMS.ATTEMPT_DETAIL(numericExamId, numericAttemptId);
  let res: unknown;
  try {
    res = await apiClient.get<unknown>(endpoint);
  } catch (err) {
    if (!isAttemptIdValidationError(err)) throw err;
    try {
      res = await apiClient.get<unknown>(endpoint, {
        params: { attempt_id: numericAttemptId, attemptId: numericAttemptId },
      });
    } catch (retryErr) {
      rethrowWithAttemptContext("GET", endpoint, retryErr);
    }
  }
  return normalizeAttemptPayload(res, numericExamId);
}

/**
 * PUT /api/v1/exams/{examId}/attempts/{attemptId}/answers/{questionId}
 * Saves a single answer using optimistic concurrency (expectedRevision).
 */
export async function saveExamAttemptAnswer(
  examId: string | number,
  attemptId: string | number,
  questionId: string | number,
  optionId: number,
  expectedRevision: number
): Promise<ExamAttemptAnswerSaveResult> {
  const numericExamId = parsePositiveInt(examId);
  const numericAttemptId = parsePositiveInt(attemptId);
  const numericQuestionId = parsePositiveInt(questionId);
  if (!numericExamId || !numericAttemptId || !numericQuestionId || !optionId) {
    throw new Error("Invalid attempt answer parameters.");
  }
  const body = {
    optionId: Number(optionId),
    expectedRevision: Math.max(0, Math.floor(expectedRevision)),
  };
  const endpoint = ENDPOINTS.EXAMS.ATTEMPT_ANSWER(
    numericExamId,
    numericAttemptId,
    numericQuestionId
  );
  let res: unknown;
  try {
    res = await apiClient.put<unknown>(endpoint, body);
  } catch (err) {
    if (!isAttemptIdValidationError(err)) throw err;
    try {
      res = await apiClient.put<unknown>(
        endpoint,
        { ...body, attempt_id: numericAttemptId },
        { params: { attempt_id: numericAttemptId } }
      );
    } catch (retryErr) {
      rethrowWithAttemptContext("PUT", endpoint, retryErr);
    }
  }
  const data = asRecord(unwrapData(res));
  return {
    attemptId:
      parsePositiveInt(data.attemptId ?? data.attempt_id) ?? numericAttemptId,
    questionId: parsePositiveInt(data.questionId ?? data.question_id) ?? numericQuestionId,
    optionId: parsePositiveInt(data.optionId ?? data.option_id) ?? optionId,
    revision: asNumber(data.revision) ?? expectedRevision + 1,
    savedAt: asString(data.savedAt ?? data.saved_at) ?? new Date().toISOString(),
  };
}

/**
 * GET /api/v1/exams/{examId}/attempts/{attemptId}/status
 * Checks server-side attempt status and remaining time (also triggers expiry finalization if past deadline).
 */
export async function getExamAttemptStatus(
  examId: string | number,
  attemptId: string | number,
  stage: ExamStage = "PRE_TEST"
): Promise<ExamAttemptStatusPayload> {
  const numericExamId = parsePositiveInt(examId);
  const numericAttemptId = parsePositiveInt(attemptId);
  if (!numericExamId || !numericAttemptId) {
    throw new Error("Invalid examination or attempt ID.");
  }
  const endpoint = ENDPOINTS.EXAMS.ATTEMPT_STATUS(numericExamId, numericAttemptId);
  let res: unknown;
  try {
    res = await apiClient.get<unknown>(endpoint);
  } catch (err) {
    if (!isAttemptIdValidationError(err)) throw err;
    try {
      res = await apiClient.get<unknown>(endpoint, {
        params: { attempt_id: numericAttemptId, attemptId: numericAttemptId },
      });
    } catch (retryErr) {
      rethrowWithAttemptContext("GET", endpoint, retryErr);
    }
  }
  const data = asRecord(unwrapData(res));
  const rawAttempt = asRecord(data.attempt);
  const rawResult =
    data.result && typeof data.result === "object" ? asRecord(data.result) : null;
  const submittedAt = asString(rawAttempt.submittedAt ?? rawAttempt.submitted_at);

  return {
    attemptId:
      parsePositiveInt(
        rawAttempt.id ??
          rawAttempt.attemptId ??
          rawAttempt.attempt_id ??
          data.attemptId ??
          data.attempt_id
      ) ?? numericAttemptId,
    status: normalizeAttemptStatus(rawAttempt.status),
    deadlineAt:
      asString(rawAttempt.deadlineAt ?? rawAttempt.deadline_at) ??
      new Date().toISOString(),
    remainingSeconds: Math.max(
      0,
      Math.floor(
        asNumber(rawAttempt.remainingSeconds ?? rawAttempt.remaining_seconds) ?? 0
      )
    ),
    submittedAt,
    timeSpentSeconds: asNumber(
      rawAttempt.timeSpentSeconds ?? rawAttempt.time_spent_seconds
    ),
    result: rawResult
      ? {
          examId: numericExamId,
          stage,
          earnedMarks: asNumber(rawResult.earnedMarks ?? rawResult.earned_marks) ?? 0,
          totalMarks: asNumber(rawResult.totalMarks ?? rawResult.total_marks) ?? 0,
          percentage: asNumber(rawResult.percentage) ?? 0,
          passed:
            typeof rawResult.passed === "boolean" ? rawResult.passed : undefined,
          submittedAt: submittedAt ?? new Date().toISOString(),
        }
      : null,
  };
}

/**
 * POST /api/v1/exams/{examId}/attempts/{attemptId}/submit
 * Finalizes and scores an active examination attempt (with compatibility fallback to POST /exams/{examId}/submit).
 */
export async function submitExamAttempt(
  examId: string | number,
  attemptId: string | number,
  stage: ExamStage
): Promise<ExamStageResult> {
  const numericExamId = parsePositiveInt(examId);
  const numericAttemptId = parsePositiveInt(attemptId);
  if (!numericExamId || !numericAttemptId) {
    throw new Error("Invalid examination or attempt ID.");
  }

  const attemptSubmitEndpoint = ENDPOINTS.EXAMS.ATTEMPT_SUBMIT(
    numericExamId,
    numericAttemptId
  );
  const compatSubmitEndpoint = ENDPOINTS.EXAMS.SUBMIT(numericExamId);

  let res: unknown;
  try {
    res = await apiClient.post<unknown>(attemptSubmitEndpoint);
  } catch (err) {
    if (!isAttemptIdValidationError(err)) throw err;
    try {
      res = await apiClient.post<unknown>(attemptSubmitEndpoint, {
        attempt_id: numericAttemptId,
      });
    } catch (secondErr) {
      if (!isAttemptIdValidationError(secondErr)) throw secondErr;
      try {
        res = await apiClient.post<unknown>(compatSubmitEndpoint, {
          attemptId: numericAttemptId,
        });
      } catch (thirdErr) {
        if (!isAttemptIdValidationError(thirdErr)) throw thirdErr;
        try {
          res = await apiClient.post<unknown>(compatSubmitEndpoint, {
            attempt_id: numericAttemptId,
          });
        } catch (finalErr) {
          rethrowWithAttemptContext("POST", attemptSubmitEndpoint, finalErr);
        }
      }
    }
  }

  const data = asRecord(unwrapData(res));
  const rawResult = asRecord(data.result);
  return {
    examId: numericExamId,
    stage,
    earnedMarks: asNumber(rawResult.earnedMarks ?? rawResult.earned_marks) ?? 0,
    totalMarks: asNumber(rawResult.totalMarks ?? rawResult.total_marks) ?? 0,
    percentage: asNumber(rawResult.percentage) ?? 0,
    passed: typeof rawResult.passed === "boolean" ? rawResult.passed : undefined,
    submittedAt:
      asString(
        data.submittedAt ??
          data.submitted_at ??
          data.finalizedAt ??
          data.finalized_at
      ) ?? new Date().toISOString(),
  };
}

/**
 * GET /api/v1/exams/{examId}/POST_TEST/review
 * Mentee only. Opens the authenticated mentee's POST_TEST answer review ONCE (permanently consumes access).
 */
export async function getPostTestReview(
  examId: string | number
): Promise<ExamStageResult> {
  const numericExamId = parsePositiveInt(examId);
  if (!numericExamId) {
    throw new Error("Invalid examination ID.");
  }
  const res = await apiClient.get<unknown>(ENDPOINTS.EXAMS.POST_TEST_REVIEW(numericExamId));
  const data = asRecord(unwrapData(res));
  const rawResult = asRecord(data.result);
  const rawQuestions = asArray(data.questions);

  const questionResults: ExamSubmittedQuestionResult[] = rawQuestions
    .map((entry): ExamSubmittedQuestionResult | null => {
      const qId = parsePositiveInt(entry.questionId ?? entry.id);
      if (!qId) return null;
      const sel =
        entry.selectedAnswer && typeof entry.selectedAnswer === "object"
          ? asRecord(entry.selectedAnswer)
          : null;
      const cor = asRecord(entry.correctAnswer);
      const selectedOptionId = sel ? parsePositiveInt(sel.optionId ?? sel.id) : null;
      const correctOptionId = parsePositiveInt(cor.optionId ?? cor.id);
      const isCorrectRaw = entry.isCorrect;
      const marks = asNumber(entry.marks) ?? 1;
      const isCorrect =
        typeof isCorrectRaw === "boolean"
          ? isCorrectRaw
          : String(entry.status ?? "").toUpperCase() === "CORRECT"
            ? true
            : String(entry.status ?? "").toUpperCase() === "INCORRECT"
              ? false
              : null;

      return {
        questionId: qId,
        selectedOptionId,
        correctOptionId,
        correctAnswerLabel: asString(cor.label),
        correctAnswerText: asString(cor.text),
        isCorrect,
        earnedMarks: isCorrect === true ? marks : isCorrect === false ? 0 : null,
        maxMarks: marks,
      };
    })
    .filter((q): q is ExamSubmittedQuestionResult => q !== null);

  return {
    examId: parsePositiveInt(data.examId) ?? numericExamId,
    stage: "POST_TEST",
    earnedMarks: asNumber(rawResult.earnedMarks) ?? 0,
    totalMarks: asNumber(rawResult.totalMarks) ?? 0,
    percentage: asNumber(rawResult.percentage) ?? 0,
    passed: typeof rawResult.passed === "boolean" ? rawResult.passed : undefined,
    submittedAt: new Date().toISOString(),
    questionResults,
  };
}
