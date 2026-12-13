import type { MentorAssessment } from "@/types/mentor-assessment";
import {
  finalizeAssessment,
  getAssessmentById,
  getAssessments,
  patchAssessment,
  reviewAssessment,
  setAssessmentChecklistItems,
  setAssessmentCriteriaScores,
  setAssessmentTheoryScore,
} from "./mentor-assessments.service";

export interface TheoryScorePayload {
  theory_score: number;
}

export interface ChecklistPayload {
  checklist_items: Array<{
    item: string;
    checked: boolean;
  }>;
}

export interface CriteriaScoresPayload {
  criteria_scores: Array<{
    criterion: string;
    score: number;
  }>;
}

export interface ReviewPayload {
  feedback: string;
  aggregate_score?: number;
}

export async function getPendingAssessments(): Promise<MentorAssessment[]> {
  const assessments = await getAssessments();
  return assessments.filter((assessment) =>
    ["PENDING", "DRAFT", "IN_REVIEW", "NEEDS_REVIEW"].includes(assessment.status)
  );
}

export async function getAssessmentDetails(
  id: string | number
): Promise<MentorAssessment | null> {
  return getAssessmentById(id);
}

export async function submitTheoryScore(
  id: string | number,
  payload: TheoryScorePayload
): Promise<void> {
  await setAssessmentTheoryScore(id, payload.theory_score);
}

export async function submitChecklist(
  id: string | number,
  payload: ChecklistPayload
): Promise<void> {
  await setAssessmentChecklistItems(id, payload.checklist_items);
}

export async function submitCriteriaScores(
  id: string | number,
  payload: CriteriaScoresPayload
): Promise<void> {
  await setAssessmentCriteriaScores(id, payload.criteria_scores);
}

export interface ReviewAndFinalizeResult {
  finalized: boolean;
  pendingAdminReview: boolean;
}

export async function reviewAndFinalize(
  id: string | number,
  payload: ReviewPayload,
  options?: { isAdmin?: boolean }
): Promise<ReviewAndFinalizeResult> {
  const isAdminOnlyError = (err: unknown): boolean => {
    const status = (err as { status?: number })?.status;
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    return (
      status === 403 ||
      msg.includes("only administrators") ||
      msg.includes("admin") ||
      msg.includes("must be reviewed")
    );
  };

  if (options?.isAdmin) {
    await reviewAssessment(id, payload.feedback, payload.aggregate_score);
    await finalizeAssessment(id);
    return { finalized: true, pendingAdminReview: false };
  }

  // Mentors cannot call POST /assessments/{id}/review ("Only administrators can review assessments.").
  // Persist mentor feedback via PATCH /assessments/{id} first, then attempt POST /finalize.
  if (payload.feedback && payload.feedback.trim()) {
    await patchAssessment(id, { feedback: payload.feedback.trim() });
  }

  try {
    await finalizeAssessment(id);
    return { finalized: true, pendingAdminReview: false };
  } catch (err) {
    if (isAdminOnlyError(err)) {
      return { finalized: false, pendingAdminReview: true };
    }
    throw err;
  }
}
