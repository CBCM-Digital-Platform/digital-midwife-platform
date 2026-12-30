"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Flag,
  Info,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Maximize2,
  Play,
  ShieldAlert,
  ShieldCheck,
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

type RunnerState = "idle" | "running" | "locked" | "expired";
type ExamViewMode = "single" | "all";

const MAX_VIOLATIONS = 3;
const SECURITY_STORAGE_PREFIX = "cbcm_exam_security_";

interface PersistedSecurityState {
  violations: number;
  locked: boolean;
  reasons: string[];
}

interface TimedExamRunnerProps {
  bank: StageExamBank;
  submitResult: ExamStageResult | null;
  submitLabel?: string;
  onSubmitAnswers?: (answers: ExamSubmissionAnswer[]) => Promise<ExamStageResult>;
  onAttemptFinalized?: (result: ExamStageResult) => Promise<void> | void;
  onRunningStateChange?: (isLockedRunning: boolean) => void;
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

function readSecurityState(attemptId: number): PersistedSecurityState {
  if (typeof window === "undefined") {
    return { violations: 0, locked: false, reasons: [] };
  }
  try {
    const raw = window.localStorage.getItem(`${SECURITY_STORAGE_PREFIX}${attemptId}`);
    if (!raw) return { violations: 0, locked: false, reasons: [] };
    const parsed = JSON.parse(raw) as Partial<PersistedSecurityState>;
    return {
      violations: Number(parsed.violations) || 0,
      locked: Boolean(parsed.locked),
      reasons: Array.isArray(parsed.reasons) ? parsed.reasons : [],
    };
  } catch {
    return { violations: 0, locked: false, reasons: [] };
  }
}

function writeSecurityState(attemptId: number, state: PersistedSecurityState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${SECURITY_STORAGE_PREFIX}${attemptId}`,
      JSON.stringify(state)
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

async function requestBrowserFullscreen(): Promise<boolean> {
  if (typeof document === "undefined") return false;
  if (document.fullscreenElement) return true;
  const el = document.documentElement;
  if (!el.requestFullscreen) return false;
  try {
    await el.requestFullscreen();
    return Boolean(document.fullscreenElement);
  } catch {
    return false;
  }
}

async function exitBrowserFullscreen(): Promise<void> {
  if (typeof document === "undefined") return;
  if (!document.fullscreenElement || !document.exitFullscreen) return;
  try {
    await document.exitFullscreen();
  } catch {
    // Ignore fullscreen exit errors cleanly
  }
}

export function TimedExamRunner({
  bank,
  submitResult,
  submitLabel = "Submit Examination",
  onSubmitAnswers,
  onAttemptFinalized,
  onRunningStateChange,
  onDone,
}: TimedExamRunnerProps) {
  const [runnerState, setRunnerState] = useState<RunnerState>("idle");
  const [attemptSession, setAttemptSession] = useState<ExamAttemptSession | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<StageExamQuestion[]>(
    () => bank.questions
  );
  const [durationMinutes, setDurationMinutes] = useState<number | null>(
    bank.durationMinutes ?? null
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [flaggedQuestionIds, setFlaggedQuestionIds] = useState<Record<number, boolean>>({});
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [viewMode, setViewMode] = useState<ExamViewMode>("single");
  const [savingQuestionIds, setSavingQuestionIds] = useState<Record<number, boolean>>({});
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmingSubmit, setConfirmingSubmit] = useState(false);
  const [localResult, setLocalResult] = useState<ExamStageResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Integrity & Proctoring State
  const [agreedToRules, setAgreedToRules] = useState(false);
  const [violationCount, setViolationCount] = useState(0);
  const [violationReasons, setViolationReasons] = useState<string[]>([]);
  const [securityNotice, setSecurityNotice] = useState<string | null>(null);
  const [isFullscreenActive, setIsFullscreenActive] = useState(false);
  const [needsFullscreenGate, setNeedsFullscreenGate] = useState(false);

  const revisionsRef = useRef<Record<number, number>>({});
  const saveChainRef = useRef<Record<number, Promise<void>>>({});
  const deadlineLocalMsRef = useRef<number | null>(null);
  const expiryCheckedRef = useRef(false);
  const wasFullscreenRef = useRef(false);
  const lastViolationAtRef = useRef<number>(0);
  const selectedAnswersRef = useRef<Record<number, number>>({});
  selectedAnswersRef.current = selectedAnswers;

  const effectiveResult = submitResult ?? localResult;
  const displayedQuestions =
    activeQuestions.length > 0 ? activeQuestions : bank.questions;
  const totalQuestions =
    displayedQuestions.length > 0 ? displayedQuestions.length : bank.totalQuestions;

  const finalizeWithOptionalPostReview = useCallback(
    async (baseResult: ExamStageResult): Promise<ExamStageResult> => {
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
            percentage: Number.isFinite(review.percentage)
              ? review.percentage
              : baseResult.percentage,
            passed: review.passed ?? baseResult.passed,
            questionResults: review.questionResults,
          };
        } catch {
          // 409 already viewed or unavailable — keep score result cleanly
        }
      }
      setLocalResult(enriched);
      await exitBrowserFullscreen();
      if (onAttemptFinalized) {
        await onAttemptFinalized(enriched);
      }
      return enriched;
    },
    [bank.id, onAttemptFinalized]
  );

  // Notify parent dialog when exam session is actively locked
  useEffect(() => {
    const isActivelyRunning = runnerState === "running" && !effectiveResult;
    onRunningStateChange?.(isActivelyRunning);
    return () => {
      onRunningStateChange?.(false);
    };
  }, [runnerState, effectiveResult, onRunningStateChange]);

  // Release browser fullscreen if unmounted or finalized
  useEffect(() => {
    if (effectiveResult || runnerState === "locked" || runnerState === "expired") {
      void exitBrowserFullscreen();
    }
  }, [effectiveResult, runnerState]);

  useEffect(() => {
    return () => {
      void exitBrowserFullscreen();
    };
  }, []);

  // Lock & attempt auto-submit when 3 violations are reached
  const handleSecurityLockdown = useCallback(
    async (attempt: ExamAttemptSession | null, reasonList: string[]) => {
      setRunnerState("locked");
      setNeedsFullscreenGate(false);
      setConfirmingSubmit(false);
      await exitBrowserFullscreen();

      if (!attempt) return;
      await Promise.all(Object.values(saveChainRef.current));

      const currentAnswers = displayedQuestions
        .map((q) => ({
          questionId: q.id,
          optionId: selectedAnswersRef.current[q.id],
        }))
        .filter((a): a is ExamSubmissionAnswer => Boolean(a.optionId));

      if (currentAnswers.length === totalQuestions && totalQuestions > 0) {
        setIsSubmitting(true);
        try {
          const result = await submitExamAttempt(bank.id, attempt.id, bank.stage);
          await finalizeWithOptionalPostReview(result);
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : `Examination locked after ${MAX_VIOLATIONS} integrity violations.`
          );
        } finally {
          setIsSubmitting(false);
        }
      } else {
        setSecurityNotice(
          `Examination locked after ${MAX_VIOLATIONS} security violations (${reasonList[reasonList.length - 1] ?? "policy breach"}).`
        );
      }
    },
    [bank.id, bank.stage, displayedQuestions, finalizeWithOptionalPostReview, totalQuestions]
  );

  const registerViolation = useCallback(
    (reason: string) => {
      if (runnerState !== "running" || effectiveResult) return;
      const now = Date.now();
      // Cooldown prevents one Alt+Tab / Esc / minimize from counting twice
      if (now - lastViolationAtRef.current < 1200) return;
      lastViolationAtRef.current = now;

      setViolationCount((prevCount) => {
        const nextCount = prevCount + 1;
        setViolationReasons((prevReasons) => {
          const nextReasons = [...prevReasons, reason];
          if (attemptSession) {
            writeSecurityState(attemptSession.id, {
              violations: nextCount,
              locked: nextCount >= MAX_VIOLATIONS,
              reasons: nextReasons,
            });
          }
          if (nextCount >= MAX_VIOLATIONS) {
            void handleSecurityLockdown(attemptSession, nextReasons);
          } else {
            setSecurityNotice(
              `Warning ${nextCount} of ${MAX_VIOLATIONS}: ${reason}. Reaching ${MAX_VIOLATIONS} warnings will lock your examination.`
            );
          }
          return nextReasons;
        });
        return nextCount;
      });
    },
    [attemptSession, effectiveResult, handleSecurityLockdown, runnerState]
  );

  // Security Listeners: Visibility, Window Blur, Fullscreen Exit, Copy/Paste/Shortcuts, BeforeUnload
  useEffect(() => {
    if (runnerState !== "running" || effectiveResult) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        registerViolation("Switched browser tab or minimized window");
      }
    };

    const handleWindowBlur = () => {
      if (!document.hidden) {
        registerViolation("Moved focus outside the examination window");
      }
    };

    const handleFullscreenChange = () => {
      const inFs = Boolean(document.fullscreenElement);
      setIsFullscreenActive(inFs);
      if (inFs) {
        wasFullscreenRef.current = true;
        setNeedsFullscreenGate(false);
      } else if (wasFullscreenRef.current) {
        setNeedsFullscreenGate(true);
        registerViolation("Exited fullscreen examination mode");
      }
    };

    const blockClipboardOrMenu = (e: Event) => {
      e.preventDefault();
      setSecurityNotice(
        "Copying, pasting, dragging, and right-clicking are disabled during the examination."
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const isBlockedShortcut =
        key === "f12" ||
        key === "f3" ||
        (mod && ["c", "x", "v", "a", "p", "s", "f", "u"].includes(key)) ||
        (mod && e.shiftKey && ["i", "j", "c"].includes(key));

      if (isBlockedShortcut) {
        e.preventDefault();
        e.stopPropagation();
        setSecurityNotice(
          "Keyboard shortcuts (copy, print, search, and developer tools) are disabled during the examination."
        );
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue =
        "Your timed examination is currently in progress. Leaving now may lock or forfeit your attempt.";
      return e.returnValue;
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("copy", blockClipboardOrMenu);
    document.addEventListener("cut", blockClipboardOrMenu);
    document.addEventListener("paste", blockClipboardOrMenu);
    document.addEventListener("contextmenu", blockClipboardOrMenu);
    document.addEventListener("dragstart", blockClipboardOrMenu);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("copy", blockClipboardOrMenu);
      document.removeEventListener("cut", blockClipboardOrMenu);
      document.removeEventListener("paste", blockClipboardOrMenu);
      document.removeEventListener("contextmenu", blockClipboardOrMenu);
      document.removeEventListener("dragstart", blockClipboardOrMenu);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [runnerState, effectiveResult, registerViolation]);

  // Live 1-second server-anchored countdown + periodic 25s server clock re-sync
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
            let status = await getExamAttemptStatus(
              bank.id,
              attemptSession.id,
              bank.stage
            );
            if (status.status === "IN_PROGRESS") {
              await new Promise((resolve) => window.setTimeout(resolve, 2000));
              status = await getExamAttemptStatus(
                bank.id,
                attemptSession.id,
                bank.stage
              );
            }
            if (status.status !== "IN_PROGRESS" && status.result) {
              await finalizeWithOptionalPostReview(status.result);
            }
          } catch {
            // Keep expired banner visible with View Final Result fallback
          }
        })();
      }
    }, 1000);

    const syncId = window.setInterval(async () => {
      try {
        const status = await getExamAttemptStatus(
          bank.id,
          attemptSession.id,
          bank.stage
        );
        if (status.status !== "IN_PROGRESS" && status.result) {
          await finalizeWithOptionalPostReview(status.result);
          return;
        }
        deadlineLocalMsRef.current = Date.now() + status.remainingSeconds * 1000;
        setSecondsLeft(status.remainingSeconds);
      } catch {
        // Keep current countdown running smoothly on transient sync blips
      }
    }, 25_000);

    return () => {
      window.clearInterval(timerId);
      window.clearInterval(syncId);
    };
  }, [
    runnerState,
    effectiveResult,
    attemptSession,
    bank.id,
    bank.stage,
    finalizeWithOptionalPostReview,
  ]);

  const answeredCount = useMemo(
    () => displayedQuestions.filter((q) => Boolean(selectedAnswers[q.id])).length,
    [displayedQuestions, selectedAnswers]
  );
  const flaggedCount = useMemo(
    () => displayedQuestions.filter((q) => Boolean(flaggedQuestionIds[q.id])).length,
    [displayedQuestions, flaggedQuestionIds]
  );
  const isLowTime = secondsLeft > 0 && secondsLeft <= 120;
  const isCriticalTime = secondsLeft > 0 && secondsLeft <= 60;

  const handleStart = async () => {
    setError(null);
    setSecurityNotice(null);
    setIsStarting(true);
    expiryCheckedRef.current = false;

    const enteredFs = await requestBrowserFullscreen();
    wasFullscreenRef.current = enteredFs;
    setIsFullscreenActive(enteredFs);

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
      setCurrentIndex(0);
      setAttemptSession(attempt);
      setDurationMinutes(attempt.durationMinutes);
      setSecondsLeft(attempt.remainingSeconds);
      deadlineLocalMsRef.current = Date.now() + attempt.remainingSeconds * 1000;

      if (attempt.status !== "IN_PROGRESS" && result) {
        await finalizeWithOptionalPostReview(result);
        return;
      }

      // Restore any persisted violation lock for this attemptId
      const persistedSecurity = readSecurityState(attempt.id);
      setViolationCount(persistedSecurity.violations);
      setViolationReasons(persistedSecurity.reasons);

      if (attempt.remainingSeconds <= 0) {
        setRunnerState("expired");
        await exitBrowserFullscreen();
        return;
      }

      if (persistedSecurity.locked || persistedSecurity.violations >= MAX_VIOLATIONS) {
        await handleSecurityLockdown(attempt, persistedSecurity.reasons);
        return;
      }

      setRunnerState("running");
    } catch (err: unknown) {
      await exitBrowserFullscreen();
      setError(
        err instanceof Error ? err.message : "Unable to start examination attempt."
      );
    } finally {
      setIsStarting(false);
    }
  };

  const handleSelectOption = (questionId: number, optionId: number) => {
    if (runnerState !== "running" || needsFullscreenGate) return;
    setError(null);
    setConfirmingSubmit(false);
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

  const toggleFlag = (questionId: number) => {
    setFlaggedQuestionIds((prev) => ({
      ...prev,
      [questionId]: !prev[questionId],
    }));
  };

  const handleRequestSubmit = () => {
    setError(null);
    const firstUnansweredIdx = displayedQuestions.findIndex(
      (q) => !selectedAnswers[q.id]
    );
    if (firstUnansweredIdx >= 0) {
      setViewMode("single");
      setCurrentIndex(firstUnansweredIdx);
      setError(
        `Please answer all ${totalQuestions} questions before submitting (${answeredCount} of ${totalQuestions} answered). Jumped to question ${firstUnansweredIdx + 1}.`
      );
      return;
    }
    setConfirmingSubmit(true);
  };

  const handleSubmit = async () => {
    setError(null);
    setConfirmingSubmit(false);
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

  // =========================================================================
  // SUBMITTED RESULT VIEW
  // =========================================================================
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

        {violationCount > 0 && (
          <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Security notices recorded during this attempt: <strong>{violationCount}</strong> of{" "}
              {MAX_VIOLATIONS}.
            </span>
          </div>
        )}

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

        <div className="space-y-3 max-h-[52vh] overflow-y-auto pr-1">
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
                  (correctOption ||
                    breakdown?.correctAnswerLabel ||
                    breakdown?.correctAnswerText) && (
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

  // =========================================================================
  // LOCKED BY VIOLATION LIMIT VIEW (QUESTIONS HIDDEN)
  // =========================================================================
  if (runnerState === "locked") {
    return (
      <div className="rounded-xl border border-red-300 bg-red-50/70 p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-red-100 text-red-700 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <h4 className="text-base font-bold text-red-950">
            Examination Locked Due to Security Violations
          </h4>
          <p className="text-xs text-red-900">
            This session reached the maximum limit of <strong>{MAX_VIOLATIONS}</strong> warnings
            (tab switching, minimizing, switching apps, or leaving fullscreen). Questions are locked
            and no further answers can be changed.
          </p>
          {violationReasons.length > 0 && (
            <ul className="text-[11px] text-red-800 bg-white/80 rounded-lg border border-red-200 p-2.5 text-left space-y-1 mt-2">
              {violationReasons.map((r, idx) => (
                <li key={`${r}-${idx}`}>
                  {idx + 1}. {r}
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] text-red-800 pt-1">
            Saved answers recorded: <strong>{answeredCount}</strong> of{" "}
            <strong>{totalQuestions}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          {attemptSession && (
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={async () => {
                setError(null);
                try {
                  const status = await getExamAttemptStatus(
                    bank.id,
                    attemptSession.id,
                    bank.stage
                  );
                  if (status.result) {
                    await finalizeWithOptionalPostReview(status.result);
                  } else {
                    setError(
                      `Attempt timer is still counting down (${formatCountdown(status.remainingSeconds)} left). Saved answers will be finalized once the timer finishes.`
                    );
                  }
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Could not retrieve examination status."
                  );
                }
              }}
              className="border-red-300 bg-white text-red-900 hover:bg-red-100 text-xs h-9 cursor-pointer"
            >
              Check Final Status
            </Button>
          )}
          {onDone && (
            <Button
              type="button"
              onClick={onDone}
              className="bg-red-700 hover:bg-red-800 text-white text-xs h-9 px-5 rounded-xl cursor-pointer"
            >
              Close
            </Button>
          )}
        </div>
        {error && (
          <p className="text-xs text-red-800 font-medium max-w-md mx-auto">{error}</p>
        )}
      </div>
    );
  }

  const activeQuestion = displayedQuestions[currentIndex] ?? displayedQuestions[0];
  const progressPct =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  const renderQuestionCard = (question: StageExamQuestion, qIndex: number) => {
    const selectedId = selectedAnswers[question.id];
    const isSavingThis = Boolean(savingQuestionIds[question.id]);
    const isFlagged = Boolean(flaggedQuestionIds[question.id]);
    return (
      <div
        key={question.id}
        className="p-4 sm:p-5 rounded-xl border border-gray-200 bg-white shadow-2xs space-y-3.5"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm sm:text-base font-semibold text-gray-900 leading-snug">
            <span className="text-[#194611] mr-1.5">{qIndex + 1}.</span>
            {question.prompt}
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            {isSavingThis && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#194611]" />
            )}
            <button
              type="button"
              onClick={() => toggleFlag(question.id)}
              title={isFlagged ? "Remove review flag" : "Flag for review"}
              className={cn(
                "inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold transition cursor-pointer",
                isFlagged
                  ? "bg-amber-50 border-amber-300 text-amber-800"
                  : "bg-gray-50 border-gray-200 text-gray-500 hover:text-gray-800"
              )}
            >
              <Flag className="w-3 h-3" />
              <span>{isFlagged ? "Flagged" : "Flag"}</span>
            </button>
            <Badge
              variant="outline"
              className="text-[10px] shrink-0 text-gray-600 bg-gray-50"
            >
              {question.marks} {question.marks === 1 ? "mark" : "marks"}
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {question.options.map((option) => {
            const isChecked = selectedId === option.id;
            return (
              <label
                key={option.id}
                className={cn(
                  "flex items-center gap-2.5 p-3.5 rounded-xl border cursor-pointer transition text-xs sm:text-sm",
                  isChecked
                    ? "border-[#194611] bg-emerald-50 text-[#194611] font-semibold ring-1 ring-[#194611]/30"
                    : "border-gray-200 bg-gray-50/40 text-gray-700 hover:bg-gray-50"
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
  };

  return (
    <div
      className={cn(
        "space-y-4",
        runnerState === "running" && "select-none print:hidden"
      )}
    >
      {/* Top Proctored Status Bar */}
      <div className="rounded-xl border border-gray-200 bg-gray-50/90 p-3.5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20 backdrop-blur-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div
            className={cn(
              "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-mono font-bold",
              runnerState === "expired" ||
                (runnerState === "running" && isCriticalTime)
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
                ? "Ready to Begin"
                : runnerState === "running"
                  ? "Proctored Exam Active"
                  : "Time Expired"}
            </p>
            <p className="text-[11px] text-gray-500">
              {runnerState === "idle"
                ? `${totalQuestions} questions · Fullscreen required`
                : `${answeredCount} of ${totalQuestions} answered${flaggedCount > 0 ? ` · ${flaggedCount} flagged` : ""}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {runnerState === "running" && (
            <>
              <div
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold",
                  violationCount >= 2
                    ? "bg-red-50 border-red-300 text-red-800"
                    : violationCount === 1
                      ? "bg-amber-50 border-amber-300 text-amber-800"
                      : "bg-emerald-50 border-emerald-200 text-[#194611]"
                )}
              >
                {violationCount > 0 ? (
                  <ShieldAlert className="w-3.5 h-3.5" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>
                  {violationCount} / {MAX_VIOLATIONS} Warnings
                </span>
              </div>

              {!isFullscreenActive && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const ok = await requestBrowserFullscreen();
                    setIsFullscreenActive(ok);
                    if (ok) {
                      wasFullscreenRef.current = true;
                      setNeedsFullscreenGate(false);
                    }
                  }}
                  className="h-7 px-2.5 text-[11px] border-gray-300 bg-white cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3 mr-1" />
                  Fullscreen
                </Button>
              )}

