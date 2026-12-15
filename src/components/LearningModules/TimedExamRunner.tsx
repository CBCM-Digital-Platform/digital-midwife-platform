"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Info,
  Loader2,
  Play,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ExamStageResult, ExamSubmissionAnswer } from "@/services/exams.service";
import type { StageExamBank } from "@/services/mentee-module-flow.service";

type RunnerState = "idle" | "running" | "expired";

interface TimedExamRunnerProps {
  bank: StageExamBank;
  submitResult: ExamStageResult | null;
  submitLabel?: string;
  onSubmitAnswers: (answers: ExamSubmissionAnswer[]) => Promise<ExamStageResult>;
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
  onDone,
}: TimedExamRunnerProps) {
  // Derive standard exam duration (2 minutes per question, bounded 5..60 mins)
  const initialDurationSeconds = useMemo(() => {
    const minutes = Math.max(5, Math.min(60, bank.questions.length * 2));
    return minutes * 60;
  }, [bank.questions.length]);

  const [runnerState, setRunnerState] = useState<RunnerState>("idle");
  const [secondsLeft, setSecondsLeft] = useState<number>(initialDurationSeconds);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live 1-second countdown interval while exam is running
  useEffect(() => {
    if (runnerState !== "running" || submitResult) return;

    const timerId = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timerId);
          setRunnerState("expired");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [runnerState, submitResult]);

  const answeredCount = Object.keys(selectedAnswers).length;
  const totalQuestions = bank.questions.length;
  const elapsedSeconds = Math.max(0, initialDurationSeconds - secondsLeft);
  const isLowTime = secondsLeft > 0 && secondsLeft <= 120;
  const isCriticalTime = secondsLeft > 0 && secondsLeft <= 60;

  const handleStart = () => {
    setError(null);
    setRunnerState("running");
  };

  const handleSubmit = async () => {
    const answers: ExamSubmissionAnswer[] = bank.questions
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
    setError(null);
    try {
      await onSubmitAnswers(answers);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to submit examination.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitResult) {
    const breakdownMap = new Map(
      (submitResult.questionResults ?? []).map((item) => [item.questionId, item])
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
              {submitResult.stage === "PRE_TEST" ? "Pre-Exam" : "Post-Exam"} Submitted
            </p>
            <p className="text-xs">
              Final Score: <strong>{Math.round(submitResult.percentage)}%</strong> (
              {submitResult.earnedMarks} / {submitResult.totalMarks} marks)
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
            Completed (One-Time Review)
          </Badge>
        </div>

        {!hasPerQuestionBreakdown && (
          <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-900 text-xs flex items-start gap-2">
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Your official score has been recorded above. Per-question right/wrong indicators are not included in the backend submission response yet.
            </span>
          </div>
        )}

        <div className="space-y-3 max-h-[48vh] overflow-y-auto pr-1">
          {bank.questions.map((question, qIndex) => {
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

                {isCorrect === false && (correctOption || breakdown?.correctAnswerLabel || breakdown?.correctAnswerText) && (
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
              Done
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
              runnerState === "expired" || isCriticalTime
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
            <span>{formatCountdown(secondsLeft)}</span>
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
              {answeredCount} of {totalQuestions} answered ·{" "}
              {Math.round(initialDurationSeconds / 60)} min limit
              {elapsedSeconds > 0 ? ` · ${formatCountdown(elapsedSeconds)} elapsed` : ""}
            </p>
          </div>
        </div>

        {/* Standard Start / Progress Indicator */}
        <div className="flex items-center gap-2">
          {runnerState === "idle" ? (
            <Button
              type="button"
              size="sm"
              onClick={handleStart}
              className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-9 px-4 rounded-xl cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 mr-1.5" />
              Start Exam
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
              Ready to Start {bank.stage === "PRE_TEST" ? "Pre-Exam" : "Post-Exam"}
            </h4>
            <p className="text-xs text-gray-600 max-w-lg mx-auto">
              This timed examination has <strong>{totalQuestions}</strong> question
              {totalQuestions === 1 ? "" : "s"} ({bank.totalMarks} total marks) with a continuous{" "}
              <strong>{Math.round(initialDurationSeconds / 60)}-minute</strong> countdown timer.
              Once started, the timer runs continuously until you submit.
            </p>
          </div>
          <Button
            type="button"
            onClick={handleStart}
            className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-10 px-6 rounded-xl cursor-pointer"
          >
            <Play className="w-4 h-4 mr-1.5" />
            Start Exam
          </Button>
        </div>
      )}

      {/* Expired Banner */}
      {runnerState === "expired" && (
        <div className="p-3.5 rounded-xl border border-red-300 bg-red-50 text-red-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              <strong>Time Expired!</strong> Complete any unanswered questions below and submit your examination.
            </span>
          </div>
        </div>
      )}

      {/* Active Questions List (running or expired so user can finish & submit) */}
      {(runnerState === "running" || runnerState === "expired") && (
        <>
          <div className="space-y-3">
            {bank.questions.map((question, qIndex) => {
              const selectedId = selectedAnswers[question.id];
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
                    <Badge
                      variant="outline"
                      className="text-[10px] shrink-0 text-gray-600 bg-white"
                    >
                      {question.marks} {question.marks === 1 ? "mark" : "marks"}
                    </Badge>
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
                            onChange={() => {
                              setError(null);
                              setSelectedAnswers((prev) => ({
                                ...prev,
                                [question.id]: option.id,
                              }));
                            }}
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
        </>
      )}
    </div>
  );
}
