"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ExamStageResult, ExamSubmissionAnswer } from "@/services/exams.service";
import type { StageExamBank } from "@/services/mentee-module-flow.service";

type RunnerState = "idle" | "running" | "paused" | "stopped" | "expired";

interface TimedExamRunnerProps {
  bank: StageExamBank;
  submitResult: ExamStageResult | null;
  submitLabel?: string;
  onSubmitAnswers: (answers: ExamSubmissionAnswer[]) => Promise<ExamStageResult>;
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
    if (runnerState === "idle" || runnerState === "stopped" || runnerState === "expired") {
      if (runnerState === "stopped") {
        setSecondsLeft(initialDurationSeconds);
        setSelectedAnswers({});
      }
    }
    setRunnerState("running");
  };

  const handlePause = () => {
    setRunnerState("paused");
  };

  const handleResume = () => {
    setError(null);
    setRunnerState("running");
  };

  const handleStop = () => {
    setError(null);
    setRunnerState("stopped");
  };

  const handleRestart = () => {
    setError(null);
    setSelectedAnswers({});
    setSecondsLeft(initialDurationSeconds);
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
      setRunnerState("stopped");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to submit examination.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitResult) {
    return (
      <div className="space-y-4">
        <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="font-bold text-sm flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#194611]" />
              Examination Submitted ({submitResult.stage})
            </p>
            <p className="text-xs">
              Score: <strong>{Math.round(submitResult.percentage)}%</strong> (
              {submitResult.earnedMarks} / {submitResult.totalMarks} marks)
            </p>
          </div>
          <Badge className="bg-[#194611] text-white text-xs w-fit">
            Completed
          </Badge>
        </div>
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
                  : runnerState === "paused"
                    ? "Timer Paused"
                    : runnerState === "expired"
                      ? "Time Expired"
                      : "Exam Stopped"}
            </p>
            <p className="text-[11px] text-gray-500">
              {answeredCount} of {totalQuestions} answered ·{" "}
              {Math.round(initialDurationSeconds / 60)} min limit
              {elapsedSeconds > 0 ? ` · ${formatCountdown(elapsedSeconds)} elapsed` : ""}
            </p>
          </div>
        </div>

        {/* Start / Pause / Resume / Stop Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {runnerState === "idle" && (
            <Button
              type="button"
              size="sm"
              onClick={handleStart}
              className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-9 px-4 rounded-xl cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 mr-1.5" />
              Start Exam
            </Button>
          )}

          {runnerState === "running" && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePause}
                className="h-9 px-3 text-xs font-semibold rounded-xl border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100 cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5 mr-1.5" />
                Pause
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleStop}
                className="h-9 px-3 text-xs font-semibold rounded-xl border-red-200 text-red-700 bg-red-50 hover:bg-red-100 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 mr-1.5" />
                Stop Exam
              </Button>
            </>
          )}

          {runnerState === "paused" && (
            <>
              <Button
                type="button"
                size="sm"
                onClick={handleResume}
                className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-9 px-4 rounded-xl cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 mr-1.5" />
                Resume Exam
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleStop}
                className="h-9 px-3 text-xs font-semibold rounded-xl border-red-200 text-red-700 bg-red-50 hover:bg-red-100 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 mr-1.5" />
                Stop Exam
              </Button>
            </>
          )}

          {(runnerState === "stopped" || runnerState === "expired") && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRestart}
              className="h-9 px-3.5 text-xs font-semibold rounded-xl border-gray-300 text-gray-800 hover:bg-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
              {runnerState === "expired" ? "Restart Timer" : "Restart Exam"}
            </Button>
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
            <p className="text-xs text-gray-600 max-w-md mx-auto">
              This timed examination has <strong>{totalQuestions}</strong> question
              {totalQuestions === 1 ? "" : "s"} ({bank.totalMarks} total marks) with a{" "}
              <strong>{Math.round(initialDurationSeconds / 60)}-minute</strong> countdown timer.
              Click <strong>Start Exam</strong> when you are ready.
            </p>
          </div>
          <Button
            type="button"
            onClick={handleStart}
            className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-10 px-6 rounded-xl cursor-pointer"
          >
            <Play className="w-4 h-4 mr-1.5" />
            Start Exam Now
          </Button>
        </div>
      )}

      {/* Paused Screen */}
      {runnerState === "paused" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-8 text-center space-y-3">
          <Pause className="w-8 h-8 text-amber-700 mx-auto" />
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-gray-900">Examination Paused</h4>
            <p className="text-xs text-gray-600">
              Your timer ({formatCountdown(secondsLeft)} remaining) and {answeredCount} selected answer
              {answeredCount === 1 ? "" : "s"} are saved. Resume when ready or stop to restart.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2">
            <Button
              type="button"
              onClick={handleResume}
              className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-9 px-5 rounded-xl cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 mr-1.5" />
              Resume Exam
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleStop}
              className="text-xs font-semibold h-9 px-4 rounded-xl border-red-200 text-red-700 cursor-pointer"
            >
              Stop Exam
            </Button>
          </div>
        </div>
      )}

      {/* Stopped Screen */}
      {runnerState === "stopped" && (
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-8 text-center space-y-3">
          <Square className="w-8 h-8 text-gray-500 mx-auto" />
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-gray-900">Examination Stopped</h4>
            <p className="text-xs text-gray-600">
              You stopped the examination session ({answeredCount} of {totalQuestions} questions answered). Start fresh whenever you are ready.
            </p>
          </div>
          <Button
            type="button"
            onClick={handleRestart}
            className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-9 px-5 rounded-xl cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 mr-1.5" />
            Start Exam Again
          </Button>
        </div>
      )}

      {/* Expired Banner */}
      {runnerState === "expired" && (
        <div className="p-3.5 rounded-xl border border-red-300 bg-red-50 text-red-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              <strong>Time Expired!</strong> Complete any remaining questions below and submit, or restart the exam timer.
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