              <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("single")}
                  className={cn(
                    "px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer",
                    viewMode === "single"
                      ? "bg-[#194611] text-white"
                      : "text-gray-600 hover:text-gray-900"
                  )}
                >
                  <LayoutGrid className="w-3 h-3" />
                  <span>One by One</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("all")}
                  className={cn(
                    "px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer",
                    viewMode === "all"
                      ? "bg-[#194611] text-white"
                      : "text-gray-600 hover:text-gray-900"
                  )}
                >
                  <List className="w-3 h-3" />
                  <span>All</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Progress Bar when Running */}
      {runnerState === "running" && totalQuestions > 0 && (
        <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#194611] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Security Warning Banner */}
      {securityNotice && (
        <div
          className={cn(
            "p-3 rounded-xl border text-xs flex items-start gap-2",
            violationCount >= 2
              ? "border-red-300 bg-red-50 text-red-900"
              : "border-amber-300 bg-amber-50 text-amber-950"
          )}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="font-medium">{securityNotice}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Pre-Start Screen with Proctoring Rules */}
      {runnerState === "idle" && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-6 sm:p-8 space-y-5">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-emerald-100 text-[#194611] flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h4 className="text-base font-bold text-gray-900">
              {bank.activeAttempt
                ? `Continue Secured ${bank.stage === "PRE_TEST" ? "Pre-Exam" : "Post-Exam"}`
                : `Start Secured ${bank.stage === "PRE_TEST" ? "Pre-Exam" : "Post-Exam"}`}
            </h4>
            <p className="text-xs text-gray-600 max-w-lg mx-auto">
              <strong>{totalQuestions}</strong> questions ·{" "}
              <strong>{bank.totalMarks}</strong> total marks
              {durationMinutes ? (
                <>
                  {" "}
                  · <strong>{durationMinutes} min</strong> continuous timer
                </>
              ) : null}
              . Questions and choices are randomized when you start.
            </p>
          </div>

          <div className="max-w-xl mx-auto rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2 text-xs text-amber-950">
            <p className="font-bold flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-800" />
              Examination Integrity Rules
            </p>
            <ul className="list-disc pl-5 space-y-1 text-[11px] text-amber-900">
              <li>
                The examination opens in <strong>fullscreen mode</strong> and locks navigation until you submit.
              </li>
              <li>
                Do <strong>not</strong> minimize the browser, switch tabs, open other apps, or exit fullscreen.
              </li>
              <li>
                Copying, cutting, pasting, printing, and right-clicking are blocked.
              </li>
              <li>
                The timer continues on the server once started. Reaching{" "}
                <strong>{MAX_VIOLATIONS} security warnings</strong> automatically locks the examination.
              </li>
            </ul>
          </div>

          <div className="max-w-xl mx-auto flex flex-col items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-800 cursor-pointer">
              <input
                type="checkbox"
                checked={agreedToRules}
                onChange={(e) => setAgreedToRules(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 accent-[#194611]"
              />
              <span>I understand and agree to follow the examination rules.</span>
            </label>

            <Button
              type="button"
              disabled={isStarting || !agreedToRules}
              onClick={() => void handleStart()}
              className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-10 px-6 rounded-xl cursor-pointer disabled:opacity-50"
            >
              {isStarting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  {bank.activeAttempt ? "Resuming..." : "Starting..."}
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 mr-1.5" />
                  {bank.activeAttempt ? "Enter Fullscreen & Resume" : "Enter Fullscreen & Start Exam"}
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Fullscreen Re-entry Gate (Questions Hidden Until Fullscreen Restored) */}
      {runnerState === "running" && needsFullscreenGate && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-8 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
            <Maximize2 className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h4 className="text-sm font-bold text-amber-950">
              Fullscreen Required to Continue
            </h4>
            <p className="text-xs text-amber-900">
              You exited fullscreen mode. Questions are hidden and your timer is still running.
              Re-enter fullscreen now to continue ({violationCount} of {MAX_VIOLATIONS} warnings used).
            </p>
          </div>
          <Button
            type="button"
            onClick={async () => {
              const ok = await requestBrowserFullscreen();
              setIsFullscreenActive(ok);
              if (ok) {
                wasFullscreenRef.current = true;
                setNeedsFullscreenGate(false);
              }
            }}
            className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-9 px-5 rounded-xl cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 mr-1.5" />
            Return to Fullscreen
          </Button>
        </div>
      )}

      {/* Expired Banner */}
      {runnerState === "expired" && (
        <div className="p-3.5 rounded-xl border border-red-300 bg-red-50 text-red-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              <strong>Time Expired!</strong> Saved answers have been recorded by the server timer.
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
              className="border-red-300 bg-white text-red-800 hover:bg-red-100 text-xs h-8 shrink-0 cursor-pointer"
            >
              View Final Result
            </Button>
          )}
        </div>
      )}

      {/* Active Questions Area (Hidden During Fullscreen Gate) */}
      {((runnerState === "running" && !needsFullscreenGate) ||
        runnerState === "expired") && (
        <>
          {/* Question Palette Navigator */}
          {displayedQuestions.length > 1 && (
            <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 flex flex-wrap items-center gap-1.5">
              {displayedQuestions.map((q, idx) => {
                const isAnswered = Boolean(selectedAnswers[q.id]);
                const isFlagged = Boolean(flaggedQuestionIds[q.id]);
                const isCurrent = viewMode === "single" && idx === currentIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setViewMode("single");
                      setCurrentIndex(idx);
                    }}
                    className={cn(
                      "relative w-8 h-8 rounded-lg text-xs font-bold transition cursor-pointer border",
                      isAnswered
                        ? "bg-[#194611] text-white border-[#194611]"
                        : "bg-white text-gray-700 border-gray-200 hover:border-gray-400",
                      isCurrent && "ring-2 ring-[#FDD028] ring-offset-1"
                    )}
                  >
                    {idx + 1}
                    {isFlagged && (
                      <span
                        className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border border-white"
                        aria-label="Flagged"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {viewMode === "single" && activeQuestion ? (
            <div className="space-y-3">
              {renderQuestionCard(activeQuestion, currentIndex)}

              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                  className="text-xs h-9 px-3.5 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4 mr-1" />
                  Previous
                </Button>

                <span className="text-xs font-medium text-gray-500">
                  Question {currentIndex + 1} of {displayedQuestions.length}
                </span>

                <Button
                  type="button"
                  variant="outline"
                  disabled={currentIndex >= displayedQuestions.length - 1}
                  onClick={() =>
                    setCurrentIndex((prev) =>
                      Math.min(displayedQuestions.length - 1, prev + 1)
                    )
                  }
                  className="text-xs h-9 px-3.5 cursor-pointer"
                >
                  Next
                  <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {displayedQuestions.map((question, qIndex) =>
                renderQuestionCard(question, qIndex)
              )}
            </div>
          )}

          {runnerState === "running" && (
            <div className="pt-3 border-t border-gray-200 space-y-3">
              {confirmingSubmit && (
                <div className="p-3.5 rounded-xl border border-emerald-300 bg-emerald-50 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950">
                  <span>
                    Ready to submit? All <strong>{totalQuestions}</strong> questions are answered.
                    Once submitted, you cannot change your answers.
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isSubmitting}
                      onClick={() => setConfirmingSubmit(false)}
                      className="h-8 text-xs cursor-pointer"
                    >
                      Review Answers
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isSubmitting}
                      onClick={() => void handleSubmit()}
                      className="bg-[#194611] hover:bg-[#13360d] text-white h-8 px-4 text-xs font-semibold cursor-pointer"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          Submitting...
                        </>
                      ) : (
                        "Confirm & Submit"
                      )}
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs text-gray-500 font-medium">
                  {answeredCount} of {totalQuestions} questions answered
                  {flaggedCount > 0 ? ` · ${flaggedCount} flagged for review` : ""}
                </span>
                {!confirmingSubmit && (
                  <Button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleRequestSubmit}
                    className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-10 px-6 rounded-xl cursor-pointer"
                  >
                    {submitLabel}
                  </Button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
