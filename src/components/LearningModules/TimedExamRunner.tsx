"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Info,
  Loader2,
  Play,
  Shuffle,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  getExamAttempt,
  getExamAttemptStatus,
  getPostTestReview,
  saveExamAttemptAnswer,
  startExamAttempt,
  submitExamAttempt,
  type ExamAttemptSession,
  type ExamStageResult,
  type ExamSubmissionAnswer,
} from "@/services/exams.service";
import type { StageExamBank, StageExamQuestion } from "@/services/mentee-module-flow.service";

type RunnerState = "idle" | "running" | "expired";

interface TimedExamRunnerProps {
  bank: StageExamBank;
  submitResult: ExamStageResult | null;
  submitLabel?: string;
  onSubmitAnswers?: (answers: ExamSubmissionAnswer[]) => Promise<ExamStageResult>;
  onAttemptFinalized?: (result: ExamStageResult) => Promise<void> | void;
  onDone?: () => void;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function TimedExamRunner({
  bank,
  submitResult,
  submitLabel = "Submit Examination",
  onSubmitAnswers,
  onAttemptFinalized,
  onDone,
}: TimedExamRunnerProps) {
  const [runnerState, setRunnerState] = useState<RunnerState>("idle");
  const [attemptSession, setAttemptSession] = useState<ExamAttemptSession | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<StageExamQuestion[]>(() => bank.questions);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(
    bank.durationMinutes ?? null
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [savingQuestionIds, setSavingQuestionIds] = useState<Record<number, boolean>>({});
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localResult, setLocalResult] = useState<ExamStageResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const revisionsRef = useRef<Record<number, number>>({});
  const saveChainRef = useRef<Record<number, Promise<void>>>({});
  const deadlineLocalMsRef = useRef<number | null>(null);
  const expiryCheckedRef = useRef(false);

  const effectiveResult = submitResult ?? localResult;
  const displayedQuestions =
    activeQuestions.length > 0 ? activeQuestions : bank.questions;

  const finalizeWithOptionalPostReview = async (
    baseResult: ExamStageResult
  ): Promise<ExamStageResult> => {
    let enriched = baseResult;
    if (
      baseResult.stage === "POST_TEST" &&
      (!baseResult.questionResults || baseResult.questionResults.length === 0)
    ) {
      try {
        const review = await getPostTestReview(bank.id);
        enriched = {
          ...baseResult,
          earnedMarks: review.earnedMarks || baseResult.earnedMarks,
          totalMarks: review.totalMarks || baseResult.totalMarks,
          percentage:
            Number.isFinite(review.percentage) ? review.percentage : baseResult.percentage,
          passed: review.passed ?? baseResult.passed,
          questionResults: review.questionResults,
        };
      } catch {
        // 409 already viewed or unavailable — keep score result cleanly
      }
    }
    setLocalResult(enriched);
    if (onAttemptFinalized) {
      await onAttemptFinalized(enriched);
    }
    return enriched;
  };

  // Live 1-second server-anchored countdown while exam attempt is running
  useEffect(() => {
    if (runnerState !== "running" || effectiveResult || !attemptSession) return;

    const timerId = window.setInterval(() => {
      const targetMs = deadlineLocalMsRef.current;
      const nextRemaining =
        targetMs !== null
          ? Math.max(0, Math.ceil((targetMs - Date.now()) / 1000))
          : 0;

      setSecondsLeft(nextRemaining);

      if (nextRemaining <= 0 && !expiryCheckedRef.current) {
        expiryCheckedRef.current = true;
        window.clearInterval(timerId);
        setRunnerState("expired");
        void (async () => {
          try {
            const status = await getExamAttemptStatus(
              bank.id,
              attemptSession.id,
              bank.stage
            );
            if (status.status !== "IN_PROGRESS" && status.result) {
              await finalizeWithOptionalPostReview(status.result);
            }
          } catch {
            // Keep expired banner visible
          }
        })();
      }
    }, 1000);

    return () => window.clearInterval(timerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runnerState, effectiveResult, attemptSession?.id, bank.id, bank.stage]);

  const answeredCount = useMemo(
    () =>
      displayedQuestions.filter((q) => Boolean(selectedAnswers[q.id])).length,
    [displayedQuestions, selectedAnswers]
  );
  const totalQuestions =
    displayedQuestions.length > 0
      ? displayedQuestions.length
      : bank.totalQuestions;
  const isLowTime = secondsLeft > 0 && secondsLeft <= 120;
  const isCriticalTime = secondsLeft > 0 && secondsLeft <= 60;

  const handleStart = async () => {
    setError(null);
    setIsStarting(true);
    expiryCheckedRef.current = false;
    try {
      const attemptRes = await startExamAttempt(bank.id, bank.stage);
      const { attempt, questions, result } = attemptRes;

      const mappedQuestions: StageExamQuestion[] = questions.map((q) => ({
        id: q.id,
        prompt: q.text,
        order: q.order,
        marks: q.marks,
        options: q.options,
      }));
      if (mappedQuestions.length > 0) {
        setActiveQuestions(mappedQuestions);
      }

      const initialAnswers: Record<number, number> = {};
      const initialRevs: Record<number, number> = {};
      for (const q of questions) {
        if (q.answer) {
          initialAnswers[q.id] = q.answer.optionId;
          initialRevs[q.id] = q.answer.revision;
        } else {
          initialRevs[q.id] = 0;
        }
      }
      revisionsRef.current = initialRevs;
      setSelectedAnswers(initialAnswers);
      setAttemptSession(attempt);
      setDurationMinutes(attempt.durationMinutes);
      setSecondsLeft(attempt.remainingSeconds);
      deadlineLocalMsRef.current = Date.now() + attempt.remainingSeconds * 1000;

      if (attempt.status !== "IN_PROGRESS" && result) {
        await finalizeWithOptionalPostReview(result);
        return;
      }

      setRunnerState(attempt.remainingSeconds <= 0 ? "expired" : "running");
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to start examination attempt."
      );
    } finally {
      setIsStarting(false);
    }
  };

  const handleSelectOption = (questionId: number, optionId: number) => {
    setError(null);
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: optionId,
    }));

    if (!attemptSession) return;
    const attemptId = attemptSession.id;

    // Queue optimistic saves sequentially per question so expectedRevision stays ordered
    const prior = saveChainRef.current[questionId] ?? Promise.resolve();
    saveChainRef.current[questionId] = prior.then(async () => {
      setSavingQuestionIds((prev) => ({ ...prev, [questionId]: true }));
      try {
        const expectedRev = revisionsRef.current[questionId] ?? 0;
        const saved = await saveExamAttemptAnswer(
          bank.id,
          attemptId,
          questionId,
          optionId,
          expectedRev
        );
        revisionsRef.current[questionId] = saved.revision;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        if (/revision|stale|conflict/i.test(msg)) {
          try {
            const fresh = await getExamAttempt(bank.id, attemptId);
            const matchedQ = fresh.questions.find((q) => q.id === questionId);
            const freshRev = matchedQ?.answer?.revision ?? 0;
            revisionsRef.current[questionId] = freshRev;
            const retried = await saveExamAttemptAnswer(
              bank.id,
              attemptId,
              questionId,
              optionId,
              freshRev
            );
            revisionsRef.current[questionId] = retried.revision;
          } catch (retryErr: unknown) {
            setError(
              retryErr instanceof Error
                ? retryErr.message
                : "Could not save your selected answer."
            );
          }
        } else if (/expired|deadline|finaliz/i.test(msg)) {
          setRunnerState("expired");
          try {
            const status = await getExamAttemptStatus(bank.id, attemptId, bank.stage);
            if (status.result) {
              await finalizeWithOptionalPostReview(status.result);
            }
          } catch {
            setError(msg);
          }
        } else {
          setError(msg || "Could not save your selected answer.");
        }
      } finally {
        setSavingQuestionIds((prev) => ({ ...prev, [questionId]: false }));
      }
    });
  };

  const handleSubmit = async () => {
    setError(null);
    // Ensure all queued answer writes settle before validating or submitting
    await Promise.all(Object.values(saveChainRef.current));

    const answers: ExamSubmissionAnswer[] = displayedQuestions
      .map((q) => ({
        questionId: q.id,
        optionId: selectedAnswers[q.id],
      }))
      .filter((a): a is ExamSubmissionAnswer => Boolean(a.optionId));

    if (answers.length !== totalQuestions) {
      setError(
        `Please answer all ${totalQuestions} questions before submitting (${answers.length} of ${totalQuestions} answered).`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (attemptSession) {
        const result = await submitExamAttempt(
          bank.id,
          attemptSession.id,
          bank.stage
        );
        await finalizeWithOptionalPostReview(result);
      } else if (onSubmitAnswers) {
        const result = await onSubmitAnswers(answers);
        await finalizeWithOptionalPostReview(result);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to submit examination.";
      if (attemptSession && /expired|finaliz/i.test(msg)) {
        try {
          const status = await getExamAttemptStatus(
            bank.id,
            attemptSession.id,
            bank.stage
          );
          if (status.result) {
            await finalizeWithOptionalPostReview(status.result);
            return;
          }
        } catch {
          // Fall through to error message
        }
      }
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (effectiveResult) {
    const breakdownMap = new Map(
      (effectiveResult.questionResults ?? []).map((item) => [item.questionId, item])
    );
    const hasPerQuestionBreakdown = breakdownMap.size > 0;
    const correctCount = Array.from(breakdownMap.values()).filter(
      (r) => r.isCorrect === true
    ).length;
    const wrongCount = Array.from(breakdownMap.values()).filter(
      (r) => r.isCorrect === false
    ).length;

    return (
      <div className="space-y-4">
        <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="font-bold text-sm flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#194611]" />
              {effectiveResult.stage === "PRE_TEST" ? "Pre-Exam" : "Post-Exam"} Submitted
            </p>
            <p className="text-xs">
              Final Score: <strong>{Math.round(effectiveResult.percentage)}%</strong> (
              {effectiveResult.earnedMarks} / {effectiveResult.totalMarks} marks)
              {effectiveResult.passed !== undefined && (
                <>
                  {" "}
                  ·{" "}
                  <span
                    className={cn(
                      "font-semibold",
                      effectiveResult.passed ? "text-emerald-800" : "text-amber-800"
                    )}
                  >
                    {effectiveResult.passed ? "Passed" : "Below Passing Threshold"}
                  </span>
                </>
              )}
              {hasPerQuestionBreakdown && (
                <>
                  {" "}
                  · <span className="text-emerald-800 font-semibold">{correctCount} Right</span> ·{" "}
                  <span className="text-red-700 font-semibold">{wrongCount} Wrong</span>
                </>
              )}
            </p>
          </div>
          <Badge className="bg-[#194611] text-white text-xs w-fit">
            {hasPerQuestionBreakdown ? "One-Time Review" : "Score Recorded"}
          </Badge>
        </div>

        {!hasPerQuestionBreakdown && (
          <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 text-emerald-950 text-xs flex items-start gap-2">
            <Info className="w-4 h-4 text-[#194611] shrink-0 mt-0.5" />
            <span>
              {effectiveResult.stage === "PRE_TEST"
                ? "Your baseline Pre-Exam score has been recorded and all course modules are now unlocked."
                : "Your Post-Exam score has been recorded. One-time detailed answer reviews are only displayed immediately after first viewing."}
            </span>
          </div>
        )}

        <div className="space-y-3 max-h-[48vh] overflow-y-auto pr-1">
          {displayedQuestions.map((question, qIndex) => {
            const selectedId =
              breakdownMap.get(question.id)?.selectedOptionId ??
              selectedAnswers[question.id] ??
              null;
            const breakdown = breakdownMap.get(question.id);
            const isCorrect = breakdown?.isCorrect ?? null;
            const correctOption = breakdown?.correctOptionId
              ? question.options.find((opt) => opt.id === breakdown.correctOptionId) ?? null
              : null;

            return (
              <div
                key={question.id}
                className={cn(
                  "p-3.5 rounded-xl border space-y-2.5",
                  isCorrect === true
                    ? "border-emerald-200 bg-emerald-50/40"
                    : isCorrect === false
                      ? "border-red-200 bg-red-50/40"
                      : "border-gray-200 bg-gray-50/60"
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs sm:text-sm font-semibold text-gray-900">
                    <span className="text-[#194611] mr-1.5">{qIndex + 1}.</span>
                    {question.prompt}
                  </p>
                  {isCorrect === true ? (
                    <Badge className="bg-emerald-100 text-[#194611] border border-emerald-200 text-[10px] shrink-0">
                      <CheckCircle2 className="w-3 h-3 mr-1" />
                      Right
                    </Badge>
                  ) : isCorrect === false ? (
                    <Badge className="bg-red-100 text-red-800 border border-red-200 text-[10px] shrink-0">
                      <XCircle className="w-3 h-3 mr-1" />
                      Wrong
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px] shrink-0 bg-white text-gray-600">
                      Submitted
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {question.options.map((option) => {
                    const isSelectedOpt = selectedId === option.id;
                    const isCorrectOpt = breakdown?.correctOptionId === option.id;
                    return (
                      <div
                        key={option.id}
                        className={cn(
                          "px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2",
                          isCorrectOpt
                            ? "border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold"
                            : isSelectedOpt && isCorrect === false
                              ? "border-red-300 bg-red-50 text-red-900 font-semibold"
                              : isSelectedOpt
                                ? "border-[#194611] bg-emerald-50/70 text-[#194611] font-semibold"
                                : "border-gray-200 bg-white text-gray-600"
                        )}
                      >
                        <span>
                          <strong className="mr-1">{option.label}.</strong>
                          {option.text}
                        </span>
                        {isCorrectOpt && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        )}
                        {isSelectedOpt && isCorrect === false && !isCorrectOpt && (
                          <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {isCorrect === false &&
                  (correctOption || breakdown?.correctAnswerLabel || breakdown?.correctAnswerText) && (
                    <p className="text-[11px] font-semibold text-emerald-800">
                      Correct Answer:{" "}
                      {correctOption
                        ? `${correctOption.label}. ${correctOption.text}`
                        : `${breakdown?.correctAnswerLabel ? `${breakdown.correctAnswerLabel}. ` : ""}${breakdown?.correctAnswerText ?? ""}`}
                    </p>
                  )}
              </div>
            );
          })}
        </div>

        {onDone && (
          <div className="pt-2 border-t border-gray-100 flex justify-end">
            <Button
              type="button"
              onClick={onDone}
              className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-9 px-5 rounded-xl cursor-pointer"
            >
              {effectiveResult.stage === "PRE_TEST"
                ? "Continue to Course Modules"
                : "Done"}
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Exam Timer & Controls Bar */}
      <div className="rounded-xl border border-gray-200 bg-gray-50/90 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-mono font-bold",
              runnerState === "expired" || (runnerState === "running" && isCriticalTime)
                ? "bg-red-50 border-red-300 text-red-700"
                : isLowTime && runnerState === "running"
                  ? "bg-amber-50 border-amber-300 text-amber-800"
                  : runnerState === "running"
                    ? "bg-emerald-50 border-emerald-300 text-[#194611]"
                    : "bg-white border-gray-200 text-gray-800"
            )}
          >
            <Clock
              className={cn(
                "w-4 h-4",
                runnerState === "running" && "animate-pulse"
              )}
            />
            <span>
              {runnerState === "idle"
                ? durationMinutes
                  ? `${durationMinutes} min`
                  : "Timed"
                : formatCountdown(secondsLeft)}
            </span>
          </div>

          <div className="text-xs text-gray-600">
            <p className="font-semibold text-gray-800">
              {runnerState === "idle"
                ? "Not Started"
                : runnerState === "running"
                  ? "Exam In Progress"
                  : "Time Expired"}
            </p>
            <p className="text-[11px] text-gray-500">
              {runnerState === "idle"
                ? `${totalQuestions} questions · Randomized on start`
                : `${answeredCount} of ${totalQuestions} answered${durationMinutes ? ` · ${durationMinutes} min limit` : ""}`}
            </p>
          </div>
        </div>

        {/* Start / Progress Indicator */}
        <div className="flex items-center gap-2">
          {runnerState === "idle" ? (
            <Button
              type="button"
              size="sm"
              disabled={isStarting}
              onClick={() => void handleStart()}
              className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-9 px-4 rounded-xl cursor-pointer"
            >
              {isStarting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  {bank.activeAttempt ? "Resuming..." : "Starting..."}
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 mr-1.5" />
                  {bank.activeAttempt ? "Resume Exam" : "Start Exam"}
                </>
              )}
            </Button>
          ) : (
            <Badge
              variant="outline"
              className="bg-white text-[11px] font-semibold text-[#194611] border-emerald-200 px-2.5 py-1"
            >
              {answeredCount} / {totalQuestions} Answered
            </Badge>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Pre-Start Screen */}
      {runnerState === "idle" && (
        <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/30 p-8 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-100 text-[#194611] flex items-center justify-center mx-auto">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-gray-900">
              {bank.activeAttempt
                ? `Resume ${bank.stage === "PRE_TEST" ? "Pre-Exam" : "Post-Exam"}`
                : `Ready to Start ${bank.stage === "PRE_TEST" ? "Pre-Exam" : "Post-Exam"}`}
            </h4>
            <p className="text-xs text-gray-600 max-w-lg mx-auto">
              This examination has <strong>{totalQuestions}</strong> question
              {totalQuestions === 1 ? "" : "s"} ({bank.totalMarks} total marks
              {durationMinutes ? ` · ${durationMinutes} min` : ""}). Questions and answer choices are automatically shuffled when you start, and your progress saves automatically as you answer.
            </p>
            <p className="text-[11px] text-gray-500 inline-flex items-center gap-1 pt-1">
              <Shuffle className="w-3 h-3 text-[#194611]" />
              If you close and reopen before time runs out, your session resumes with the same timer.
            </p>
          </div>
          <div>
            <Button
              type="button"
              disabled={isStarting}
              onClick={() => void handleStart()}
              className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-10 px-6 rounded-xl cursor-pointer"
            >
              {isStarting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  {bank.activeAttempt ? "Resuming Attempt..." : "Preparing Attempt..."}
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 mr-1.5" />
                  {bank.activeAttempt ? "Resume Exam" : "Start Exam"}
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Expired Banner */}
      {runnerState === "expired" && (
        <div className="p-3.5 rounded-xl border border-red-300 bg-red-50 text-red-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              <strong>Time Expired!</strong> Saved answers have been recorded by the server timer. Check status or submit if any final sync is pending.
            </span>
          </div>
          {attemptSession && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  const status = await getExamAttemptStatus(
                    bank.id,
                    attemptSession.id,
                    bank.stage
                  );
                  if (status.result) {
                    await finalizeWithOptionalPostReview(status.result);
                  }
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : "Could not check attempt status."
                  );
                }
              }}
              className="border-red-300 bg-white text-red-800 hover:bg-red-100 text-xs h-8 shrink-0"
            >
              View Final Result
            </Button>
          )}
        </div>
      )}

      {/* Active Shuffled Questions List */}
      {(runnerState === "running" || runnerState === "expired") && (
        <>
          <div className="space-y-3">
            {displayedQuestions.map((question, qIndex) => {
              const selectedId = selectedAnswers[question.id];
              const isSavingThis = Boolean(savingQuestionIds[question.id]);
              return (
                <div
                  key={question.id}
                  className="p-4 rounded-xl border border-gray-200 bg-gray-50/40 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-gray-900">
                      <span className="text-[#194611] mr-1.5">
                        {qIndex + 1}.
                      </span>
                      {question.prompt}
                    </p>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isSavingThis && (
                        <Loader2 className="w-3 h-3 animate-spin text-[#194611]" />
                      )}
                      <Badge
                        variant="outline"
                        className="text-[10px] shrink-0 text-gray-600 bg-white"
                      >
                        {question.marks} {question.marks === 1 ? "mark" : "marks"}
                      </Badge>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {question.options.map((option) => {
                      const isChecked = selectedId === option.id;
                      return (
                        <label
                          key={option.id}
                          className={cn(
                            "flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition text-xs",
                            isChecked
                              ? "border-[#194611] bg-emerald-50 text-[#194611] font-semibold"
                              : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                          )}
                        >
                          <input
                            type="radio"
                            name={`timed_exam_${bank.id}_${bank.stage}_q_${question.id}`}
                            checked={isChecked}
                            disabled={runnerState === "expired" || isSubmitting}
                            onChange={() => handleSelectOption(question.id, option.id)}
                            className="accent-[#194611]"
                          />
                          <span>
                            <strong className="mr-1">{option.label}.</strong>
                            {option.text}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {runnerState === "running" && (
            <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-gray-500 font-medium">
                {answeredCount} of {totalQuestions} questions answered
              </span>
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleSubmit()}
                className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-10 px-6 rounded-xl cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Submitting Examination...
                  </>
                ) : (
                  submitLabel
                )}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
