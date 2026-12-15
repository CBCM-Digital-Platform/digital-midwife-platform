import { apiClient, ApiError } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import {
  getExamQuestions,
  getMyExamResults,
  type ExamQuestion,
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

async function fetchStageExamAcrossCycles(
  stage: ExamStage,
  candidateCycleIds: number[],
  thematicAreaId: number | null
): Promise<{
  bank: Awaited<ReturnType<typeof getExamQuestions>> | null;
  matchedCycleId: number | null;
  lastError: unknown;
}> {
  if (!thematicAreaId || candidateCycleIds.length === 0) {
    return { bank: null, matchedCycleId: null, lastError: null };
  }

  let lastError: unknown = null;
  for (const cId of candidateCycleIds) {
    try {
      const bank = await getExamQuestions({
        stage,
        cycleId: cId,
        thematicAreaId,
      });
      return { bank, matchedCycleId: cId, lastError: null };
    } catch (err: unknown) {
      lastError = err;
    }
  }
  return { bank: null, matchedCycleId: null, lastError };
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

  const canQueryExams = Boolean(candidateCycleIds.length > 0 && thematicAreaId);

  const [
    progressOutcome,
    resourcesProgressOutcome,
    myResourcesOutcome,
    assessmentsOutcome,
    preExamOutcome,
    postExamOutcome,
  ] = await Promise.allSettled([
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_PROGRESS(moduleId), {
      params: cycleParams,
    }),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULE_RESOURCES_PROGRESS(moduleId), {
      params: cycleParams,
    }),
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_RESOURCES),
    apiClient.get<unknown>(ENDPOINTS.ASSESSMENTS.BASE),
    canQueryExams
      ? fetchStageExamAcrossCycles("PRE_TEST", candidateCycleIds, thematicAreaId)
      : Promise.resolve(null),
    canQueryExams
      ? fetchStageExamAcrossCycles("POST_TEST", candidateCycleIds, thematicAreaId)
      : Promise.resolve(null),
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

  let pretestExam: StageExamBank | null = null;
  let postTestExam: StageExamBank | null = null;
  let examsNotice: string | null = null;

  if (preExamOutcome.status === "fulfilled" && preExamOutcome.value?.bank) {
    const bank = preExamOutcome.value.bank;
    cycleId = preExamOutcome.value.matchedCycleId ?? cycleId;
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
  } else {
    const reason =
      preExamOutcome.status === "fulfilled"
        ? preExamOutcome.value?.lastError
        : preExamOutcome.reason;
    if (reason instanceof ApiError && reason.status !== 404) {
      examsNotice = reason.message;
    } else if (canQueryExams) {
      examsNotice = `No published & authorized PRE_TEST exam matched Cycle ${candidateCycleIds.join(", ")} and Thematic Area #${thematicAreaId}. Ask your Super Admin to confirm the exam is both Published and Authorized for this cycle.`;
    }
  }

  if (postExamOutcome.status === "fulfilled" && postExamOutcome.value?.bank) {
    const bank = postExamOutcome.value.bank;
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
  } else if (!examsNotice) {
    const reason =
      postExamOutcome.status === "fulfilled"
        ? postExamOutcome.value?.lastError
        : postExamOutcome.reason;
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

  const preExamError =
    preExamOutcome.status === "fulfilled"
      ? preExamOutcome.value?.lastError
      : preExamOutcome.reason;
  if (
    !pretestExam &&
    preExamError instanceof ApiError &&
    /(already|submitted|completed)/i.test(preExamError.message)
  ) {
    pretestCompletedAt = "submitted";
  }

  let matchedAssessment: RawRecord | undefined;
  if (assessmentsOutcome.status === "fulfilled") {
    const assessmentsList = extractList(assessmentsOutcome.value);
    matchedAssessment =
      assessmentsList.find((a) => {
        const aCycle = parsePositiveInt(a.cycleId ?? a.cycle_id);
        const aArea = parsePositiveInt(a.thematicAreaId ?? a.thematic_area_id);
        if (cycleId && thematicAreaId) return aCycle === cycleId && aArea === thematicAreaId;
        if (thematicAreaId) return aArea === thematicAreaId;
        if (cycleId) return aCycle === cycleId;
        return true;
      }) ?? assessmentsList[0];
  }

  // Check official /api/v1/exams/{examId}/my-results first so Pre-Exam / Post-Exam
  // submissions immediately unlock module materials even before OSCE scheduling.
  const matchedExamId = matchedAssessment
    ? parsePositiveInt(matchedAssessment.examId ?? matchedAssessment.exam_id)
    : null;
  const progressExamId = parsePositiveInt(
    progressData.examId ??
      progressData.exam_id ??
      progressData.preTestExamId ??
      progressData.pre_test_exam_id
  );
  const examIdsToCheck = Array.from(
    new Set(
      [
        pretestExam?.id,
        postTestExam?.id,
        matchedExamId,
        progressExamId,
        ...(options?.knownExamIds ?? []),
      ].filter((id): id is number => typeof id === "number" && id > 0)
    )
  );
  if (examIdsToCheck.length > 0) {
    const myResultsOutcomes = await Promise.allSettled(
      examIdsToCheck.map((id) => getMyExamResults(id))
    );
    for (const outcome of myResultsOutcomes) {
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

  if (matchedAssessment) {
    assessmentId = parsePositiveInt(matchedAssessment.id);
    pretestScore =
      asNumber(matchedAssessment.preTestScore ?? matchedAssessment.pre_test_score) ??
      pretestScore;
    postTestScore =
      asNumber(
        matchedAssessment.postTestScore ??
          matchedAssessment.post_test_score ??
          matchedAssessment.theoryScore ??
          matchedAssessment.theory_score
      ) ?? postTestScore;
    practicalScore =
      asNumber(matchedAssessment.practicalScore ?? matchedAssessment.practical_score) ??
      practicalScore;
    assessmentLifecycle =
      asString(matchedAssessment.status ?? matchedAssessment.lifecycle_state) ??
      assessmentLifecycle;
    pretestCompletedAt =
      asString(
        matchedAssessment.preTestCompletedAt ?? matchedAssessment.pre_test_completed_at
      ) ?? pretestCompletedAt;
    postTestCompletedAt =
      asString(
        matchedAssessment.postTestCompletedAt ?? matchedAssessment.post_test_completed_at
      ) ?? postTestCompletedAt;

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
    progressResources: normalizedProgressResources,
    completionPercentage,
    examsNotice,
  };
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
      return { success: true };
    }
    throw err;
  }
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
  const canQueryExams = Boolean(candidateCycleIds.length > 0 && thematicAreaId > 0);

  const [
    myModulesOutcome,
    assessmentsOutcome,
    preExamOutcome,
    postExamOutcome,
    ...moduleProgressOutcomes
  ] = await Promise.allSettled([
    apiClient.get<unknown>(ENDPOINTS.LEARNING.MY_MODULES),
    apiClient.get<unknown>(ENDPOINTS.ASSESSMENTS.BASE),
    canQueryExams
      ? fetchStageExamAcrossCycles("PRE_TEST", candidateCycleIds, thematicAreaId)
      : Promise.resolve(null),
    canQueryExams
      ? fetchStageExamAcrossCycles("POST_TEST", candidateCycleIds, thematicAreaId)
      : Promise.resolve(null),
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

  if (myModulesOutcome.status === "fulfilled") {
    for (const row of extractList(myModulesOutcome.value)) {
      const modObj = asRecord(row.module);
      const rModId = parsePositiveInt(row.moduleId ?? row.module_id ?? modObj.id ?? row.id);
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

  let pretestExam: StageExamBank | null = null;
  let postTestExam: StageExamBank | null = null;
  let examsNotice: string | null = null;

  if (preExamOutcome.status === "fulfilled" && preExamOutcome.value?.bank) {
    const bank = preExamOutcome.value.bank;
    cycleId = preExamOutcome.value.matchedCycleId ?? cycleId;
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
  } else {
    const reason =
      preExamOutcome.status === "fulfilled"
        ? preExamOutcome.value?.lastError
        : preExamOutcome.reason;
    if (reason instanceof ApiError && reason.status !== 404) {
      examsNotice = reason.message;
    } else if (canQueryExams) {
      examsNotice = `No published & authorized PRE_TEST exam matched Cycle ${candidateCycleIds.join(", ")} and Thematic Area #${thematicAreaId}.`;
    }
  }

  if (postExamOutcome.status === "fulfilled" && postExamOutcome.value?.bank) {
    const bank = postExamOutcome.value.bank;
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
  }

  let pretestScore: number | null = null;
  let postTestScore: number | null = null;
  let practicalScore: number | null = null;
  let assessmentLifecycle: string | null = null;
  let pretestCompletedAt: string | null = null;
  let postTestCompletedAt: string | null = null;

  const preExamError =
    preExamOutcome.status === "fulfilled"
      ? preExamOutcome.value?.lastError
      : preExamOutcome.reason;
  if (
    !pretestExam &&
    preExamError instanceof ApiError &&
    /(already|submitted|completed)/i.test(preExamError.message)
  ) {
    pretestCompletedAt = "submitted";
  }

  let matchedAssessment: RawRecord | undefined;
  if (assessmentsOutcome.status === "fulfilled") {
    const assessmentsList = extractList(assessmentsOutcome.value);
    matchedAssessment = assessmentsList.find((a) => {
      const aArea = parsePositiveInt(a.thematicAreaId ?? a.thematic_area_id);
      const aCycle = parsePositiveInt(a.cycleId ?? a.cycle_id);
      if (cycleId && thematicAreaId) return aCycle === cycleId && aArea === thematicAreaId;
      return thematicAreaId ? aArea === thematicAreaId : true;
    });
  }

  const matchedExamId = matchedAssessment
    ? parsePositiveInt(matchedAssessment.examId ?? matchedAssessment.exam_id)
    : null;
  const examIdsToCheck = Array.from(
    new Set(
      [
        pretestExam?.id,
        postTestExam?.id,
        matchedExamId,
        ...(options?.knownExamIds ?? []),
      ].filter((id): id is number => typeof id === "number" && id > 0)
    )
  );
  if (examIdsToCheck.length > 0) {
    const myResultsOutcomes = await Promise.allSettled(
      examIdsToCheck.map((id) => getMyExamResults(id))
    );
    for (const outcome of myResultsOutcomes) {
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

  if (matchedAssessment) {
    pretestScore =
      asNumber(matchedAssessment.preTestScore ?? matchedAssessment.pre_test_score) ??
      pretestScore;
    postTestScore =
      asNumber(
        matchedAssessment.postTestScore ??
          matchedAssessment.post_test_score ??
          matchedAssessment.theoryScore ??
          matchedAssessment.theory_score
      ) ?? postTestScore;
    practicalScore =
      asNumber(matchedAssessment.practicalScore ?? matchedAssessment.practical_score) ??
      practicalScore;
    assessmentLifecycle =
      asString(matchedAssessment.status ?? matchedAssessment.lifecycle_state) ??
      assessmentLifecycle;
    pretestCompletedAt =
      asString(
        matchedAssessment.preTestCompletedAt ?? matchedAssessment.pre_test_completed_at
      ) ?? pretestCompletedAt;
    postTestCompletedAt =
      asString(
        matchedAssessment.postTestCompletedAt ?? matchedAssessment.post_test_completed_at
      ) ?? postTestCompletedAt;
  }

  const completedModuleIds = Object.values(moduleProgressMap)
    .filter((m) => m.completed)
    .map((m) => m.moduleId);
  const totalModules = moduleIds.length;
  const allModulesCompleted = totalModules > 0 ? completedModuleIds.length >= totalModules : false;

  const hasPretestDone = pretestScore !== null || pretestCompletedAt !== null;
  const hasPostTestDone = postTestScore !== null || postTestCompletedAt !== null;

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

  return {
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
}
