import { apiClient } from "@/lib/api-client";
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
  version: number;
  totalQuestions: number;
  totalMarks: number;
  isPublished: boolean;
  isAuthorized: boolean;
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
  submittedAt: string;
  questionResults?: ExamSubmittedQuestionResult[];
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
    return [base];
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

    const existing = byStage.get(stageVal);
    if (!existing || ver >= existing.version) {
      byStage.set(stageVal, {
        ...base,
        stage: stageVal,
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
  const matchingStageSet =
    questionSetsArr.find((s) => normalizeStage(s.stage) === targetStage) ??
    (!stage ? questionSetsArr[0] : undefined);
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
 * GET /api/v1/exams/questions?stage=PRE_TEST|POST_TEST&cycle_id=...&thematic_area_id=...
 * Retrieves published and authorized examination questions for the authenticated mentee.
 */
export async function getExamQuestions(params: {
  stage: ExamStage;
  cycleId: number;
  thematicAreaId: number;
}): Promise<ExamQuestionsBank> {
  const res = await apiClient.get<unknown>(ENDPOINTS.EXAMS.QUESTIONS, {
    params: {
      stage: params.stage,
      cycle_id: params.cycleId,
      thematic_area_id: params.thematicAreaId,
    },
  });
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

  const summary = normalizeExamSummary(Object.keys(examRec).length > 0 ? examRec : data);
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
 * POST /api/v1/exams/{examId}/submit
 * Submits the authenticated mentee's answers for PRE_TEST or POST_TEST.
 */
export async function submitExamStage(
  examId: string | number,
  stage: ExamStage,
  answers: ExamSubmissionAnswer[]
): Promise<ExamStageResult> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  if (!answers || answers.length === 0) {
    throw new Error("Please select an answer before submitting.");
  }
  const res = await apiClient.post<unknown>(ENDPOINTS.EXAMS.SUBMIT(numericId), {
    stage,
    answers,
  });
  const data = asRecord(unwrapData(res));
  const rawBreakdown = asArray(
    data.questionResults ??
      data.question_results ??
      data.results ??
      data.breakdown ??
      data.gradedAnswers ??
      data.graded_answers ??
      data.items
  );
  const questionResults: ExamSubmittedQuestionResult[] = rawBreakdown
    .map((entry): ExamSubmittedQuestionResult | null => {
      const qId = parsePositiveInt(
        entry.questionId ?? entry.question_id ?? entry.id
      );
      if (!qId) return null;
      const selectedOptionId = parsePositiveInt(
        entry.selectedOptionId ??
          entry.selected_option_id ??
          entry.optionId ??
          entry.option_id
      );
      const correctOptionId = parsePositiveInt(
        entry.correctOptionId ??
          entry.correct_option_id ??
          entry.answerOptionId ??
          entry.answer_option_id
      );
      const isCorrectRaw =
        entry.isCorrect ?? entry.is_correct ?? entry.correct;
      const isCorrect =
        typeof isCorrectRaw === "boolean"
          ? isCorrectRaw
          : selectedOptionId && correctOptionId
          ? selectedOptionId === correctOptionId
          : null;
      const rawLabel = asString(
        entry.correctAnswerLabel ??
          entry.correct_answer_label ??
          entry.correctOptionLabel ??
          entry.correct_option_label ??
          entry.correctAnswer
      );
      return {
        questionId: qId,
        selectedOptionId,
        correctOptionId,
        correctAnswerLabel: rawLabel ? normalizeOptionLabel(rawLabel, 0) : null,
        correctAnswerText: asString(
          entry.correctAnswerText ??
            entry.correct_answer_text ??
            entry.correctOptionText ??
            entry.correct_option_text
        ),
        isCorrect,
        earnedMarks: asNumber(entry.earnedMarks ?? entry.earned_marks),
        maxMarks: asNumber(entry.maxMarks ?? entry.max_marks ?? entry.marks),
      };
    })
    .filter((item): item is ExamSubmittedQuestionResult => item !== null);

  return {
    examId: parsePositiveInt(data.examId) ?? numericId,
    stage: normalizeStage(data.stage ?? stage),
    earnedMarks: asNumber(data.earnedMarks) ?? 0,
    totalMarks: asNumber(data.totalMarks) ?? 0,
    percentage: asNumber(data.percentage) ?? 0,
    submittedAt: asString(data.submittedAt) ?? new Date().toISOString(),
    questionResults: questionResults.length > 0 ? questionResults : undefined,
  };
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
  const data = asRecord(unwrapData(res));
  const resultsRaw = Array.isArray(data.results) ? data.results : [];
  return resultsRaw.map((entry) => {
    const r = asRecord(entry);
    return {
      examId: parsePositiveInt(data.examId) ?? numericId,
      stage: normalizeStage(r.stage),
      earnedMarks: asNumber(r.earnedMarks) ?? 0,
      totalMarks: asNumber(r.totalMarks) ?? 0,
      percentage: asNumber(r.percentage) ?? 0,
      submittedAt: asString(r.submittedAt) ?? "",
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
  postTestScore?: number | null;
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
    postTestScore: asNumber(data.postTestScore ?? data.post_test_score),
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
