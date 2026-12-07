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
  const rec = asRecord(payload);
  return rec.data !== undefined ? rec.data : payload;
}

function normalizeStage(value: unknown): ExamStage {
  const raw = String(value ?? "").toUpperCase().replace(/[\s-]+/g, "_");
  return raw === "POST_TEST" || raw.includes("POST") ? "POST_TEST" : "PRE_TEST";
}

function normalizeOptions(rawQuestion: RawRecord): ExamOption[] {
  return asArray(rawQuestion.options)
    .map((opt, idx) => ({
      id: parsePositiveInt(opt.id) ?? idx + 1,
      label: (asString(opt.label ?? opt.option_key) ?? String.fromCharCode(65 + idx)).toUpperCase(),
      text: asString(opt.text ?? opt.option_text) ?? "",
    }))
    .filter((opt) => opt.text.length > 0);
}

function normalizeQuestions(rawQuestions: unknown): ExamQuestion[] {
  return asArray(rawQuestions)
    .map((q, idx) => ({
      id: parsePositiveInt(q.id) ?? idx + 1,
      text: asString(q.text ?? q.prompt ?? q.questionText ?? q.question_text) ?? "",
      type: asString(q.type) ?? undefined,
      order: asNumber(q.order ?? q.orderNumber) ?? idx + 1,
      marks: asNumber(q.marks) ?? 1,
      options: normalizeOptions(q),
    }))
    .filter((q) => q.text.length > 0 && q.options.length > 0)
    .sort((a, b) => a.order - b.order);
}

function normalizeExamSummary(rawPayload: unknown): ExamSummary | null {
  const raw = asRecord(rawPayload);
  const id = parsePositiveInt(raw.id ?? raw.examId ?? raw.exam_id);
  if (!id) return null;

  const thematicObj = asRecord(raw.thematicArea);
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

/**
 * GET /api/v1/exams
 * Lists examinations for Super Admin or Facility Admin.
 */
export async function listExams(): Promise<ExamSummary[]> {
  const res = await apiClient.get<unknown>(ENDPOINTS.EXAMS.BASE);
  const unwrapped = unwrapData(res);
  const list = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(asRecord(unwrapped).items)
      ? (asRecord(unwrapped).items as unknown[])
      : [];

  return list
    .map((item) => normalizeExamSummary(item))
    .filter((item): item is ExamSummary => item !== null);
}

/**
 * GET /api/v1/exams/{examId}
 * Retrieves examination metadata, ordered questions, and ordered options by ID.
 */
export async function getExam(examId: string | number): Promise<ExamDetail> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  const res = await apiClient.get<unknown>(ENDPOINTS.EXAMS.DETAIL(numericId));
  const data = unwrapData(res);
  const summary = normalizeExamSummary(data);
  if (!summary) {
    throw new Error("Examination record not found.");
  }
  const rec = asRecord(data);
  const questions = normalizeQuestions(rec.questions);
  return {
    ...summary,
    totalQuestions: summary.totalQuestions || questions.length,
    questions,
  };
}

export const getExamDetails = getExam;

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
    title:
      asString(data.title) ??
      (params.stage === "PRE_TEST" ? "Baseline Pre-Examination" : "Comprehensive Post-Examination"),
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
 * POST /api/v1/exams/{examId}/publish
 * Super Admin only. Marks an imported examination as published.
 */
export async function publishExam(examId: string | number): Promise<ExamSummary> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  const res = await apiClient.post<unknown>(ENDPOINTS.EXAMS.PUBLISH(numericId));
  const summary = normalizeExamSummary(unwrapData(res));
  if (!summary) {
    throw new Error("Failed to parse published examination response.");
  }
  return summary;
}

/**
 * POST /api/v1/exams/{examId}/authorize
 * Super Admin only. Authorizes an imported examination for mentee access.
 */
export async function authorizeExam(examId: string | number): Promise<ExamSummary> {
  const numericId = parsePositiveInt(examId);
  if (!numericId) {
    throw new Error("Invalid examination ID.");
  }
  const res = await apiClient.post<unknown>(ENDPOINTS.EXAMS.AUTHORIZE(numericId));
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
  const summary = normalizeExamSummary(data);
  if (!summary) {
    throw new Error("Failed to parse imported examination response.");
  }
  const importSummary = asRecord(asRecord(data).importSummary);
  return {
    ...summary,
    questionsCreated: asNumber(importSummary.questionsCreated) ?? summary.totalQuestions,
    optionsPerQuestion: asNumber(importSummary.optionsPerQuestion) ?? 4,
  };
}

/**
 * GET /api/v1/cycles
 * Fetches available mentorship cycles for selecting exam import targets.
 */
