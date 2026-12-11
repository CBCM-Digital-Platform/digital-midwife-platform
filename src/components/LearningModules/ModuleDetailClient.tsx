"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type {
  LearningModule,
  ModuleContent,
} from "@/types/learning";
import {
  addContent,
  updateModule,
  deleteModule,
  updateContent,
  deleteContent,
  AddContentPayload,
} from "@/services/super-admin.service";
import {
  getThematicAreaNameMap,
  resolveThematicAreaTitle,
  getModuleContents,
  getModuleAssignedMentees,
  grantModuleAccessToMentee,
  revokeModuleAccessToMentee,
  isAssessmentMaterial,
} from "@/services/learning.service";
import {
  createPracticalChecklist,
  getPracticalChecklists,
  publishPracticalChecklist,
  type PracticalChecklist,
} from "@/services/practical-checklists.service";
import {
  getMyExamResults,
  submitExamStage,
  type ExamStageResult,
} from "@/services/exams.service";
import { getMyMentees } from "@/services/my-mentees.service";
import type { MyMentee } from "@/types/my-mentee";
import {
  assignResourceToMentee,
  completeAssignedResource,
  downloadAssignedResource,
  openResourceInNewTab,
  detectBackendResourceType,
  createDocumentPdfFile,
} from "@/services/resources.service";
import {
  getMenteeModuleFlowContext,
  markModuleMaterialComplete,
  confirmModuleTrainingCompletion,
  type MenteeModuleFlowContext,
  type StageExamBank,
  type MenteeModuleStage,
} from "@/services/mentee-module-flow.service";
import { useAuth } from "@/hooks/useAuth";
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Video,
  Globe,
  Headphones,
  Download,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Layers,
  Sparkles,
  ListChecks,
  Info,
  Plus,
  Check,
  Award,
  GraduationCap,
  ClipboardCheck,
  UploadCloud,
  UserPlus,
  Users,
  X,
  Stethoscope,
  Pencil,
  Trash2,
  Lock,
  Unlock,
  KeyRound,
  PlayCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ENDPOINTS } from "@/services/endpoints";

interface ChecklistRowItem {
  id: string;
  item_text: string;
  weight: number;
  is_critical: boolean;
}

const DEFAULT_OSCE_PRESETS: ChecklistRowItem[] = [
  {
    id: "preset-1",
    item_text:
      "Verifies patient identity, reviews clinical history, and explains the procedure to obtain verbal/written informed consent.",
    weight: 10,
    is_critical: false,
  },
  {
    id: "preset-2",
    item_text:
      "Performs hand hygiene according to WHO protocol and dons sterile gloves and appropriate personal protective equipment (PPE).",
    weight: 15,
    is_critical: true,
  },
  {
    id: "preset-3",
    item_text:
      "Prepares all required sterile instruments, uterotonics, and resuscitation equipment in advance of the clinical intervention.",
    weight: 15,
    is_critical: true,
  },
  {
    id: "preset-4",
    item_text:
      "Executes the standardized clinical intervention according to national guidelines while actively communicating with the patient.",
    weight: 40,
    is_critical: true,
  },
  {
    id: "preset-5",
    item_text:
      "Safely disposes of sharps and biohazardous waste, cleans instruments, washes hands, and documents findings in the patient chart.",
    weight: 20,
    is_critical: false,
  },
];

interface ModuleDetailClientProps {
  module: LearningModule;
  initialContents: ModuleContent[];
  userRole?: string;
}

