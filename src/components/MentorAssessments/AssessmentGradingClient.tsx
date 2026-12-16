"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileText,
  Paperclip,
  Send,
  Building2,
  ExternalLink,
  AlertCircle,
  Loader2,
  BookOpen,
  ListChecks,
  Sliders,
  MessageSquare,
  Plus,
  RefreshCw,
  ClipboardCheck,
  Save,
} from "lucide-react";
import type { MentorAssessment } from "@/types/mentor-assessment";
import { useAuth } from "@/hooks/useAuth";
import {
  getAssessmentDetails,
  submitTheoryScore,
  submitChecklist,
  submitCriteriaScores,
  reviewAndFinalize,
} from "@/services/assessment.service";
import {
  getAssessmentTheoreticalResults,
  setAssessmentPracticalResult,
  syncAssessmentCriteria,
  syncAssessmentTheory,
  type AssessmentTheoreticalResults,
} from "@/services/mentor-assessments.service";
import {
  PRACTICAL_RATING_POINTS,
  getAssessmentPracticalChecklists,
  selectPracticalChecklistsForAssessment,
  submitAssessmentPracticalEvaluation,
  type PracticalChecklist,
  type PracticalEvaluationItemStatus,
  type PracticalEvaluationRating,
  type PracticalEvaluationResponseRecord,
} from "@/services/practical-checklists.service";
import { openUploadedFileInNewTab } from "@/services/resources.service";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface AssessmentGradingClientProps {
  assessmentId: string;
  initialAssessment?: MentorAssessment | null;
  initialLoadError?: string | null;
}

