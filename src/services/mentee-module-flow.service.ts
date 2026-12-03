import { apiClient, ApiError } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import {
  getExamQuestions,
  type ExamQuestion,
  type ExamStage,
} from "@/services/exams.service";
import { parsePositiveInt } from "@/services/learning.service";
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
  completionPercentage: number;
  examsNotice: string | null;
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

function mapExamQuestions(questions: ExamQuestion[]): StageExamQuestion[] {
  return questions.map((q) => ({
    id: q.id,
    prompt: q.text,
    order: q.order,
    marks: q.marks,
    options: q.options.map((opt) => ({
      id: opt.id,
      label: opt.label,
      text: opt.text,
    })),
  }));
}

async function resolveMenteeContextScope(
  initialThematicAreaId: number | null
): Promise<{
  menteeId: number | null;
  cycleId: number | null;
  thematicAreaId: number | null;
}> {
  try {
    const meRes = await apiClient.get<unknown>("/api/v1/users/me");
    const meRec = asRecord(unwrapData(meRes));
    const menteeId = parsePositiveInt(meRec.id ?? meRec.userId ?? meRec.user_id);
    if (!menteeId) {
      return {
        menteeId: null,
        cycleId: null,
        thematicAreaId: initialThematicAreaId,
      };
    }

    const assignRes = await apiClient.get<unknown>(
      ENDPOINTS.ASSIGNMENTS.MENTEE_ASSIGNMENTS(menteeId)
    );
    const assignments = extractList(assignRes);

    let fallbackCycleId: number | null = null;
    let fallbackAreaId: number | null = initialThematicAreaId;

    for (const assignment of assignments) {
      const status = String(assignment.status ?? "").toLowerCase();
      const isActive =
        status === "active" ||
        status === "in_progress" ||
        status === "approved" ||
        status === "";
      const cycle = asRecord(assignment.cycle ?? assignment.mentorshipCycle);
      const areaObj = asRecord(assignment.thematicArea ?? assignment.thematic_area);
      const cId = parsePositiveInt(
        assignment.cycleId ?? assignment.cycle_id ?? cycle.id
      );
      const aId = parsePositiveInt(
        assignment.thematicAreaId ?? assignment.thematic_area_id ?? areaObj.id
      );

      if (!cId) continue;

      if (initialThematicAreaId && aId === initialThematicAreaId && isActive) {
        return {
          menteeId,
          cycleId: cId,
          thematicAreaId: initialThematicAreaId,
        };
      }
      if (isActive && !fallbackCycleId) {
        fallbackCycleId = cId;
        fallbackAreaId = fallbackAreaId ?? aId;
      } else if (!fallbackCycleId) {
        fallbackCycleId = cId;
        fallbackAreaId = fallbackAreaId ?? aId;
      }
    }

    return {
      menteeId,
      cycleId: fallbackCycleId,
      thematicAreaId: fallbackAreaId,
    };
  } catch {
    return {
      menteeId: null,
      cycleId: null,
      thematicAreaId: initialThematicAreaId,
    };
  }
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
  }
): Promise<MenteeModuleFlowContext> {
  const moduleId = parsePositiveInt(moduleIdInput) ?? 0;
  const initialThematicAreaId = parsePositiveInt(options?.thematicAreaId);

  const { menteeId, cycleId, thematicAreaId } =
    await resolveMenteeContextScope(initialThematicAreaId);
  const cycleParams = cycleId ? { cycleId } : undefined;

  const canQueryExams = Boolean(cycleId && thematicAreaId);

  const [
    progressOutcome,
    myResourcesOutcome,
    assessmentsOutcome,
    preExamOutcome,
    postExamOutcome,
  ] = await Promise.allSettled([
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(moduleId), {
      params: cycleParams,
    }),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_RESOURCES),
    apiClient.get<unknown>(ENDPOINTS.ASSESSMENTS.BASE),
    canQueryExams
      ? getExamQuestions({
          stage: "PRE_TEST",
          cycleId: cycleId as number,
          thematicAreaId: thematicAreaId as number,
        })
      : Promise.resolve(null),
    canQueryExams
      ? getExamQuestions({
          stage: "POST_TEST",
          cycleId: cycleId as number,
          thematicAreaId: thematicAreaId as number,
        })
      : Promise.resolve(null),
  ]);

  // Fallback to MY_MODULE_DETAIL if MY_MODULE_PROGRESS failed
  let progressData = asRecord(
    progressOutcome.status === "fulfilled" ? unwrapData(progressOutcome.value) : {}
  );
  if (Object.keys(progressData).length === 0) {
    try {
      const fallbackProgress = await apiClient.get<unknown>(
        ENDPOINTS.LEARNING.MY_MODULE_DETAIL(moduleId),
        { params: cycleParams }
      );
      progressData = asRecord(unwrapData(fallbackProgress));
    } catch {
      // No prior progress recorded
    }
  }

  const completedIdsSet = new Set<string>();
  const progressResources = asArray(progressData.resources);
  for (const res of progressResources) {
    const resId = parsePositiveInt(res.id ?? res.resourceId ?? res.resource_id);
    if (resId && asBoolean(res.completed) === true) {
      completedIdsSet.add(String(resId));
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

  let pretestExam: StageExamBank | null = null;
  let postTestExam: StageExamBank | null = null;
  let examsNotice: string | null = null;

  if (preExamOutcome.status === "fulfilled" && preExamOutcome.value) {
    const bank = preExamOutcome.value;
    pretestExam = {
      id: bank.id,
      stage: "PRE_TEST",
      title: bank.title,
      cycleId: bank.cycleId,
      thematicAreaId: bank.thematicAreaId,
      version: bank.version,
      totalQuestions: bank.totalQuestions,
      totalMarks: bank.totalMarks,
      canSubmit: false,
      questions: mapExamQuestions(bank.questions),
    };
  } else if (preExamOutcome.status === "rejected") {
    const reason = preExamOutcome.reason;
    if (reason instanceof ApiError && reason.status !== 404) {
      examsNotice = reason.message;
    }
  }

  if (postExamOutcome.status === "fulfilled" && postExamOutcome.value) {
    const bank = postExamOutcome.value;
    postTestExam = {
      id: bank.id,
      stage: "POST_TEST",
      title: bank.title,
      cycleId: bank.cycleId,
      thematicAreaId: bank.thematicAreaId,
      version: bank.version,
      totalQuestions: bank.totalQuestions,
      totalMarks: bank.totalMarks,
      canSubmit: false,
      questions: mapExamQuestions(bank.questions),
    };
  } else if (postExamOutcome.status === "rejected" && !examsNotice) {
    const reason = postExamOutcome.reason;
    if (reason instanceof ApiError && reason.status !== 404) {
      examsNotice = reason.message;
    }
  }

  if (!canQueryExams && !examsNotice) {
    examsNotice =
      "Assign this mentee to a mentorship cycle and thematic area to retrieve /api/v1/exams/questions.";
  }

  // Resolve assessments record & scores
  let assessmentId: number | null = null;
  let pretestScore: number | null = null;
  let postTestScore: number | null = null;
  let practicalScore: number | null = null;
  let assessmentLifecycle: string | null = null;
  let pretestCompletedAt: string | null = null;
  let postTestCompletedAt: string | null = null;

  if (assessmentsOutcome.status === "fulfilled") {
    const assessmentsList = extractList(assessmentsOutcome.value);
    const matched =
      assessmentsList.find((a) => {
        const aCycle = parsePositiveInt(a.cycleId ?? a.cycle_id);
        const aArea = parsePositiveInt(a.thematicAreaId ?? a.thematic_area_id);
        if (cycleId && thematicAreaId) return aCycle === cycleId && aArea === thematicAreaId;
        if (thematicAreaId) return aArea === thematicAreaId;
        if (cycleId) return aCycle === cycleId;
        return true;
      }) ?? assessmentsList[0];

    if (matched) {
      assessmentId = parsePositiveInt(matched.id);
      pretestScore = asNumber(matched.preTestScore ?? matched.pre_test_score);
      postTestScore = asNumber(
        matched.postTestScore ??
          matched.post_test_score ??
          matched.theoryScore ??
          matched.theory_score
      );
      practicalScore = asNumber(matched.practicalScore ?? matched.practical_score);
      assessmentLifecycle = asString(matched.status ?? matched.lifecycle_state);
      pretestCompletedAt = asString(matched.preTestCompletedAt ?? matched.pre_test_completed_at);
      postTestCompletedAt = asString(matched.postTestCompletedAt ?? matched.post_test_completed_at);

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
          pretestScore = asNumber(preComp.score) ?? pretestScore;
          postTestScore = asNumber(postComp.score) ?? postTestScore;
          practicalScore = asNumber(pracComp.score) ?? practicalScore;
          assessmentLifecycle = asString(eligData.lifecycle_state) ?? assessmentLifecycle;
        } catch {
          // Certificate eligibility optional
        }
      }
    }
  }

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

  return {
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
    completionPercentage,
    examsNotice,
  };
}

export async function markModuleMaterialComplete(
  moduleId: string | number,
  contentId: string | number
): Promise<{ success: boolean }> {
  const numericModuleId = parsePositiveInt(moduleId);
  const numericContentId = parsePositiveInt(contentId);

  if (numericModuleId && numericContentId) {
    try {
      await apiClient.post<unknown>(
        ENDPOINTS.LEARNING.MY_MODULE_CONTENT_COMPLETE(numericModuleId, numericContentId)
      );
      return { success: true };
    } catch {
      // Fallback to MY_RESOURCE_COMPLETE if contentId is a standalone resource assignment
    }
  }

  await apiClient.post<unknown>(ENDPOINTS.LEARNING.MY_RESOURCE_COMPLETE(contentId));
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

  const res = await apiClient.post<unknown>(
    ENDPOINTS.LEARNING.MY_MODULE_CONFIRM_COMPLETION(numericModuleId),
    undefined,
    { params: cycleId ? { cycleId } : undefined }
  );
  const rec = asRecord(res);
  return {
    success: true,
    message:
      asString(rec.message) ??
      "Module training completion confirmed. Your mentor has been notified.",
  };
}