export async function listExamCycles(): Promise<ExamCycleOption[]> {
  const res = await apiClient.get<unknown>(ENDPOINTS.CYCLES.BASE);
  const unwrapped = unwrapData(res);
  const unwrappedRec = asRecord(unwrapped);
  const rawList = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(unwrappedRec.items)
      ? unwrappedRec.items
      : Array.isArray(unwrappedRec.cycles)
        ? unwrappedRec.cycles
        : Array.isArray(unwrappedRec.data)
          ? unwrappedRec.data
          : [];

  return rawList.reduce<ExamCycleOption[]>((acc, entry) => {
    const rec = asRecord(entry);
    const id = parsePositiveInt(rec.id ?? rec._id);
    if (!id) return acc;
    const status = asString(rec.status);
    acc.push({
      id,
      name: asString(rec.name) ?? asString(rec.title) ?? `Cycle #${id}`,
      ...(status ? { status } : {}),
    });
    return acc;
  }, []);
}

/**
 * Resolves the explicit cycle ID or selects the first active mentorship cycle from the backend.
 */
export async function resolveActiveCycleId(preferredCycleId?: number | string | null): Promise<number> {
  const explicitId = parsePositiveInt(preferredCycleId);
  if (explicitId) {
    return explicitId;
  }

  const cycles = await listExamCycles();
  if (cycles.length === 0) {
    throw new Error(
      "No mentorship cycles exist yet. Please create an active Mentorship Cycle before uploading an examination CSV."
    );
  }

  const active = cycles.find(
    (c) => String(c.status || "").toLowerCase() === "active"
  );
  return (active ?? cycles[0]).id;
}

/**
 * High-level helper: Imports a single CSV containing both questions and answer keys,
 * creating, publishing, and authorizing both PRE_TEST and POST_TEST stages for the thematic area & cycle.
 */
export async function importUnifiedCourseExam(
  file: File,
  meta: {
    title: string;
    description?: string;
    thematic_area_id: number;
    cycle_id?: number;
  }
): Promise<{ preTest?: ImportExamCsvResult; postTest?: ImportExamCsvResult; cycleId: number; message: string }> {
  const resolvedAreaId = parsePositiveInt(meta.thematic_area_id);
  if (!resolvedAreaId) {
    throw new Error("Please select a valid Thematic Area / Module before uploading an examination.");
  }

  const cycleId = await resolveActiveCycleId(meta.cycle_id);
  const results: {
    preTest?: ImportExamCsvResult;
    postTest?: ImportExamCsvResult;
    cycleId: number;
    message: string;
  } = {
    cycleId,
    message: "Exam imported successfully",
  };

  const preRes = await importExamFromCsv({
    title: `${meta.title} - Pre-Test`,
    description: meta.description,
    stage: "PRE_TEST",
    thematicAreaId: resolvedAreaId,
    cycleId,
    file,
  });
  results.preTest = preRes;

  if (preRes?.id) {
    await publishExam(preRes.id).catch((e) => console.warn("Failed to auto-publish pre-test:", e));
    await authorizeExam(preRes.id).catch((e) => console.warn("Failed to auto-authorize pre-test:", e));
  }

  const postRes = await importExamFromCsv({
    title: `${meta.title} - Post-Test`,
    description: meta.description,
    stage: "POST_TEST",
    thematicAreaId: resolvedAreaId,
    cycleId,
    file,
  });
  results.postTest = postRes;

  if (postRes?.id) {
    await publishExam(postRes.id).catch((e) => console.warn("Failed to auto-publish post-test:", e));
    await authorizeExam(postRes.id).catch((e) => console.warn("Failed to auto-authorize post-test:", e));
  }

  results.message = `Successfully imported and activated Course Examination (${preRes.totalQuestions || "multiple"} questions).`;
  return results;
}

/**
 * Generates and triggers download of a standardized CSV template for clinical examinations.
 */
export function downloadSampleExamCsv(): void {
  const sampleCsvContent = `question,option_a,option_b,option_c,option_d,correct_answer,marks
"What is the first-line uterotonic recommended for Active Management of Third Stage of Labor (AMTSL)?","Oxytocin 10 IU IM","Misoprostol 800 mcg sublingual","Methylergonovine 0.2 mg IM","Tranexamic Acid 1g IV","A",1
"During neonatal resuscitation, at what heart rate should chest compressions be initiated?","Heart rate below 100 bpm","Heart rate below 60 bpm despite 30 seconds of effective ventilation","Heart rate below 80 bpm","Heart rate below 40 bpm","B",1
"Which severe feature indicates immediate magnesium sulfate administration in pre-eclampsia?","Diastolic BP 85 mmHg","Trace proteinuria","Systolic BP >= 160 mmHg or intractable severe headache","Serum creatinine 0.8 mg/dL","C",1
"What is the recommended ratio of chest compressions to ventilations in newborn resuscitation?","3 compressions to 1 ventilation (3:1)","15 compressions to 2 ventilations (15:2)","30 compressions to 2 ventilations (30:2)","5 compressions to 1 ventilation (5:1)","A",1
"What is the WHO-recommended dose and route of magnesium sulfate loading dose for eclampsia?","4g IV over 10-15 minutes plus 10g IM (5g in each buttock)","2g IV push","10g IV infusion over 1 hour","5g IM single dose","A",1`;

  const blob = new Blob([sampleCsvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", "clinical_exam_template.csv");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