export function ModuleDetailClient({
  module: initialModule,
  initialContents,
  userRole: propUserRole = "mentor",
}: ModuleDetailClientProps) {
  const router = useRouter();

  // 1. Role Check using auth hook
  const { user } = useAuth();
  const effectiveRole = user?.role || propUserRole;
  const rawRole = String(effectiveRole || "").toLowerCase().trim().replace(/[-_\s]/g, "");

  const isSuperAdmin =
    rawRole === "systemadmin" ||
    rawRole === "superadmin" ||
    rawRole === "admin";

  const isFacilityAdmin = false;
  const isMentor = rawRole === "mentor";
  const isMentee = rawRole === "mentee" || (!isSuperAdmin && !isMentor);

  // Module & Contents State
  const [currentModule, setCurrentModule] = useState<LearningModule>(initialModule);

  const [moduleChecklists, setModuleChecklists] = useState<PracticalChecklist[]>([]);
  const [publishingChecklistId, setPublishingChecklistId] = useState<number | null>(null);

  const refreshModuleChecklists = () => {
    if (!isSuperAdmin || !currentModule?.thematicAreaId) return;
    getPracticalChecklists({ thematic_area_id: Number(currentModule.thematicAreaId) })
      .then((list) => setModuleChecklists(list))
      .catch(() => {
        // Ignore if checklist query is unavailable
      });
  };

  useEffect(() => {
    refreshModuleChecklists();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdmin, currentModule?.thematicAreaId]);

  const handlePublishDraftChecklist = async (checklistId: number) => {
    setPublishingChecklistId(checklistId);
    setFeedbackMessage(null);
    try {
      await publishPracticalChecklist(checklistId);
      setFeedbackMessage({
        type: "success",
        text: "Practical checklist published! Mentors can now use it inside Assessments.",
      });
      refreshModuleChecklists();
    } catch (err: unknown) {
      setFeedbackMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to publish practical checklist.",
      });
    } finally {
      setPublishingChecklistId(null);
    }
  };
  const [contents, setContents] = useState<ModuleContent[]>(initialContents);
  const [feedbackMessage, setFeedbackMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const isModuleAuthorized =
    currentModule.isAuthorized !== false &&
    (currentModule.isAuthorized === true || String(currentModule.status).toLowerCase() === "published");

  // Persistent assignments cache for current mentee/module
  const [assignedResourceIds, setAssignedResourceIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("cbcm_mentee_resource_assignments");
        if (stored) {
          const list = JSON.parse(stored);
          if (Array.isArray(list)) {
            const ids = list
              .filter(
                (a: any) =>
                  !a.moduleId ||
                  String(a.moduleId) === String(currentModule.id)
              )
              .map((a: any) => String(a.resourceId));
            setAssignedResourceIds(new Set(ids));
          }
        }
      } catch {
        // ignore
      }
    }
  }, [currentModule.id]);

  // Client-side fetch to load database contents (e.g. mentee assigned resources via /api/v1/learning/my/resources)
  useEffect(() => {
    if (contents.length === 0 && currentModule?.id) {
      getModuleContents(currentModule.id)
        .then((fresh: ModuleContent[]) => {
          if (fresh && fresh.length > 0) {
            setContents(fresh);
          }
        })
        .catch(() => {
          // Keep empty if none assigned in the database
        });
    }
  }, [currentModule?.id, contents.length]);

  // Mentee Progress State (Persistent via localStorage)
  const [completedContentIds, setCompletedContentIds] = useState<Set<string>>(new Set());

  // Automatically resolve official clinical title for thematic area if missing or generic
  useEffect(() => {
    const name = currentModule.thematicAreaName;
    const id = currentModule.thematicAreaId;
    if (!name || name.startsWith("Thematic Area #") || !isNaN(Number(name))) {
      getThematicAreaNameMap().then((map) => {
        const resolved = resolveThematicAreaTitle(id, name, map);
        if (resolved && resolved !== name && !resolved.startsWith("Thematic Area #")) {
          setCurrentModule((prev) => ({
            ...prev,
            thematicAreaName: resolved,
          }));
        }
      });
    }
  }, [currentModule.thematicAreaId, currentModule.thematicAreaName]);

  useEffect(() => {
    setCompletedContentIds(new Set(contents.filter((content) => content.isCompleted).map((content) => String(content.id))));
  }, [contents]);

  const toggleMaterialCompletion = async (contentId: string | number) => {
    if (isMentee && isTheoryLocked) {
      setFeedbackMessage({
        type: "error",
        text: "Course theory is locked (is_locked: true) after Post-Exam submission.",
      });
      return;
    }

    const targetItem = contents.find((c) => String(c.id) === String(contentId));
    if (isMentee && targetItem && isItemGated(targetItem).isLocked) {
      setFeedbackMessage({
        type: "error",
        text: "Complete the Pre-Exam first to unlock training material completion.",
      });
      return;
    }

    const idStr = String(contentId);
    if (isMentee && !completedContentIds.has(idStr)) {
      try {
        await markModuleMaterialComplete(currentModule.id, contentId);
        setCompletedContentIds((prev) => {
          const next = new Set(prev);
          next.add(idStr);
          return next;
        });
        await refreshMenteeFlow();
        setFeedbackMessage({
          type: "success",
          text: "Training material marked complete and saved.",
        });
      } catch (err: unknown) {
        try {
          await completeAssignedResource(contentId);
          setCompletedContentIds((prev) => {
            const next = new Set(prev);
            next.add(idStr);
            return next;
          });
          await refreshMenteeFlow();
        } catch {
          setFeedbackMessage({
            type: "error",
            text: err instanceof Error ? err.message : "Unable to mark material complete on server.",
          });
        }
      }
      return;
    }
  };

  const openMaterial = async (item: ModuleContent, isExternalLink: boolean) => {
    if (isMentee && isItemGated(item).isLocked) {
      setFeedbackMessage({
        type: "error",
        text: isItemGated(item).reason || "This material is currently locked.",
      });
      return;
    }

    if (isExternalLink) {
      if (item.url && item.url !== "#") window.open(item.url, "_blank", "noopener,noreferrer");
      return;
    }

    try {
      if (!isMentee) {
        await openResourceInNewTab(item.id, item.fileId);
        return;
      }

      let blob: Blob;
      try {
        blob = await downloadAssignedResource(item.id);
      } catch {
        await openResourceInNewTab(item.id, item.fileId);
        return;
      }
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (error: unknown) {
      setFeedbackMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Unable to open this clinical material.",
      });
    }
  };

  // ----------------------------------------------------
  // Mentee Sequential 4-Stage Workflow (Live Backend State)
  // ----------------------------------------------------
  type MenteeProgressStage = MenteeModuleStage;

  const [flowContext, setFlowContext] = useState<MenteeModuleFlowContext | null>(null);
  const [activeMainTab, setActiveMainTab] = useState<string>("overview");
  const [isLoadingFlow, setIsLoadingFlow] = useState(false);
  const [isConfirmingCompletion, setIsConfirmingCompletion] = useState(false);
  const [menteeStage, setMenteeStage] = useState<MenteeProgressStage>(1);
  const [pretestScore, setPretestScore] = useState<number | null>(null);
  const [postTestScore, setPostTestScore] = useState<number | null>(null);
  const [trainingConfirmed, setTrainingConfirmed] = useState(false);
  const [isTheoryLocked, setIsTheoryLocked] = useState(false);
  const [readyForPractical, setReadyForPractical] = useState(false);
  const [isAnswerKeyModalOpen, setIsAnswerKeyModalOpen] = useState(false);

  const [isExamModalOpen, setIsExamModalOpen] = useState(false);
  const [activeExamType, setActiveExamType] = useState<"PRETEST" | "POST_TEST">("PRETEST");
  const [activeExamBank, setActiveExamBank] = useState<StageExamBank | null>(null);
  const [selectedExamAnswers, setSelectedExamAnswers] = useState<Record<number, number>>({});
  const [isSubmittingExam, setIsSubmittingExam] = useState(false);
  const [examSubmitResult, setExamSubmitResult] = useState<ExamStageResult | null>(null);
  const [examError, setExamError] = useState<string | null>(null);

  const refreshMenteeFlow = async () => {
    if (!isMentee || !currentModule?.id) return;
    setIsLoadingFlow(true);
    try {
      const ctx = await getMenteeModuleFlowContext(currentModule.id, {
        thematicAreaId: currentModule.thematicAreaId,
        contentItems: contents,
      });
      setFlowContext(ctx);
      setMenteeStage(ctx.stage);
      setPretestScore(ctx.pretestScore);
      setPostTestScore(ctx.postTestScore);
      setTrainingConfirmed(ctx.trainingConfirmed);
      setIsTheoryLocked(ctx.isTheoryLocked);
      setReadyForPractical(ctx.readyForPractical);

      if (ctx.assignedResourceIds.length > 0) {
        setAssignedResourceIds(new Set(ctx.assignedResourceIds));
      }
      if (ctx.completedContentIds.length > 0) {
        setCompletedContentIds((prev) => {
          const merged = new Set(prev);
          for (const cid of ctx.completedContentIds) merged.add(cid);
          return merged;
        });
      }
    } catch {
      // Preserve current state if network fails temporarily
    } finally {
      setIsLoadingFlow(false);
    }
  };

  useEffect(() => {
    if (isMentee && currentModule?.id) {
      refreshMenteeFlow();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMentee, currentModule?.id, currentModule?.thematicAreaId, contents.length]);

  const handleConfirmTrainingComplete = async () => {
    if (!isMentee || isTheoryLocked) return;
    setIsConfirmingCompletion(true);
    try {
      const res = await confirmModuleTrainingCompletion(
        currentModule.id,
        flowContext?.cycleId
      );
      await refreshMenteeFlow();
      setTrainingConfirmed(true);
      setFeedbackMessage({
        type: "success",
        text: res.message || "Training completion confirmed. Your mentor has been notified and Post-Exam will unlock once approved.",
      });
    } catch (err: unknown) {
      setFeedbackMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Unable to confirm training completion yet. Ensure all required training resources are marked done.",
      });
    } finally {
      setIsConfirmingCompletion(false);
    }
  };

  const handleStartExam = (type: "PRETEST" | "POST_TEST") => {
    if (isTheoryLocked) {
      setFeedbackMessage({
        type: "error",
        text: "Course theory is locked (is_locked: true). Exam retakes are disabled.",
      });
      return;
    }
    if (type === "POST_TEST" && menteeStage < 3) {
      setFeedbackMessage({
        type: "error",
        text: "Post-Exam is locked until your mentor unlocks it after module completion.",
      });
      return;
    }

    const bank =
      type === "PRETEST" ? flowContext?.pretestExam ?? null : flowContext?.postTestExam ?? null;
    setActiveExamType(type);
    setActiveExamBank(bank);
    setSelectedExamAnswers({});
    setExamSubmitResult(null);
    setExamError(null);
    setIsExamModalOpen(true);

    if (bank?.id) {
      const apiStage = type === "PRETEST" ? "PRE_TEST" : "POST_TEST";
      getMyExamResults(bank.id)
        .then((results) => {
          const matched = results.find((r) => r.stage === apiStage);
          if (matched) setExamSubmitResult(matched);
        })
        .catch(() => {});
    }
  };

  const handleSubmitExam = async () => {
    if (!activeExamBank) return;
    const answers = activeExamBank.questions
      .map((q) => ({
        questionId: q.id,
        optionId: selectedExamAnswers[q.id],
      }))
      .filter((a): a is { questionId: number; optionId: number } => Boolean(a.optionId));

    if (answers.length !== activeExamBank.questions.length) {
      setExamError("Please answer all questions before submitting the examination.");
      return;
    }

    setIsSubmittingExam(true);
    setExamError(null);
    try {
      const apiStage = activeExamType === "PRETEST" ? "PRE_TEST" : "POST_TEST";
      const result = await submitExamStage(activeExamBank.id, apiStage, answers);
      setExamSubmitResult(result);
      await refreshMenteeFlow();
      if (apiStage === "PRE_TEST") {
        setActiveMainTab("resources");
      }
      setFeedbackMessage({
        type: "success",
        text: `${activeExamType === "PRETEST" ? "Pre-Test" : "Post-Test"} submitted! Score: ${Math.round(result.percentage)}% (${result.earnedMarks}/${result.totalMarks}).`,
      });
    } catch (err: unknown) {
      setExamError(
        err instanceof Error ? err.message : "Failed to submit examination."
      );
    } finally {
      setIsSubmittingExam(false);
    }
  };

  const handleSubmitInlinePretest = async () => {
    const bank = flowContext?.pretestExam;
    if (!bank) return;
    const answers = bank.questions
      .map((q) => ({
        questionId: q.id,
        optionId: selectedExamAnswers[q.id],
      }))
      .filter((a): a is { questionId: number; optionId: number } => Boolean(a.optionId));

    if (answers.length !== bank.questions.length) {
      setExamError("Please answer all questions before submitting the Pre-Exam.");
      return;
    }

    setIsSubmittingExam(true);
    setExamError(null);
    try {
      const result = await submitExamStage(bank.id, "PRE_TEST", answers);
      setExamSubmitResult(result);
      setSelectedExamAnswers({});
      await refreshMenteeFlow();
      setActiveMainTab("resources");
      setFeedbackMessage({
        type: "success",
        text: `Pre-Exam submitted! Score: ${Math.round(result.percentage)}% (${result.earnedMarks}/${result.totalMarks}). Module materials are now unlocked.`,
      });
    } catch (err: unknown) {
      setExamError(
        err instanceof Error ? err.message : "Failed to submit Pre-Exam."
      );
    } finally {
      setIsSubmittingExam(false);
    }
  };

  // 1. Facilitator Guide Guard: strictly hide from mentees
  const isFacilitatorGuide = (item: ModuleContent) => {
    const cat = String(item.category || "").toUpperCase();
    const title = String(item.title || "").toLowerCase();
    return cat === "FACILITATOR_GUIDE" || title.includes("facilitator guide");
  };

  // 2. Classify content type for sequential gating
  const getItemStageType = (
    item: ModuleContent
  ): "PRETEST" | "POST_TEST" | "ANSWER_KEY" | "PARTICIPANT_MANUAL" | "PRACTICAL_ASSESSMENT" | "TRAINING" => {
    const cat = String(item.category || "").toUpperCase();
    const stage = String(item.examinationStage || "").toUpperCase();
    const title = String(item.title || "").toLowerCase();

    if (cat === "PARTICIPANT_MANUAL" || title.includes("participant manual")) {
      return "PARTICIPANT_MANUAL";
    }
    if (cat === "ANSWER_KEY" || title.includes("answer key")) {
      return "ANSWER_KEY";
    }
    if (cat === "PRACTICAL_ASSESSMENT" || title.includes("practical assessment") || title.includes("osce")) {
      return "PRACTICAL_ASSESSMENT";
    }
    if (
      stage === "PRE_TEST" ||
      stage === "PRETEST" ||
      cat === "PRETEST" ||
      title.includes("pre-test") ||
      title.includes("pre-exam") ||
      title.includes("pretest")
    ) {
      return "PRETEST";
    }
    if (
      cat === "EXAMINATION" ||
      cat === "POST_TEST" ||
      stage === "POST_TEST" ||
      title.includes("post-test") ||
      title.includes("post-exam") ||
      title.includes("posttest")
    ) {
      return "POST_TEST";
    }
    return "TRAINING";
  };

  // 3. Role-Filtered Visible Contents:
  // - Mentee: hides FACILITATOR_GUIDE, hides ANSWER_KEY until Stage 4
  // - Mentor: excludes Theoretical Exams & Practical Assessments (moved to My Assessments)
  const visibleContents = useMemo<ModuleContent[]>(() => {
    if (!isMentee) return contents;
    return contents.filter((item: ModuleContent) => {
      if (isFacilitatorGuide(item)) return false;
      const stageType = getItemStageType(item);
      if (stageType === "ANSWER_KEY" && menteeStage < 4) {
        return false;
      }
      return true;
    });
  }, [contents, isMentee, menteeStage]);

  const mentorVisibleContents = useMemo<ModuleContent[]>(() => {
    if (!isMentor) return contents;
    return contents.filter((item: ModuleContent) => !isAssessmentMaterial(item));
  }, [contents, isMentor]);

  const displayedContents = isMentee
    ? visibleContents
    : isMentor
      ? mentorVisibleContents
      : contents;

  // 4. Sequential Gating Logic per item
  const isItemGated = (item: ModuleContent) => {
    if (!isMentee) return { isLocked: false, badgeText: null, reason: null };
    const stageType = getItemStageType(item);

    // Stage 1: Pre-Exam and Participant Manual unlocked. All other materials & exams locked.
    if (menteeStage === 1) {
      if (stageType === "PRETEST") {
        return { isLocked: false, badgeText: "Pre-Exam Active", reason: "Ready to take" };
      }
      if (stageType === "PARTICIPANT_MANUAL") {
        return {
          isLocked: false,
          badgeText: "Available Before Pre-Exam",
          reason: "Participant Manual is available only before submitting the Pre-Exam.",
        };
      }
      return {
        isLocked: true,
        badgeText: "Complete Pre-Exam to Unlock",
        reason: "Locked until baseline pre-examination is submitted.",
      };
    }

    // Stage 2: Pre-Exam Done. Training materials unlocked. Participant Manual locked (pre-exam only).
    if (menteeStage === 2) {
      if (stageType === "PRETEST") {
        return {
          isLocked: true,
          badgeText: pretestScore !== null ? `Pre-Exam: ${pretestScore}% (Completed)` : "Pre-Exam (Completed)",
          reason: "Baseline established. Retakes disabled.",
        };
      }
      if (stageType === "PARTICIPANT_MANUAL") {
        return {
          isLocked: true,
          badgeText: "Available Before Pre-Exam Only",
          reason: "Participant Manual is only available before submitting the Pre-Exam.",
        };
      }
      if (stageType === "TRAINING") {
        return { isLocked: false, badgeText: "Unlocked", reason: "Unlocked after Pre-Exam submission" };
      }
      if (stageType === "POST_TEST") {
        return {
          isLocked: true,
          badgeText: "Waiting for Mentor to Unlock",
          reason: trainingConfirmed
            ? "Mentor notified of module completion. Waiting for mentor to unlock Post-Exam."
            : "Complete training materials and notify your mentor to request Post-Exam unlock.",
        };
      }
      if (stageType === "PRACTICAL_ASSESSMENT") {
        return {
          isLocked: true,
          badgeText: "Complete Post-Exam First",
          reason: "Practical assessment readiness unlocks after Post-Exam submission.",
        };
      }
      if (stageType === "ANSWER_KEY") {
        return { isLocked: true, badgeText: "Hidden until Post-Exam", reason: "Hidden" };
      }
    }

    // Stage 3: Mentor Unlocked Post-Exam!
    if (menteeStage === 3) {
      if (stageType === "PRETEST") {
        return {
          isLocked: true,
          badgeText: pretestScore !== null ? `Pre-Exam: ${pretestScore}% (Completed)` : "Pre-Exam (Completed)",
          reason: "Baseline established",
        };
      }
      if (stageType === "PARTICIPANT_MANUAL") {
        return {
          isLocked: true,
          badgeText: "Available Before Pre-Exam Only",
          reason: "Participant Manual is only available before submitting the Pre-Exam.",
        };
      }
      if (stageType === "TRAINING") {
        return { isLocked: false, badgeText: "Unlocked", reason: "Unlocked for review" };
      }
      if (stageType === "POST_TEST") {
        return { isLocked: false, badgeText: "Post-Exam Unlocked", reason: "Unlocked by mentor - ready to take" };
      }
      if (stageType === "PRACTICAL_ASSESSMENT") {
        return {
          isLocked: true,
          badgeText: "Complete Post-Exam First",
          reason: "Submit Post-Exam to become ready for Practical Assessment.",
        };
      }
      if (stageType === "ANSWER_KEY") {
        return { isLocked: true, badgeText: "Hidden until Post-Exam", reason: "Hidden" };
      }
    }

    // Stage 4: Post-Exam submitted! Answer Key revealed. Course Theory Locked (is_locked: true).
    if (menteeStage === 4) {
      if (stageType === "PRETEST") {
        return {
          isLocked: true,
          badgeText: pretestScore !== null ? `Pre-Exam: ${pretestScore}% (Locked)` : "Pre-Exam (Locked)",
          reason: "Baseline established",
        };
      }
      if (stageType === "TRAINING") {
        return {
          isLocked: true,
          badgeText: "Course Theory Locked",
          reason: "Course theory is locked (is_locked: true) after Post-Exam completion.",
        };
      }
      if (stageType === "PARTICIPANT_MANUAL") {
        return {
          isLocked: true,
          badgeText: "Available Before Pre-Exam Only",
          reason: "Participant Manual is only available before submitting the Pre-Exam.",
        };
      }
      if (stageType === "POST_TEST") {
        return {
          isLocked: true,
          badgeText: postTestScore !== null
            ? `Course Theory Completed & Locked (${postTestScore}%)`
            : "Course Theory Completed & Locked",
          reason: "is_locked: true — Retakes disabled.",
        };
      }
      if (stageType === "ANSWER_KEY") {
        return { isLocked: false, badgeText: "Official Answer Key Revealed", reason: "Unlocked for review" };
      }
      if (stageType === "PRACTICAL_ASSESSMENT") {
        return {
          isLocked: false,
          badgeText: "Ready for Practical Assessment",
          reason: "Course theory passed/completed. Ready for mentor practical observation.",
        };
      }
    }

    return { isLocked: false, badgeText: null, reason: null };
  };

  const hasPreTestInContents = useMemo(() => {
    return contents.some((item: ModuleContent) => getItemStageType(item) === "PRETEST");
  }, [contents]);

  const hasPostTestInContents = useMemo(() => {
    return contents.some((item: ModuleContent) => getItemStageType(item) === "POST_TEST");
  }, [contents]);

  const hasAnswerKeyInContents = useMemo(() => {
    return contents.some((item: ModuleContent) => getItemStageType(item) === "ANSWER_KEY");
  }, [contents]);

  const participantManualContents = useMemo(() => {
    return visibleContents.filter(
      (item: ModuleContent) => getItemStageType(item) === "PARTICIPANT_MANUAL"
    );
  }, [visibleContents]);

  const unlockedTrainingContents = useMemo(() => {
    return visibleContents.filter(
      (item: ModuleContent) => getItemStageType(item) === "TRAINING"
    );
  }, [visibleContents]);

  const progressPool =
    isMentee && menteeStage >= 2 && unlockedTrainingContents.length > 0
      ? unlockedTrainingContents
      : visibleContents;

  const menteeCompletedCount = progressPool.filter((c: ModuleContent) =>
    completedContentIds.has(String(c.id))
  ).length;
  const menteeProgressPercent =
    progressPool.length > 0 ? Math.round((menteeCompletedCount / progressPool.length) * 100) : 0;

  // ----------------------------------------------------
  // Mentor Module Access & Resource Assignment State & Handlers
  // ----------------------------------------------------
  const [myMentees, setMyMentees] = useState<MyMentee[]>([]);
  const [isLoadingMentees, setIsLoadingMentees] = useState<boolean>(false);
  const [isModuleAccessModalOpen, setIsModuleAccessModalOpen] = useState(false);
  const [moduleGrantedMenteeIds, setModuleGrantedMenteeIds] = useState<Set<string>>(new Set());
  const [selectedAccessMenteeIds, setSelectedAccessMenteeIds] = useState<Array<string | number>>([]);
  const [isLoadingModuleAccess, setIsLoadingModuleAccess] = useState(false);
  const [isSavingModuleAccess, setIsSavingModuleAccess] = useState(false);
  const [revokingMenteeId, setRevokingMenteeId] = useState<string | null>(null);
  const [assigningResource, setAssigningResource] = useState<ModuleContent | null>(null);
  const [selectedMenteeIds, setSelectedMenteeIds] = useState<(string | number)[]>([]);
  const [isSubmittingAssignment, setIsSubmittingAssignment] = useState<boolean>(false);
  const [resourceAssignments, setResourceAssignments] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem(`cbcm_module_resource_assignments_${currentModule.id}`);
        if (stored) {
          setResourceAssignments(JSON.parse(stored));
        }
      } catch {
        // ignore
      }
    }
  }, [currentModule.id]);

  useEffect(() => {
    if (isMentor) {
      setIsLoadingMentees(true);
      getMyMentees()
        .then((data) => setMyMentees(data || []))
        .catch(() => setMyMentees([]))
        .finally(() => setIsLoadingMentees(false));
    }
  }, [isMentor]);

  const loadModuleGrantedMentees = async () => {
    setIsLoadingModuleAccess(true);
    try {
      const assigned = await getModuleAssignedMentees(currentModule.id);
      setModuleGrantedMenteeIds(new Set(assigned.map((a) => String(a.menteeId))));
    } catch {
      // Keep existing state if endpoint unavailable
    } finally {
      setIsLoadingModuleAccess(false);
    }
  };

  const handleOpenModuleAccessModal = () => {
    setSelectedAccessMenteeIds([]);
    setIsModuleAccessModalOpen(true);
    void loadModuleGrantedMentees();
  };

  const handleToggleAccessMentee = (menteeId: string | number) => {
    setSelectedAccessMenteeIds((prev) =>
      prev.includes(menteeId) ? prev.filter((id) => id !== menteeId) : [...prev, menteeId]
    );
  };

  const handleGrantModuleAccess = async () => {
    if (selectedAccessMenteeIds.length === 0) return;
    setIsSavingModuleAccess(true);
    setFeedbackMessage(null);
    const errors: string[] = [];
    let grantedCount = 0;

    for (const mId of selectedAccessMenteeIds) {
      try {
        await grantModuleAccessToMentee(currentModule.id, mId);
        grantedCount++;
      } catch (err: unknown) {
        const name = myMentees.find((m) => String(m.id) === String(mId))?.name ?? `Mentee #${mId}`;
        errors.push(`${name}: ${err instanceof Error ? err.message : "Failed to grant access"}`);
      }
    }

    await loadModuleGrantedMentees();
    setSelectedAccessMenteeIds([]);
    setIsSavingModuleAccess(false);

    if (errors.length === 0) {
      setIsModuleAccessModalOpen(false);
      setFeedbackMessage({
        type: "success",
        text: `Granted module access to ${grantedCount} mentee${grantedCount === 1 ? "" : "s"}. They will see the Pre-Exam first upon opening this module.`,
      });
    } else {
      setFeedbackMessage({
        type: "error",
        text: errors.join(" • "),
      });
    }
  };

  const handleRevokeModuleAccess = async (menteeId: string | number) => {
    setRevokingMenteeId(String(menteeId));
    try {
      await revokeModuleAccessToMentee(currentModule.id, menteeId);
      await loadModuleGrantedMentees();
      setFeedbackMessage({
        type: "success",
        text: "Module access revoked for mentee.",
      });
    } catch (err: unknown) {
      setFeedbackMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to revoke module access.",
      });
    } finally {
      setRevokingMenteeId(null);
    }
  };

  const handleOpenAssignResource = (item: ModuleContent) => {
    setAssigningResource(item);
    setSelectedMenteeIds([]);
  };

  const handleToggleMentee = (menteeId: string | number) => {
    setSelectedMenteeIds((prev) =>
      prev.includes(menteeId) ? prev.filter((id) => id !== menteeId) : [...prev, menteeId]
    );
  };

  const handleToggleSelectAllMentees = () => {
    if (selectedMenteeIds.length === myMentees.length) {
      setSelectedMenteeIds([]);
    } else {
      setSelectedMenteeIds(myMentees.map((m) => m.id));
    }
  };

  const handleConfirmAssignResource = async () => {
    if (!assigningResource || selectedMenteeIds.length === 0) return;
    setIsSubmittingAssignment(true);
    try {
      const res = await assignResourceToMentee(
        assigningResource.id,
        selectedMenteeIds,
        currentModule.id,
        assigningResource
      );
      if (res.success) {
        const assignedNames = myMentees
          .filter((m) => selectedMenteeIds.includes(m.id))
          .map((m) => m.name);

        setResourceAssignments((prev) => {
          const updated = {
            ...prev,
            [String(assigningResource.id)]: Array.from(
              new Set([...(prev[String(assigningResource.id)] || []), ...assignedNames])
            ),
          };
          try {
            localStorage.setItem(
              `cbcm_module_resource_assignments_${currentModule.id}`,
              JSON.stringify(updated)
            );
            // Also ensure all current contents and assigned resource are saved in module contents cache
            const modKey = `cbcm_module_contents_${currentModule.id}`;
            const rawMod = localStorage.getItem(modKey);
            const existingMod = rawMod ? JSON.parse(rawMod) : [...contents];
            const found = existingMod.some((m: any) => String(m.id) === String(assigningResource.id));
            if (!found) {
              existingMod.push(assigningResource);
            }
            localStorage.setItem(modKey, JSON.stringify(existingMod));
          } catch {
            // ignore
          }
          return updated;
        });

        // Track resource locally as assigned
        setAssignedResourceIds((prev) => new Set([...Array.from(prev), String(assigningResource.id)]));

        setFeedbackMessage({
          type: "success",
          text: res.message || `Resource "${assigningResource.title}" assigned successfully to ${selectedMenteeIds.length} mentee(s).`,
        });
        setAssigningResource(null);
        setSelectedMenteeIds([]);
      } else {
        throw new Error(res.message || "Failed to assign resource to mentees.");
      }
    } catch (err: any) {
      setFeedbackMessage({
        type: "error",
        text: err?.message || "Failed to assign resource to selected mentees.",
      });
    } finally {
      setIsSubmittingAssignment(false);
    }
  };

  // ----------------------------------------------------
  // Super Admin CRUD Modals State
  // ----------------------------------------------------

  // A. Edit Module Modal
  const [isEditModuleOpen, setIsEditModuleOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(currentModule.title);
  const [editDescription, setEditDescription] = useState(currentModule.description);
  const [editStatus, setEditStatus] = useState(currentModule.status);
  const [isSavingModule, setIsSavingModule] = useState(false);
  const [editIsAuthorized, setEditIsAuthorized] = useState(Boolean(currentModule.isAuthorized));
  const [newMaterialIsPublished, setNewMaterialIsPublished] = useState(true);
  const [newMaterialIsAuthorized, setNewMaterialIsAuthorized] = useState(true);
  const [editContentIsPublished, setEditContentIsPublished] = useState(true);
  const [editContentIsAuthorized, setEditContentIsAuthorized] = useState(true);
  const [isQuickPublishing, setIsQuickPublishing] = useState(false);

  // B. Delete Module Modal
  const [isDeleteModuleOpen, setIsDeleteModuleOpen] = useState(false);
  const [isDeletingModule, setIsDeletingModule] = useState(false);

  // C. Add Learning Material Modal
  const [isAddMaterialOpen, setIsAddMaterialOpen] = useState(false);
  const [newMaterialType, setNewMaterialType] = useState<"pdf" | "video" | "audio" | "presentation" | "link">("pdf");
  const [newMaterialCategory, setNewMaterialCategory] = useState<
    "PARTICIPANT_MANUAL" | "POWERPOINT_PRESENTATION" | "FACILITATOR_GUIDE" | "ANSWER_KEY" | "PRACTICAL_ASSESSMENT"
  >("PARTICIPANT_MANUAL");
  const [newMaterialTitle, setNewMaterialTitle] = useState("");
  const [isNewMaterialTitleCustomized, setIsNewMaterialTitleCustomized] = useState(false);
  const [newTrainingUploadMethod, setNewTrainingUploadMethod] = useState<"file" | "link">("file");
  const [newMaterialDesc, setNewMaterialDesc] = useState("");
  const [newMaterialUrl, setNewMaterialUrl] = useState("");
  const [newMaterialFile, setNewMaterialFile] = useState<File | null>(null);
  const [isSubmittingMaterial, setIsSubmittingMaterial] = useState(false);
  const [materialModalError, setMaterialModalError] = useState<string | null>(null);
  const modalFileInputRef = useRef<HTMLInputElement>(null);

  // Practical Assessment Topic & Checklist State
  const [selectedTopicId, setSelectedTopicId] = useState<string>("");
  const [customTopicName, setCustomTopicName] = useState<string>("");
  const [procedureName, setProcedureName] = useState<string>("");
  const [practicalChecklistItems, setPracticalChecklistItems] =
    useState<ChecklistRowItem[]>(DEFAULT_OSCE_PRESETS);

  const handleAddChecklistStep = () => {
    setPracticalChecklistItems((prev) => [
      ...prev,
      {
        id: `step-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        item_text: "",
        weight: 10,
        is_critical: false,
      },
    ]);
  };

  const handleRemoveChecklistStep = (id: string) => {
    setPracticalChecklistItems((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleUpdateChecklistStep = (
    id: string,
    field: keyof ChecklistRowItem,
    val: any
  ) => {
    setPracticalChecklistItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: val } : item))
    );
  };

  const handleLoadPresets = () => {
    setPracticalChecklistItems(DEFAULT_OSCE_PRESETS);
  };

  // D. Edit Resource Modal
  const [editingContent, setEditingContent] = useState<ModuleContent | null>(null);
  const [editContentTitle, setEditContentTitle] = useState("");
  const [editContentDesc, setEditContentDesc] = useState("");
  const [editContentType, setEditContentType] = useState("document");
  const [editContentUrl, setEditContentUrl] = useState("");
  const [editContentFile, setEditContentFile] = useState<File | null>(null);
  const [isSavingContent, setIsSavingContent] = useState(false);

  // E. Delete Resource Modal
  const [deletingContent, setDeletingContent] = useState<ModuleContent | null>(null);
  const [isDeletingContent, setIsDeletingContent] = useState(false);

  // Auto-dismiss feedback toast
  useEffect(() => {
    if (!feedbackMessage) return;
    const timer = setTimeout(() => setFeedbackMessage(null), 4500);
    return () => clearTimeout(timer);
  }, [feedbackMessage]);

  const isPublished = currentModule.status.toLowerCase() === "published";

  // ----------------------------------------------------
  // Handlers for Super Admin Module Operations
  // ----------------------------------------------------

  // Quick one-click action for Super Admin to authorize and publish the module
  const handleQuickAuthorizePublish = async () => {
    setIsQuickPublishing(true);
    try {
      const res = await updateModule(currentModule.id, {
        status: "published",
        isPublished: true,
        isAuthorized: true,
      });
      if (res.success) {
        setCurrentModule((prev) => ({
          ...prev,
          status: "published",
          isPublished: true,
          isAuthorized: true,
        }));
        setFeedbackMessage({
          type: "success",
          text: "Module published and authorized on the platform!",
        });
      } else {
        throw new Error(res.message || "Failed to authorize module.");
      }
    } catch (err: any) {
      setFeedbackMessage({
        type: "error",
        text: err?.message || "Failed to authorize module.",
      });
    } finally {
      setIsQuickPublishing(false);
    }
  };

  const handleUpdateModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim()) {
      setFeedbackMessage({ type: "error", text: "Module title cannot be empty." });
      return;
    }

    setIsSavingModule(true);
    try {
      const res = await updateModule(currentModule.id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        status: editStatus,
        isPublished: editStatus === "published",
        isAuthorized: editIsAuthorized,
      });

      if (res.success) {
        setCurrentModule((prev) => ({
          ...prev,
          title: editTitle.trim(),
          description: editDescription.trim(),
          status: editStatus,
          isPublished: editStatus === "published",
          isAuthorized: editIsAuthorized,
        }));
        setIsEditModuleOpen(false);
        setFeedbackMessage({ type: "success", text: "Module updated successfully." });
      } else {
        throw new Error(res.message || "Failed to update module.");
      }
    } catch (err: any) {
      setFeedbackMessage({ type: "error", text: err?.message || "Failed to update module." });
    } finally {
      setIsSavingModule(false);
    }
  };

  const handleDeleteModule = async () => {
    setIsDeletingModule(true);
    try {
      const res = await deleteModule(currentModule.id);
      setIsDeleteModuleOpen(false);
      if (res.success) {
        setFeedbackMessage({ type: "success", text: "Module deleted. Redirecting..." });
        setTimeout(() => {
          router.push("/learning/modules");
        }, 1000);
      } else {
        const msg = res.message || "Failed to delete module.";
        const needsArchiveHint = msg.toLowerCase().includes("learner access or progress");
        setFeedbackMessage({
          type: "error",
          text: needsArchiveHint
            ? `${msg} You can change its status to "archived" via Edit Module instead.`
            : msg,
        });
        setIsDeletingModule(false);
      }
    } catch (err: unknown) {
      setIsDeleteModuleOpen(false);
      setFeedbackMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete module.",
      });
      setIsDeletingModule(false);
    }
  };

  // ----------------------------------------------------
  // Handlers for Super Admin Content Operations
  // ----------------------------------------------------
  const getDefaultModalMaterialTitle = (
    cat: typeof newMaterialCategory,
    modTitleStr: string
  ): string => {
    const base = modTitleStr?.trim() || "Clinical Module";
    switch (cat) {
      case "POWERPOINT_PRESENTATION":
        return `${base} - Training Materials`;
      case "FACILITATOR_GUIDE":
        return `${base} - Facilitator Guide (Mentor Only)`;
      case "ANSWER_KEY":
        return `${base} - Official Answer Key`;
      case "PRACTICAL_ASSESSMENT":
        return `${base} - OSCE Practical Competency Checklist`;
      case "PARTICIPANT_MANUAL":
      default:
        return `${base} - Participant Manual`;
    }
  };

  useEffect(() => {
    if (isAddMaterialOpen && !isNewMaterialTitleCustomized && !newMaterialTitle.trim()) {
      setNewMaterialTitle(getDefaultModalMaterialTitle(newMaterialCategory, currentModule.title));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAddMaterialOpen]);

  const handleModalCategoryChange = (next: typeof newMaterialCategory) => {
    setNewMaterialCategory(next);
    setMaterialModalError(null);
    if (!isNewMaterialTitleCustomized || !newMaterialTitle.trim()) {
      setNewMaterialTitle(getDefaultModalMaterialTitle(next, currentModule.title));
    }
    if (next === "POWERPOINT_PRESENTATION") {
      setNewMaterialType("presentation");
    } else {
      setNewTrainingUploadMethod("file");
      if (next !== "PRACTICAL_ASSESSMENT") {
        setNewMaterialType("pdf");
      }
    }
  };

  const resetAddMaterialFields = () => {
    setIsNewMaterialTitleCustomized(false);
    setNewMaterialTitle(getDefaultModalMaterialTitle(newMaterialCategory, currentModule.title));
    setNewMaterialDesc("");
    setNewMaterialUrl("");
    setNewMaterialFile(null);
    setNewTrainingUploadMethod("file");
    setPracticalChecklistItems(DEFAULT_OSCE_PRESETS);
    setSelectedTopicId("");
    setCustomTopicName("");
    setProcedureName("");
    setMaterialModalError(null);
  };

  const saveModalMaterial = async (closeAfterSave: boolean) => {
    if (!newMaterialTitle.trim()) {
      setMaterialModalError("Material title is required.");
      return;
    }

    if (newMaterialCategory === "PRACTICAL_ASSESSMENT") {
      const effectiveProcedure =
        procedureName.trim() ||
        (selectedTopicId && selectedTopicId !== "__custom__"
          ? selectedTopicId
          : customTopicName.trim()) ||
        currentModule.title;

      const validItems = practicalChecklistItems.filter((i) => i.item_text.trim());
      if (validItems.length === 0) {
        setMaterialModalError("Please include at least one checklist step/procedure task.");
        return;
      }

      setIsSubmittingMaterial(true);
      setMaterialModalError(null);

      try {
        const checklistLines = [
          `Clinical Procedure: ${effectiveProcedure}`,
          `Total Observation Steps: ${validItems.length} (${validItems.filter((i) => i.is_critical).length} Critical)`,
          ...validItems.map(
            (item, idx) =>
              `${idx + 1}. ${item.item_text} [${item.is_critical ? "CRITICAL - " : ""}${item.weight || 10} pts]`
          ),
        ];
        const osceFile = newMaterialFile || createDocumentPdfFile(`OSCE_${effectiveProcedure}`, checklistLines);

        // 1. Create & publish practical checklist on backend
        await createPracticalChecklist({
          thematic_area_id: Number(currentModule.thematicAreaId) || 1,
          procedure: effectiveProcedure,
          title: newMaterialTitle.trim(),
          description: newMaterialDesc.trim() || undefined,
          items: validItems.map((item) => ({
            item_text: item.item_text.trim(),
            is_required: true,
            is_critical: item.is_critical,
          })),
        });
        refreshModuleChecklists();

        // 2. Add as module content
        const res = await addContent(currentModule.id, {
          title: newMaterialTitle.trim(),
          type: "document",
          file: osceFile,
          description: `OSCE Practical Checklist: ${effectiveProcedure}. ${newMaterialDesc.trim()}`,
          category: "PRACTICAL_ASSESSMENT",
          thematicAreaId: currentModule.thematicAreaId,
          isRequired: false,
          isPublished: newMaterialIsPublished,
          isAuthorized: newMaterialIsAuthorized,
        });

        if (res.success && res.content) {
          setContents((prev) => [...prev, res.content]);
          if (closeAfterSave) setIsAddMaterialOpen(false);
          resetAddMaterialFields();
          setFeedbackMessage({
            type: "success",
            text: `Practical Assessment "${newMaterialTitle}" and OSCE checklist created successfully!`,
          });
        } else {
          throw new Error(res.message || "Failed to attach practical assessment to module.");
        }
      } catch (err: any) {
        setMaterialModalError(err?.message || "An error occurred while saving the practical assessment.");
      } finally {
        setIsSubmittingMaterial(false);
      }
      return;
    }

    const isExternalLink =
      String(newMaterialType) === "link" ||
      (newMaterialCategory === "POWERPOINT_PRESENTATION" && newTrainingUploadMethod === "link");

    if (isExternalLink) {
      if (!newMaterialUrl.trim() || !/^https?:\/\/\S+\.\S+/i.test(newMaterialUrl.trim())) {
        setMaterialModalError("Please enter a valid external URL starting with https:// or http://.");
        return;
      }
    }
    if (!isExternalLink && !newMaterialFile) {
      setMaterialModalError(`Please select a ${newMaterialType.toUpperCase()} file to attach.`);
      return;
    }

    setIsSubmittingMaterial(true);
    setMaterialModalError(null);

    try {
      const targetCategory = newMaterialCategory;
      const detectedType = isExternalLink
        ? "link"
        : detectBackendResourceType(newMaterialType, newMaterialFile);

      const payload: AddContentPayload = {
        title: newMaterialTitle.trim(),
        type: detectedType,
        description: newMaterialDesc.trim() || undefined,
        url: isExternalLink ? newMaterialUrl.trim() : undefined,
        file: isExternalLink ? undefined : newMaterialFile || undefined,
        order: contents.length + 1,
        // Facilitator guides and answer keys are mentor-only materials and
        // cannot be required for mentee completion by the backend rules.
        isRequired: !["FACILITATOR_GUIDE", "ANSWER_KEY"].includes(targetCategory),
        category: targetCategory,
        examinationStage: undefined,
        thematicAreaId: currentModule.thematicAreaId,
        isPublished: newMaterialIsPublished,
        isAuthorized: newMaterialIsAuthorized,
      };

      const res = await addContent(currentModule.id, payload);
      if (res.success && res.content) {
        setContents((prev) => [...prev, res.content]);
        if (closeAfterSave) setIsAddMaterialOpen(false);
        resetAddMaterialFields();
        setFeedbackMessage({
          type: "success",
          text: `Resource "${res.content.title}" added to module successfully!`,
        });
      } else {
        throw new Error(res.message || "Failed to save material.");
      }
    } catch (err: any) {
      setMaterialModalError(err?.message || "An error occurred while uploading material.");
    } finally {
      setIsSubmittingMaterial(false);
    }
  };

  const handleAddMaterialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveModalMaterial(true);
  };

  const handleOpenEditContent = (item: ModuleContent) => {
    setEditingContent(item);
    setEditContentTitle(item.title);
    setEditContentDesc(item.description || "");
    setEditContentType(item.type || "document");
    setEditContentUrl(item.url || "");
    setEditContentFile(null);
    setEditContentIsPublished(item.isPublished !== false);
    setEditContentIsAuthorized(item.isAuthorized !== false);
  };

  const handleSaveEditContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingContent) return;
    if (!editContentTitle.trim()) {
      setFeedbackMessage({ type: "error", text: "Resource title is required." });
      return;
    }

    setIsSavingContent(true);
    try {
      const res = await updateContent(currentModule.id, editingContent.id, {
        title: editContentTitle.trim(),
        description: editContentDesc.trim(),
        type: editContentType,
        url: editContentUrl.trim() || undefined,
        file: editContentFile || undefined,
      });

      if (res.success) {
        setContents((prev) =>
          prev.map((c) =>
            c.id === editingContent.id
              ? {
                  ...c,
                  title: editContentTitle.trim(),
                  description: editContentDesc.trim(),
                  type: res.content?.type ?? editContentType,
                  url: res.content?.url ?? (editContentUrl.trim() || c.url),
                  fileId: res.content?.fileId ?? c.fileId,
                  fileSizeMb: res.content?.fileSizeMb ?? c.fileSizeMb,
                }
              : c
          )
        );
        setEditingContent(null);
        setEditContentFile(null);
        setFeedbackMessage({ type: "success", text: "Resource updated successfully." });
      } else {
        throw new Error(res.message || "Failed to update resource.");
      }
    } catch (err: any) {
      setFeedbackMessage({ type: "error", text: err?.message || "Failed to update resource." });
    } finally {
      setIsSavingContent(false);
    }
  };

  const handleConfirmDeleteContent = async () => {
    if (!deletingContent) return;

    setIsDeletingContent(true);
    try {
      const res = await deleteContent(currentModule.id, deletingContent.id);
      if (res.success) {
        setContents((prev) => prev.filter((c) => c.id !== deletingContent.id));
        setDeletingContent(null);
        setFeedbackMessage({ type: "success", text: "Resource removed from module." });
      } else {
        throw new Error(res.message || "Failed to delete resource.");
      }
    } catch (err: any) {
      setFeedbackMessage({ type: "error", text: err?.message || "Failed to delete resource." });
    } finally {
      setIsDeletingContent(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-16">
      {/* Top Breadcrumb Navigation */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Link href="/dashboard" className="hover:text-gray-900 transition">
            Dashboard
          </Link>
          <span>/</span>
          <Link href="/learning/modules" className="hover:text-gray-900 transition">
            Learning Modules
          </Link>
          <span>/</span>
          <span className="font-semibold text-[#194611] truncate max-w-xs sm:max-w-md">
            {currentModule.title}
          </span>
        </div>

        <Link
          href="/learning/modules"
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "text-xs text-gray-600 hover:text-gray-900 cursor-pointer"
          )}
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          Back to Modules
        </Link>
      </div>

      {/* Module Title Banner & Conditional RBAC Actions */}
      <div className="bg-white rounded-2xl border border-gray-200/90 p-6 sm:p-8 shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-gray-900 leading-tight">
              {currentModule.title}
            </h1>

            <p className="text-xs sm:text-sm text-gray-600 max-w-3xl leading-relaxed whitespace-pre-line">
              {currentModule.description ||
                "Standardized adolescent health, procedural obstetrics, and evidence-based clinical protocols."}
            </p>
          </div>

          {/* Top Actions: Super Admin CRUD vs Facility Admin Read-Only */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            {/* 2. Super Admin: Conditionally Render Edit Module & Delete Module */}
            {isSuperAdmin && (
              <>
                {isSuperAdmin && (!currentModule.isAuthorized || currentModule.status !== "published") && (
                  <Button
                    size="sm"
                    disabled={isQuickPublishing}
                    onClick={handleQuickAuthorizePublish}
                    className="bg-[#194611] hover:bg-[#13360d] text-white h-9 px-3.5 text-xs font-semibold shadow-xs cursor-pointer"
                  >
                    {isQuickPublishing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    Authorize &amp; Publish Module
                  </Button>
                )}

                <Button
                  onClick={() => {
                    setEditTitle(currentModule.title);
                    setEditDescription(currentModule.description);
                    setEditStatus(currentModule.status);
                    setEditIsAuthorized(Boolean(currentModule.isAuthorized));
                    setIsEditModuleOpen(true);
                  }}
                  variant="outline"
                  size="sm"
                  className="border-gray-300 text-gray-700 hover:bg-gray-100 h-9 px-3 text-xs font-semibold cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 mr-1.5 text-gray-600" />
                  Edit Module
                </Button>

                <Button
                  onClick={() => setIsDeleteModuleOpen(true)}
                  variant="outline"
                  size="sm"
                  className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 h-9 px-3 text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                  Delete Module
                </Button>
              </>
            )}

            {/* 3. Facility Admin: Strict Read-Only Indicator */}
            {isFacilityAdmin && (
              <Badge
                variant="outline"
                className="bg-gray-50 border-gray-200 text-gray-600 px-3 py-1.5 text-xs font-medium flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5 text-gray-400" />
                Read-Only Module
              </Badge>
            )}

            {isMentor && (
              <Button
                type="button"
                size="sm"
                onClick={handleOpenModuleAccessModal}
                className="bg-[#194611] hover:bg-[#13360d] text-white shadow-2xs font-semibold h-9 px-3.5 text-xs cursor-pointer"
              >
                <UserPlus className="w-4 h-4 mr-1.5" />
                Give Mentee Access
              </Button>
            )}

            {isMentee && (
              <Link
                href="/assessments"
                className={cn(
                  buttonVariants(),
                  "bg-[#194611] hover:bg-[#13360d] text-white shadow-2xs font-semibold h-9 px-3.5 text-xs cursor-pointer"
                )}
              >
                <Award className="w-4 h-4 mr-1.5" />
                Request Assessment
              </Link>
            )}
          </div>
        </div>

        {/* Mentee Progress Bar */}
        {isMentee && (
          <div className="pt-3 border-t border-gray-100 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-gray-800 flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4 text-[#194611]" />
                Your Study Completion Progress
              </span>
              <span className="font-bold text-[#194611]">
                {menteeCompletedCount} of {progressPool.length} Materials Reviewed ({menteeProgressPercent}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
              <div
                className="h-full bg-[#194611] rounded-full transition-all duration-300"
                style={{ width: `${menteeProgressPercent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Live Sequential 4-Stage Learning Pathway (Mentee View) */}
      {isMentee && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-bold text-gray-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#194611]" />
                  Sequential Clinical Learning Pathway
                  {isLoadingFlow && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#194611]" />
                  )}
                </h4>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Progress step-by-step from baseline Pre-Exam through mentor-verified Post-Exam and Practical Assessment readiness.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isTheoryLocked && (
                  <Badge className="bg-[#194611] text-white text-[10px] font-bold px-2.5 py-0.5 flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Course Theory Locked
                  </Badge>
                )}
                {readyForPractical && (
                  <Badge className="bg-[#FDD028] text-[#194611] border border-amber-300 text-[10px] font-bold px-2.5 py-0.5 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Ready for Practical Assessment
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Stage 1: Pre-Exam */}
              <div
                className={cn(
                  "p-3 rounded-xl border transition flex flex-col justify-between",
                  menteeStage === 1
                    ? "bg-amber-50/70 border-amber-300 ring-2 ring-amber-400/20"
                    : "bg-emerald-50/60 border-emerald-200"
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Stage 1: Pre-Exam
                  </span>
                  {menteeStage > 1 ? (
                    <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px] font-bold px-1.5 py-0 flex items-center gap-1">
                      <Check className="w-3 h-3" /> {pretestScore !== null ? `${pretestScore}%` : "Submitted"}
                    </Badge>
                  ) : (
                    <Badge className="bg-[#FDD028] text-[#194611] border-amber-300 text-[10px] font-bold px-1.5 py-0">
                      Unlocked First
                    </Badge>
                  )}
                </div>
                <div>
                  <h5 className="text-xs font-bold text-gray-900">Baseline Pre-Exam</h5>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {menteeStage === 1
                      ? "Participant Manual is available only before submitting this Pre-Exam. Submit to unlock module materials."
                      : pretestScore !== null
                      ? `Computed baseline score: ${pretestScore}%. Answer Key hidden until Stage 4.`
                      : "Baseline Pre-Exam submitted. Training materials unlocked."}
                  </p>
                </div>
                {menteeStage === 1 && (
                  <Button
                    size="sm"
                    onClick={() => handleStartExam("PRETEST")}
                    className="mt-3 w-full bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-7 cursor-pointer"
                  >
                    Take Pre-Exam
                  </Button>
                )}
              </div>

              {/* Stage 2: Course Training */}
              <div
                className={cn(
                  "p-3 rounded-xl border transition flex flex-col justify-between",
                  menteeStage === 2
                    ? "bg-amber-50/70 border-amber-300 ring-2 ring-amber-400/20"
                    : menteeStage > 2
                    ? "bg-emerald-50/60 border-emerald-200"
                    : "bg-gray-50 border-gray-200 opacity-75"
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Stage 2: Training
                  </span>
                  {menteeStage < 2 ? (
                    <Badge variant="outline" className="text-[10px] text-gray-500 border-gray-300 px-1.5 py-0 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Locked
                    </Badge>
                  ) : isTheoryLocked ? (
                    <Badge className="bg-[#194611] text-white text-[10px] font-bold px-1.5 py-0 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Theory Locked
                    </Badge>
                  ) : trainingConfirmed ? (
                    <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px] font-bold px-1.5 py-0 flex items-center gap-1">
                      <Check className="w-3 h-3" /> Notified Mentor
                    </Badge>
                  ) : (
                    <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px] font-bold px-1.5 py-0">
                      Unlocked
                    </Badge>
                  )}
                </div>
                <div>
                  <h5 className="text-xs font-bold text-gray-900">Course Training</h5>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {menteeStage < 2
                      ? "Module materials unlock automatically after Pre-Exam submission. Participant Manual is only available beforehand."
                      : isTheoryLocked
                      ? "Training & theory locked after Post-Exam completion."
                      : trainingConfirmed
                      ? "Training completion confirmed. Waiting for mentor to unlock Post-Exam."
                      : "Study unlocked materials and mark each complete, then notify your mentor."}
                  </p>
                </div>
                {menteeStage === 2 && !trainingConfirmed && (
                  <Button
                    size="sm"
                    disabled={isConfirmingCompletion}
                    onClick={handleConfirmTrainingComplete}
                    className="mt-3 w-full bg-[#194611] hover:bg-[#13360d] text-white text-[11px] font-semibold h-7 cursor-pointer"
                  >
                    {isConfirmingCompletion ? (
                      <Loader2 className="w-3 h-3 animate-spin mr-1" />
                    ) : null}
                    Complete Training & Notify Mentor
                  </Button>
                )}
              </div>

              {/* Stage 3: Post-Exam */}
              <div
                className={cn(
                  "p-3 rounded-xl border transition flex flex-col justify-between",
                  menteeStage === 3
                    ? "bg-amber-50/70 border-amber-300 ring-2 ring-amber-400/20"
                    : menteeStage > 3
                    ? "bg-emerald-50/60 border-emerald-200"
                    : "bg-gray-50 border-gray-200 opacity-75"
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Stage 3: Post-Exam
                  </span>
                  {menteeStage < 3 ? (
                    <Badge variant="outline" className="text-[10px] text-amber-800 bg-amber-50 border-amber-200 px-1.5 py-0 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Waiting for Mentor to Unlock
                    </Badge>
                  ) : menteeStage === 3 ? (
                    <Badge className="bg-[#194611] text-white text-[10px] font-bold px-1.5 py-0">
                      Unlocked
                    </Badge>
                  ) : (
                    <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px] font-bold px-1.5 py-0 flex items-center gap-1">
                      <Check className="w-3 h-3" /> {postTestScore !== null ? `${postTestScore}%` : "Submitted"}
                    </Badge>
                  )}
                </div>
                <div>
                  <h5 className="text-xs font-bold text-gray-900">Theoretical Post-Exam</h5>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {menteeStage < 3
                      ? "Remains locked until your mentor receives completion notice and unlocks it."
                      : menteeStage === 3
                      ? "Post-Exam question bank is open. Submit to complete course theory."
                      : postTestScore !== null
                      ? `Computed Post-Exam score: ${postTestScore}%. Retakes disabled.`
                      : "Post-Exam submitted and finalized."}
                  </p>
                </div>
                {menteeStage === 3 && (
                  <Button
                    size="sm"
                    onClick={() => handleStartExam("POST_TEST")}
                    className="mt-3 w-full bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-7 cursor-pointer"
                  >
                    Take Post-Exam
                  </Button>
                )}
              </div>

              {/* Stage 4: Completion, Answer Key & Lockout */}
              <div
                className={cn(
                  "p-3 rounded-xl border transition flex flex-col justify-between",
                  menteeStage === 4
                    ? "bg-emerald-50/70 border-emerald-300 ring-2 ring-emerald-400/20"
                    : "bg-gray-50 border-gray-200 opacity-75"
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Stage 4: Completion
                  </span>
                  {menteeStage < 4 ? (
                    <Badge variant="outline" className="text-[10px] text-gray-400 border-gray-200 px-1.5 py-0">
                      Hidden
                    </Badge>
                  ) : (
                    <Badge className="bg-[#194611] text-white text-[10px] font-bold px-1.5 py-0 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" /> Theory Locked
                    </Badge>
                  )}
                </div>
                <div>
                  <h5 className="text-xs font-bold text-gray-900">Answer Key & Practical Ready</h5>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {menteeStage < 4
                      ? "Answer Key reveals and course theory locks upon Post-Exam submission."
                      : "Answer Key revealed. Theory locked (retakes disabled). Ready for Practical Assessment."}
                  </p>
                </div>
                {menteeStage === 4 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsAnswerKeyModalOpen(true)}
                    className="mt-3 w-full border-[#194611] text-[#194611] hover:bg-emerald-100 text-xs font-semibold h-7 cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3 mr-1" />
                    View Answer Key
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Feedback Notification */}
      {feedbackMessage && (
        <div
          className={cn(
            "p-4 rounded-xl border flex items-center justify-between gap-3 text-xs font-semibold shadow-xs transition-all animate-in fade-in-50",
            feedbackMessage.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-red-50 text-red-800 border-red-200"
          )}
        >
          <div className="flex items-center gap-2">
            {feedbackMessage.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{feedbackMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            className="text-gray-400 hover:text-gray-700 font-bold ml-2 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Mentee First-Time Access Gate: Direct Pre-Exam + Pre-Exam-Only Participant Manual */}
      {isMentee && menteeStage === 1 ? (
        <div className="space-y-6">
          {isLoadingFlow && !flowContext ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-[#194611] mx-auto" />
              <p className="text-sm font-semibold text-gray-800">
                Loading your module Pre-Exam...
              </p>
              <p className="text-xs text-gray-500">
                Checking your baseline exam status and unlocked materials.
              </p>
            </div>
          ) : (
            <>
              {/* Participant Manual Section (Available ONLY before Pre-Exam) */}
              {participantManualContents.length > 0 && (
                <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center shrink-0">
                        <BookOpen className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-gray-900">
                          Participant Manual
                        </h3>
                        <p className="text-xs text-amber-900">
                          This Participant Manual is only available before you submit the Pre-Exam.
                        </p>
                      </div>
                    </div>
                    <Badge className="bg-amber-200 text-amber-950 border-amber-300 text-[10px] font-bold w-fit">
                      Available Before Exam Only
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {participantManualContents.map((manual, idx) => {
                      const isExternal =
                        manual.type === "link" ||
                        Boolean(
                          manual.url &&
                            /^https?:\/\//i.test(manual.url) &&
                            !manual.url.includes("/api/v1/")
                        );
                      return (
                        <div
                          key={manual.id || idx}
                          className="bg-white rounded-xl border border-amber-200/80 p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-gray-900 truncate">
                              {manual.title}
                            </p>
                            <p className="text-[11px] text-gray-500 capitalize">
                              {manual.type || "Document"}
                              {manual.fileSizeMb ? ` · ${manual.fileSizeMb} MB` : ""}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => void openMaterial(manual, isExternal)}
                            className="h-8 px-3 rounded-lg bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold shrink-0 cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                            Open Manual
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Direct Inline Baseline Pre-Exam */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
                <div className="px-6 py-4 bg-emerald-50/60 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#194611] text-white flex items-center justify-center shrink-0">
                      <ClipboardCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-[#194611]">
                        {flowContext?.pretestExam?.title || `${currentModule.title} — Pre-Exam`}
                      </h3>
                      <p className="text-xs text-gray-600">
                        Complete and submit this Pre-Exam first to unlock all module learning materials.
                      </p>
                    </div>
                  </div>
                  {flowContext?.pretestExam && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="outline" className="bg-white text-[#194611] border-emerald-200 text-xs font-semibold">
                        {flowContext.pretestExam.totalQuestions} Questions
                      </Badge>
                      <Badge variant="outline" className="bg-white text-gray-700 border-gray-200 text-xs font-semibold">
                        {flowContext.pretestExam.totalMarks} Marks
                      </Badge>
                    </div>
                  )}
                </div>

                <div className="p-6 space-y-4">
                  {examError && (
                    <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-800 text-xs flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{examError}</span>
                    </div>
                  )}

                  {!flowContext?.pretestExam || flowContext.pretestExam.questions.length === 0 ? (
                    <div className="p-8 rounded-xl border border-dashed border-gray-200 bg-gray-50 text-center space-y-3">
                      <AlertCircle className="w-7 h-7 text-amber-600 mx-auto" />
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-gray-900">
                          Baseline Pre-Exam Not Available Yet
                        </p>
                        <p className="text-xs text-gray-500 max-w-md mx-auto">
                          {flowContext?.examsNotice ||
                            "No published and authorized PRE_TEST examination exists yet for your active cycle and thematic area."}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void refreshMenteeFlow()}
                        disabled={isLoadingFlow}
                        className="rounded-xl text-xs"
                      >
                        {isLoadingFlow ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        ) : null}
                        Check Again
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-3">
                        {flowContext.pretestExam.questions.map((question, qIndex) => {
                          const selectedId = selectedExamAnswers[question.id];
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
                                        name={`inline_pretest_q_${question.id}`}
                                        checked={isChecked}
                                        onChange={() => {
                                          setExamError(null);
                                          setSelectedExamAnswers((prev) => ({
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
                          {Object.keys(selectedExamAnswers).length} of{" "}
                          {flowContext.pretestExam.questions.length} questions answered
                        </span>
                        <Button
                          type="button"
                          disabled={isSubmittingExam}
                          onClick={() => void handleSubmitInlinePretest()}
                          className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-10 px-6 rounded-xl cursor-pointer"
                        >
                          {isSubmittingExam ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Submitting Pre-Exam...
                            </>
                          ) : (
                            "Submit Pre-Exam & Unlock Materials"
                          )}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Locked Module Materials Preview */}
              {unlockedTrainingContents.length > 0 && (
                <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-700" />
                      Module Learning Materials ({unlockedTrainingContents.length})
                    </h4>
                    <Badge variant="outline" className="text-[10px] text-amber-800 bg-amber-50 border-amber-200">
                      Unlocks after Pre-Exam submission
                    </Badge>
                  </div>
                  <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden opacity-75">
                    {unlockedTrainingContents.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="px-4 py-3 flex items-center justify-between gap-3 bg-gray-50/70"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-gray-700 truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-gray-400 capitalize">
                            {item.type || "Resource"}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 shrink-0">
                          <Lock className="w-3 h-3" />
                          Locked
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
      /* Main Tabs Component */
      <Tabs value={activeMainTab} onValueChange={setActiveMainTab} className="space-y-6">
        <TabsList className="bg-gray-100/90 p-1 rounded-xl border border-gray-200 h-11">
          <TabsTrigger value="overview" className="gap-2 px-5 text-xs font-semibold cursor-pointer">
            <Info className="w-3.5 h-3.5" />
            <span>Overview</span>
          </TabsTrigger>

          <TabsTrigger value="resources" className="gap-2 px-5 text-xs font-semibold cursor-pointer">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Resources</span>
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-gray-200 text-gray-800">
              {isMentee ? visibleContents.length : contents.length}
            </span>
          </TabsTrigger>

          {/* Mentor visibility is derived from active thematic-area assignments. */}
          {isFacilityAdmin && (
            <TabsTrigger value="thematic-visibility" className="gap-2 px-5 text-xs font-semibold cursor-pointer">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Mentor Visibility</span>
              <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-[#194611] font-bold">
                Thematic Area
              </span>
            </TabsTrigger>
          )}

          

          {isMentee && (
            <TabsTrigger value="competencies" className="gap-2 px-5 text-xs font-semibold cursor-pointer">
              <Award className="w-3.5 h-3.5" />
              <span>Clinical Competencies</span>
            </TabsTrigger>
          )}
        </TabsList>

        {/* 1. OVERVIEW TAB */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              {/* Dynamic Description Box */}
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#194611]" />
                    Curriculum Description
                  </h3>

                  {isSuperAdmin && (
                    <Button
                      onClick={() => setIsEditModuleOpen(true)}
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-gray-500 hover:text-gray-900"
                    >
                      <Pencil className="w-3 h-3 mr-1" />
                      Edit Description
                    </Button>
                  )}
                </div>

                <div className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">
                  {currentModule.description ||
                    "This clinical learning module provides evidence-based directives, anatomical guidance, and supervised preceptor rubrics to support hospital-based adolescent and maternal care."}
                </div>
              </div>

              {/* Role-Specific Instruction Callout */}
              {isMentee && (
                <div className="bg-emerald-50/60 rounded-2xl border border-emerald-200/80 p-6 shadow-xs space-y-3">
                  <h3 className="text-sm font-bold text-emerald-950 flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-[#194611]" />
                    Mentee Pathway & Study Guidance
                  </h3>
                  <p className="text-xs text-emerald-900 leading-relaxed">
                    1. Study all attached learning materials in the <strong>Resources</strong> tab and mark each completed as you finish.
                    <br />
                    2. Attend required bedside demonstrations and supervised clinical rounds with your assigned midwife mentor.
                    <br />
                    3. Once prepared, request a clinical competency assessment to verify your procedural compliance under Ministry of Health rubrics.
                  </p>
                </div>
              )}

              {/* Mentee Sequential Clinical Learning Track */}
              {isMentee && (
                <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-5">
                  <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                    <div>
                      <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                        <Layers className="w-4 h-4 text-[#194611]" />
                        Sequential Clinical Learning Track
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Follow the 4-stage progression from baseline pre-exam to supervised theoretical sign-off.
                      </p>
                    </div>
                    <Badge
                      className={cn(
                        "text-[10px] font-bold px-2 py-0.5",
                        menteeStage === 1 && "bg-amber-100 text-amber-900 border-amber-300",
                        menteeStage === 2 && "bg-blue-100 text-blue-900 border-blue-300",
                        menteeStage === 3 && "bg-purple-100 text-purple-900 border-purple-300",
                        menteeStage === 4 && "bg-emerald-100 text-[#194611] border-emerald-300"
                      )}
                    >
                      Stage {menteeStage} of 4 Active
                    </Badge>
                  </div>

                  {/* 1. Pre-Exam Quick Status Card */}
                  <div
                    className={cn(
                      "p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition",
                      menteeStage === 1
                        ? "bg-amber-50/80 border-amber-300 ring-2 ring-amber-400/20"
                        : "bg-emerald-50/50 border-emerald-200"
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={cn(
                          "w-9 h-9 rounded-lg flex items-center justify-center shrink-0",
                          menteeStage === 1 ? "bg-amber-200 text-amber-900" : "bg-emerald-100 text-[#194611]"
                        )}
                      >
                        <ClipboardCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs font-bold text-gray-900">Baseline Theoretical Pre-Exam</h4>
                          {menteeStage > 1 ? (
                            <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px] font-bold">
                              {pretestScore !== null ? `Completed (${pretestScore}%)` : "Completed"}
                            </Badge>
                          ) : (
                            <Badge className="bg-amber-200 text-amber-900 border-amber-400 text-[10px] font-bold animate-pulse">
                              Active / Required
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-600 mt-0.5">
                          {menteeStage === 1
                            ? "Complete this baseline assessment to unlock all study manuals and presentations."
                            : pretestScore !== null
                            ? `Baseline score: ${pretestScore}%. Clinical materials successfully unlocked.`
                            : "Baseline assessment completed. Clinical materials successfully unlocked."}
                        </p>
                      </div>
                    </div>
                    {menteeStage === 1 ? (
                      <Button
                        size="sm"
                        onClick={() => handleStartExam("PRETEST")}
                        className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold shrink-0 cursor-pointer shadow-2xs"
                      >
                        Take Pre-Exam
                      </Button>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-800 flex items-center gap-1 shrink-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Passed
                      </span>
                    )}
                  </div>

                  {/* 2. Assigned Materials with Sequential Locking */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                        <BookOpen className="w-4 h-4 text-[#194611]" />
                        Assigned Study Materials ({visibleContents.length})
                      </h4>
                      {menteeStage === 1 && (
                        <Badge variant="outline" className="text-[10px] text-amber-800 bg-amber-50 border-amber-200 flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5" /> Participant Manual Open • Others Locked
                        </Badge>
                      )}
                      {menteeStage === 2 && !trainingConfirmed && (
                        <Button
                          size="sm"
                          disabled={isConfirmingCompletion}
                          onClick={handleConfirmTrainingComplete}
                          className="bg-[#194611] hover:bg-[#13360d] text-white text-[11px] font-semibold h-7 px-3 cursor-pointer"
                        >
                          {isConfirmingCompletion ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
                          Complete Training & Notify Mentor
                        </Button>
                      )}
                    </div>

                    {visibleContents.length > 0 ? (
                      <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden">
                        {visibleContents.map((item: ModuleContent, idx: number) => {
                          const gating = isItemGated(item);
                          const stageType = getItemStageType(item);
                          const isCompleted = completedContentIds.has(String(item.id));
                          const isExternal =
                            item.type === "link" ||
                            Boolean(item.url && /^https?:\/\//i.test(item.url) && !item.url.includes("/api/v1/"));

                          return (
                            <div
                              key={item.id || idx}
                              className={cn(
                                "p-3.5 flex items-center justify-between gap-3 transition",
                                gating.isLocked
                                  ? "bg-gray-50/70 opacity-70"
                                  : "hover:bg-gray-50/50 bg-white"
                              )}
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p
                                    className={cn(
                                      "text-xs font-bold truncate",
                                      gating.isLocked ? "text-gray-500" : "text-gray-900"
                                    )}
                                  >
                                    {item.title}
                                  </p>
                                  {gating.badgeText && (
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        "text-[9px] font-semibold px-1.5 py-0",
                                        gating.isLocked
                                          ? "text-amber-800 bg-amber-50 border-amber-200"
                                          : "text-[#194611] bg-emerald-50 border-emerald-200"
                                      )}
                                    >
                                      {gating.badgeText}
                                    </Badge>
                                  )}
                                  {isCompleted && (
                                    <Badge className="bg-emerald-100 text-[#194611] text-[9px] border-emerald-200">
                                      Completed
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-[11px] text-gray-500 capitalize">
                                  {item.type} {item.durationLabel ? `• ${item.durationLabel}` : item.fileSizeMb ? `• ${item.fileSizeMb} MB` : ""}
                                </p>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {gating.isLocked ? (
                                  <span
                                    title={gating.reason || "Locked"}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-gray-500 bg-gray-100 rounded-lg border border-gray-200 cursor-not-allowed"
                                  >
                                    <Lock className="w-3 h-3 text-gray-400" />
                                    <span>Locked</span>
                                  </span>
                                ) : stageType === "PRETEST" ? (
                                  <Button
                                    size="sm"
                                    onClick={() => handleStartExam("PRETEST")}
                                    className="bg-[#194611] text-white hover:bg-[#13360d] text-xs font-semibold h-7 px-3 cursor-pointer"
                                  >
                                    Take Pre-Exam
                                  </Button>
                                ) : stageType === "POST_TEST" ? (
                                  <Button
                                    size="sm"
                                    onClick={() => handleStartExam("POST_TEST")}
                                    className="bg-[#194611] text-white hover:bg-[#13360d] text-xs font-semibold h-7 px-3 cursor-pointer"
                                  >
                                    Take Post-Exam
                                  </Button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openMaterial(item, isExternal)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#194611] text-white hover:bg-[#13360d] transition shadow-2xs cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Study</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="border border-dashed border-gray-200 rounded-xl p-4 text-center">
                        <p className="text-xs text-gray-500">No training materials attached yet.</p>
                      </div>
                    )}
                  </div>

                  {/* 3. Post-Exam Quick Status Card */}
                  <div
                    className={cn(
                      "p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition",
                      menteeStage === 3
                        ? "bg-amber-50/80 border-amber-300 ring-2 ring-amber-400/20"
                        : menteeStage === 4
                        ? "bg-emerald-50/50 border-emerald-200"
                        : "bg-gray-50 border-gray-200 opacity-60"
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={cn(
                          "w-9 h-9 rounded-lg flex items-center justify-center shrink-0",
                          menteeStage === 3
                            ? "bg-amber-200 text-amber-900"
                            : menteeStage === 4
                            ? "bg-emerald-100 text-[#194611]"
                            : "bg-gray-200 text-gray-500"
                        )}
                      >
                        <Award className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs font-bold text-gray-900">Comprehensive Theoretical Post-Exam</h4>
                          {menteeStage === 1 && (
                            <Badge variant="outline" className="text-[10px] text-gray-500 border-gray-300">
                              Locked (Pre-Exam Required)
                            </Badge>
                          )}
                          {menteeStage === 2 && (
                            <Badge variant="outline" className="text-[10px] text-amber-800 bg-amber-50 border-amber-200">
                              Waiting for Mentor to Unlock
                            </Badge>
                          )}
                          {menteeStage === 3 && (
                            <Badge className="bg-[#194611] text-white text-[10px] font-bold">
                              Ready to Take
                            </Badge>
                          )}
                          {menteeStage === 4 && (
                            <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px] font-bold">
                              {postTestScore !== null
                                ? `Course Theory Completed & Locked (${postTestScore}%)`
                                : "Course Theory Completed & Locked"}
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-600 mt-0.5">
                          {menteeStage < 3
                            ? "Your clinical preceptor will unlock this exam after observing your bedside preparation."
                            : menteeStage === 3
                            ? "Your preceptor has unlocked this exam. Submit now to finalize course theoretical requirements."
                            : "Examination finalized and submitted. Retakes disabled. Official Answer Key unlocked."}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {menteeStage === 3 ? (
                        <Button
                          size="sm"
                          onClick={() => handleStartExam("POST_TEST")}
                          className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold cursor-pointer shadow-2xs"
                        >
                          Take Post-Exam
                        </Button>
                      ) : menteeStage === 4 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-gray-500 bg-gray-100 rounded-lg border border-gray-200">
                          <Lock className="w-3.5 h-3.5" /> Retakes Disabled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-gray-400 bg-gray-100 rounded-lg border border-gray-200">
                          <Lock className="w-3.5 h-3.5" /> Locked
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 4. Official Answer Key Reveal & Practical Readiness Cards (Stage 4 Only) */}
                  {menteeStage === 4 && (
                    <div className="space-y-3">
                      <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in-50">
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-lg bg-emerald-200 text-[#194611] flex items-center justify-center shrink-0">
                            <KeyRound className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-xs font-bold text-[#194611]">Official Theoretical Answer Key</h4>
                              <Badge className="bg-emerald-100 text-[#194611] border-emerald-300 text-[10px] font-bold">
                                Revealed
                              </Badge>
                            </div>
                            <p className="text-[11px] text-emerald-900 mt-0.5">
                              Unlocked following Post-Exam submission. Course theory is locked (is_locked: true) with retakes disabled.
                            </p>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setIsAnswerKeyModalOpen(true)}
                          className="border-[#194611] text-[#194611] hover:bg-emerald-100 text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 mr-1" />
                          Review Answer Key
                        </Button>
                      </div>

                      {readyForPractical && (
                        <div className="p-4 rounded-xl border border-amber-300 bg-[#FDD028]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div className="w-9 h-9 rounded-lg bg-[#FDD028] text-[#194611] flex items-center justify-center shrink-0">
                              <Stethoscope className="w-5 h-5" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="text-xs font-bold text-[#194611]">Ready for Practical Assessment</h4>
                                <Badge className="bg-[#FDD028] text-[#194611] border-amber-300 text-[10px] font-bold">
                                  Unlocked
                                </Badge>
                              </div>
                              <p className="text-[11px] text-gray-700 mt-0.5">
                                Theoretical Post-Exam is complete. You are now marked ready for bedside Practical Assessment with your clinical mentor.
                              </p>
                            </div>
                          </div>
                          <Link
                            href="/sessions"
                            className={cn(
                              buttonVariants({ size: "sm", variant: "outline" }),
                              "border-[#194611] text-[#194611] hover:bg-amber-100/60 text-xs font-semibold shrink-0"
                            )}
                          >
                            View Mentoring Sessions
                          </Link>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {isMentor && (
                <div className="bg-amber-50/60 rounded-2xl border border-amber-200/80 p-6 shadow-xs space-y-3">
                  <h3 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                    <Stethoscope className="w-4 h-4 text-amber-900" />
                    Preceptor Mentoring Guidance
                  </h3>
                  <p className="text-xs text-amber-900 leading-relaxed">
                    As an authorized preceptor for this module, verify that junior midwives have reviewed procedural checklists prior to patient interventions. Monitor bedside delivery and evaluate mentees using standardized observation rubrics.
                  </p>
                </div>
              )}

              {isFacilityAdmin && (
                <div className="bg-blue-50/60 rounded-2xl border border-blue-200/80 p-6 shadow-xs space-y-3">
                  <h3 className="text-sm font-bold text-blue-950 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-900" />
                    Facility Content Distribution
                  </h3>
                  <p className="text-xs text-blue-900 leading-relaxed">
                    You are in Content Distribution mode for your facility. Review the standardized curriculum materials in the <strong>Resources</strong> tab. Mentors assigned to this module's thematic area receive it automatically after authorization and publication.
                  </p>
                </div>
              )}

              {isSuperAdmin && (
                <div className="bg-purple-50/60 rounded-2xl border border-purple-200/80 p-6 shadow-xs space-y-3">
                  <h3 className="text-sm font-bold text-purple-950 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-purple-900" />
                    Curriculum Master Administration
                  </h3>
                  <p className="text-xs text-purple-900 leading-relaxed">
                    As Super Admin, you have full curriculum governance. Use the actions above and within the <strong>Resources</strong> tab to edit or delete this module, attach new materials, and maintain nationwide clinical learning standards.
                  </p>
                </div>
              )}
            </div>

            {/* Right Column: Metadata Card */}
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider text-gray-500">
                  Module Specifications
                </h3>

                <div className="space-y-3.5 text-xs">
                  <div className="flex items-center justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-500">Module ID</span>
                    <span className="font-semibold text-gray-900">#{currentModule.id}</span>
                  </div>

                  <div className="flex items-start justify-between py-2 border-b border-gray-100 gap-4">
                    <span className="text-gray-500 shrink-0">Thematic Area</span>
                    <div className="text-right">
                      <span className="font-semibold text-gray-900 block">
                        {currentModule.thematicAreaName || "General Midwifery"}
                      </span>
                      {currentModule.thematicAreaId && (
                        <span className="text-[11px] text-gray-400 font-medium">
                          Domain Code / Area #{currentModule.thematicAreaId}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-500">Publication Status</span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px] capitalize font-bold",
                        isPublished
                          ? "text-emerald-800 bg-emerald-50 border-emerald-200"
                          : "text-amber-800 bg-amber-50 border-amber-200"
                      )}
                    >
                      {currentModule.status
                        ? currentModule.status.charAt(0).toUpperCase() + currentModule.status.slice(1).toLowerCase()
                        : "Draft"}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-500">Clinical QA Status</span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px] font-semibold flex items-center gap-1",
                        currentModule.isAuthorized
                          ? "text-emerald-800 bg-emerald-50 border-emerald-200"
                          : "text-amber-800 bg-amber-50 border-amber-200"
                      )}
                    >
                      {currentModule.isAuthorized ? (
                        <>
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          Authorized QA
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3 h-3 text-amber-600" />
                          Pending Approval
                        </>
                      )}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-500">Total Materials</span>
                    <span className="font-semibold text-gray-900">{contents.length} Items</span>
                  </div>

                  {isFacilityAdmin && (
                    <div className="flex items-center justify-between py-2 border-b border-gray-100">
                      <span className="text-gray-500">Local Facility Preceptors</span>
                      <span className="font-bold text-[#194611]">
                        Automatic thematic-area access
                      </span>
                    </div>
                  )}

                  {isMentee && (
                    <div className="flex items-center justify-between py-2">
                      <span className="text-gray-500">Review Completion</span>
                      <span className="font-bold text-[#194611]">{menteeProgressPercent}% Done</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* 2. RESOURCES TAB */}
        <TabsContent value="resources" className="space-y-6">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#194611]" />
                  Curated Clinical Materials
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {isFacilityAdmin
                    ? "Read-only view of national clinical protocols, videos, and reference guides."
                    : "Downloadable clinical protocols, instructional surgical videos, podcasts, and reference links."}
                </p>
              </div>

              {/* Conditionally Render "+ Add Learning Material" ONLY for Super Admins */}
              {isSuperAdmin && (
                <Button
                  onClick={() => setIsAddMaterialOpen(true)}
                  className="bg-[#194611] hover:bg-[#13360d] text-white shadow-2xs font-semibold h-8 px-3 text-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  + Add Learning Material
                </Button>
              )}
            </div>

            {isSuperAdmin && moduleChecklists.some((c) => String(c.status).toLowerCase() === "draft") && (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-amber-900">
                      Unpublished Practical OSCE Checklists (Drafts)
                    </p>
                    <p className="text-[11px] text-amber-800">
                      Mentors only see published practical checklists in assessments. Publish any draft below so it appears for mentors.
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {moduleChecklists
                    .filter((c) => String(c.status).toLowerCase() === "draft")
                    .map((draft) => (
                      <div
                        key={draft.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-gray-900">{draft.title}</span>
                          {draft.procedure && (
                            <span className="ml-2 text-gray-500">({draft.procedure})</span>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          disabled={publishingChecklistId === draft.id}
                          onClick={() => handlePublishDraftChecklist(draft.id)}
                          className="h-7 bg-[#194611] hover:bg-[#13360d] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {publishingChecklistId === draft.id ? "Publishing..." : "Publish for Mentors"}
                        </Button>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {isMentor && !isModuleAuthorized ? (
              <div className="text-center py-12 border-2 border-dashed border-amber-200 bg-amber-50/50 rounded-xl space-y-3 p-6">
                <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
                <h4 className="text-sm font-bold text-gray-900">Module Pending Clinical QA Authorization</h4>
                <p className="text-xs text-gray-600 max-w-md mx-auto leading-relaxed">
                  Only resources linked to an authorized learning module are available to mentors. Once this module is authorized by the national quality assurance team, its attached clinical guides, videos, and protocols will be accessible for preceptors to review and assign to junior midwives.
                </p>
              </div>
            ) : displayedContents.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed border-gray-200 rounded-xl space-y-3">
                <BookOpen className="w-8 h-8 text-gray-300 mx-auto" />
                <h4 className="text-sm font-semibold text-gray-700">
                  {isMentee ? "No Clinical Materials Assigned Yet" : "No Learning Materials Attached"}
                </h4>
                <p className="text-xs text-gray-400 max-w-sm mx-auto">
                  {isMentee
                    ? "Your clinical preceptor has not yet assigned any materials for this module. Assigned materials, surgical videos, and checklists will appear here once dispatched by your mentor."
                    : isSuperAdmin
                    ? "Click '+ Add Learning Material' above to upload your first PDF, instructional video, or external guide."
                    : "Curriculum materials are currently being prepared by the national clinical team."}
                </p>
                {isSuperAdmin && (
                  <Button
                    onClick={() => setIsAddMaterialOpen(true)}
                    variant="outline"
                    size="sm"
                    className="border-[#194611] text-[#194611] hover:bg-emerald-50 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Attach First Material
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Mentee Stage 1 Milestone: Theoretical Pre-Exam Card */}
                {isMentee && !visibleContents.some((item: ModuleContent) => getItemStageType(item) === "PRETEST") && (
                  <div
                    className={cn(
                      "p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition shadow-2xs",
                      menteeStage === 1
                        ? "bg-amber-50/80 border-amber-300 ring-2 ring-amber-400/20"
                        : "bg-emerald-50/50 border-emerald-200"
                    )}
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={cn(
                          "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs",
                          menteeStage === 1 ? "bg-amber-200 text-amber-900" : "bg-emerald-100 text-[#194611]"
                        )}
                      >
                        <ClipboardCheck className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-gray-900">Baseline Theoretical Pre-Exam</h4>
                          <Badge
                            variant="outline"
                            className="text-[10px] uppercase font-bold px-1.5 py-0 rounded text-gray-600 bg-gray-50 border-gray-200"
                          >
                            Examination
                          </Badge>
                          {menteeStage > 1 ? (
                            <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px] font-bold flex items-center gap-1">
                              <Check className="w-3 h-3" /> {pretestScore !== null ? `Baseline: ${pretestScore}% (Completed)` : "Pre-Exam Completed"}
                            </Badge>
                          ) : (
                            <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px] font-bold animate-pulse">
                              Active / Mandatory
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-gray-500">
                          {menteeStage === 1
                            ? "Mandatory theoretical pre-assessment. Complete to establish baseline and unlock curriculum materials."
                            : pretestScore !== null
                            ? `Baseline established with a passing score of ${pretestScore}%. Study manuals unlocked.`
                            : "Baseline established. Study manuals unlocked."}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {menteeStage === 1 ? (
                        <Button
                          size="sm"
                          onClick={() => handleStartExam("PRETEST")}
                          className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-8 px-3.5 cursor-pointer shadow-2xs"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5 mr-1" />
                          Take Pre-Exam
                        </Button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-[#194611] border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Pre-Exam Passed {pretestScore !== null ? `(${pretestScore}%)` : ""}</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Primary Resource Content Items */}
                {isMentor && contents.some(isAssessmentMaterial) && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-emerald-900 font-medium">
                      Theoretical Exams (Pre/Post) and Practical OSCE Assessments for this module are managed under{" "}
                      <strong className="text-[#194611]">Assessments</strong>.
                    </span>
                    <Link
                      href="/my-assessments"
                      className="font-semibold text-[#194611] hover:underline shrink-0"
                    >
                      Go to Assessments →
                    </Link>
                  </div>
                )}

                <div className="divide-y divide-gray-100">
                  {displayedContents.map((item: ModuleContent, index: number) => {
                    const type = String(item.type || "document").toLowerCase();
                    const isPdf = type.includes("doc") || type.includes("pdf") || type.includes("file");
                    const isVid = type.includes("video") || type.includes("mp4");
                    const isAud = type.includes("audio") || type.includes("podcast");
                    const hasExternalUrl = Boolean(
                      item.url && /^https?:\/\//i.test(item.url) && !item.url.includes("/api/v1/")
                    );
                    const isUrl = type.includes("link") || type.includes("url") || hasExternalUrl;
                    const isCompleted = completedContentIds.has(String(item.id));
                    const gating = isItemGated(item);
                    const stageType = getItemStageType(item);
                    const materialUrl =
                      isMentee && !isUrl
                        ? ENDPOINTS.LEARNING.MY_RESOURCE_CONTENT(item.id)
                        : item.url;

                    return (
                      <div
                        key={item.id || index}
                        className={cn(
                          "py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 rounded-xl transition",
                          gating.isLocked
                            ? "bg-gray-50/70 border border-dashed border-gray-200/80 opacity-70"
                            : "hover:bg-gray-50/60"
                        )}
                      >
                        <div className="flex items-start gap-3.5 min-w-0">
                          {/* Type Icon */}
                          <div
                            className={cn(
                              "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs",
                              gating.isLocked
                                ? "bg-gray-100 text-gray-400"
                                : isPdf && "bg-red-100 text-red-700",
                              !gating.isLocked && isVid && "bg-blue-100 text-blue-700",
                              !gating.isLocked && isAud && "bg-amber-100 text-amber-800",
                              !gating.isLocked && isUrl && "bg-purple-100 text-purple-700"
                            )}
                          >
                            {gating.isLocked ? (
                              <Lock className="w-5 h-5 text-gray-400" />
                            ) : isPdf ? (
                              <FileText className="w-5 h-5" />
                            ) : isVid ? (
                              <Video className="w-5 h-5" />
                            ) : isAud ? (
                              <Headphones className="w-5 h-5" />
                            ) : (
                              <Globe className="w-5 h-5" />
                            )}
                          </div>

                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4
                                className={cn(
                                  "text-sm font-bold truncate",
                                  gating.isLocked ? "text-gray-500 filter blur-[0.4px]" : "text-gray-900"
                                )}
                              >
                                {item.title}
                              </h4>
                              <Badge
                                variant="outline"
                                className="text-[10px] uppercase font-bold px-1.5 py-0 rounded text-gray-600 bg-gray-50 border-gray-200"
                              >
                                {item.type}
                              </Badge>

                              {/* Gating Status Badge for Mentees */}
                              {isMentee && gating.badgeText && (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[10px] font-bold px-1.5 py-0 rounded flex items-center gap-1",
                                    gating.isLocked
                                      ? "text-amber-800 bg-amber-50 border-amber-200"
                                      : "text-[#194611] bg-emerald-50 border-emerald-200"
                                  )}
                                >
                                  {gating.isLocked ? <Lock className="w-2.5 h-2.5" /> : null}
                                  {gating.badgeText}
                                </Badge>
                              )}

                              {/* Super Admin Publication & Authorization Badges */}
                              {isSuperAdmin && (
                                <div className="flex items-center gap-1.5">
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      "text-[9px] uppercase px-1.5 py-0 rounded font-semibold",
                                      item.isPublished !== false
                                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                        : "bg-gray-100 text-gray-600 border-gray-200"
                                    )}
                                  >
                                    {item.isPublished !== false ? "Published" : "Draft"}
                                  </Badge>
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      "text-[9px] uppercase px-1.5 py-0 rounded font-semibold",
                                      item.isAuthorized !== false
                                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                        : "bg-amber-50 text-amber-800 border-amber-200"
                                    )}
                                  >
                                    {item.isAuthorized !== false ? "Authorized" : "Pending QA"}
                                  </Badge>
                                </div>
                              )}
                              {isCompleted && (
                                <Badge className="bg-emerald-100 text-[#194611] text-[10px] border-emerald-200 flex items-center gap-1 font-semibold">
                                  <Check className="w-3 h-3" /> Reviewed
                                </Badge>
                              )}
                              {isMentee && (assignedResourceIds.has(String(item.id)) || Boolean((item as any).assignedBy)) && (
                                <Badge className="bg-emerald-100 text-[#194611] text-[10px] border-emerald-200 flex items-center gap-1 font-semibold">
                                  <Sparkles className="w-3 h-3 text-[#194611]" /> Assigned by Preceptor
                                </Badge>
                              )}
                            </div>

                            {item.description && (
                              <p className="text-xs text-gray-500 line-clamp-1">{item.description}</p>
                            )}

                            <div className="flex items-center gap-3 text-[11px] text-gray-400">
                              {item.fileSizeMb && <span>{item.fileSizeMb} MB</span>}
                              {item.durationLabel && <span>{item.durationLabel}</span>}
                              <span>Material #{item.order || index + 1}</span>
                            </div>

                            {resourceAssignments[String(item.id)] && resourceAssignments[String(item.id)].length > 0 && (
                              <div className="pt-1">
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-[#194611] border border-emerald-200">
                                  <Users className="w-3 h-3 text-[#194611]" />
                                  Assigned to: {resourceAssignments[String(item.id)].join(", ")}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Action Links & Conditional Edit/Trash for Super Admin */}
                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          {/* Mentee Mark Completed Toggle (only active for unlocked training materials before theory lockout) */}
                          {isMentee &&
                            !gating.isLocked &&
                            !isTheoryLocked &&
                            (stageType === "TRAINING" || stageType === "PARTICIPANT_MANUAL") && (
                            <button
                              type="button"
                              onClick={() => toggleMaterialCompletion(item.id)}
                              className={cn(
                                "px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1 border",
                                isCompleted
                                  ? "bg-emerald-50 text-[#194611] border-emerald-300 hover:bg-emerald-100"
                                  : "bg-white text-gray-600 border-gray-200 hover:bg-gray-100"
                              )}
                            >
                              <Check className={cn("w-3.5 h-3.5", isCompleted ? "text-[#194611]" : "text-gray-400")} />
                              <span>{isCompleted ? "Completed" : "Mark as Done"}</span>
                            </button>
                          )}

                          {/* Mentor Action: Assign Resource to Mentee (Only available on authorized modules and resources) */}
                          {isMentor && (
                            item.isAuthorized !== false && isModuleAuthorized ? (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => handleOpenAssignResource(item)}
                                className="bg-[#194611] hover:bg-[#13360d] text-white text-xs h-8 px-3 font-semibold shadow-2xs cursor-pointer flex items-center gap-1.5"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                <span>Assign to Mentee</span>
                              </Button>
                            ) : (
                              <span
                                title="Only resources linked to an authorized learning module are available to mentors."
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 rounded-lg border border-amber-200"
                              >
                                <Lock className="w-3 h-3 text-amber-700" />
                                <span>Requires QA Approval</span>
                              </span>
                            )
                          )}

                          {/* Gated Mentee Action vs Standard View/Download */}
                          {isMentee && gating.isLocked ? (
                            <span
                              title={gating.reason || "Locked"}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>Locked</span>
                            </span>
                          ) : isMentee && stageType === "PRETEST" && menteeStage === 1 ? (
                            <Button
                              size="sm"
                              onClick={() => handleStartExam("PRETEST")}
                              className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-8 px-3 cursor-pointer shadow-2xs"
                            >
                              Take Pre-Exam
                            </Button>
                          ) : isMentee && stageType === "POST_TEST" && menteeStage === 3 ? (
                            <Button
                              size="sm"
                              onClick={() => handleStartExam("POST_TEST")}
                              className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-8 px-3 cursor-pointer shadow-2xs"
                            >
                              Take Post-Exam
                            </Button>
                          ) : isMentee && stageType === "POST_TEST" && menteeStage === 4 ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-500 border border-gray-200">
                              <Lock className="w-3.5 h-3.5" />
                              <span>Retakes Disabled</span>
                            </span>
                          ) : materialUrl && materialUrl !== "#" ? (
                            <button
                              type="button"
                              onClick={() => openMaterial(item, isUrl)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#194611] text-white hover:bg-[#13360d] transition shadow-2xs"
                            >
                              {isUrl ? (
                                <>
                                  <span>Open Link</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </>
                              ) : (
                                <>
                                  <Download className="w-3.5 h-3.5" />
                                  <span>View Material</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="text-xs text-gray-400 italic">Attached file</span>
                          )}

                          {/* Super Admin Individual Resource CRUD: Edit & Trash */}
                          {isSuperAdmin && (
                            <div className="flex items-center gap-1 ml-1 pl-1 border-l border-gray-200">
                              <Button
                                onClick={() => handleOpenEditContent(item)}
                                variant="ghost"
                                size="icon"
                                title="Edit Resource"
                                className="h-8 w-8 text-gray-500 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>

                              <Button
                                onClick={() => setDeletingContent(item)}
                                variant="ghost"
                                size="icon"
                                title="Delete Resource"
                                className="h-8 w-8 text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Mentee Stage 3 & 4 Milestone: Theoretical Post-Exam Card */}
                {isMentee && !visibleContents.some((item: ModuleContent) => getItemStageType(item) === "POST_TEST") && (
                  <div
                    className={cn(
                      "p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition shadow-2xs",
                      menteeStage === 3
                        ? "bg-amber-50/80 border-amber-300 ring-2 ring-amber-400/20"
                        : menteeStage === 4
                        ? "bg-emerald-50/50 border-emerald-200"
                        : "bg-gray-50 border-gray-200 opacity-60"
                    )}
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={cn(
                          "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs",
                          menteeStage === 3
                            ? "bg-amber-200 text-amber-900"
                            : menteeStage === 4
                            ? "bg-emerald-100 text-[#194611]"
                            : "bg-gray-200 text-gray-400"
                        )}
                      >
                        <Award className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-gray-900">Comprehensive Theoretical Post-Exam</h4>
                          <Badge
                            variant="outline"
                            className="text-[10px] uppercase font-bold px-1.5 py-0 rounded text-gray-600 bg-gray-50 border-gray-200"
                          >
                            Examination
                          </Badge>
                          {menteeStage === 1 && (
                            <Badge variant="outline" className="text-[10px] text-gray-500 border-gray-300">
                              Locked (Pre-Exam Required)
                            </Badge>
                          )}
                          {menteeStage === 2 && (
                            <Badge variant="outline" className="text-[10px] text-amber-800 bg-amber-50 border-amber-200 flex items-center gap-1 font-semibold">
                              <Lock className="w-2.5 h-2.5" /> Waiting for Mentor to Unlock
                            </Badge>
                          )}
                          {menteeStage === 3 && (
                            <Badge className="bg-[#194611] text-white text-[10px] font-bold">
                              Ready to Take
                            </Badge>
                          )}
                          {menteeStage === 4 && (
                            <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px] font-bold">
                              {postTestScore !== null
                                ? `Course Theory Completed & Locked (${postTestScore}%)`
                                : "Course Theory Completed & Locked"}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-gray-500">
                          {menteeStage < 3
                            ? "Supervised post-training assessment. Your clinical preceptor will unlock this exam after observing your clinical readiness."
                            : menteeStage === 3
                            ? "Your preceptor has unlocked this exam. Submit now to finalize theoretical requirements."
                            : "Course theory finalized and submitted. Retakes disabled. Official Answer Key unlocked."}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {menteeStage === 3 ? (
                        <Button
                          size="sm"
                          onClick={() => handleStartExam("POST_TEST")}
                          className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-8 px-3.5 cursor-pointer shadow-2xs"
                        >
                          <Award className="w-3.5 h-3.5 mr-1" />
                          Take Post-Exam
                        </Button>
                      ) : menteeStage === 4 ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-500 border border-gray-200">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Retakes Disabled</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-400 border border-gray-200">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Locked</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Mentee Stage 4 Milestone: Official Answer Key Card */}
                {isMentee && menteeStage === 4 && !visibleContents.some((item: ModuleContent) => getItemStageType(item) === "ANSWER_KEY") && (
                  <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in-50 shadow-2xs">
                    <div className="flex items-start gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-emerald-200 text-[#194611] flex items-center justify-center shrink-0 shadow-2xs">
                        <KeyRound className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-[#194611]">Official Theoretical Answer Key</h4>
                          <Badge
                            variant="outline"
                            className="text-[10px] uppercase font-bold px-1.5 py-0 rounded text-[#194611] bg-white border-emerald-300"
                          >
                            Answer Key
                          </Badge>
                          <Badge className="bg-emerald-100 text-[#194611] border-emerald-300 text-[10px] font-bold">
                            Revealed
                          </Badge>
                        </div>
                        <p className="text-xs text-emerald-900">
                          Unlocked following post-exam submission. Review clinical rationales and procedural principles for bedside practice.
                        </p>
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setIsAnswerKeyModalOpen(true)}
                      className="border-[#194611] text-[#194611] hover:bg-emerald-100 text-xs font-semibold shrink-0 cursor-pointer h-8 px-3.5"
                    >
                      <FileText className="w-3.5 h-3.5 mr-1" />
                      Review Answer Key
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </TabsContent>

        {/* 3. MENTOR VISIBILITY TAB */}
        {isFacilityAdmin && (
          <TabsContent value="thematic-visibility" className="space-y-6">
            <div className="rounded-2xl border border-blue-200 bg-blue-50 p-6 shadow-xs">
              <h3 className="text-base font-bold text-blue-950">Mentor visibility is thematic-area based</h3>
              <p className="mt-2 text-sm leading-relaxed text-blue-900">
                Facility administrators do not grant module access to individual mentors. Active mentors assigned to this module&apos;s thematic area can see its resources once the module is published and authorized. Manage mentor assignments from the Assignments area.
              </p>
              <Link href="/assignments" className="mt-4 inline-flex text-sm font-semibold text-[#194611] underline underline-offset-2">
                View thematic-area assignments
              </Link>
            </div>
          </TabsContent>
        )}

        

        {/* Mentee Clinical Competencies Tab */}
        {isMentee && (
          <TabsContent value="competencies" className="space-y-6">
            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-6">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#194611]" />
                  Required Clinical Competencies
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Procedural competencies and clinical skills you must demonstrate to your mentor for this module.
                </p>
              </div>

              <div className="space-y-3">
                {[
                  {
                    title: "Aseptic Field Preparation & Infection Prevention",
                    desc: "Hand hygiene, sterile drape placement, and contaminated sharps management.",
                    ready: menteeProgressPercent >= 50,
                  },
                  {
                    title: "Active Management of Third Stage of Labor (AMTSL)",
                    desc: "Controlled cord traction, immediate oxytocin administration, and uterine massage.",
                    ready: menteeProgressPercent >= 75,
                  },
                  {
                    title: "Emergency Obstetric Complication Response",
                    desc: "Staging post-partum hemorrhage, bimanual compression, and shock protocols.",
                    ready: menteeProgressPercent === 100,
                  },
                ].map((comp, i) => (
                  <div
                    key={i}
                    className="p-4 rounded-xl border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-gray-50/50 transition"
                  >
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">{comp.title}</h4>
                      <p className="text-xs text-gray-500 mt-0.5">{comp.desc}</p>
                    </div>

                    <div>
                      {comp.ready ? (
                        <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-xs">
                          Ready for Preceptor Evaluation
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-gray-500 border-gray-200 text-xs">
                          Complete Learning Materials First
                        </Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex justify-end">
                <Link
                  href="/assessments"
                  className={cn(
                    buttonVariants(),
                    "bg-[#194611] hover:bg-[#13360d] text-white shadow-2xs font-semibold h-9 px-4 text-xs cursor-pointer"
                  )}
                >
                  <Award className="w-3.5 h-3.5 mr-1.5" />
                  View Assessment Schedule
                </Link>
              </div>
            </div>
          </TabsContent>
        )}
      </Tabs>
      )}

      {/* ---------------------------------------------------- */}
      {/* MENTOR MODAL: GIVE MENTEE ACCESS TO MODULE */}
      {/* ---------------------------------------------------- */}
      {isMentor && (
        <Dialog open={isModuleAccessModalOpen} onOpenChange={setIsModuleAccessModalOpen}>
          <DialogContent className="max-w-lg bg-white p-6 rounded-2xl shadow-xl">
            <DialogHeader className="pb-3 border-b border-gray-100">
              <DialogTitle className="text-lg font-bold text-[#194611] flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-[#194611]" />
                Give Mentee Access to Module
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-500">
                Grant assigned mentees access to &ldquo;{currentModule.title}&rdquo;. They will see the module Pre-Exam and Participant Manual first, then unlock materials upon submission.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {isLoadingMentees || isLoadingModuleAccess ? (
                <div className="py-8 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#194611]" />
                  Loading assigned mentees...
                </div>
              ) : myMentees.length === 0 ? (
                <div className="py-6 text-center text-xs text-gray-500 bg-gray-50 rounded-xl border border-gray-200 p-4">
                  <Users className="w-6 h-6 text-gray-400 mx-auto mb-1.5" />
                  <p className="font-semibold text-gray-700">No Active Mentees Found</p>
                  <p className="text-[11px] text-gray-400 mt-1">
                    You do not have any mentees assigned in this mentorship cycle yet.
                  </p>
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-xl">
                  {myMentees.map((mentee) => {
                    const alreadyGranted = moduleGrantedMenteeIds.has(String(mentee.id));
                    const isSelected = selectedAccessMenteeIds.includes(mentee.id);
                    const isRevoking = revokingMenteeId === String(mentee.id);

                    return (
                      <div
                        key={mentee.id}
                        onClick={() => {
                          if (!alreadyGranted) handleToggleAccessMentee(mentee.id);
                        }}
                        className={cn(
                          "p-3 flex items-center justify-between gap-3 transition select-none",
                          alreadyGranted
                            ? "bg-emerald-50/40"
                            : isSelected
                              ? "bg-emerald-50/70 cursor-pointer"
                              : "hover:bg-gray-50 cursor-pointer"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-emerald-100 text-[#194611] flex items-center justify-center text-xs font-bold shrink-0">
                            {mentee.name ? mentee.name.charAt(0).toUpperCase() : "M"}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-gray-900 truncate">
                              {mentee.name}
                            </p>
                            <p className="text-[11px] text-gray-500 truncate">
                              {mentee.title || mentee.code || "Mentee"}
                              {mentee.facility ? ` · ${mentee.facility}` : ""}
                            </p>
                          </div>
                        </div>

                        {alreadyGranted ? (
                          <div className="flex items-center gap-2 shrink-0">
                            <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px] font-semibold">
                              Access Granted
                            </Badge>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isRevoking}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleRevokeModuleAccess(mentee.id);
                              }}
                              className="h-7 px-2 text-[11px] text-red-600 hover:bg-red-50 hover:text-red-700"
                            >
                              {isRevoking ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                "Revoke"
                              )}
                            </Button>
                          </div>
                        ) : (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="size-4 rounded text-[#194611] focus:ring-[#194611] border-gray-300"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <DialogFooter className="pt-3 border-t border-gray-100 flex items-center justify-between">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsModuleAccessModalOpen(false)}
                disabled={isSavingModuleAccess}
                className="text-xs text-gray-600 hover:text-gray-900"
              >
                Close
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleGrantModuleAccess()}
                disabled={isSavingModuleAccess || selectedAccessMenteeIds.length === 0}
                className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold gap-1.5 shadow-2xs"
              >
                {isSavingModuleAccess ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Granting Access...
                  </>
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5" />
                    Grant Access ({selectedAccessMenteeIds.length})
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ---------------------------------------------------- */}
      {/* MENTOR MODAL: ASSIGN RESOURCE TO MENTEE */}
      {/* ---------------------------------------------------- */}
      {isMentor && (
        <Dialog open={!!assigningResource} onOpenChange={(open) => !open && setAssigningResource(null)}>
          <DialogContent className="max-w-md bg-white p-6 rounded-2xl shadow-xl">
            <DialogHeader className="pb-3 border-b border-gray-100">
              <DialogTitle className="text-lg font-bold text-[#194611] flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-[#194611]" />
                Assign Resource to Mentee
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-500">
                Grant your assigned junior midwives direct access to study this material.
              </DialogDescription>
            </DialogHeader>

            {assigningResource && (
              <div className="space-y-4 py-2">
                {/* Resource summary banner */}
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-100 text-[#194611] flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-gray-900 truncate">{assigningResource.title}</p>
                    <p className="text-[11px] text-gray-500 capitalize">
                      {assigningResource.type || "Document"} • Module #{currentModule.id}
                    </p>
                  </div>
                </div>

                {/* Mentees checklist */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-gray-700">
                      Select Mentees ({selectedMenteeIds.length} of {myMentees.length} selected)
                    </label>
                    {myMentees.length > 0 && (
                      <button
                        type="button"
                        onClick={handleToggleSelectAllMentees}
                        className="text-xs font-semibold text-[#194611] hover:underline cursor-pointer"
                      >
                        {selectedMenteeIds.length === myMentees.length ? "Deselect All" : "Select All"}
                      </button>
                    )}
                  </div>

                  {isLoadingMentees ? (
                    <div className="py-8 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#194611]" />
                      Loading your assigned mentees...
                    </div>
                  ) : myMentees.length === 0 ? (
                    <div className="py-6 text-center text-xs text-gray-500 bg-gray-50 rounded-xl border border-gray-200 p-4">
                      <Users className="w-6 h-6 text-gray-400 mx-auto mb-1.5" />
                      <p className="font-semibold text-gray-700">No Active Mentees Found</p>
                      <p className="text-[11px] text-gray-400 mt-1">
                        You do not currently have any junior midwives assigned to you in this mentorship cycle.
                      </p>
                    </div>
                  ) : (
                    <div className="max-h-60 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-xl">
                      {myMentees.map((mentee) => {
                        const isSelected = selectedMenteeIds.includes(mentee.id);
                        return (
                          <div
                            key={mentee.id}
                            onClick={() => handleToggleMentee(mentee.id)}
                            className={cn(
                              "p-3 flex items-center justify-between cursor-pointer transition select-none",
                              isSelected ? "bg-emerald-50/70" : "hover:bg-gray-50"
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-emerald-100 text-[#194611] flex items-center justify-center text-xs font-bold shrink-0">
                                {mentee.name ? mentee.name.charAt(0).toUpperCase() : "M"}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-gray-900 truncate">{mentee.name}</p>
                                <p className="text-[11px] text-gray-500 truncate">
                                  {mentee.title || mentee.code || "Resident Midwife"}{" "}
                                  {mentee.facility ? `• ${mentee.facility}` : ""}
                                </p>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {}}
                              className="size-4 rounded text-[#194611] focus:ring-[#194611] border-gray-300"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            <DialogFooter className="pt-3 border-t border-gray-100 flex items-center justify-between">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAssigningResource(null)}
                disabled={isSubmittingAssignment}
                className="text-xs text-gray-600 hover:text-gray-900"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleConfirmAssignResource}
                disabled={isSubmittingAssignment || selectedMenteeIds.length === 0}
                className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold gap-1.5 shadow-2xs"
              >
                {isSubmittingAssignment ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Assigning...
                  </>
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5" />
                    Assign to {selectedMenteeIds.length} Mentee{selectedMenteeIds.length === 1 ? "" : "s"}
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ---------------------------------------------------- */}
      {/* SUPER ADMIN MODALS: EDIT MODULE, DELETE, ADD/EDIT CONTENT */}
      {/* ---------------------------------------------------- */}

      {/* Modal 1: Edit Module */}
      {isSuperAdmin && (
        <Dialog open={isEditModuleOpen} onOpenChange={setIsEditModuleOpen}>
          <DialogContent className="max-w-lg bg-white p-6 rounded-2xl shadow-xl">
            <DialogHeader className="pb-3 border-b border-gray-100">
              <DialogTitle className="text-lg font-bold text-[#194611]">
                Edit Learning Module
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-500 mt-1">
                Update core module title, syllabus description, and publication state.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleUpdateModule} className="space-y-4 pt-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-800">Module Title *</label>
                <Input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="h-9 text-xs bg-white"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-800">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="w-full h-9 rounded-lg border border-gray-200 px-3 text-xs bg-white text-gray-800 focus:outline-none focus:ring-1 focus:ring-[#194611]"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              {/* Super Admin Module Clinical QA Authorization Checkbox */}
              <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
                <input
                  type="checkbox"
                  id="editIsAuthorized"
                  checked={editIsAuthorized}
                  onChange={(e) => setEditIsAuthorized(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-[#194611] focus:ring-[#194611] cursor-pointer"
                />
                <label htmlFor="editIsAuthorized" className="text-xs font-semibold text-gray-800 cursor-pointer">
                  Clinical QA Authorization (Accredited by National Administration)
                </label>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-800">Description / Syllabus</label>
                <Textarea
                  rows={4}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="text-xs bg-white"
                />
              </div>

              {/* Super Admin Material Publication & Authorization Checkboxes */}
              <div className="pt-2 border-t border-gray-100 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="newMaterialIsPublished"
                    checked={newMaterialIsPublished}
                    onChange={(e) => setNewMaterialIsPublished(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-[#194611] focus:ring-[#194611] cursor-pointer"
                  />
                  <label htmlFor="newMaterialIsPublished" className="text-xs font-semibold text-gray-800 cursor-pointer">
                    Publish Immediately (Visible to preceptors &amp; mentees)
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="newMaterialIsAuthorized"
                    checked={newMaterialIsAuthorized}
                    onChange={(e) => setNewMaterialIsAuthorized(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-[#194611] focus:ring-[#194611] cursor-pointer"
                  />
                  <label htmlFor="newMaterialIsAuthorized" className="text-xs font-semibold text-gray-800 cursor-pointer">
                    Clinical Authorization (QA Approved Protocol)
                  </label>
                </div>
              </div>

              <DialogFooter className="pt-3 border-t border-gray-100 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEditModuleOpen(false)}
                  className="h-8 text-xs border-gray-200"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSavingModule}
                  className="bg-[#194611] hover:bg-[#13360d] text-white h-8 px-4 text-xs font-semibold shadow-2xs"
                >
                  {isSavingModule ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal 2: Delete Module Confirmation */}
      {isSuperAdmin && (
        <Dialog open={isDeleteModuleOpen} onOpenChange={setIsDeleteModuleOpen}>
          <DialogContent className="max-w-md bg-white p-6 rounded-2xl shadow-xl">
            <DialogHeader className="pb-3 border-b border-gray-100">
              <DialogTitle className="text-base font-bold text-red-600 flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-red-600" />
                Delete Learning Module?
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-600 mt-2 leading-relaxed">
                Are you sure you want to permanently delete <strong>&quot;{currentModule.title}&quot;</strong>?
                This action will delete all attached learning materials and cannot be undone.
              </DialogDescription>
            </DialogHeader>

            <DialogFooter className="pt-4 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isDeletingModule}
                onClick={() => setIsDeleteModuleOpen(false)}
                className="h-8 text-xs border-gray-200"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={isDeletingModule}
                onClick={handleDeleteModule}
                className="bg-red-600 hover:bg-red-700 text-white h-8 px-4 text-xs font-semibold shadow-2xs"
              >
                {isDeletingModule ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                Yes, Delete Module
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal 3: Add Learning Material */}
      {isSuperAdmin && (
        <Dialog open={isAddMaterialOpen} onOpenChange={setIsAddMaterialOpen}>
          <DialogContent className={cn("bg-white p-6 rounded-2xl shadow-xl max-h-[90vh] overflow-y-auto w-[calc(100vw-2rem)]", newMaterialCategory === "PRACTICAL_ASSESSMENT" ? "sm:max-w-3xl md:max-w-4xl" : "sm:max-w-2xl md:max-w-3xl")}>
            <DialogHeader className="pb-3 border-b border-gray-100">
              <DialogTitle className="text-lg font-bold text-[#194611]">
                {newMaterialCategory === "PRACTICAL_ASSESSMENT"
                  ? "Add Practical Assessment & OSCE Checklist"
                  : "Add Learning Material to Module"}
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-500 mt-1">
                {newMaterialCategory === "PRACTICAL_ASSESSMENT"
                  ? `Configure clinical procedure checklist for a topic under #${currentModule.id} - ${currentModule.title}.`
                  : `Attach a PDF guide, procedural video, audio debrief, or PowerPoint presentation to #${currentModule.id} - ${currentModule.title}.`}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleAddMaterialSubmit} className="space-y-4 pt-4">
              {materialModalError && (
                <div className="p-3 rounded-lg bg-red-50 text-red-700 text-xs flex items-center gap-2 border border-red-200">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{materialModalError}</span>
                </div>
              )}

              {/* Category Selector Cards Placed Right At Top (Same as Module Wizard & Resource Library) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                    Resource Category <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[11px] text-gray-500">
                    Controls title & upload options
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {/* 1. PARTICIPANT_MANUAL */}
                  <div
                    onClick={() => handleModalCategoryChange("PARTICIPANT_MANUAL")}
                    className={cn(
                      "p-2.5 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between select-none text-left min-h-[88px]",
                      newMaterialCategory === "PARTICIPANT_MANUAL"
                        ? "border-[#194611] bg-emerald-50/60 shadow-2xs"
                        : "border-gray-200 hover:border-gray-300 bg-white"
                    )}
                  >
                    <BookOpen className="w-4 h-4 text-[#194611]" />
                    <div className="mt-1.5">
                      <p className="text-[11px] font-bold text-gray-900 leading-tight">Participant Manual</p>
                      <p className="text-[9px] text-gray-500 mt-0.5 leading-none">Reference</p>
                    </div>
                  </div>

                  {/* 2. POWERPOINT_PRESENTATION */}
                  <div
                    onClick={() => handleModalCategoryChange("POWERPOINT_PRESENTATION")}
                    className={cn(
                      "p-2.5 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between select-none text-left min-h-[88px]",
                      newMaterialCategory === "POWERPOINT_PRESENTATION"
                        ? "border-purple-600 bg-purple-50/60 shadow-2xs"
                        : "border-gray-200 hover:border-gray-300 bg-white"
                    )}
                  >
                    <FileText className="w-4 h-4 text-purple-700" />
                    <div className="mt-1.5">
                      <p className="text-[11px] font-bold text-gray-900 leading-tight">Training Materials</p>
                      <p className="text-[9px] text-purple-700 font-semibold mt-0.5 leading-none">Course Training</p>
                    </div>
                  </div>

                  {/* 3. FACILITATOR_GUIDE */}
                  <div
                    onClick={() => handleModalCategoryChange("FACILITATOR_GUIDE")}
                    className={cn(
                      "p-2.5 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between select-none text-left min-h-[88px]",
                      newMaterialCategory === "FACILITATOR_GUIDE"
                        ? "border-amber-600 bg-amber-50/60 shadow-2xs"
                        : "border-gray-200 hover:border-gray-300 bg-white"
                    )}
                  >
                    <ShieldAlert className="w-4 h-4 text-amber-700" />
                    <div className="mt-1.5">
                      <p className="text-[11px] font-bold text-gray-900 leading-tight">Facilitator Guide</p>
                      <p className="text-[9px] text-amber-800 font-bold mt-0.5 leading-none">Mentor Only</p>
                    </div>
                  </div>

                  {/* 4. PRACTICAL_ASSESSMENT */}
                  <div
                    onClick={() => handleModalCategoryChange("PRACTICAL_ASSESSMENT")}
                    className={cn(
                      "p-2.5 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between select-none text-left min-h-[88px]",
                      newMaterialCategory === "PRACTICAL_ASSESSMENT"
                        ? "border-rose-600 bg-rose-50/60 shadow-2xs"
                        : "border-gray-200 hover:border-gray-300 bg-white"
                    )}
                  >
                    <ClipboardCheck className="w-4 h-4 text-rose-700" />
                    <div className="mt-1.5">
                      <p className="text-[11px] font-bold text-gray-900 leading-tight">Practical OSCE</p>
                      <p className="text-[9px] text-rose-700 font-bold mt-0.5 leading-none">Skill Checklist</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Warning badge for FACILITATOR_GUIDE */}
              {newMaterialCategory === "FACILITATOR_GUIDE" && (
                <div className="flex items-center gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700" />
                  <span>Mentor Only — Hidden from Mentees</span>
                </div>
              )}

              {/* PRACTICAL ASSESSMENT: Topic Selection & OSCE Checklist Builder */}
              {newMaterialCategory === "PRACTICAL_ASSESSMENT" ? (
                <div className="space-y-4 pt-1">
                  {/* Topic / Resource Dropdown */}
                  <div className="p-3.5 rounded-xl bg-rose-50/50 border border-rose-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-gray-800">
                        Evaluate Topic / Resource under this Module <span className="text-red-500">*</span>
                      </label>
                      <span className="text-[10px] text-gray-500 font-medium">Link checklist to clinical topic</span>
                    </div>
                    <select
                      value={selectedTopicId}
                      onChange={(e) => {
                        const topicVal = e.target.value;
                        setSelectedTopicId(topicVal);
                        if (topicVal && topicVal !== "__custom__") {
                          setProcedureName(topicVal);
                          if (!newMaterialTitle) {
                            setNewMaterialTitle(`${topicVal} - OSCE Practical Checklist`);
                          }
                        } else if (topicVal === "__custom__") {
                          setProcedureName(customTopicName);
                        }
                      }}
                      className="h-9 w-full rounded-md border border-gray-200 bg-white px-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#194611]"
                    >
                      <option value="">Select topic/resource under this module...</option>
                      {contents.map((topic) => (
                        <option key={topic.id} value={topic.title}>
                          Topic: {topic.title}
                        </option>
                      ))}
                      <option value="__custom__">+ Custom Clinical Topic / Procedure...</option>
                    </select>

                    {(selectedTopicId === "__custom__" || contents.length === 0) && (
                      <div className="pt-2">
                        <label className="text-[11px] font-bold text-gray-700 block mb-1">
                          Clinical Procedure / Skill Name <span className="text-red-500">*</span>
                        </label>
                        <Input
                          placeholder="e.g., Neonatal Resuscitation & Bag-Mask Ventilation"
                          value={customTopicName}
                          onChange={(e) => {
                            setCustomTopicName(e.target.value);
                            setProcedureName(e.target.value);
                            if (!newMaterialTitle) {
                              setNewMaterialTitle(`${e.target.value} - OSCE Practical Checklist`);
                            }
                          }}
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                    )}
                  </div>

                  {/* Checklist Title */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-gray-800">
                        Checklist / Assessment Title <span className="text-red-500">*</span>
                      </label>
                      {isNewMaterialTitleCustomized && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsNewMaterialTitleCustomized(false);
                            setNewMaterialTitle(
                              getDefaultModalMaterialTitle(newMaterialCategory, currentModule.title)
                            );
                          }}
                          className="text-[11px] font-semibold text-[#194611] hover:underline cursor-pointer"
                        >
                          Reset to category default
                        </button>
                      )}
                    </div>
                    <Input
                      type="text"
                      placeholder="e.g., Active Management of Third Stage of Labor (AMTSL) OSCE"
                      value={newMaterialTitle}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewMaterialTitle(val);
                        setIsNewMaterialTitleCustomized(val.trim().length > 0);
                      }}
                      className="h-9 text-xs bg-white"
                    />
                  </div>

                  {/* Description / Clinical Instructions */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-800">
                      Clinical Instructions & Objective (Optional)
                    </label>
                    <Textarea
                      rows={2}
                      placeholder="Instructions for preceptors scoring this bedside clinical observation..."
                      value={newMaterialDesc}
                      onChange={(e) => setNewMaterialDesc(e.target.value)}
                      className="text-xs bg-white"
                    />
                  </div>

                  {/* Dynamic OSCE Practical Checklist Builder */}
                  <div className="space-y-3 pt-2">
                    <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900">
                          <ListChecks className="w-4 h-4 text-rose-600" />
                          <span>OSCE Practical Checklist Builder</span>
                          <span className="text-gray-400">|</span>
                          <span className="text-[11px] text-gray-600 font-medium">
                            {practicalChecklistItems.length} Steps
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-gray-500 mt-0.5">
                          <span>
                            Total Weight:{" "}
                            <strong className="text-gray-900 font-bold">
                              {practicalChecklistItems.reduce((acc, curr) => acc + (Number(curr.weight) || 0), 0)} pts
                            </strong>
                          </span>
                          <span>•</span>
                          <span>
                            Critical Steps:{" "}
                            <strong className="text-amber-700 font-bold">
                              {practicalChecklistItems.filter((i) => i.is_critical).length} required
                            </strong>
                          </span>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleLoadPresets}
                        className="text-xs h-7 border-rose-300 text-rose-800 hover:bg-rose-50"
                      >
                        <Sparkles className="w-3 h-3 mr-1 text-rose-600" />
                        Load Standard Steps
                      </Button>
                    </div>

                    {/* Step Rows */}
                    <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                      {practicalChecklistItems.map((item, index) => (
                        <div
                          key={item.id}
                          className={cn(
                            "p-3 rounded-xl border transition-all space-y-2",
                            item.is_critical
                              ? "bg-amber-50/40 border-amber-300 shadow-2xs"
                              : "bg-white border-gray-200 shadow-2xs"
                          )}
                        >
                          <div className="flex items-start gap-2.5">
                            <span className="w-5 h-5 rounded-full bg-gray-200 text-gray-800 text-[10px] font-bold flex items-center justify-center shrink-0 mt-1">
                              {index + 1}
                            </span>
                            <div className="flex-1 space-y-2">
                              <Textarea
                                rows={2}
                                value={item.item_text}
                                onChange={(e) =>
                                  handleUpdateChecklistStep(item.id, "item_text", e.target.value)
                                }
                                placeholder={`Step ${index + 1} observable clinical task description...`}
                                className="text-xs bg-white resize-y"
                              />

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100">
                                <div className="flex items-center gap-2">
                                  <label className="text-[11px] font-bold text-gray-600">Points:</label>
                                  <Input
                                    type="number"
                                    min="1"
                                    max="100"
                                    value={item.weight}
                                    onChange={(e) =>
                                      handleUpdateChecklistStep(
                                        item.id,
                                        "weight",
                                        parseInt(e.target.value, 10) || 0
                                      )
                                    }
                                    className="w-16 h-7 text-xs bg-white"
                                  />
                                </div>

                                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={item.is_critical}
                                    onChange={(e) =>
                                      handleUpdateChecklistStep(item.id, "is_critical", e.target.checked)
                                    }
                                    className="h-3.5 w-3.5 rounded border-amber-400 text-amber-600 focus:ring-amber-500 cursor-pointer"
                                  />
                                  <span
                                    className={cn(
                                      "text-[11px]",
                                      item.is_critical ? "text-amber-900 font-bold" : "text-gray-600"
                                    )}
                                  >
                                    Critical Step (Must Pass)
                                  </span>
                                </label>

                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={practicalChecklistItems.length <= 1}
                                  onClick={() => handleRemoveChecklistStep(item.id)}
                                  className="text-gray-400 hover:text-red-600 h-7 px-2 text-xs"
                                >
                                  <Trash2 className="w-3.5 h-3.5 mr-1" />
                                  Remove
                                </Button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleAddChecklistStep}
                      className="w-full border-dashed border-gray-300 hover:border-gray-400 text-xs text-gray-700 h-8"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1 text-gray-500" />
                      Add Step to Checklist
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Material Type Selection */}
                  {newMaterialCategory === "POWERPOINT_PRESENTATION" && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-800">
                        Upload Method <span className="text-red-500">*</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setNewTrainingUploadMethod("file");
                            setNewMaterialType("presentation");
                            setMaterialModalError(null);
                          }}
                          className={cn(
                            "p-2.5 rounded-lg border text-left transition cursor-pointer flex items-center gap-2 text-xs",
                            newTrainingUploadMethod === "file"
                              ? "bg-emerald-50 border-[#194611] text-[#194611] font-bold"
                              : "bg-white border-gray-200 hover:bg-gray-50 text-gray-700"
                          )}
                        >
                          <UploadCloud className="w-4 h-4 shrink-0" />
                          <span>Upload File (Slides / Video / Audio)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNewTrainingUploadMethod("link");
                            setNewMaterialType("link");
                            setMaterialModalError(null);
                          }}
                          className={cn(
                            "p-2.5 rounded-lg border text-left transition cursor-pointer flex items-center gap-2 text-xs",
                            newTrainingUploadMethod === "link"
                              ? "bg-emerald-50 border-[#194611] text-[#194611] font-bold"
                              : "bg-white border-gray-200 hover:bg-gray-50 text-gray-700"
                          )}
                        >
                          <ExternalLink className="w-4 h-4 shrink-0" />
                          <span>Video / External Link (YouTube)</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Material Title */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-gray-800">
                        Material Title <span className="text-red-500">*</span>
                      </label>
                      {isNewMaterialTitleCustomized && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsNewMaterialTitleCustomized(false);
                            setNewMaterialTitle(
                              getDefaultModalMaterialTitle(newMaterialCategory, currentModule.title)
                            );
                          }}
                          className="text-[11px] font-semibold text-[#194611] hover:underline cursor-pointer"
                        >
                          Reset to category default
                        </button>
                      )}
                    </div>
                    <Input
                      type="text"
                      placeholder="e.g., Pre-operative Checklists & Protocol"
                      value={newMaterialTitle}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewMaterialTitle(val);
                        setIsNewMaterialTitleCustomized(val.trim().length > 0);
                      }}
                      className="h-9 text-xs bg-white"
                    />
                  </div>

                  {/* Description */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-gray-800">
                      Instructions / Description (Optional)
                    </label>
                    <Textarea
                      rows={2}
                      placeholder="Instructions for preceptors and mentees..."
                      value={newMaterialDesc}
                      onChange={(e) => setNewMaterialDesc(e.target.value)}
                      className="text-xs bg-white"
                    />
                  </div>

                  {/* File Upload or URL */}
                  {newMaterialType === "link" ||
                  (newMaterialCategory === "POWERPOINT_PRESENTATION" && newTrainingUploadMethod === "link") ? (
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-gray-800">
                        Training Video / External URL <span className="text-red-500">*</span>
                      </label>
                      <Input
                        type="url"
                        placeholder="https://www.youtube.com/watch?v=..."
                        value={newMaterialUrl}
                        onChange={(e) => setNewMaterialUrl(e.target.value)}
                        className="h-9 text-xs bg-white"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-gray-800">
                        Upload{" "}
                        {newMaterialCategory === "POWERPOINT_PRESENTATION"
                          ? "Training Materials (Slides, Video, or Audio)"
                          : "Document File"}{" "}
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="file"
                        ref={modalFileInputRef}
                        accept={
                          newMaterialCategory === "POWERPOINT_PRESENTATION"
                            ? ".ppt,.pptx,.pdf,.mp4,.webm,.mov,.mp3,.wav,.m4a,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/pdf,video/*,audio/*"
                            : ".pdf,.doc,.docx,.ppt,.pptx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        }
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            setNewMaterialFile(e.target.files[0]);
                            if (!newMaterialTitle) {
                              setNewMaterialTitle(e.target.files[0].name.replace(/\.[^/.]+$/, ""));
                            }
                          }
                        }}
                        className="hidden"
                      />
                      {!newMaterialFile ? (
                        <div
                          onClick={() => modalFileInputRef.current?.click()}
                          className="border border-dashed border-gray-300 rounded-xl p-4 text-center cursor-pointer hover:bg-gray-50 flex flex-col items-center justify-center gap-1.5"
                        >
                          <UploadCloud className="w-5 h-5 text-gray-400" />
                          <p className="text-xs font-semibold text-gray-700">
                            {newMaterialCategory === "POWERPOINT_PRESENTATION"
                              ? "Click to select PPT, PPTX, PDF, Video, or Audio file"
                              : "Click to select PDF or Word document"}
                          </p>
                        </div>
                      ) : (
                        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/50 flex items-center justify-between text-xs">
                          <span className="font-semibold text-gray-800 truncate max-w-xs">{newMaterialFile.name}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setNewMaterialFile(null)}
                            className="h-6 w-6 text-gray-400 hover:text-red-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {materialModalError && (
                <div className="p-3 rounded-lg bg-red-50 text-red-700 text-xs flex items-center gap-2 border border-red-200">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{materialModalError}</span>
                </div>
              )}

              <DialogFooter className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAddMaterialOpen(false)}
                  className="h-8 text-xs border-gray-200 cursor-pointer"
                >
                  Close
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmittingMaterial}
                  onClick={() => void saveModalMaterial(false)}
                  className="h-8 px-3 text-xs border-[#194611] text-[#194611] hover:bg-emerald-50 font-semibold cursor-pointer"
                >
                  Save & Add Another
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmittingMaterial}
                  className="bg-[#194611] hover:bg-[#13360d] text-white h-8 px-4 text-xs cursor-pointer shadow-2xs font-semibold"
                >
                  {isSubmittingMaterial ? (
                    <>
                      <Loader2 className="w-3 h-3 mr-1.5 animate-spin" />
                      Saving...
                    </>
                  ) : newMaterialCategory === "PRACTICAL_ASSESSMENT" ? (
                    "Save Checklist & Finish"
                  ) : (
                    "Save Material & Finish"
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal 4: Edit Resource */}
      {isSuperAdmin && editingContent && (
        <Dialog open={Boolean(editingContent)} onOpenChange={() => setEditingContent(null)}>
          <DialogContent className="max-w-lg bg-white p-6 rounded-2xl shadow-xl">
            <DialogHeader className="pb-3 border-b border-gray-100">
              <DialogTitle className="text-base font-bold text-[#194611]">
                Edit Learning Resource
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-500 mt-1">
                Modify title, description, or link for this resource.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleSaveEditContent} className="space-y-4 pt-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-800">Resource Title *</label>
                <Input
                  value={editContentTitle}
                  onChange={(e) => setEditContentTitle(e.target.value)}
                  className="h-9 text-xs bg-white"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-800">Description</label>
                <Textarea
                  rows={2}
                  value={editContentDesc}
                  onChange={(e) => setEditContentDesc(e.target.value)}
                  className="text-xs bg-white"
                />
              </div>

              {editContentType === "link" ? (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-800">Resource URL</label>
                  <Input
                    type="url"
                    value={editContentUrl}
                    onChange={(e) => setEditContentUrl(e.target.value)}
                    className="h-9 text-xs bg-white"
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-800">
                    Replace Uploaded File (Optional)
                  </label>
                  <Input
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.mp4,.webm,.mov,.mp3,.wav,.m4a"
                    onChange={(e) => setEditContentFile(e.target.files?.[0] || null)}
                    className="h-9 text-xs bg-white cursor-pointer file:mr-3 file:text-xs file:font-semibold file:text-[#194611]"
                  />
                  {editContentFile && (
                    <p className="text-[11px] font-medium text-emerald-700">
                      Ready to upload: {editContentFile.name}
                    </p>
                  )}
                </div>
              )}

              {/* Super Admin Edit Resource Publication & Authorization */}
              <div className="pt-2 border-t border-gray-100 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="editContentIsPublished"
                    checked={editContentIsPublished}
                    onChange={(e) => setEditContentIsPublished(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-[#194611] focus:ring-[#194611] cursor-pointer"
                  />
                  <label htmlFor="editContentIsPublished" className="text-xs font-semibold text-gray-800 cursor-pointer">
                    Published (Visible to facility preceptors and mentees)
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="editContentIsAuthorized"
                    checked={editContentIsAuthorized}
                    onChange={(e) => setEditContentIsAuthorized(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-[#194611] focus:ring-[#194611] cursor-pointer"
                  />
                  <label htmlFor="editContentIsAuthorized" className="text-xs font-semibold text-gray-800 cursor-pointer">
                    Authorized (Clinical QA Protocol Approved)
                  </label>
                </div>
              </div>

              <DialogFooter className="pt-3 border-t border-gray-100 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingContent(null)}
                  className="h-8 text-xs border-gray-200"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSavingContent}
                  className="bg-[#194611] hover:bg-[#13360d] text-white h-8 px-4 text-xs font-semibold shadow-2xs"
                >
                  {isSavingContent ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal 5: Delete Resource Confirmation */}
      {isSuperAdmin && deletingContent && (
        <Dialog open={Boolean(deletingContent)} onOpenChange={() => setDeletingContent(null)}>
          <DialogContent className="max-w-md bg-white p-6 rounded-2xl shadow-xl">
            <DialogHeader className="pb-3 border-b border-gray-100">
              <DialogTitle className="text-base font-bold text-red-600 flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-red-600" />
                Remove Resource?
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-600 mt-2 leading-relaxed">
                Are you sure you want to remove <strong>&quot;{deletingContent.title}&quot;</strong> from this learning module?
              </DialogDescription>
            </DialogHeader>

            <DialogFooter className="pt-4 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isDeletingContent}
                onClick={() => setDeletingContent(null)}
                className="h-8 text-xs border-gray-200"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={isDeletingContent}
                onClick={handleConfirmDeleteContent}
                className="bg-red-600 hover:bg-red-700 text-white h-8 px-4 text-xs font-semibold shadow-2xs"
              >
                {isDeletingContent ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                Yes, Remove
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal 6: Live Backend Clinical Examination Modal (PRETEST / POST_TEST) */}
      {isMentee && (
        <Dialog open={isExamModalOpen} onOpenChange={setIsExamModalOpen}>
          <DialogContent className="max-w-2xl bg-white p-6 rounded-2xl shadow-xl">
            <DialogHeader className="pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-[#194611] flex items-center justify-center shrink-0">
                  <ClipboardCheck className="w-4 h-4" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-gray-900">
                    {activeExamBank?.title ||
                      (activeExamType === "PRETEST"
                        ? "Theoretical Pre-Exam (Baseline Assessment)"
                        : "Comprehensive Theoretical Post-Exam")}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-500 mt-0.5">
                    {activeExamType === "PRETEST"
                      ? "Baseline Pre-Examination loaded from /api/v1/exams/questions. Correct answers are never returned."
                      : "Post-Examination loaded from /api/v1/exams/questions. Correct answers remain hidden until completion."}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="py-4 space-y-4 max-h-[60vh] overflow-y-auto pr-1 text-xs">
              {examError && (
                <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{examError}</span>
                </div>
              )}

              {!activeExamBank || activeExamBank.questions.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-gray-200 bg-gray-50 text-center space-y-2">
                  <AlertCircle className="w-6 h-6 text-amber-600 mx-auto" />
                  <p className="font-bold text-gray-900">
                    No published {activeExamType === "PRETEST" ? "PRE_TEST" : "POST_TEST"} examination available
                  </p>
                  <p className="text-gray-500 max-w-md mx-auto">
                    {flowContext?.examsNotice ||
                      "No published and authorized examination exists yet for your active cycle and thematic area."}
                  </p>
                </div>
              ) : (
                <>
                  {examSubmitResult ? (
                    <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-950 space-y-1">
                      <p className="font-bold text-sm flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-[#194611]" />
                        Examination Submitted ({examSubmitResult.stage})
                      </p>
                      <p className="text-xs">
                        Score: <strong>{Math.round(examSubmitResult.percentage)}%</strong> ({examSubmitResult.earnedMarks} / {examSubmitResult.totalMarks} marks)
                      </p>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 text-emerald-950 flex items-start gap-2">
                      <Info className="w-4 h-4 text-[#194611] shrink-0 mt-0.5" />
                      <span>
                        Loaded v{activeExamBank.version} ({activeExamBank.totalQuestions} questions · {activeExamBank.totalMarks} marks). Select one answer per question and submit.
                      </span>
                    </div>
                  )}
                  {activeExamBank.questions.map((question, qIndex) => {
                    const selectedId = selectedExamAnswers[question.id];
                    return (
                      <div
                        key={question.id}
                        className="p-4 rounded-xl border border-gray-200 bg-gray-50/50 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-gray-900">
                            {qIndex + 1}. {question.prompt}
                          </p>
                          <Badge variant="outline" className="text-[10px] shrink-0 text-gray-600 bg-white">
                            {question.marks} {question.marks === 1 ? "mark" : "marks"}
                          </Badge>
                        </div>
                        <div className="space-y-2">
                          {question.options.map((option) => {
                            const isChecked = selectedId === option.id;
                            return (
                              <label
                                key={option.id}
                                className={cn(
                                  "flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer transition",
                                  isChecked
                                    ? "border-emerald-300 bg-emerald-50/60"
                                    : "border-gray-200 bg-white hover:bg-gray-50"
                                )}
                              >
                                <input
                                  type="radio"
                                  name={`exam_q_${question.id}`}
                                  checked={isChecked}
                                  onChange={() => {
                                    setExamError(null);
                                    setSelectedExamAnswers((prev) => ({
                                      ...prev,
                                      [question.id]: option.id,
                                    }));
                                  }}
                                  className="accent-[#194611]"
                                />
                                <span
                                  className={cn(
                                    isChecked ? "font-semibold text-emerald-950" : "text-gray-700"
                                  )}
                                >
                                  {option.label}) {option.text}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            <DialogFooter className="pt-3 border-t border-gray-100 flex items-center justify-between">
              <span className="text-[11px] text-gray-500 font-medium">
                {activeExamBank && activeExamBank.questions.length > 0
                  ? `${Object.keys(selectedExamAnswers).length} of ${activeExamBank.questions.length} selected`
                  : "Awaiting published & authorized exam"}
              </span>
              <div className="flex items-center gap-2">
                {activeExamBank && activeExamBank.questions.length > 0 && !examSubmitResult && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSubmittingExam}
                    onClick={handleSubmitExam}
                    className="h-8 text-xs bg-[#194611] hover:bg-[#13360d] text-white cursor-pointer"
                  >
                    {isSubmittingExam ? "Submitting..." : "Submit Examination"}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsExamModalOpen(false)}
                  className="h-8 text-xs border-gray-200 cursor-pointer"
                >
                  Close
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal 7: Official Answer Key & Stage 4 Summary Modal */}
      {isMentee && menteeStage === 4 && (
        <Dialog open={isAnswerKeyModalOpen} onOpenChange={setIsAnswerKeyModalOpen}>
          <DialogContent className="max-w-2xl bg-white p-6 rounded-2xl shadow-xl">
            <DialogHeader className="pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-[#194611] flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-[#194611]">
                    Official Theoretical Answer Key
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-500 mt-0.5">
                    Post-Exam completed{postTestScore !== null ? ` (Score: ${postTestScore}%)` : ""}. Course theory is locked (is_locked: true) and you are marked Ready for Practical Assessment.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="py-4 space-y-3 max-h-[60vh] overflow-y-auto pr-1 text-xs">
              {visibleContents.filter((c) => getItemStageType(c) === "ANSWER_KEY").length > 0 ? (
                visibleContents
                  .filter((c) => getItemStageType(c) === "ANSWER_KEY")
                  .map((akItem) => (
                    <div
                      key={akItem.id}
                      className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-gray-900">{akItem.title}</p>
                        {akItem.description && (
                          <p className="text-[11px] text-gray-600 mt-0.5">{akItem.description}</p>
                        )}
                      </div>
                      <Button
                        size="sm"
                        onClick={() => openMaterial(akItem, akItem.type === "link")}
                        className="bg-[#194611] hover:bg-[#13360d] text-white text-xs cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 mr-1" /> Open Answer Key
                      </Button>
                    </div>
                  ))
              ) : (
                <div className="p-5 rounded-xl border border-dashed border-emerald-200 bg-emerald-50/30 text-center text-gray-600">
                  No Answer Key resource is attached to this module yet. Check back once your facilitator uploads an Answer Key file.
                </div>
              )}
            </div>

            <DialogFooter className="pt-3 border-t border-gray-100">
              <Button
                type="button"
                size="sm"
                onClick={() => setIsAnswerKeyModalOpen(false)}
                className="bg-[#194611] hover:bg-[#13360d] text-white h-8 px-4 text-xs font-semibold cursor-pointer"
              >
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