export function AssessmentGradingClient({
  assessmentId,
  initialAssessment,
  initialLoadError = null,
}: AssessmentGradingClientProps) {
  const router = useRouter();
  const { isSuperAdmin, isFacilityAdmin } = useAuth();
  const isAdminReviewer = isSuperAdmin || isFacilityAdmin;
  const gradingPanelRef = useRef<HTMLDivElement | null>(null);
  const [gradingAccordionKey, setGradingAccordionKey] = useState(0);
  const [gradingDefaultTabs, setGradingDefaultTabs] = useState<string[]>([
    "step-theory",
    "step-practical",
    "step-review",
  ]);

  // Network & Loading States
  const [assessment, setAssessment] = useState<MentorAssessment | null>(
    initialAssessment || null
  );
  const [isLoading, setIsLoading] = useState(
    (!initialAssessment || String(initialAssessment.id) !== String(assessmentId)) &&
      !initialLoadError
  );
  const [error, setError] = useState<string | null>(initialLoadError);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Grading Form State
  const [theoryScoreInput, setTheoryScoreInput] = useState<number | null>(
    initialAssessment?.postTestScore != null
      ? Number(initialAssessment.postTestScore)
      : initialAssessment?.theoryScore != null
        ? Number(initialAssessment.theoryScore)
        : null
  );
  const [practicalScore, setPracticalScore] = useState<number>(
    initialAssessment?.practicalScore == null ? 0 : Number(initialAssessment.practicalScore)
  );
  const [hasManualPracticalScore, setHasManualPracticalScore] = useState<boolean>(
    Boolean(initialAssessment?.practicalScore && initialAssessment.practicalScore >= 1)
  );
  const [checklist, setChecklist] = useState<
    Array<{ item: string; checked: boolean }>
  >(initialAssessment?.checklistItems?.map(({ item, checked }) => ({ item, checked })) ?? []);
  const [newChecklistItem, setNewChecklistItem] = useState("");

  const [criteria, setCriteria] = useState<
    Array<{ criterion: string; rating: number }>
  >(
    initialAssessment?.criteriaScores?.map(({ criterion, score }) => ({
      criterion,
      rating: Math.max(0, Math.min(5, Math.round(score / 20))),
    })) ?? []
  );
  const [newCriterion, setNewCriterion] = useState("");

  const [feedback, setFeedback] = useState<string>(initialAssessment?.feedback ?? "");
  const [theoreticalResults, setTheoreticalResults] =
    useState<AssessmentTheoreticalResults | null>(null);
  const [isLoadingTheoretical, setIsLoadingTheoretical] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const res = await getAssessmentTheoreticalResults(assessmentId);
        if (!isMounted) return;
        setTheoreticalResults(res);
        if (res?.postTest?.score !== null && res?.postTest?.score !== undefined) {
          setTheoryScoreInput(Number(res.postTest.score));
        }
        if (
          res?.practicalScore !== null &&
          res?.practicalScore !== undefined &&
          Number.isInteger(res.practicalScore) &&
          res.practicalScore >= 1
        ) {
          setPracticalScore((prev) =>
            prev >= 1 ? prev : Number(res.practicalScore)
          );
        }
      } catch {
        // Eligibility endpoint optional for drafts
      } finally {
        if (isMounted) setIsLoadingTheoretical(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [assessmentId]);

  // Super Admin Published Practical OSCE Checklists
  const [practicalChecklists, setPracticalChecklists] = useState<PracticalChecklist[]>([]);
  const [selectedChecklistId, setSelectedChecklistId] = useState<number | null>(null);
  const [isLoadingChecklists, setIsLoadingChecklists] = useState<boolean>(true);
  const [checklistsError, setChecklistsError] = useState<string | null>(null);
  const [itemResponses, setItemResponses] = useState<
    Record<number, PracticalEvaluationResponseRecord>
  >({});
  const [expandedComments, setExpandedComments] = useState<Record<number, boolean>>({});
  const [isSavingPracticalEval, setIsSavingPracticalEval] = useState(false);
  const [practicalEvalMessage, setPracticalEvalMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const activeChecklist =
    practicalChecklists.find((chk) => chk.id === selectedChecklistId) ??
    practicalChecklists[0] ??
    null;

  // Fetch Super Admin practical checklists applicable to this assessment
  useEffect(() => {
    let isMounted = true;
    const areaId = assessment?.thematicAreaId;

    (async () => {
      if (!isMounted) return;
      try {
        const list = await getAssessmentPracticalChecklists(assessmentId, {
          thematicAreaId: areaId,
        });
        if (!isMounted) return;
        setChecklistsError(null);
        if (list.length === 0) {
          setPracticalChecklists([]);
        } else {
          const { scoped: scopedList, preferred } = selectPracticalChecklistsForAssessment(
            list,
            {
              feedback: assessment?.feedback,
              instructions: assessment?.instructions,
              type: assessment?.type,
            }
          );

          setPracticalChecklists(scopedList);
          setChecklistsError(null);
          setSelectedChecklistId((prev) =>
            prev && scopedList.some((c) => c.id === prev) ? prev : preferred?.id ?? scopedList[0]?.id ?? null
          );

          const initialMap: Record<number, PracticalEvaluationResponseRecord> = {};
          for (const chk of scopedList) {
            if (chk.evaluation?.responses) {
              for (const r of chk.evaluation.responses) {
                initialMap[r.checklist_item_id] = r;
              }
            }
            if (
              chk.evaluation?.practical_score &&
              Number.isInteger(chk.evaluation.practical_score)
            ) {
              setPracticalScore((prev) =>
                prev && prev >= 1 ? prev : Number(chk.evaluation?.practical_score)
              );
            }
          }
          setItemResponses((prev) => ({ ...initialMap, ...prev }));

          const activeTemplate = preferred ?? scopedList[0];
          if (activeTemplate && activeTemplate.items.length > 0) {
            setChecklist((prev) =>
              prev.length > 0
                ? prev
                : activeTemplate.items.map((item) => ({
                    item: item.item_text,
                    checked:
                      item.id !== undefined &&
                      initialMap[item.id]?.status === "performed_correctly",
                  }))
            );
          }
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        setChecklistsError(
          err instanceof Error
            ? err.message
            : "Unable to load published practical checklists for this assessment."
        );
      } finally {
        if (isMounted) setIsLoadingChecklists(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [assessmentId, assessment?.thematicAreaId, assessment?.feedback, assessment?.instructions, assessment?.type]);

  // Fetch assessment details on mount if not provided or if id changes
  useEffect(() => {
    let isMounted = true;
    if (initialLoadError) return;
    if (!initialAssessment || String(initialAssessment.id) !== String(assessmentId)) {
      getAssessmentDetails(assessmentId)
        .then((data) => {
          if (!isMounted) return;
          if (data) {
            setAssessment(data);
            if (data.theoryScore !== undefined && data.theoryScore !== null) {
              setTheoryScoreInput(Number(data.theoryScore));
            }
            if (data.practicalScore !== undefined && data.practicalScore !== null) {
              setPracticalScore(Number(data.practicalScore));
            }
            if (data.checklistItems && data.checklistItems.length > 0) {
              setChecklist(
                data.checklistItems.map((c) => ({
                  item: c.item,
                  checked: Boolean(c.checked),
                }))
              );
            }
            if (data.criteriaScores && data.criteriaScores.length > 0) {
              setCriteria(
                data.criteriaScores.map((c) => ({
                  criterion: c.criterion,
                  rating: Math.max(0, Math.min(5, Math.round(c.score / 20))),
                }))
              );
            }
            if (data.feedback) {
              setFeedback(data.feedback);
            }
          } else {
            setError(`Assessment #${assessmentId} not found.`);
          }
        })
        .catch((err) => {
          if (!isMounted) return;
          setError(err?.message || "Failed to load assessment details.");
        })
        .finally(() => {
          if (isMounted) setIsLoading(false);
        });
    }

    return () => {
      isMounted = false;
    };
  }, [assessmentId, initialAssessment, initialLoadError]);

  // Live checklist rating summary (backend computes official points & percentages upon save/submit)
  const checklistMetrics = useMemo(() => {
    if (!activeChecklist || activeChecklist.items.length === 0) {
      return {
        evaluatedCount: 0,
        applicableCount: 0,
        performedCount: 0,
        earnedPoints: 0,
        maxPoints: 0,
        pct: null as number | null,
        suggestedRating: null as number | null,
      };
    }

    const backendPct = activeChecklist.evaluation?.practical_percentage;
    const backendEarned = activeChecklist.evaluation?.total_earned_points;
    const backendMax = activeChecklist.evaluation?.maximum_possible_points;

    let evaluatedCount = 0;
    let applicableCount = 0;
    let performedCount = 0;
    let earnedPoints = 0;
    let maxPoints = 0;

    for (const item of activeChecklist.items) {
      const resp = item.id ? itemResponses[item.id] : undefined;
      if (!resp) continue;
      evaluatedCount += 1;
      if (resp.status === "not_applicable") continue;

      applicableCount += 1;
      maxPoints += 5;

      if (resp.rating && PRACTICAL_RATING_POINTS[resp.rating] !== undefined) {
        const pts = PRACTICAL_RATING_POINTS[resp.rating];
        earnedPoints += pts;
        if (pts >= 3) performedCount += 1;
      } else if (typeof resp.points === "number" && resp.points >= 1 && resp.points <= 5) {
        earnedPoints += resp.points;
        if (resp.points >= 3) performedCount += 1;
      } else if (typeof resp.score === "number" && resp.score >= 0 && resp.score <= 4) {
        const mappedPts = resp.score + 1;
        earnedPoints += mappedPts;
        if (mappedPts >= 3) performedCount += 1;
      } else if (resp.status === "performed_correctly") {
        earnedPoints += 5;
        performedCount += 1;
      } else if (resp.status === "needs_improvement") {
        earnedPoints += 2;
      } else {
        earnedPoints += 1;
      }
    }

    if (evaluatedCount === 0 || maxPoints === 0) {
      return {
        evaluatedCount,
        applicableCount,
        performedCount,
        earnedPoints: backendEarned ?? 0,
        maxPoints: backendMax ?? 0,
        pct: typeof backendPct === "number" ? Math.round(backendPct) : evaluatedCount > 0 ? 100 : null,
        suggestedRating: evaluatedCount > 0 ? 5 : null,
      };
    }

    const computedPct = Math.round((earnedPoints / maxPoints) * 100);
    const pct =
      activeChecklist.evaluation?.submitted_at && typeof backendPct === "number"
        ? Math.round(backendPct)
        : computedPct;
    const suggestedRating = Math.max(
      1,
      Math.min(5, Math.round(earnedPoints / applicableCount))
    );

    return {
      evaluatedCount,
      applicableCount,
      performedCount,
      earnedPoints:
        activeChecklist.evaluation?.submitted_at && typeof backendEarned === "number"
          ? backendEarned
          : earnedPoints,
      maxPoints:
        activeChecklist.evaluation?.submitted_at && typeof backendMax === "number"
          ? backendMax
          : maxPoints,
      pct,
      suggestedRating,
    };
  }, [activeChecklist, itemResponses]);

  const isChecklistSubmitted = Boolean(
    activeChecklist?.evaluation?.submitted_at ||
      String(activeChecklist?.evaluation?.status || "").toLowerCase() === "submitted"
  );

  // Resolved read-only Theory score (derived strictly from mentee Post-Test / backend score)
  const resolvedTheoryScore: number | null =
    theoreticalResults?.postTest.score !== null &&
    theoreticalResults?.postTest.score !== undefined
      ? Number(theoreticalResults.postTest.score)
      : assessment?.postTestScore !== null && assessment?.postTestScore !== undefined
        ? Number(assessment.postTestScore)
        : assessment?.theoryScore !== null && assessment?.theoryScore !== undefined
          ? Number(assessment.theoryScore)
          : theoryScoreInput;

  // Aggregate score calculation from available Theory and Practical components
  const criteriaAveragePct =
    criteria.length > 0
      ? Math.round(
          criteria.reduce((acc, curr) => acc + curr.rating * 20, 0) / criteria.length
        )
      : null;

  const practicalScorePct =
    checklistMetrics.pct !== null
      ? checklistMetrics.pct
      : practicalScore >= 1
        ? practicalScore * 20
        : criteriaAveragePct;

  const aggregateScore = (() => {
    const hasTheory = resolvedTheoryScore !== null && Number.isFinite(resolvedTheoryScore);
    const hasPractical = practicalScorePct !== null && Number.isFinite(practicalScorePct);
    if (hasTheory && hasPractical) {
      return Math.round((Number(resolvedTheoryScore) + Number(practicalScorePct)) / 2);
    }
    if (hasTheory) return Math.round(Number(resolvedTheoryScore));
    if (hasPractical) return Math.round(Number(practicalScorePct));
    return 0;
  })();

  const handleToggleChecklist = (index: number) => {
    setChecklist((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], checked: !next[index].checked };
      return next;
    });
  };

  const handleRatingChange = (index: number, newRating: number) => {
    setCriteria((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], rating: newRating };
      return next;
    });
  };

  const handleAddChecklistItem = () => {
    const item = newChecklistItem.trim();
    if (!item) return;
    setChecklist((current) => [...current, { item, checked: false }]);
    setNewChecklistItem("");
  };

  const handleAddCriterion = () => {
    const criterion = newCriterion.trim();
    if (!criterion) return;
    setCriteria((current) => [...current, { criterion, rating: 0 }]);
    setNewCriterion("");
  };

  const handleSetChecklistItemStatus = (
    checklistItemId: number | undefined,
    itemText: string,
    status: PracticalEvaluationItemStatus,
    rating?: PracticalEvaluationRating
  ) => {
    if (!checklistItemId) return;
    setItemResponses((prev) => {
      const nextEntry: PracticalEvaluationResponseRecord = {
        ...(prev[checklistItemId] ?? { checklist_item_id: checklistItemId }),
        checklist_item_id: checklistItemId,
        status,
      };
      if (status === "not_applicable") {
        delete nextEntry.rating;
        delete nextEntry.points;
        delete nextEntry.score;
      } else if (rating) {
        nextEntry.rating = rating;
        nextEntry.points = PRACTICAL_RATING_POINTS[rating];
        delete nextEntry.score;
      }
      return {
        ...prev,
        [checklistItemId]: nextEntry,
      };
    });
    const isPassing =
      status === "performed_correctly" ||
      rating === "EXCELLENT" ||
      rating === "VERY_GOOD" ||
      rating === "GOOD";
    setChecklist((prev) =>
      prev.map((row) =>
        row.item === itemText ? { ...row, checked: isPassing } : row
      )
    );
  };

  const handleSetChecklistItemComment = (
    checklistItemId: number | undefined,
    comment: string
  ) => {
    if (!checklistItemId) return;
    setItemResponses((prev) => ({
      ...prev,
      [checklistItemId]: {
        ...(prev[checklistItemId] ?? {
          checklist_item_id: checklistItemId,
          status: "not_observed",
        }),
        checklist_item_id: checklistItemId,
        comment,
      },
    }));
  };

  const handleMarkAllPerformed = () => {
    if (!activeChecklist) return;
    const nextMap: Record<number, PracticalEvaluationResponseRecord> = { ...itemResponses };
    for (const item of activeChecklist.items) {
      if (item.id) {
        nextMap[item.id] = {
          ...(nextMap[item.id] ?? { checklist_item_id: item.id }),
          checklist_item_id: item.id,
          rating: "EXCELLENT",
          points: 5,
          status: "performed_correctly",
        };
      }
    }
    setItemResponses(nextMap);
    setChecklist((prev) =>
      prev.map((row) =>
        activeChecklist.items.some((item) => item.item_text === row.item)
          ? { ...row, checked: true }
          : row
      )
    );
  };

  const buildChecklistResponsesPayload = (checklistObj: PracticalChecklist) => {
    return checklistObj.items
      .filter((item): item is typeof item & { id: number } => Number.isInteger(item.id) && Number(item.id) > 0)
      .map((item) => itemResponses[item.id])
      .filter((resp): resp is PracticalEvaluationResponseRecord => Boolean(resp));
  };

  const handleSavePracticalEvaluation = async (submitEvaluation: boolean) => {
    if (!activeChecklist) return;
    const responses = buildChecklistResponsesPayload(activeChecklist);

    if (responses.length === 0) {
      setPracticalEvalMessage({
        type: "error",
        text: "Evaluate at least one checklist step before saving.",
      });
      return;
    }

    if (submitEvaluation) {
      const missingRequired = activeChecklist.items.filter(
        (item) => item.is_required && item.id && !itemResponses[item.id]
      );
      if (missingRequired.length > 0) {
        setPracticalEvalMessage({
          type: "error",
          text: `Evaluate all ${missingRequired.length} remaining required step(s) before submitting.`,
        });
        return;
      }
    }

    const derivedScore =
      hasManualPracticalScore && practicalScore >= 1 && practicalScore <= 5
        ? practicalScore
        : checklistMetrics.suggestedRating ??
          (practicalScore >= 1 && practicalScore <= 5 ? practicalScore : undefined);

    setIsSavingPracticalEval(true);
    setPracticalEvalMessage(null);
    try {
      const evalRes = await submitAssessmentPracticalEvaluation(assessmentId, {
        checklist_id: activeChecklist.id,
        ...(activeChecklist.module_id && activeChecklist.module_id > 0
          ? { module_id: Number(activeChecklist.module_id) }
          : {}),
        responses,
        ...(derivedScore !== undefined ? { practical_score: derivedScore } : {}),
        ...(feedback.trim() ? { practical_feedback: feedback.trim() } : {}),
        submit: submitEvaluation,
      });

      const resObj =
        evalRes && typeof evalRes === "object"
          ? (evalRes as Record<string, unknown>)
          : {};
      const resData =
        resObj.data && typeof resObj.data === "object"
          ? (resObj.data as Record<string, unknown>)
          : resObj;
      const backendPctNum = Number(
        resData.practical_percentage ??
          (resData.evaluation as Record<string, unknown> | undefined)?.practical_percentage
      );
      const backendEarnedNum = Number(
        resData.total_earned_points ??
          (resData.evaluation as Record<string, unknown> | undefined)?.total_earned_points
      );
      const backendMaxNum = Number(
        resData.maximum_possible_points ??
          (resData.evaluation as Record<string, unknown> | undefined)?.maximum_possible_points
      );
      const backendScoreNum = Number(
        resData.practical_score ??
          (resData.evaluation as Record<string, unknown> | undefined)?.practical_score
      );
      const finalScore =
        Number.isInteger(backendScoreNum) && backendScoreNum >= 1 && backendScoreNum <= 5
          ? backendScoreNum
          : derivedScore;
      const finalPct = Number.isFinite(backendPctNum)
        ? Math.round(backendPctNum)
        : checklistMetrics.pct;
      const pointsNote =
        Number.isFinite(backendEarnedNum) && Number.isFinite(backendMaxNum)
          ? `${backendEarnedNum}/${backendMaxNum} pts · `
          : "";

      if (finalScore !== undefined && finalScore >= 1 && finalScore <= 5) {
        setPracticalScore(finalScore);
      }

      const [refreshedDetails, refreshedTheory, refreshedChecklists] = await Promise.all([
        getAssessmentDetails(assessmentId).catch(() => null),
        getAssessmentTheoreticalResults(assessmentId).catch(() => null),
        getAssessmentPracticalChecklists(assessmentId, {
          thematicAreaId: assessment?.thematicAreaId,
        }).catch(() => null),
      ]);

      if (refreshedDetails) {
        setAssessment(refreshedDetails);
      }
      if (refreshedTheory) {
        setTheoreticalResults(refreshedTheory);
      }
      if (refreshedChecklists && refreshedChecklists.length > 0) {
        setPracticalChecklists((prev) =>
          refreshedChecklists.filter((c) => prev.some((p) => p.id === c.id))
        );
      }

      if (submitEvaluation) {
        const pctLabel =
          finalPct !== null ? ` (${pointsNote}${finalPct}% · ${finalScore ?? "-"}/5)` : "";
        setPracticalEvalMessage({
          type: "success",
          text: `Practical checklist "${activeChecklist.title}" submitted${pctLabel}. Review feedback and click Submit & Finalize in the Grading Panel to complete evaluation.`,
        });
        setGradingDefaultTabs(["step-theory", "step-practical", "step-review"]);
        setGradingAccordionKey((prev) => prev + 1);
        window.setTimeout(() => {
          gradingPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 100);
      } else {
        setPracticalEvalMessage({
          type: "success",
          text: `Draft practical evaluation saved for "${activeChecklist.title}".`,
        });
      }
      router.refresh();
    } catch (err: unknown) {
      setPracticalEvalMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to save practical checklist evaluation.",
      });
    } finally {
      setIsSavingPracticalEval(false);
    }
  };

  const handleSyncScores = async (
    sync: () => Promise<unknown>,
    label: string
  ) => {
    setIsSubmitting(true);
    setStatusMessage(null);
    try {
      await sync();
      const [refreshedTheory, refreshedDetails] = await Promise.all([
        getAssessmentTheoreticalResults(assessmentId).catch(() => null),
        getAssessmentDetails(assessmentId).catch(() => null),
      ]);
      if (refreshedTheory) {
        setTheoreticalResults(refreshedTheory);
        if (refreshedTheory.postTest.score !== null && refreshedTheory.postTest.score !== undefined) {
          setTheoryScoreInput(Number(refreshedTheory.postTest.score));
        }
      }
      if (refreshedDetails) {
        setAssessment(refreshedDetails);
        if (refreshedDetails.theoryScore !== null && refreshedDetails.theoryScore !== undefined) {
          setTheoryScoreInput(Number(refreshedDetails.theoryScore));
        }
      }
      setStatusMessage({ type: "success", text: `${label} synchronized from the backend.` });
      router.refresh();
    } catch (error) {
      setStatusMessage({
        type: "error",
        text: error instanceof Error ? error.message : `Unable to sync ${label.toLowerCase()}.`,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitAndFinalize = async () => {
    const activeResponses = activeChecklist
      ? buildChecklistResponsesPayload(activeChecklist)
      : [];
    const hasPracticalChecklist = Boolean(activeChecklist && activeChecklist.items.length > 0);
    const effectivePracticalScore =
      practicalScore >= 1 && practicalScore <= 5
        ? practicalScore
        : checklistMetrics.suggestedRating ?? 0;

    if (!hasPracticalChecklist && (criteria.length === 0 || checklist.length === 0)) {
      setStatusMessage({
        type: "error",
        text: "Add at least one clinical criterion and one checklist item before submitting the evaluation.",
      });
      return;
    }
    if (!hasPracticalChecklist && criteria.length > 0 && criteria.some((criterion) => criterion.rating < 1)) {
      setStatusMessage({
        type: "error",
        text: "Score every clinical criterion before submitting the evaluation.",
      });
      return;
    }
    if (!Number.isInteger(effectivePracticalScore) || effectivePracticalScore < 1 || effectivePracticalScore > 5) {
      setStatusMessage({
        type: "error",
        text: "Evaluate the practical checklist or enter a practical assessment result (1-5) before finalizing.",
      });
      return;
    }

    if (hasPracticalChecklist && activeChecklist) {
      const missingRequired = activeChecklist.items.filter(
        (item) => item.is_required && item.id && !itemResponses[item.id]
      );
      if (missingRequired.length > 0) {
        setStatusMessage({
          type: "error",
          text: `Evaluate all ${missingRequired.length} remaining required practical checklist step(s) before finalizing.`,
        });
        return;
      }
      if (activeResponses.length === 0) {
        setStatusMessage({
          type: "error",
          text: "Evaluate the practical checklist steps before finalizing.",
        });
        return;
      }
    }

    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      // 1. Sync Theory Score from exam results if available (non-blocking during practical evaluation)
      if (resolvedTheoryScore !== null && Number.isFinite(resolvedTheoryScore)) {
        await submitTheoryScore(assessmentId, {
          theory_score: Math.max(0, Math.min(100, Number(resolvedTheoryScore))),
        }).catch(() => syncAssessmentTheory(assessmentId).catch(() => undefined));
      } else {
        await syncAssessmentTheory(assessmentId).catch(() => undefined);
      }

      // 2. Submit Practical Checklist Evaluation (per-module endpoint sets practical_score)
      if (hasPracticalChecklist && activeChecklist) {
        await submitAssessmentPracticalEvaluation(assessmentId, {
          checklist_id: activeChecklist.id,
          ...(activeChecklist.module_id && activeChecklist.module_id > 0
            ? { module_id: Number(activeChecklist.module_id) }
            : {}),
          responses: activeResponses,
          practical_score: effectivePracticalScore,
          ...(feedback.trim() ? { practical_feedback: feedback.trim() } : {}),
          submit: true,
        });
      }

      // 3. Submit Legacy Checklist / Criteria / Practical Result only when no practical checklist exists
      if (!hasPracticalChecklist) {
        if (checklist.length > 0) {
          await submitChecklist(assessmentId, {
            checklist_items: checklist,
          });
        }
        if (criteria.length > 0) {
          await submitCriteriaScores(assessmentId, {
            criteria_scores: criteria.map((c) => ({
              criterion: c.criterion,
              score: c.rating * 20,
            })),
          });
        }
        await setAssessmentPracticalResult(assessmentId, effectivePracticalScore);
      }

      // 5. Save Mentor Feedback & Finalize (admin /review is only called for Admin accounts)
      const outcome = await reviewAndFinalize(
        assessmentId,
        {
          feedback,
          aggregate_score: aggregateScore,
        },
        { isAdmin: isAdminReviewer }
      );

      setStatusMessage({
        type: "success",
        text: outcome.finalized
          ? "Evaluation successfully submitted and finalized! Redirecting..."
          : "Practical rating, checklist, and feedback saved (awaiting administrator final review). Redirecting...",
      });

      // Redirect mentor back to assessment list upon successful completion
      setTimeout(() => {
        router.push("/my-assessments");
        router.refresh();
      }, 1200);
    } catch (err) {
      console.error("Grading submission error:", err);
      setStatusMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to submit and finalize assessment.",
      });
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center space-y-4">
        <Loader2 className="h-10 w-10 animate-spin text-[#194611]" />
        <p className="text-sm font-semibold text-gray-700">
          Loading assessment & candidate evidence...
        </p>
      </div>
    );
  }

  if (error || !assessment) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-red-50/70 p-8 text-center space-y-4 my-12">
        <AlertCircle className="mx-auto h-12 w-12 text-red-600" />
        <h2 className="text-xl font-bold text-red-900">Unable to Load Assessment</h2>
        <p className="text-sm text-red-700">{error || "Assessment not found."}</p>
        <Link
          href="/my-assessments"
          className="inline-flex items-center gap-2 rounded-lg bg-[#194611] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#12330c]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Return to Assessments</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-20">
      {/* Page Header & Navigation */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-gray-200 pb-4">
        <div>
          <Link
            href="/my-assessments"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 transition hover:text-[#194611]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Assessments List
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
              {assessment.type}
            </h1>
            <Badge
              className={cn(
                "uppercase tracking-wider font-semibold text-xs py-1 px-3",
                assessment.status === "PASS"
                  ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                  : assessment.status === "NEEDS_REVIEW"
                  ? "bg-amber-100 text-amber-800 border-amber-300"
                  : "bg-blue-100 text-blue-800 border-blue-300"
              )}
            >
              {assessment.status.replace("_", " ")}
            </Badge>
          </div>
        </div>

        {/* Aggregate Score Display */}
        <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-2.5 shadow-xs">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-[#194611]">
            <Award className="h-5 w-5" />
          </span>
          <div>
            <div className="text-[11px] font-semibold uppercase text-gray-500">
              Live Aggregate Score
            </div>
            <div className="text-xl font-bold text-gray-900 leading-tight">
              {aggregateScore}%
            </div>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border p-4 text-sm font-medium",
            statusMessage.type === "success"
              ? "bg-emerald-50 border-emerald-300 text-emerald-900"
              : "bg-red-50 border-red-300 text-red-900"
          )}
        >
          {statusMessage.type === "success" ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
          ) : (
            <AlertCircle className="h-5 w-5 text-red-700 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* TOP CARD: THEORETICAL EXAM RESULTS (PRE-TEST & POST-TEST) */}
      <Card className="border-emerald-200 bg-white shadow-xs">
        <CardHeader className="border-b border-gray-100 bg-emerald-50/40 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold text-[#194611] flex items-center gap-2">
                <BookOpen className="h-4 w-4" />
                Theoretical Exam Results
              </CardTitle>
              <CardDescription className="text-xs text-gray-600 mt-0.5">
                Mentee Pre-Test &amp; Post-Test performance recorded prior to practical checklist evaluation
              </CardDescription>
            </div>
            {theoreticalResults && (
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  className={cn(
                    "text-xs font-semibold",
                    theoreticalResults.eligibleForCertificate
                      ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                      : theoreticalResults.eligibilityStatus === "not_eligible" ||
                          theoreticalResults.noActivePassingRule
                        ? "bg-rose-100 text-rose-900 border border-rose-300"
                        : "bg-amber-100 text-amber-900 border border-amber-300"
                  )}
                >
                  Certificate:{" "}
                  {theoreticalResults.eligibleForCertificate
                    ? "ELIGIBLE"
                    : theoreticalResults.noActivePassingRule
                      ? "NO ACTIVE PASSING RULE"
                      : theoreticalResults.eligibilityStatus === "not_eligible"
                        ? "NOT ELIGIBLE"
                        : theoreticalResults.eligibilityStatus.replace(/_/g, " ").toUpperCase()}
                </Badge>
                {theoreticalResults.eligibleForCertificate && (
                  <Link
                    href={`/certificates?${new URLSearchParams({
                      menteeId: String(assessment.menteeId),
                      ...(assessment.thematicAreaId
                        ? { thematicAreaId: String(assessment.thematicAreaId) }
                        : {}),
                    }).toString()}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#194611] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#12330c] transition"
                  >
                    <Award className="h-3 w-3" />
                    Issue Certificate →
                  </Link>
                )}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          {isLoadingTheoretical ? (
            <div className="flex items-center gap-2 text-xs text-gray-500 py-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#194611]" />
              <span>Loading theoretical exam scores...</span>
            </div>
          ) : (
            <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {/* Pre-Test */}
              <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    Pre-Test (Baseline)
                  </span>
                  <Badge variant="outline" className="bg-white text-[10px]">
                    Diagnostic
                  </Badge>
                </div>
                <div className="mt-1.5 text-2xl font-bold text-gray-900">
                  {theoreticalResults?.preTest.score !== null &&
                  theoreticalResults?.preTest.score !== undefined
                    ? `${Math.round(theoreticalResults.preTest.score)}%`
                    : assessment.preTestScore !== null && assessment.preTestScore !== undefined
                      ? `${Math.round(assessment.preTestScore)}%`
                      : "Pending"}
                </div>
                <p className="mt-0.5 text-[11px] text-gray-500">
                  {theoreticalResults?.preTest.totalMarks
                    ? `${theoreticalResults.preTest.earnedMarks ?? 0} / ${theoreticalResults.preTest.totalMarks} marks`
                    : "Diagnostic baseline"}
                </p>
              </div>

              {/* Post-Test */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#194611]">
                    Post-Test (Theoretical)
                  </span>
                  <Badge
                    className={cn(
                      "text-[10px] capitalize",
                      theoreticalResults?.postTest.status === "passed"
                        ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                        : theoreticalResults?.postTest.status === "failed"
                          ? "bg-red-100 text-red-900 border border-red-300"
                          : "bg-white text-gray-700 border border-gray-200"
                    )}
                  >
                    {theoreticalResults?.postTest.status ?? "pending"}
                  </Badge>
                </div>
                <div className="mt-1.5 text-2xl font-bold text-[#194611]">
                  {theoreticalResults?.postTest.score !== null &&
                  theoreticalResults?.postTest.score !== undefined
                    ? `${Math.round(theoreticalResults.postTest.score)}%`
                    : assessment.postTestScore !== null && assessment.postTestScore !== undefined
                      ? `${Math.round(assessment.postTestScore)}%`
                      : assessment.theoryScore !== null && assessment.theoryScore !== undefined
                        ? `${Math.round(assessment.theoryScore)}%`
                        : "Pending"}
                </div>
                <p className="mt-0.5 text-[11px] text-gray-600">
                  {theoreticalResults?.postTest.minimumScore !== null &&
                  theoreticalResults?.postTest.minimumScore !== undefined
                    ? `Pass threshold: ${theoreticalResults.postTest.minimumScore}%`
                    : "Required theoretical score"}
                </p>
              </div>

              {/* Practical Score Status */}
              <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    Practical OSCE Target
                  </span>
                  <Badge variant="outline" className="bg-white text-[10px] capitalize">
                    {theoreticalResults?.practicalStatus ?? "pending"}
                  </Badge>
                </div>
                <div className="mt-1.5 text-2xl font-bold text-gray-900">
                  {practicalScore > 0
                    ? `${practicalScore} / 5`
                    : theoreticalResults?.practicalScore
                      ? `${theoreticalResults.practicalScore} / 5`
                      : "Pending"}
                </div>
                <p className="mt-0.5 text-[11px] text-gray-500">
                  {theoreticalResults?.practicalMinimum !== null &&
                  theoreticalResults?.practicalMinimum !== undefined
                    ? `Minimum required: ${theoreticalResults.practicalMinimum} / 5`
                    : "Evaluate practical checklist below"}
                </p>
              </div>
            </div>

            {theoreticalResults &&
              !theoreticalResults.eligibleForCertificate &&
              (theoreticalResults.unmetRequirements?.length ?? 0) > 0 && (
                <div
                  className={cn(
                    "rounded-xl border px-3.5 py-2.5 text-xs space-y-1",
                    theoreticalResults.eligibilityStatus === "not_eligible" ||
                      theoreticalResults.noActivePassingRule
                      ? "border-rose-200 bg-rose-50/70 text-rose-900"
                      : "border-amber-200 bg-amber-50/70 text-amber-900"
                  )}
                >
                  <p className="font-semibold">
                    {theoreticalResults.noActivePassingRule
                      ? "Passing rule required for certificate eligibility:"
                      : "Remaining requirements for certificate eligibility:"}
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {theoreticalResults.unmetRequirements?.map((req, idx) => (
                      <li key={idx}>{req}</li>
                    ))}
                  </ul>
                </div>
              )}

            {theoreticalResults?.practicalModules &&
              theoreticalResults.practicalModules.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                  <span className="font-semibold text-gray-500">Module Practical Status:</span>
                  {theoreticalResults.practicalModules.map((mod) => (
                    <Badge
                      key={mod.moduleId}
                      variant="outline"
                      className={cn(
                        "text-[10px]",
                        mod.status === "passed"
                          ? "bg-emerald-50 text-[#194611] border-emerald-200"
                          : mod.status === "failed"
                            ? "bg-rose-50 text-rose-800 border-rose-200"
                            : "bg-gray-50 text-gray-700 border-gray-200"
                      )}
                    >
                      {mod.moduleTitle || `Module #${mod.moduleId}`}: {mod.status}
                      {mod.practicalScore !== null ? ` (${mod.practicalScore}/5)` : ""}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2-COLUMN RESPONSIVE LAYOUT (lg:grid-cols-3) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* ======================================================== */}
        {/* LEFT COLUMN: EVIDENCE VIEWER (col-span-2)               */}
        {/* ======================================================== */}
        <div className="space-y-6 lg:col-span-2">
          {/* Mentee Details Card */}
          <Card className="border-gray-200 shadow-xs">
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-base font-bold text-[#194611] shadow-2xs">
                    {assessment.menteeName
                      .split(" ")
                      .map((p) => p[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                  <div>
                    <CardTitle className="text-lg font-bold text-gray-900">
                      {assessment.menteeName}
                    </CardTitle>
                    <CardDescription className="text-xs text-gray-600">
                      {assessment.menteeTitle || "Resident Midwife"}
                    </CardDescription>
                  </div>
                </div>

                <div className="flex flex-col sm:items-end text-xs text-gray-600 space-y-1">
                  {assessment.facilityName && (
                    <span className="flex items-center gap-1 font-medium text-gray-800">
                      <Building2 className="h-3.5 w-3.5 text-gray-500" />
                      {assessment.facilityName}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-gray-400" />
                    Assigned: {assessment.date}
                  </span>
                  {assessment.dueDate && (
                    <span className="flex items-center gap-1 text-amber-700 font-medium">
                      <Clock className="h-3.5 w-3.5" />
                      Due: {assessment.dueDate}
                    </span>
                  )}
                </div>
              </div>
            </CardHeader>
          </Card>

          {/* Clinical Case Scope & Instructions */}
          <Card className="border-gray-200 shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold text-gray-900 flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#194611]" />
                Clinical Case Scope & Instructions
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-2">
              <div className="rounded-lg bg-gray-50 p-4 text-sm text-gray-800 leading-relaxed border border-gray-100 whitespace-pre-wrap">
                {(assessment.instructions?.trim() ||
                  assessment.feedback?.trim() ||
                  "")
                  .replace(/\s*\|\s*\[Checklist\s*#\d+\]/gi, "")
                  .replace(/\[Checklist\s*#\d+\]/gi, "")
                  .trim() ||
                  activeChecklist?.description?.trim() ||
                  (activeChecklist
                    ? `Observe and evaluate practical competency for ${activeChecklist.title}${
                        activeChecklist.procedure ? ` (${activeChecklist.procedure})` : ""
                      }.`
                    : "No clinical case instructions were provided for this assessment.")}
              </div>

              {assessment.referenceLink && (
                <div className="flex items-center gap-2 text-xs pt-1">
                  <span className="font-semibold text-gray-700">Reference Protocol:</span>
                  <a
                    href={assessment.referenceLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#194611] hover:underline font-medium"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {assessment.referenceLink}
                  </a>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Practical Exam & OSCE Checklist (Published by Super Admin) */}
          <Card className="border-emerald-200/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-gray-100 bg-emerald-50/40">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-bold text-[#194611] flex items-center gap-2">
                    <ClipboardCheck className="h-4 w-4" />
                    Practical Exam &amp; OSCE Checklist
                  </CardTitle>
                  <CardDescription className="text-xs text-gray-600 mt-0.5">
                    Published clinical observation checklist from Super Admin for{" "}
                    <span className="font-semibold text-gray-800">{assessment.type}</span>
                  </CardDescription>
                </div>
                {activeChecklist && (
                  <div className="flex flex-wrap items-center gap-2">
                    {isChecklistSubmitted && (
                      <Badge className="bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-semibold">
                        Submitted
                      </Badge>
                    )}
                    {checklistMetrics.pct !== null && (
                      <Badge variant="outline" className="bg-white text-[11px] font-semibold text-[#194611] border-emerald-200">
                        {checklistMetrics.maxPoints > 0
                          ? `${checklistMetrics.earnedPoints}/${checklistMetrics.maxPoints} pts · `
                          : ""}
                        {checklistMetrics.pct}%
                      </Badge>
                    )}
                    <Badge variant="outline" className="bg-white text-[11px] font-semibold text-[#194611] border-emerald-200">
                      v{activeChecklist.version || 1} · {activeChecklist.items.length} Steps
                    </Badge>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleMarkAllPerformed}
                      className="h-7 text-[11px] font-semibold border-emerald-300 text-[#194611] hover:bg-emerald-50 cursor-pointer"
                    >
                      Mark All Excellent
                    </Button>
                  </div>
                )}
              </div>

              {practicalChecklists.length > 1 && (
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {practicalChecklists.map((chk) => (
                    <button
                      key={chk.id}
                      type="button"
                      onClick={() => setSelectedChecklistId(chk.id)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-xs font-semibold border transition cursor-pointer",
                        activeChecklist?.id === chk.id
                          ? "bg-[#194611] text-white border-[#194611]"
                          : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                      )}
                    >
                      {chk.title} {chk.procedure ? `(${chk.procedure})` : ""}
                    </button>
                  ))}
                </div>
              )}
            </CardHeader>

            <CardContent className="pt-4 space-y-3">
              {practicalEvalMessage && (
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium",
                    practicalEvalMessage.type === "success"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                      : "border-red-300 bg-red-50 text-red-900"
                  )}
                >
                  {practicalEvalMessage.type === "success" ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
                  )}
                  <span>{practicalEvalMessage.text}</span>
                </div>
              )}

              {isLoadingChecklists ? (
                <div className="flex items-center gap-2 py-6 text-xs text-gray-500 justify-center">
                  <Loader2 className="h-4 w-4 animate-spin text-[#194611]" />
                  <span>Loading Super Admin practical checklist...</span>
                </div>
              ) : checklistsError ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  {checklistsError}
                </div>
              ) : !activeChecklist ? (
                <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50/50 p-5 text-center text-xs text-gray-500">
                  No published practical OSCE checklist has been linked to{" "}
                  <span className="font-semibold text-gray-700">{assessment.type}</span> yet.
                  Once a Super Admin publishes a Practical Assessment checklist for this thematic area, it will appear here automatically.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-gray-900">{activeChecklist.title}</p>
                        {activeChecklist.procedure && (
                          <p className="text-xs text-gray-600">
                            Procedure: <span className="font-semibold">{activeChecklist.procedure}</span>
                          </p>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-[#194611]">
                        Evaluated:{" "}
                        {
                          activeChecklist.items.filter(
                            (i) => i.id && Boolean(itemResponses[i.id])
                          ).length
                        }{" "}
                        / {activeChecklist.items.length}
                      </div>
                    </div>
                    {activeChecklist.description && (
                      <p className="mt-1.5 text-xs text-gray-600">{activeChecklist.description}</p>
                    )}
                  </div>

                  {activeChecklist.items.length === 0 ? (
                    <p className="text-xs text-gray-500 italic py-2">
                      This practical checklist does not have any observation steps yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {activeChecklist.items.map((item, idx) => {
                        const resp = item.id ? itemResponses[item.id] : undefined;
                        const currentStatus = resp?.status;
                        const currentRating: PracticalEvaluationRating | undefined =
                          resp?.rating ??
                          (typeof resp?.points === "number"
                            ? resp.points >= 5
                              ? "EXCELLENT"
                              : resp.points === 4
                                ? "VERY_GOOD"
                                : resp.points === 3
                                  ? "GOOD"
                                  : resp.points === 2
                                    ? "SATISFACTORY"
                                    : "POOR"
                            : typeof resp?.score === "number"
                              ? resp.score >= 4
                                ? "EXCELLENT"
                                : resp.score === 3
                                  ? "VERY_GOOD"
                                  : resp.score === 2
                                    ? "GOOD"
                                    : resp.score === 1
                                      ? "SATISFACTORY"
                                      : "POOR"
                              : undefined);

                        const ratingOptions: Array<{
                          rating: PracticalEvaluationRating;
                          points: number;
                          status: PracticalEvaluationItemStatus;
                          label: string;
                          activeClass: string;
                        }> = [
                          {
                            rating: "POOR",
                            points: 1,
                            status: "not_observed",
                            label: "Poor (1 pt)",
                            activeClass: "bg-red-600 text-white border-red-600",
                          },
                          {
                            rating: "SATISFACTORY",
                            points: 2,
                            status: "needs_improvement",
                            label: "Satisfactory (2 pts)",
                            activeClass: "bg-orange-500 text-white border-orange-500",
                          },
                          {
                            rating: "GOOD",
                            points: 3,
                            status: "performed_correctly",
                            label: "Good (3 pts)",
                            activeClass: "bg-amber-500 text-white border-amber-500",
                          },
                          {
                            rating: "VERY_GOOD",
                            points: 4,
                            status: "performed_correctly",
                            label: "Very Good (4 pts)",
                            activeClass: "bg-emerald-600 text-white border-emerald-600",
                          },
                          {
                            rating: "EXCELLENT",
                            points: 5,
                            status: "performed_correctly",
                            label: "Excellent (5 pts)",
                            activeClass: "bg-[#194611] text-white border-[#194611]",
                          },
                        ];

                        return (
                          <div
                            key={item.id ?? `${idx}-${item.item_text}`}
                            className="rounded-xl border border-gray-200 bg-white p-3 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2 min-w-0 flex-1">
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[11px] font-bold text-gray-700">
                                  {idx + 1}
                                </span>
                                <p className="text-xs font-semibold text-gray-900 leading-snug pt-0.5">
                                  {item.item_text}
                                </p>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {item.is_critical && (
                                  <Badge className="bg-red-50 text-red-700 border border-red-200 text-[10px] px-1.5 py-0">
                                    Critical
                                  </Badge>
                                )}
                                {item.id ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedComments((prev) => ({
                                        ...prev,
                                        [item.id as number]: !prev[item.id as number],
                                      }))
                                    }
                                    className="text-[11px] font-medium text-gray-500 hover:text-[#194611] cursor-pointer"
                                  >
                                    {expandedComments[item.id] ? "Hide note" : "+ Note"}
                                  </button>
                                ) : null}
                              </div>
                            </div>

                            {item.id ? (
                              <div className="flex flex-wrap gap-1.5">
                                {ratingOptions.map((opt) => {
                                  const isSelected =
                                    currentStatus !== "not_applicable" &&
                                    currentRating === opt.rating;
                                  return (
                                    <button
                                      key={opt.rating}
                                      type="button"
                                      onClick={() =>
                                        handleSetChecklistItemStatus(
                                          item.id,
                                          item.item_text,
                                          opt.status,
                                          opt.rating
                                        )
                                      }
                                      className={cn(
                                        "rounded-md border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                                        isSelected
                                          ? opt.activeClass
                                          : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                                      )}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSetChecklistItemStatus(
                                      item.id,
                                      item.item_text,
                                      "not_applicable"
                                    )
                                  }
                                  className={cn(
                                    "rounded-md border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
                                    currentStatus === "not_applicable"
                                      ? "bg-slate-600 text-white border-slate-600"
                                      : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100"
                                  )}
                                >
                                  N/A
                                </button>
                              </div>
                            ) : (
                              <p className="text-[11px] text-amber-700">
                                Item ID missing from backend template; display-only step.
                              </p>
                            )}

                            {item.id && expandedComments[item.id] && (
                              <Input
                                value={resp?.comment ?? ""}
                                onChange={(e) =>
                                  handleSetChecklistItemComment(item.id, e.target.value)
                                }
                                placeholder="Observation note or feedback for this step..."
                                className="h-8 text-xs"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {activeChecklist.items.some((item) => Boolean(item.id)) && (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-gray-100">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isSavingPracticalEval || isSubmitting}
                        onClick={() => handleSavePracticalEvaluation(false)}
                        className="text-xs font-semibold cursor-pointer"
                      >
                        <Save className="mr-1.5 h-3.5 w-3.5" />
                        Save Checklist Draft
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSavingPracticalEval || isSubmitting}
                        onClick={() => handleSavePracticalEvaluation(true)}
                        className="bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold cursor-pointer"
                      >
                        {isSavingPracticalEval ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Submit Practical Checklist
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Submitted Case Files & Digital Evidence (only shown when attachments exist) */}
          {((assessment.evidence && assessment.evidence.length > 0) ||
            (assessment.attachmentNames && assessment.attachmentNames.length > 0)) && (
          <Card className="border-gray-200 shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold text-gray-900 flex items-center gap-2">
                <Paperclip className="h-4 w-4 text-[#194611]" />
                Candidate Submitted Evidence & Attachments
              </CardTitle>
              <CardDescription className="text-xs text-gray-500">
                Uploaded case logs, signed checklists, digital partographs, or clinical notes.
              </CardDescription>
            </CardHeader>

            <CardContent className="pt-2">
              {assessment.evidence && assessment.evidence.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {assessment.evidence.map((ev, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 p-3 hover:bg-gray-100/80 transition"
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <FileCheck2 className="h-5 w-5 shrink-0 text-[#194611]" />
                        <span className="truncate text-xs font-semibold text-gray-800">
                          {ev.title}
                        </span>
                      </div>
                      {ev.file_id && (
                        <button
                          type="button"
                          onClick={() => {
                            openUploadedFileInNewTab(ev.file_id as number).catch((err: unknown) => {
                              setStatusMessage({
                                type: "error",
                                text:
                                  err instanceof Error
                                    ? err.message
                                    : "Unable to download evidence file.",
                              });
                            });
                          }}
                          className="shrink-0 rounded p-1.5 text-gray-600 hover:bg-white hover:text-gray-900 transition cursor-pointer"
                          title="Download Evidence"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {assessment.attachmentNames!.map((name, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 p-3"
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <FileText className="h-5 w-5 shrink-0 text-emerald-800" />
                        <span className="truncate text-xs font-semibold text-gray-800">
                          {name}
                        </span>
                      </div>
                      <Badge variant="outline" className="text-[10px]">
                        Attached
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          )}
        </div>

        {/* ======================================================== */}
        {/* RIGHT COLUMN: STICKY GRADING PANEL (col-span-1)          */}
        {/* ======================================================== */}
        <div ref={gradingPanelRef} className="lg:col-span-1">
          <div className="sticky top-4 space-y-4">
            <Card className="border-gray-200 shadow-md">
              <CardHeader className="border-b border-gray-100 bg-gray-50/70 pb-3">
                <CardTitle className="text-base font-bold text-gray-900">
                  Grading Panel
                </CardTitle>
                <CardDescription className="text-xs text-gray-500">
                  Theory score is locked from the mentee&apos;s exam; record practical rating and sign-off below.
                </CardDescription>
              </CardHeader>

              <CardContent className="p-0">
                <Accordion
                  key={gradingAccordionKey}
                  type="multiple"
                  defaultValue={gradingDefaultTabs}
                >
                  {/* 1. THEORY SCORE (READ-ONLY) */}
                  <AccordionItem value="step-theory">
                    <AccordionTrigger>
                      <span className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-[#194611]" />
                        <span>Theory Score (From Exam)</span>
                      </span>
                    </AccordionTrigger>
                    <AccordionContent className="space-y-3">
                      <p className="text-xs text-gray-500">
                        Automatically pulled from the mentee&apos;s Theoretical Post-Test exam and cannot be edited manually.
                      </p>
                      <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2.5">
                        <span className="text-xs font-semibold text-gray-700">
                          Post-Test Score
                        </span>
                        <span className="text-base font-bold text-[#194611]">
                          {resolvedTheoryScore !== null
                            ? `${Math.round(resolvedTheoryScore)}%`
                            : "Pending"}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isSubmitting}
                        onClick={() =>
                          handleSyncScores(() => syncAssessmentTheory(assessmentId), "Theory score")
                        }
                        className="w-full text-xs cursor-pointer"
                      >
                        <RefreshCw className="mr-2 h-3.5 w-3.5" />
                        Sync Latest Exam Score
                      </Button>
                    </AccordionContent>
                  </AccordionItem>

                  {/* Practical observation result */}
                  <AccordionItem value="step-practical">
                    <AccordionTrigger>
                      <span className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-[#194611]" />
                        <span>Practical Result (1-5)</span>
                      </span>
                    </AccordionTrigger>
                    <AccordionContent className="space-y-3">
                      <p className="text-xs text-gray-500">
                        {checklistMetrics.suggestedRating !== null
                          ? `Suggested from checklist: ${checklistMetrics.suggestedRating} / 5 (${checklistMetrics.pct}% performed). Adjust 1-5 if needed.`
                          : "Record the observed practical competency rating on the 1-5 scale."}
                      </p>
                      <div className="grid grid-cols-5 gap-1.5">
                        {[1, 2, 3, 4, 5].map((val) => {
                          const activeVal =
                            practicalScore >= 1
                              ? practicalScore
                              : checklistMetrics.suggestedRating ?? 0;
                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={() => {
                                setHasManualPracticalScore(true);
                                setPracticalScore(val);
                              }}
                              className={cn(
                                "py-1.5 text-xs font-bold rounded-md border transition cursor-pointer",
                                activeVal === val
                                  ? "bg-[#194611] text-white border-[#194611] shadow-2xs"
                                  : "bg-white text-gray-700 border-gray-200 hover:bg-gray-100"
                              )}
                            >
                              {val}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex justify-between text-[10px] text-gray-400">
                        <span>1: Needs Support</span>
                        <span>3: Competent</span>
                        <span>5: Mastery</span>
                      </div>
                    </AccordionContent>
                  </AccordionItem>

                  {/* 2. LEGACY PROCEDURAL CHECKLIST (only when no Super Admin checklist exists) */}
                  {!activeChecklist && (
                  <AccordionItem value="step-checklist">
                    <AccordionTrigger>
                      <span className="flex items-center gap-2">
                        <ListChecks className="h-4 w-4 text-[#194611]" />
                        <span>Custom Checklist Steps</span>
                      </span>
                    </AccordionTrigger>
                    <AccordionContent className="space-y-2.5">
                      <p className="text-xs text-gray-500 mb-2">
                        Check off clinical steps observed during patient care:
                      </p>
                      {checklist.length === 0 ? (
                        <p className="text-xs text-gray-400 italic py-1">Add the clinical steps to observe for this assessment.</p>
                      ) : checklist.map((item, idx) => (
                        <div
                          key={idx}
                          onClick={() => handleToggleChecklist(idx)}
                          className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-gray-100 bg-gray-50/60 p-2.5 hover:bg-gray-100/80 transition"
                        >
                          <Checkbox checked={item.checked} className="mt-0.5" readOnly />
                          <span
                            className={cn(
                              "text-xs select-none leading-tight",
                              item.checked ? "text-gray-900 font-medium" : "text-gray-500"
                            )}
                          >
                            {item.item}
                          </span>
                        </div>
                      ))}
                      <div className="flex gap-2 pt-2">
                        <Input
                          value={newChecklistItem}
                          onChange={(event) => setNewChecklistItem(event.target.value)}
                          placeholder="Add a clinical checklist step"
                          aria-label="New checklist item"
                        />
                        <Button type="button" variant="outline" onClick={handleAddChecklistItem}>
                          <Plus className="mr-1 h-4 w-4" />
                          Add
                        </Button>
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                  )}

                  {/* 3. OPTIONAL ADDITIONAL CRITERIA RUBRIC (legacy fallback only when no Super Admin checklist exists) */}
                  {!activeChecklist && (
                  <AccordionItem value="step-rubric">
                    <AccordionTrigger>
                      <span className="flex items-center gap-2">
                        <Sliders className="h-4 w-4 text-[#194611]" />
                        <span>Additional Criteria Rubric (1-5)</span>
                      </span>
                    </AccordionTrigger>
                    <AccordionContent className="space-y-4">
                      <p className="text-xs text-gray-500">
                        Optional domain criteria scoring on a 1 (Novice) to 5 (Mastered) scale.
                      </p>
                      {criteria.length === 0 ? (
                        <p className="text-xs text-gray-400 italic py-1">Add clinical criteria if needed for custom assessments.</p>
                      ) : criteria.map((c, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-gray-100 bg-gray-50/60 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between text-xs font-semibold text-gray-800">
                            <span>{c.criterion}</span>
                            <span className="text-[#194611] font-bold">
                              {c.rating ? `${c.rating} / 5 (${c.rating * 20}%)` : "Not scored"}
                            </span>
                          </div>

                          {/* 1 to 5 scale buttons */}
                          <div className="grid grid-cols-5 gap-1 pt-1">
                            {[1, 2, 3, 4, 5].map((val) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => handleRatingChange(idx, val)}
                                className={cn(
                                  "py-1 text-xs font-bold rounded-md border transition cursor-pointer",
                                  c.rating === val
                                    ? "bg-[#194611] text-white border-[#194611] shadow-2xs"
                                    : "bg-white text-gray-700 border-gray-200 hover:bg-gray-100"
                                )}
                              >
                                {val}
                              </button>
                            ))}
                          </div>

                          <div className="flex justify-between text-[10px] text-gray-400">
                            <span>1: Novice</span>
                            <span>3: Competent</span>
                            <span>5: Master</span>
                          </div>
                        </div>
                      ))}

                      <div className="space-y-2 pt-2">
                        <div className="flex gap-2">
                          <Input
                            value={newCriterion}
                            onChange={(event) => setNewCriterion(event.target.value)}
                            placeholder="Add a clinical criterion"
                            aria-label="New clinical criterion"
                          />
                          <Button type="button" variant="outline" onClick={handleAddCriterion}>
                            <Plus className="mr-1 h-4 w-4" />
                            Add
                          </Button>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isSubmitting}
                          onClick={() =>
                            handleSyncScores(() => syncAssessmentCriteria(assessmentId), "Criteria scores")
                          }
                        >
                          <RefreshCw className="mr-2 h-4 w-4" />
                          Sync from rubric
                        </Button>
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                  )}

                  {/* 4. FINAL REVIEW */}
                  <AccordionItem value="step-review">
                    <AccordionTrigger>
                      <span className="flex items-center gap-2">
                        <MessageSquare className="h-4 w-4 text-[#194611]" />
                        <span>Review & Feedback</span>
                      </span>
                    </AccordionTrigger>
                    <AccordionContent className="space-y-2">
                      <p className="text-xs text-gray-500">
                        Provide qualitative preceptor feedback and learning focus:
                      </p>
                      <Textarea
                        rows={3}
                        value={feedback}
                        onChange={(e) => setFeedback(e.target.value)}
                        placeholder="Clinical observations, bedside strengths, and focus topics..."
                        className="text-xs"
                      />
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </CardContent>

              {/* ACTION: PRIMARY SUBMIT & FINALIZE BUTTON */}
              <CardFooter className="border-t border-gray-100 bg-gray-50/80 p-4">
                <Button
                  onClick={handleSubmitAndFinalize}
                  disabled={isSubmitting}
                  className="w-full bg-[#194611] hover:bg-[#12330c] text-white font-semibold py-2.5 text-xs shadow-xs cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      <span>Submitting Evaluation...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4 mr-2" />
                      <span>{isAdminReviewer ? "Submit & Finalize" : "Submit Evaluation"}</span>
                    </>
                  )}
                </Button>
              </CardFooter>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
