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
  archivePracticalChecklist,
  createPracticalChecklist,
  deletePracticalChecklist,
  getPracticalChecklistById,
  getPracticalChecklists,
  publishPracticalChecklist,
  uploadChecklistReferenceFile,
  type PracticalChecklist,
} from "@/services/practical-checklists.service";
import {
  getAssessmentById,
  getAssessments,
  parseAssessmentSummary,
} from "@/services/mentor-assessments.service";
import { getSessions } from "@/services/sessions.service";
import { getAssignedMentors } from "@/services/mentee.service";
import type { ClinicalSession } from "@/types/clinical-session";
import type { AssignedMentor } from "@/types/mentee-dashboard";
import type { MentorAssessment } from "@/types/mentor-assessment";
import { getMyMentees } from "@/services/my-mentees.service";
import type { MyMentee } from "@/types/my-mentee";
import {
  completeAssignedResource,
  downloadAssignedResource,
  openResourceInNewTab,
  detectBackendResourceType,
  createDocumentPdfFile,
  isAllowedResourceFile,
  isPracticalAssessmentResource,
  RESOURCE_ALLOWED_ERROR_MESSAGE,
  RESOURCE_FILE_ACCEPT_ALL,
  RESOURCE_FILE_ACCEPT_STANDARD,
  RESOURCE_FILE_ACCEPT_TRAINING,
} from "@/services/resources.service";
import {
  getMenteeModuleFlowContext,
  markModuleMaterialComplete,
  confirmModuleTrainingCompletion,
  type MenteeModuleFlowContext,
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
  Calendar,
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
  MapPin,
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
  initialGrantAccessMenteeId?: string;
}

export function ModuleDetailClient({
  module: initialModule,
  initialContents,
  userRole: propUserRole = "mentor",
  initialGrantAccessMenteeId,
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

  const isFacilityAdmin =
    rawRole.includes("facilityadmin") || rawRole === "facility";
  const isMentor = rawRole === "mentor";
  const isMentee =
    rawRole === "mentee" || (!isSuperAdmin && !isMentor && !isFacilityAdmin);

  useEffect(() => {
    if (isFacilityAdmin) {
      router.replace("/dashboard");
    }
  }, [isFacilityAdmin, router]);

  // Module & Contents State
  const [currentModule, setCurrentModule] = useState<LearningModule>(initialModule);

  const [moduleChecklists, setModuleChecklists] = useState<PracticalChecklist[]>([]);
  const [publishingChecklistId, setPublishingChecklistId] = useState<number | null>(null);

  const refreshModuleChecklists = () => {
    if (!isSuperAdmin || !currentModule?.id) return;
    getPracticalChecklists({
      module_id: Number(currentModule.id),
      thematic_area_id: currentModule.thematicAreaId
        ? Number(currentModule.thematicAreaId)
        : undefined,
    })
      .then((list) =>
        setModuleChecklists(
          list.filter(
            (c) =>
              !c.module_id ||
              Number(c.module_id) === Number(currentModule.id)
          )
        )
      )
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
        await markModuleMaterialComplete(currentModule.id, contentId, flowContext?.cycleId);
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
          await completeAssignedResource(contentId, flowContext?.cycleId);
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
        } catch (fallbackErr: unknown) {
          setFeedbackMessage({
            type: "error",
            text:
              fallbackErr instanceof Error
                ? fallbackErr.message
                : err instanceof Error
                  ? err.message
                  : "Unable to mark material complete on server.",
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
  const [activeMainTab, setActiveMainTab] = useState<string>("resources");
  const [isLoadingFlow, setIsLoadingFlow] = useState(false);
  const [isConfirmingCompletion, setIsConfirmingCompletion] = useState(false);
  const [menteeStage, setMenteeStage] = useState<MenteeProgressStage>(1);
  const [pretestScore, setPretestScore] = useState<number | null>(null);
  const [postTestScore, setPostTestScore] = useState<number | null>(null);
  const [trainingConfirmed, setTrainingConfirmed] = useState(false);
  const [isTheoryLocked, setIsTheoryLocked] = useState(false);
  const [readyForPractical, setReadyForPractical] = useState(false);
  const [menteeAssessments, setMenteeAssessments] = useState<MentorAssessment[]>([]);
  const [menteeSessions, setMenteeSessions] = useState<ClinicalSession[]>([]);
  const [menteeAreaChecklists, setMenteeAreaChecklists] = useState<PracticalChecklist[]>([]);
  const [menteeMentors, setMenteeMentors] = useState<AssignedMentor[]>([]);
  const [menteeDetailEntry, setMenteeDetailEntry] = useState<{
    assessment: MentorAssessment;
    summary: {
      title: string;
      courseName: string;
      topic?: string | null;
      deliveryMode?: string | null;
      notes?: string | null;
    };
    linkedSession: ClinicalSession | null;
  } | null>(null);
  const [menteeDetailChecklist, setMenteeDetailChecklist] = useState<PracticalChecklist | null>(null);
  const [isLoadingMenteeDetail, setIsLoadingMenteeDetail] = useState(false);
  const submittedPretestRef = useRef<{ examId: number; score: number } | null>(null);
  const submittedPostTestRef = useRef<{ examId: number; score: number } | null>(null);

  const refreshMenteeFlow = async (knownExamIds: number[] = []) => {
    if (!isMentee || !currentModule?.id) return;
    setIsLoadingFlow(true);
    try {
      const mergedKnownIds = Array.from(
        new Set(
          [
            ...knownExamIds,
            submittedPretestRef.current?.examId,
            submittedPostTestRef.current?.examId,
          ].filter((id): id is number => typeof id === "number" && id > 0)
        )
      );
      const [ctx, assessmentsList, sessionsList, checklistsList, mentorsList] = await Promise.all([
        getMenteeModuleFlowContext(currentModule.id, {
          thematicAreaId: currentModule.thematicAreaId,
          contentItems: contents,
          knownExamIds: mergedKnownIds,
        }),
        getAssessments().catch(() => [] as MentorAssessment[]),
        getSessions(undefined, 100).catch(() => [] as ClinicalSession[]),
        currentModule.thematicAreaId
          ? getPracticalChecklists({
              thematic_area_id: Number(currentModule.thematicAreaId),
              status: "published",
              limit: 100,
            }).catch(() => [] as PracticalChecklist[])
          : Promise.resolve([] as PracticalChecklist[]),
        getAssignedMentors().catch(() => [] as AssignedMentor[]),
      ]);
      setMenteeAssessments(assessmentsList);
      setMenteeSessions(sessionsList);
      setMenteeAreaChecklists(checklistsList);
      setMenteeMentors(mentorsList);

      const resolvedPretestScore =
        ctx.pretestScore ?? submittedPretestRef.current?.score ?? null;
      const resolvedPostTestScore =
        ctx.postTestScore ?? submittedPostTestRef.current?.score ?? null;
      const resolvedStage: MenteeProgressStage =
        resolvedPostTestScore !== null
          ? 4
          : ctx.stage === 1 && resolvedPretestScore !== null
            ? 2
            : ctx.stage;

      setFlowContext({
        ...ctx,
        stage: resolvedStage,
        pretestScore: resolvedPretestScore,
        postTestScore: resolvedPostTestScore,
      });
      setMenteeStage(resolvedStage);
      setPretestScore(resolvedPretestScore);
      setPostTestScore(resolvedPostTestScore);
      setTrainingConfirmed(ctx.trainingConfirmed);
      setIsTheoryLocked(ctx.isTheoryLocked || resolvedPostTestScore !== null);
      setReadyForPractical(ctx.readyForPractical || resolvedPostTestScore !== null);

      if (ctx.assignedResourceIds.length > 0) {
        setAssignedResourceIds(new Set(ctx.assignedResourceIds));
      }
      if (ctx.progressResources && ctx.progressResources.length > 0) {
        setContents((prev) => {
          const existingIds = new Set(prev.map((item) => String(item.id)));
          const additions = ctx.progressResources.filter(
            (item) => !existingIds.has(String(item.id))
          );
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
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
        text:
          res.message ||
          "Module training completion confirmed. Your mentor has been notified to grant access to your next module or Post-Exam.",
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

  // 1. Facilitator Guide Guard: strictly hide from mentees (never treat Practical Assessments as Facilitator Guides)
  const isFacilitatorGuide = (item: ModuleContent) => {
    if (isPracticalAssessmentResource(item)) return false;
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

  const resourceOnlyContents = useMemo<ModuleContent[]>(
    () =>
      displayedContents.filter(
        (item: ModuleContent) =>
          !isFacilitatorGuide(item) && getItemStageType(item) === "TRAINING"
      ),
    [displayedContents]
  );

  const practicalAssessmentContents = useMemo<ModuleContent[]>(() => {
    const source = isMentee ? visibleContents : contents;
    return source.filter(
      (item: ModuleContent) => getItemStageType(item) === "PRACTICAL_ASSESSMENT"
    );
  }, [contents, visibleContents, isMentee]);

  const assignedPracticalAssessments = useMemo(() => {
    if (!isMentee) return [];
    const currentModIdStr = String(currentModule.id);
    const areaIdNum = Number(currentModule.thematicAreaId);
    const normalizeTitle = (val?: string | null) =>
      String(val ?? "")
        .replace(/^\s*\[osce\]\s*/i, "")
        .trim()
        .toLowerCase();

    const activeSessions = menteeSessions.filter(
      (s) => s.status !== "cancelled" && s.status !== "no_show"
    );

    return menteeAssessments
      .filter((a) => {
        if (areaIdNum > 0 && a.thematicAreaId && Number(a.thematicAreaId) !== areaIdNum) {
          return false;
        }
        const rawText = `${a.feedback ?? ""} ${a.instructions ?? ""}`;
        const rawLower = rawText.toLowerCase();
        const isPractical =
          a.practicalScore !== null ||
          rawLower.includes("[checklist #") ||
          rawLower.includes("practical assessment");
        if (!isPractical) return false;

        const modMatch = rawText.match(/\[Module #(\d+)\]/i);
        if (modMatch) {
          return modMatch[1] === currentModIdStr;
        }

        const chkMatch = rawText.match(/\[Checklist #(\d+)\]/i);
        if (chkMatch) {
          const chkId = Number(chkMatch[1]);
          const matchedChk = menteeAreaChecklists.find((c) => Number(c.id) === chkId);
          if (matchedChk?.module_id && Number(matchedChk.module_id) > 0) {
            return String(matchedChk.module_id) === currentModIdStr;
          }
          if (matchedChk && practicalAssessmentContents.length > 0) {
            const chkTitle = normalizeTitle(matchedChk.title);
            return practicalAssessmentContents.some((item) => {
              const itemTitle = normalizeTitle(item.title);
              return (
                itemTitle === chkTitle ||
                (chkTitle.length >= 5 &&
                  (itemTitle.includes(chkTitle) || chkTitle.includes(itemTitle)))
              );
            });
          }
        }

        if (practicalAssessmentContents.length > 0) {
          const summary = parseAssessmentSummary(a);
          const sTitle = normalizeTitle(summary.title);
          return practicalAssessmentContents.some((item) => {
            const itemTitle = normalizeTitle(item.title);
            const itemDesc = String(item.description ?? "").toLowerCase();
            return (
              (sTitle && itemTitle === sTitle) ||
              (sTitle.length >= 5 &&
                (itemTitle.includes(sTitle) || sTitle.includes(itemTitle) || itemDesc.includes(sTitle)))
            );
          });
        }

        return true;
      })
      .map((assessment) => {
        const summary = parseAssessmentSummary(assessment);
        const cleanedNotes = summary.notes
          ? summary.notes
              .replace(/\[Checklist #\d+\]/gi, "")
              .replace(/\[Module #\d+\]/gi, "")
              .replace(/^\s*\|\s*|\s*\|\s*$/g, "")
              .trim()
          : "";
        const idTag = `[assessment #${String(assessment.id).toLowerCase()}]`;
        const linkedSession =
          activeSessions.find(
            (s) =>
              String(s.preparationNotes ?? "").toLowerCase().includes(idTag) ||
              String(s.sessionGoals ?? "").toLowerCase().includes(idTag)
          ) ?? null;
        return {
          assessment,
          summary: {
            ...summary,
            notes: cleanedNotes || undefined,
          },
          linkedSession,
        };
      });
  }, [
    isMentee,
    menteeAssessments,
    menteeSessions,
    menteeAreaChecklists,
    practicalAssessmentContents,
    currentModule.id,
    currentModule.thematicAreaId,
  ]);

  const handleOpenMenteeAssessmentDetail = async (entry: {
    assessment: MentorAssessment;
    summary: {
      title: string;
      courseName: string;
      topic?: string | null;
      deliveryMode?: string | null;
      notes?: string | null;
    };
    linkedSession: ClinicalSession | null;
  }) => {
    setMenteeDetailEntry(entry);
    setMenteeDetailChecklist(null);
    setIsLoadingMenteeDetail(true);

    const rawText = `${entry.assessment.feedback ?? ""} ${entry.assessment.instructions ?? ""}`;
    const chkMatch = rawText.match(/\[Checklist #(\d+)\]/i);
    const checklistId = chkMatch ? Number(chkMatch[1]) : null;
    const localMatchedChecklist =
      (checklistId
        ? menteeAreaChecklists.find((c) => Number(c.id) === checklistId)
        : null) ??
      menteeAreaChecklists.find(
        (c) =>
          c.title.trim().toLowerCase() === entry.summary.title.trim().toLowerCase()
      ) ??
      null;

    if (localMatchedChecklist) {
      setMenteeDetailChecklist(localMatchedChecklist);
    }

    try {
      const [freshAssessment, detailedChecklist] = await Promise.all([
        getAssessmentById(entry.assessment.id).catch(() => null),
        checklistId
          ? getPracticalChecklistById(checklistId).catch(() => null)
          : localMatchedChecklist?.id
            ? getPracticalChecklistById(localMatchedChecklist.id).catch(() => null)
            : Promise.resolve(null),
      ]);
      if (freshAssessment) {
        const freshSummary = parseAssessmentSummary(freshAssessment);
        const cleanedNotes = freshSummary.notes
          ? freshSummary.notes
              .replace(/\[Checklist #\d+\]/gi, "")
              .replace(/\[Module #\d+\]/gi, "")
              .replace(/^\s*\|\s*|\s*\|\s*$/g, "")
              .trim()
          : "";
        setMenteeDetailEntry({
          assessment: freshAssessment,
          summary: {
            ...freshSummary,
            notes: cleanedNotes || entry.summary.notes,
          },
          linkedSession: entry.linkedSession,
        });
      }
      if (detailedChecklist) {
        setMenteeDetailChecklist(detailedChecklist);
      }
    } finally {
      setIsLoadingMenteeDetail(false);
    }
  };

  const practicalTabBadgeCount = isMentee
    ? assignedPracticalAssessments.length
    : isSuperAdmin
      ? Math.max(moduleChecklists.length, practicalAssessmentContents.length)
      : practicalAssessmentContents.length;

  // 4. Sequential Gating Logic per item (Participant Manual stays unlocked throughout the course)
  const isItemGated = (item: ModuleContent) => {
    if (!isMentee) return { isLocked: false, badgeText: null, reason: null };
    const stageType = getItemStageType(item);

    if (stageType === "PARTICIPANT_MANUAL") {
      return {
        isLocked: false,
        badgeText: "Available Throughout Course",
        reason: "Participant Manual stays unlocked before and after the Pre-Exam.",
      };
    }

    // Stage 1: Course Pre-Exam required first
    if (menteeStage === 1) {
      return {
        isLocked: true,
        badgeText: "Complete Course Pre-Exam First",
        reason: "Locked until the Thematic Area baseline Pre-Exam is submitted.",
      };
    }

    // Stage 2: Pre-Exam Done. Training materials unlocked.
    if (menteeStage === 2) {
      if (stageType === "TRAINING") {
        return { isLocked: false, badgeText: "Unlocked", reason: "Unlocked after Pre-Exam submission" };
      }
      if (stageType === "PRACTICAL_ASSESSMENT") {
        return {
          isLocked: true,
          badgeText: "Locked until Theory Complete",
          reason: "Practical OSCE readiness unlocks after Post-Exam completion.",
        };
      }
      return { isLocked: true, badgeText: "Managed on Course Page", reason: "Available on Thematic Area page" };
    }

    // Stage 3: All modules complete & Post-Exam unlocked on Course page
    if (menteeStage === 3) {
      if (stageType === "TRAINING") {
        return { isLocked: false, badgeText: "Unlocked", reason: "Unlocked for review" };
      }
      if (stageType === "PRACTICAL_ASSESSMENT") {
        return {
          isLocked: true,
          badgeText: "Locked until Theory Complete",
          reason: "Submit Course Post-Exam to become ready for Practical OSCE.",
        };
      }
      return { isLocked: true, badgeText: "Managed on Course Page", reason: "Available on Thematic Area page" };
    }

    // Stage 4: Post-Exam submitted! Course Theory Locked; Practical OSCE Ready.
    if (menteeStage === 4) {
      if (stageType === "TRAINING") {
        return {
          isLocked: true,
          badgeText: "Course Theory Locked",
          reason: "Course theory is locked after Post-Exam completion.",
        };
      }
      if (stageType === "PRACTICAL_ASSESSMENT") {
        return {
          isLocked: false,
          badgeText: "Ready for Mentor Observation",
          reason: "Course theory passed/completed. Ready for mentor practical observation.",
        };
      }
    }

    return { isLocked: false, badgeText: null, reason: null };
  };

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
  const [hasLoadedMentorAccessData, setHasLoadedMentorAccessData] = useState(false);
  const hasAutoOpenedGrantModal = useRef(false);

  useEffect(() => {
    if (!isMentor) return;
    let isActive = true;
    setHasLoadedMentorAccessData(false);
    setIsLoadingMentees(true);
    Promise.all([
      getMyMentees()
        .then((data) => {
          if (isActive) setMyMentees(data || []);
        })
        .catch(() => {
          if (isActive) setMyMentees([]);
        })
        .finally(() => {
          if (isActive) setIsLoadingMentees(false);
        }),
      loadModuleGrantedMentees(),
    ]).finally(() => {
      if (isActive) setHasLoadedMentorAccessData(true);
    });
    return () => {
      isActive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMentor, currentModule.id]);

  useEffect(() => {
    if (
      !isMentor ||
      !initialGrantAccessMenteeId ||
      !hasLoadedMentorAccessData ||
      hasAutoOpenedGrantModal.current
    ) {
      return;
    }
    hasAutoOpenedGrantModal.current = true;
    setIsModuleAccessModalOpen(true);
    const matchingMentee = myMentees.find(
      (m) => String(m.id) === String(initialGrantAccessMenteeId)
    );
    if (
      matchingMentee &&
      !moduleGrantedMenteeIds.has(String(matchingMentee.id))
    ) {
      setSelectedAccessMenteeIds([matchingMentee.id]);
    }
  }, [
    isMentor,
    initialGrantAccessMenteeId,
    hasLoadedMentorAccessData,
    myMentees,
    moduleGrantedMenteeIds,
  ]);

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
  const [newMaterialType, setNewMaterialType] = useState<"pdf" | "video" | "audio" | "presentation" | "link">("presentation");
  const [newMaterialCategory, setNewMaterialCategory] = useState<
    "PARTICIPANT_MANUAL" | "POWERPOINT_PRESENTATION" | "FACILITATOR_GUIDE" | "ANSWER_KEY" | "PRACTICAL_ASSESSMENT"
  >("POWERPOINT_PRESENTATION");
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
        return `${base} - Training Material`;
      case "FACILITATOR_GUIDE":
        return `${base} - Facilitator Guide (Mentor Only)`;
      case "ANSWER_KEY":
        return `${base} - Official Answer Key`;
      case "PRACTICAL_ASSESSMENT":
        return `${base} - Practical Assessment Checklist`;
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
        const referenceFileId = newMaterialFile
          ? await uploadChecklistReferenceFile(newMaterialFile)
          : undefined;

        const createdChecklist = await createPracticalChecklist(
          {
            thematic_area_id: Number(currentModule.thematicAreaId) || 1,
            module_id: Number(currentModule.id),
            procedure: effectiveProcedure,
            title: newMaterialTitle.trim(),
            description: newMaterialDesc.trim() || undefined,
            reference_file_id: referenceFileId,
            items: validItems.map((item) => ({
              item_text: item.item_text.trim(),
              is_required: true,
              is_critical: item.is_critical,
            })),
          },
          { autoPublish: newMaterialIsPublished }
        );
        refreshModuleChecklists();

        if (closeAfterSave) setIsAddMaterialOpen(false);
        resetAddMaterialFields();
        setFeedbackMessage({
          type: "success",
          text: `Practical Assessment "${createdChecklist.title}" created successfully!`,
        });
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
      const deletingIsPractical = getItemStageType(deletingContent) === "PRACTICAL_ASSESSMENT";
      const deletedTitleNormalized = deletingContent.title
        .replace(/^\s*\[osce\]\s*/i, "")
        .trim()
        .toLowerCase();

      const res = await deleteContent(currentModule.id, deletingContent.id);
      if (res.success) {
        if (deletingIsPractical) {
          const matchingChecklists = moduleChecklists.filter(
            (chk) => chk.title.trim().toLowerCase() === deletedTitleNormalized
          );
          await Promise.all(
            matchingChecklists.map((chk) =>
              archivePracticalChecklist(chk.id).catch(() => undefined)
            )
          );
          refreshModuleChecklists();
        }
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

  const renderContentItemRow = (item: ModuleContent, index: number) => {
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
        id={`resource-${item.id}`}
        className={cn(
          "scroll-mt-24 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3 rounded-xl transition",
          gating.isLocked
            ? "bg-gray-50/70 border border-dashed border-gray-200/80 opacity-70"
            : "hover:bg-gray-50/60"
        )}
      >
        <div className="flex items-start gap-3.5 min-w-0">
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

              {isMentee && gating.isLocked && (
                <Badge
                  variant="outline"
                  className="text-[10px] font-bold px-1.5 py-0 rounded flex items-center gap-1 text-amber-800 bg-amber-50 border-amber-200"
                >
                  <Lock className="w-2.5 h-2.5" />
                  {gating.badgeText || "Locked"}
                </Badge>
              )}

              {isSuperAdmin && (item.isPublished === false || item.isAuthorized === false) && (
                <div className="flex items-center gap-1.5">
                  {item.isPublished === false && (
                    <Badge
                      variant="outline"
                      className="text-[9px] uppercase px-1.5 py-0 rounded font-semibold bg-gray-100 text-gray-600 border-gray-200"
                    >
                      Draft
                    </Badge>
                  )}
                  {item.isAuthorized === false && (
                    <Badge
                      variant="outline"
                      className="text-[9px] uppercase px-1.5 py-0 rounded font-semibold bg-amber-50 text-amber-800 border-amber-200"
                    >
                      Pending QA
                    </Badge>
                  )}
                </div>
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
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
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

          {isMentee && gating.isLocked ? (
            <span
              title={gating.reason || "Locked"}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Locked</span>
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
  };

  if (isFacilityAdmin) {
    return null;
  }

  const courseBackHref = currentModule.thematicAreaId
    ? `/learning/modules?areaId=${currentModule.thematicAreaId}`
    : "/learning/modules";

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-16">
      {/* Top Back Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={courseBackHref}
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "h-8 px-3 text-xs font-medium text-gray-700 border-gray-200 hover:text-[#194611] hover:border-[#194611]/40 cursor-pointer"
          )}
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
          Back to Course ({currentModule.thematicAreaName || "Learning Materials"})
        </Link>

        <Badge
          variant="outline"
          className="text-[11px] font-semibold bg-purple-50 text-purple-800 border-purple-200"
        >
          Module-Specific Scope · Training &amp; Practical Assessment
        </Badge>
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

            {isMentor && (
              <>
                {currentModule.thematicAreaId && (
                  <Link
                    href={`/my-assessments?tab=practical&thematicAreaId=${currentModule.thematicAreaId}&moduleId=${currentModule.id}`}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "border-rose-200 text-rose-800 hover:bg-rose-50 font-semibold h-9 px-3.5 text-xs cursor-pointer"
                    )}
                  >
                    <Stethoscope className="w-4 h-4 mr-1.5" />
                    Evaluate Practical Assessment
                  </Link>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={handleOpenModuleAccessModal}
                  className="bg-[#194611] hover:bg-[#13360d] text-white shadow-2xs font-semibold h-9 px-3.5 text-xs cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 mr-1.5" />
                  Assign to Mentee
                  {moduleGrantedMenteeIds.size > 0 ? ` (${moduleGrantedMenteeIds.size})` : ""}
                </Button>
              </>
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

      {/* Mentee Gate: Course-Wide Pre-Exam Lives on Thematic Area Page */}
      {isMentee && menteeStage === 1 ? (
        <div className="space-y-6">
          {isLoadingFlow && !flowContext ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-[#194611] mx-auto" />
              <p className="text-sm font-semibold text-gray-800">
                Checking course Pre-Exam status...
              </p>
              <p className="text-xs text-gray-500">
                Verifying your Thematic Area progression and unlocked modules.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-amber-200 p-8 shadow-xs text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-900 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h2 className="text-lg font-bold text-gray-900">
                  Complete the Course Pre-Exam First
                </h2>
                <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
                  The Baseline Pre-Exam and Participant Manual belong to{" "}
                  <strong>{currentModule.thematicAreaName || "this Thematic Area"}</strong>. Submit the Pre-Exam on the course page to unlock this module&apos;s training materials.
                </p>
              </div>
              <div className="pt-2">
                <Link
                  href={courseBackHref}
                  className={cn(
                    buttonVariants(),
                    "bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-9 px-5 cursor-pointer"
                  )}
                >
                  <ClipboardCheck className="w-4 h-4 mr-1.5" />
                  Go to Course Pre-Exam &amp; Participant Manual
                </Link>
              </div>
            </div>
          )}
        </div>
      ) : (
      /* Main Workspace: Resources First + Overview Sidebar */
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 min-w-0">
          <Tabs value={activeMainTab} onValueChange={setActiveMainTab} className="space-y-5">
            <TabsList className="bg-gray-100/90 p-1 rounded-xl border border-gray-200 h-11">
              <TabsTrigger value="resources" className="gap-2 px-5 text-xs font-semibold cursor-pointer">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Resources</span>
                <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-gray-200 text-gray-800">
                  {resourceOnlyContents.length}
                </span>
              </TabsTrigger>

              {!isMentor && (
                <TabsTrigger value="practical-assessments" className="gap-2 px-5 text-xs font-semibold cursor-pointer">
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>Practical Assessment</span>
                  <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-rose-100 text-rose-800 font-semibold">
                    {practicalTabBadgeCount}
                  </span>
                </TabsTrigger>
              )}
            </TabsList>

            {/* 1. RESOURCES TAB (SHOWN FIRST — MODULE TRAINING MATERIALS ONLY) */}
        <TabsContent value="resources" className="space-y-6">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#194611]" />
                  Module Training Materials
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Downloadable clinical protocols, slides, instructional videos, podcasts, and links for this specific module.
                </p>
              </div>

              {/* Conditionally Render "+ Add Learning Material" ONLY for Super Admins */}
              {isSuperAdmin && (
                <Button
                  onClick={() => {
                    handleModalCategoryChange("POWERPOINT_PRESENTATION");
                    setIsAddMaterialOpen(true);
                  }}
                  className="bg-[#194611] hover:bg-[#13360d] text-white shadow-2xs font-semibold h-8 px-3 text-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Add Training Material
                </Button>
              )}
            </div>

            {isMentor && !isModuleAuthorized ? (
              <div className="text-center py-12 border-2 border-dashed border-amber-200 bg-amber-50/50 rounded-xl space-y-3 p-6">
                <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
                <h4 className="text-sm font-bold text-gray-900">Module Pending Clinical QA Authorization</h4>
                <p className="text-xs text-gray-600 max-w-md mx-auto leading-relaxed">
                  Only resources linked to an authorized learning module are available to mentors. Once this module is authorized by the national quality assurance team, its attached clinical guides, videos, and protocols will be accessible for preceptors to review and assign to junior midwives.
                </p>
              </div>
            ) : resourceOnlyContents.length === 0 ? (
              <div className="text-center py-12 border-2 border-dashed border-gray-200 rounded-xl space-y-3">
                <BookOpen className="w-8 h-8 text-gray-300 mx-auto" />
                <h4 className="text-sm font-semibold text-gray-700">
                  {isMentee ? "No Module Training Materials Yet" : "No Learning Resources Attached"}
                </h4>
                <p className="text-xs text-gray-400 max-w-sm mx-auto">
                  {isMentee
                    ? "Your facilitator has not added training materials to this module yet. Your Course Participant Manual remains available on the Thematic Area course page."
                    : isSuperAdmin
                    ? "Click 'Add Training Material' above to upload slides, videos, audio, or external guides for this module."
                    : "Curriculum materials are currently being prepared by the national clinical team."}
                </p>
                {isSuperAdmin && (
                  <Button
                    onClick={() => {
                      handleModalCategoryChange("POWERPOINT_PRESENTATION");
                      setIsAddMaterialOpen(true);
                    }}
                    variant="outline"
                    size="sm"
                    className="border-[#194611] text-[#194611] hover:bg-emerald-50 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Attach First Training Material
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="divide-y divide-gray-100">
                  {resourceOnlyContents.map((item: ModuleContent, index: number) =>
                    renderContentItemRow(item, index)
                  )}
                </div>

                {isMentee && menteeStage >= 2 && !trainingConfirmed && (
                  <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-gray-600">
                      Finished reviewing this module&apos;s materials? Mark training complete to update your Thematic Area progress.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isConfirmingCompletion}
                      onClick={handleConfirmTrainingComplete}
                      className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-8 px-4 shrink-0 cursor-pointer"
                    >
                      {isConfirmingCompletion ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                      )}
                      Complete Module Training
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </TabsContent>

        {/* 2B. PRACTICAL ASSESSMENTS TAB (Hidden for Mentor — Mentors manage Practical Assessment in Assessments) */}
        {!isMentor && (
          <TabsContent value="practical-assessments" className="space-y-6">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-rose-700" />
                  Topic Practical Assessments &amp; Checklists
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {isSuperAdmin
                    ? "Create, publish, and manage practical assessment checklists attached specifically to topics in this module."
                    : "Bedside or virtual practical clinical competency checklists evaluated by your mentor once course theory is complete."}
                </p>
              </div>

              {isSuperAdmin && (
                <Button
                  type="button"
                  onClick={() => {
                    handleModalCategoryChange("PRACTICAL_ASSESSMENT");
                    setIsAddMaterialOpen(true);
                  }}
                  className="bg-[#194611] hover:bg-[#13360d] text-white shadow-2xs font-semibold h-8 px-3 text-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Add Practical Assessment
                </Button>
              )}
            </div>

            {isMentee && menteeStage < 4 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-amber-800" />
                    Locked until Theory Complete
                  </p>
                  <p className="text-xs text-gray-600">
                    Complete all modules in this Thematic Area and submit the Post-Exam on the course page before practical observation.
                  </p>
                </div>
                <Link
                  href={courseBackHref}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "border-amber-300 text-amber-900 bg-white hover:bg-amber-50 text-xs shrink-0"
                  )}
                >
                  Course Stepper
                </Link>
              </div>
            )}

            {isSuperAdmin && moduleChecklists.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Module Practical Checklists ({moduleChecklists.length})
                </h4>
                <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
                  {moduleChecklists.map((chk) => {
                    const isDraft = String(chk.status).toLowerCase() === "draft";
                    const isArchived = String(chk.status).toLowerCase() === "archived";
                    return (
                      <div
                        key={chk.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-gray-900">{chk.title}</span>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px]",
                                isDraft
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : isArchived
                                    ? "bg-gray-100 text-gray-600 border-gray-200"
                                    : "bg-emerald-50 text-[#194611] border-emerald-200"
                              )}
                            >
                              {isDraft ? "Draft" : isArchived ? "Archived" : "Published"}
                            </Badge>
                            {chk.procedure && (
                              <Badge variant="outline" className="text-[10px] text-gray-600 bg-gray-50">
                                {chk.procedure}
                              </Badge>
                            )}
                          </div>
                          {chk.description && (
                            <p className="text-xs text-gray-600 line-clamp-2">{chk.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {chk.reference_file_id && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                void openResourceInNewTab(chk.id, chk.reference_file_id ?? undefined)
                              }
                              className="h-7 text-[11px] font-semibold cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3 mr-1" />
                              Reference File
                            </Button>
                          )}
                          {isDraft && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={publishingChecklistId === chk.id}
                              onClick={() => handlePublishDraftChecklist(chk.id)}
                              className="h-7 bg-[#194611] hover:bg-[#13360d] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {publishingChecklistId === chk.id ? "Publishing..." : "Publish for Mentors"}
                            </Button>
                          )}
                          {isDraft ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                deletePracticalChecklist(chk.id)
                                  .then(() => {
                                    setFeedbackMessage({
                                      type: "success",
                                      text: `Draft checklist "${chk.title}" deleted.`,
                                    });
                                    refreshModuleChecklists();
                                  })
                                  .catch((err: unknown) => {
                                    setFeedbackMessage({
                                      type: "error",
                                      text:
                                        err instanceof Error
                                          ? err.message
                                          : "Failed to delete draft checklist.",
                                    });
                                  });
                              }}
                              className="h-7 text-[11px] text-red-600 border-red-200 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3 mr-1" />
                              Delete Draft
                            </Button>
                          ) : !isArchived ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                archivePracticalChecklist(chk.id)
                                  .then(() => refreshModuleChecklists())
                                  .catch(() => undefined)
                              }
                              className="h-7 text-[11px] text-red-600 border-red-200 hover:bg-red-50 cursor-pointer"
                            >
                              Archive
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {isMentee && assignedPracticalAssessments.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                    Assigned Assessments ({assignedPracticalAssessments.length})
                  </h4>
                </div>
                <div className="space-y-3">
                  {assignedPracticalAssessments.map(({ assessment, summary, linkedSession }) => {
                    const isEvaluated =
                      Boolean(assessment.hasSubmittedPractical) ||
                      assessment.practicalPercentage !== null ||
                      assessment.practicalScore !== null ||
                      assessment.status === "FINALIZED" ||
                      assessment.status === "REVIEWED" ||
                      assessment.status === "PASS";
                    const mentorDisplayName =
                      assessment.mentorName ||
                      linkedSession?.mentorName ||
                      menteeMentors[0]?.name ||
                      "";
                    const modeLabel =
                      summary.deliveryMode ||
                      (linkedSession?.mode === "virtual" ? "Virtual" : "In-Person");
                    const scheduledDate = linkedSession?.scheduledAt
                      ? new Date(linkedSession.scheduledAt)
                      : null;
                    const formattedSchedule =
                      scheduledDate && !Number.isNaN(scheduledDate.getTime())
                        ? scheduledDate.toLocaleString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })
                        : null;

                    return (
                      <div
                        key={assessment.id}
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          void handleOpenMenteeAssessmentDetail({
                            assessment,
                            summary,
                            linkedSession,
                          })
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            void handleOpenMenteeAssessmentDetail({
                              assessment,
                              summary,
                              linkedSession,
                            });
                          }
                        }}
                        className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 space-y-3 hover:border-[#194611] hover:bg-emerald-50/20 hover:shadow-xs transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#194611]/30"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-gray-900">
                                {summary.title}
                              </span>
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-white text-gray-700 border-gray-200"
                              >
                                {modeLabel}
                              </Badge>
                            </div>
                            {summary.topic && (
                              <p className="text-xs text-gray-600">
                                Topic: <span className="font-medium">{summary.topic}</span>
                              </p>
                            )}
                          </div>

                          <div className="shrink-0">
                            {isEvaluated ? (
                              <Badge className="bg-emerald-100 text-[#194611] border border-emerald-200 text-xs">
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                                Evaluated
                                {assessment.practicalPercentage !== null &&
                                assessment.practicalPercentage !== undefined
                                  ? ` (${Math.round(assessment.practicalPercentage)}%)`
                                  : assessment.practicalScore !== null &&
                                      assessment.practicalScore !== undefined
                                    ? ` (${assessment.practicalScore}/5)`
                                    : ""}
                              </Badge>
                            ) : linkedSession ? (
                              <Badge className="bg-blue-50 text-blue-800 border border-blue-200 text-xs">
                                <Calendar className="w-3.5 h-3.5 mr-1" />
                                Scheduled
                              </Badge>
                            ) : (
                              <Badge className="bg-amber-50 text-amber-800 border border-amber-200 text-xs">
                                {mentorDisplayName ? `Assigned by ${mentorDisplayName}` : "Assigned"}
                              </Badge>
                            )}
                          </div>
                        </div>

                        {linkedSession && (
                          <div className="rounded-lg border border-gray-200 bg-white px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-3 text-gray-700">
                              {formattedSchedule && (
                                <span className="inline-flex items-center gap-1.5 font-medium">
                                  <Calendar className="w-3.5 h-3.5 text-[#194611]" />
                                  {formattedSchedule}
                                </span>
                              )}
                              {linkedSession.clinicalSetting && (
                                <span className="inline-flex items-center gap-1.5 text-gray-600">
                                  <MapPin className="w-3.5 h-3.5 text-gray-400" />
                                  {linkedSession.clinicalSetting}
                                </span>
                              )}
                            </div>
                            <Link
                              href="/mentee/sessions"
                              onClick={(e) => e.stopPropagation()}
                              className="font-semibold text-[#194611] hover:underline shrink-0"
                            >
                              View Session →
                            </Link>
                          </div>
                        )}

                        {summary.notes && (
                          <p className="text-xs text-gray-600 bg-white rounded-lg border border-gray-100 px-3 py-2">
                            {summary.notes}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
                          <span className="text-gray-500">
                            {assessment.date ? `Assigned: ${assessment.date}` : "Clinical Practical Assessment"}
                          </span>
                          <span className="font-semibold text-[#194611]">
                            Assessment Detail →
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!isMentee && practicalAssessmentContents.length > 0 ? (
              <div className="divide-y divide-gray-100">
                {practicalAssessmentContents.map((item: ModuleContent, index: number) =>
                  renderContentItemRow(item, index)
                )}
              </div>
            ) : ((!isMentee &&
                practicalAssessmentContents.length === 0 &&
                (!isSuperAdmin || moduleChecklists.length === 0)) ||
                (isMentee && assignedPracticalAssessments.length === 0)) ? (
              <div className="text-center py-12 border-2 border-dashed border-gray-200 rounded-xl space-y-3">
                <ClipboardCheck className="w-8 h-8 text-rose-300 mx-auto" />
                <h4 className="text-sm font-semibold text-gray-700">
                  No Practical Assessments Attached Yet
                </h4>
                <p className="text-xs text-gray-400 max-w-sm mx-auto">
                  {isSuperAdmin
                    ? "Add a Practical Assessment linked to a topic under this module so mentors can schedule and grade clinical skill observations."
                    : "Your mentor will schedule a bedside Practical Assessment once you complete the module training and Post-Exam."}
                </p>
                {isSuperAdmin && (
                  <Button
                    type="button"
                    onClick={() => {
                      handleModalCategoryChange("PRACTICAL_ASSESSMENT");
                      setIsAddMaterialOpen(true);
                    }}
                    variant="outline"
                    size="sm"
                    className="border-rose-300 text-rose-800 hover:bg-rose-50 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Add First Practical Assessment
                  </Button>
                )}
              </div>
            ) : null}
          </div>
        </TabsContent>
        )}
          </Tabs>
        </div>

        {/* Right Sidebar: Module Overview & Role Guidance */}
        <aside className="lg:col-span-4 space-y-5">
          <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <Info className="w-4 h-4 text-[#194611]" />
                Module Overview
              </h3>
              {isSuperAdmin && (
                <Button
                  onClick={() => setIsEditModuleOpen(true)}
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-gray-500 hover:text-gray-900"
                >
                  <Pencil className="w-3 h-3 mr-1" />
                  Edit
                </Button>
              )}
            </div>

            <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-line">
              {currentModule.description ||
                "This clinical learning module provides evidence-based directives, anatomical guidance, and supervised preceptor rubrics."}
            </p>

            <div className="space-y-2.5 pt-2 border-t border-gray-100 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Module ID</span>
                <span className="font-semibold text-gray-900">#{currentModule.id}</span>
              </div>

              <div className="flex items-start justify-between gap-3">
                <span className="text-gray-500 shrink-0">Course / Thematic Area</span>
                <span className="font-semibold text-gray-900 text-right">
                  {currentModule.thematicAreaName || "General Midwifery"}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-gray-500">Status</span>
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

              <div className="flex items-center justify-between">
                <span className="text-gray-500">Clinical QA</span>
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

              <div className="flex items-center justify-between">
                <span className="text-gray-500">Training Resources</span>
                <span className="font-semibold text-gray-900">{resourceOnlyContents.length} Items</span>
              </div>

              {isMentee && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Review Completion</span>
                  <span className="font-bold text-[#194611]">{menteeProgressPercent}% Done</span>
                </div>
              )}
            </div>
          </div>

          {isMentee && (
            <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
                <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#194611]" />
                  Module &amp; Course Progress
                </h3>
                <Badge className="text-[10px] font-bold px-2 py-0.5 bg-emerald-100 text-[#194611] border-emerald-200">
                  {menteeProgressPercent}% Reviewed
                </Badge>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-gray-600">Module Training</span>
                  <span className="font-semibold text-[#194611]">
                    {trainingConfirmed ? "Completed" : `${menteeProgressPercent}% Done`}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-600">Topic Practical Assessment</span>
                  <span className="font-semibold text-gray-800">
                    {menteeStage === 4 ? "Ready for Observation" : "Locked until Theory Complete"}
                  </span>
                </div>
              </div>

              {menteeStage >= 2 && !trainingConfirmed && (
                <Button
                  size="sm"
                  disabled={isConfirmingCompletion}
                  onClick={handleConfirmTrainingComplete}
                  className="w-full bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-8 cursor-pointer"
                >
                  {isConfirmingCompletion ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
                  Complete Module Training
                </Button>
              )}

              <Link
                href={courseBackHref}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "w-full border-[#194611]/30 text-[#194611] hover:bg-emerald-50 text-xs font-semibold h-8"
                )}
              >
                Open Course Exams &amp; Manual
              </Link>
            </div>
          )}

          {isMentor && (
            <div className="bg-amber-50/60 rounded-2xl border border-amber-200/80 p-5 shadow-xs space-y-2">
              <h3 className="text-xs font-bold text-amber-950 flex items-center gap-2 uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4 text-amber-800" />
                Preceptor Workflow
              </h3>
              <p className="text-xs text-amber-900 leading-relaxed">
                Assign this whole module to mentees using <strong>Assign to Mentee</strong> above, and manage Pre/Post-Exam access and Practical Assessments from the <strong>Assessments</strong> page.
              </p>
            </div>
          )}
        </aside>
      </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* MENTOR MODAL: GIVE MENTEE ACCESS TO MODULE */}
      {/* ---------------------------------------------------- */}
      {isMentor && (
        <Dialog open={isModuleAccessModalOpen} onOpenChange={setIsModuleAccessModalOpen}>
          <DialogContent className="w-[95vw] max-w-lg sm:max-w-lg bg-white p-0 rounded-2xl shadow-xl overflow-hidden gap-0">
            <DialogHeader className="px-6 pt-5 pb-4 border-b border-gray-100">
              <DialogTitle className="text-lg font-bold text-[#194611] flex items-center gap-2 pr-6">
                <UserPlus className="w-5 h-5 text-[#194611] shrink-0" />
                <span>Assign Module to Mentee</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-500 leading-relaxed">
                Assign &ldquo;{currentModule.title}&rdquo; to your mentees so they can access its lessons and materials.
              </DialogDescription>
            </DialogHeader>

            <div className="px-6 py-4 space-y-3">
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
                          "px-3.5 py-3 flex items-center justify-between gap-3 transition select-none",
                          alreadyGranted
                            ? "bg-emerald-50/40"
                            : isSelected
                              ? "bg-emerald-50/70 cursor-pointer"
                              : "hover:bg-gray-50 cursor-pointer"
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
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
                          <div className="flex items-center gap-1.5 shrink-0">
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
                              className="h-7 px-2 text-[11px] text-red-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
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
                            className="size-4 shrink-0 rounded text-[#194611] focus:ring-[#194611] border-gray-300 cursor-pointer"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <DialogFooter className="mx-0 mb-0 px-6 py-3.5 border-t border-gray-100 bg-gray-50/70 flex flex-row items-center justify-between sm:justify-between">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsModuleAccessModalOpen(false)}
                disabled={isSavingModuleAccess}
                className="text-xs text-gray-600 hover:text-gray-900 bg-white cursor-pointer"
              >
                Close
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleGrantModuleAccess()}
                disabled={isSavingModuleAccess || selectedAccessMenteeIds.length === 0}
                className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold gap-1.5 shadow-2xs cursor-pointer"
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
                  ? "Add Practical Assessment"
                  : "Add Training Material"}
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-500 mt-1">
                {newMaterialCategory === "PRACTICAL_ASSESSMENT"
                  ? `Configure clinical OSCE checklist for a topic under #${currentModule.id} - ${currentModule.title}.`
                  : `Attach slides, procedural video, audio debrief, PDF guide, or external link to #${currentModule.id} - ${currentModule.title}.`}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleAddMaterialSubmit} className="space-y-4 pt-4">
              {materialModalError && (
                <div className="p-3 rounded-lg bg-red-50 text-red-700 text-xs flex items-center gap-2 border border-red-200">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{materialModalError}</span>
                </div>
              )}

              {/* Category Selector Cards Placed Right At Top (Module-Level Materials Only) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                    Module Category <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[11px] text-gray-500">
                    Controls upload &amp; checklist options
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* 1. POWERPOINT_PRESENTATION */}
                  <div
                    onClick={() => handleModalCategoryChange("POWERPOINT_PRESENTATION")}
                    className={cn(
                      "p-3 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between select-none text-left min-h-[92px]",
                      newMaterialCategory === "POWERPOINT_PRESENTATION"
                        ? "border-purple-600 bg-purple-50/60 shadow-2xs"
                        : "border-gray-200 hover:border-gray-300 bg-white"
                    )}
                  >
                    <FileText className="w-4 h-4 text-purple-700" />
                    <div className="mt-2">
                      <p className="text-xs font-bold text-gray-900 leading-tight">Training Material</p>
                      <p className="text-[10px] text-purple-700 font-semibold mt-0.5 leading-none">
                        Module • Slides, Video, Audio, PDF, or Link
                      </p>
                    </div>
                  </div>

                  {/* 2. PRACTICAL_ASSESSMENT */}
                  <div
                    onClick={() => handleModalCategoryChange("PRACTICAL_ASSESSMENT")}
                    className={cn(
                      "p-3 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between select-none text-left min-h-[92px]",
                      newMaterialCategory === "PRACTICAL_ASSESSMENT"
                        ? "border-rose-600 bg-rose-50/60 shadow-2xs"
                        : "border-gray-200 hover:border-gray-300 bg-white"
                    )}
                  >
                    <ClipboardCheck className="w-4 h-4 text-rose-700" />
                    <div className="mt-2">
                      <p className="text-xs font-bold text-gray-900 leading-tight">Practical Assessment</p>
                      <p className="text-[10px] text-rose-700 font-bold mt-0.5 leading-none">
                        Module • Skill Checklist (OSCE)
                      </p>
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-gray-500">
                  Participant Manual, Facilitator Guide, and Theoretical Exam attach directly at the{" "}
                  <span className="font-semibold text-gray-700">Thematic Area</span> level in Learning Materials or Manage Exams.
                </p>
              </div>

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
                      {contents
                        .filter(
                          (topic) =>
                            !isFacilitatorGuide(topic) && getItemStageType(topic) === "TRAINING"
                        )
                        .map((topic) => (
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
                          <span>Practical Assessment Checklist Builder</span>
                          <span className="text-gray-400">|</span>
                          <span className="text-[11px] text-gray-600 font-medium">
                            {practicalChecklistItems.length} Steps
                          </span>
                        </div>
                        <div className="flex items-center flex-wrap gap-3 text-[11px] text-gray-500 mt-0.5">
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
                          <Badge
                            variant="outline"
                            className="bg-white text-[10px] font-semibold text-[#194611] border-emerald-200"
                          >
                            Composite Pass: Theory Weight + Practical Weight = 100%
                          </Badge>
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
                          ? "Training Material (Slides, Video, or Audio)"
                          : "Document File"}{" "}
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="file"
                        ref={modalFileInputRef}
                        accept={
                          newMaterialCategory === "POWERPOINT_PRESENTATION"
                            ? RESOURCE_FILE_ACCEPT_TRAINING
                            : RESOURCE_FILE_ACCEPT_STANDARD
                        }
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            const picked = e.target.files[0];
                            if (!isAllowedResourceFile(picked)) {
                              e.target.value = "";
                              setNewMaterialFile(null);
                              setMaterialModalError(RESOURCE_ALLOWED_ERROR_MESSAGE);
                              return;
                            }
                            setMaterialModalError(null);
                            setNewMaterialFile(picked);
                            if (!newMaterialTitle) {
                              setNewMaterialTitle(picked.name.replace(/\.[^/.]+$/, ""));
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
                              : "Click to select PDF or PowerPoint file"}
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
                    accept={RESOURCE_FILE_ACCEPT_ALL}
                    onChange={(e) => {
                      const picked = e.target.files?.[0] || null;
                      if (picked && !isAllowedResourceFile(picked)) {
                        e.target.value = "";
                        setEditContentFile(null);
                        setFeedbackMessage({
                          type: "error",
                          text: RESOURCE_ALLOWED_ERROR_MESSAGE,
                        });
                        return;
                      }
                      setEditContentFile(picked);
                    }}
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

      {/* Mentee Practical Assessment Details Dialog */}
      {isMentee && (
        <Dialog
          open={Boolean(menteeDetailEntry)}
          onOpenChange={(open) => {
            if (!open) {
              setMenteeDetailEntry(null);
              setMenteeDetailChecklist(null);
            }
          }}
        >
          <DialogContent className="w-[95vw] max-w-2xl sm:max-w-2xl bg-white p-6 rounded-2xl shadow-xl max-h-[90vh] overflow-y-auto">
            {menteeDetailEntry && (() => {
              const { assessment, summary, linkedSession } = menteeDetailEntry;
              const isEvaluated =
                Boolean(assessment.hasSubmittedPractical) ||
                assessment.practicalPercentage !== null ||
                assessment.practicalScore !== null ||
                assessment.status === "FINALIZED" ||
                assessment.status === "REVIEWED" ||
                assessment.status === "PASS";
              const modeLabel =
                summary.deliveryMode ||
                (linkedSession?.mode === "virtual" ? "Virtual" : "In-Person");
              const cleanedInstructions = assessment.instructions
                ? assessment.instructions
                    .replace(/\[Checklist #\d+\]/gi, "")
                    .replace(/\[Module #\d+\]/gi, "")
                    .trim()
                : "";
              const hasRawSummaryOnly =
                cleanedInstructions.toLowerCase().startsWith("practical assessment:") &&
                cleanedInstructions.includes("|");
              const instructionText =
                menteeDetailChecklist?.description?.trim() ||
                (!hasRawSummaryOnly ? cleanedInstructions : "") ||
                practicalAssessmentContents
                  .find((c) => c.description && !c.description.startsWith("OSCE Practical Checklist:"))
                  ?.description?.trim() ||
                "";

              const cleanedSessionNotes = linkedSession?.preparationNotes
                ? linkedSession.preparationNotes
                    .replace(/\[Assessment #\d+\]/gi, "")
                    .trim()
                : "";

              const scheduledDate = linkedSession?.scheduledAt
                ? new Date(linkedSession.scheduledAt)
                : null;
              const formattedSchedule =
                scheduledDate && !Number.isNaN(scheduledDate.getTime())
                  ? scheduledDate.toLocaleString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })
                  : null;

              const rawFeedback = assessment.feedback?.trim() || "";
              const feedbackIsOnlyStructuredTag =
                rawFeedback.toLowerCase().startsWith("practical assessment:") &&
                rawFeedback.includes("|");

              const mentorDisplayName =
                assessment.mentorName ||
                linkedSession?.mentorName ||
                menteeMentors[0]?.name ||
                "";

              return (
                <>
                  <DialogHeader className="pb-3 border-b border-gray-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className="text-[10px] bg-emerald-50 text-[#194611] border-emerald-200"
                      >
                        {modeLabel}
                      </Badge>
                      {isEvaluated ? (
                        <Badge className="bg-emerald-100 text-[#194611] border border-emerald-200 text-[10px]">
                          Evaluated
                          {assessment.practicalPercentage !== null &&
                          assessment.practicalPercentage !== undefined
                            ? ` (${Math.round(assessment.practicalPercentage)}%)`
                            : assessment.practicalScore !== null &&
                                assessment.practicalScore !== undefined
                              ? ` (${assessment.practicalScore}/5)`
                              : ""}
                        </Badge>
                      ) : linkedSession ? (
                        <Badge className="bg-blue-50 text-blue-800 border border-blue-200 text-[10px]">
                          Scheduled
                        </Badge>
                      ) : (
                        <Badge className="bg-amber-50 text-amber-800 border border-amber-200 text-[10px]">
                          {mentorDisplayName
                            ? `Assigned by ${mentorDisplayName}`
                            : "Assigned"}
                        </Badge>
                      )}
                      {assessment.date && (
                        <span className="text-[11px] text-gray-400">
                          Assigned {assessment.date}
                        </span>
                      )}
                    </div>
                    <DialogTitle className="text-lg font-bold text-[#194611] pt-1">
                      {summary.title}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-gray-600">
                      {summary.courseName}
                      {summary.topic ? ` · Topic: ${summary.topic}` : ""}
                    </DialogDescription>
                  </DialogHeader>

                  <div className="py-3 space-y-4 text-xs">
                    {isLoadingMenteeDetail && (
                      <div className="flex items-center gap-2 text-gray-500">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#194611]" />
                        <span>Loading latest assessment details...</span>
                      </div>
                    )}

                    {/* Instructions & Mentor Notes */}
                    <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-2">
                      <h4 className="font-bold text-gray-900 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-[#194611]" />
                        Assessment Instructions &amp; Scope
                      </h4>
                      {instructionText ? (
                        <p className="text-gray-700 leading-relaxed whitespace-pre-line">
                          {instructionText}
                        </p>
                      ) : (
                        <p className="text-gray-500 italic">
                          Follow your mentor&apos;s clinical observation instructions and national midwifery guidelines during your practical evaluation.
                        </p>
                      )}
                      {summary.notes && (
                        <div className="pt-2 border-t border-gray-200/80">
                          <span className="font-semibold text-gray-800">Mentor Note: </span>
                          <span className="text-gray-700">{summary.notes}</span>
                        </div>
                      )}
                    </div>

                    {/* Schedule & Encounter Details */}
                    <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-bold text-gray-900 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#194611]" />
                          Schedule &amp; Session Details
                        </h4>
                        {linkedSession && (
                          <Link
                            href="/mentee/sessions"
                            className="font-semibold text-[#194611] hover:underline"
                          >
                            Open Sessions →
                          </Link>
                        )}
                      </div>

                      {linkedSession ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-gray-700">
                          {formattedSchedule && (
                            <div>
                              <span className="text-gray-500 block text-[11px]">Date &amp; Time</span>
                              <span className="font-semibold text-gray-900">{formattedSchedule}</span>
                            </div>
                          )}
                          <div>
                            <span className="text-gray-500 block text-[11px]">Duration &amp; Mode</span>
                            <span className="font-semibold text-gray-900">
                              {linkedSession.durationMinutes} min · {modeLabel}
                            </span>
                          </div>
                          {linkedSession.clinicalSetting && (
                            <div>
                              <span className="text-gray-500 block text-[11px]">Clinical Setting / Room</span>
                              <span className="font-semibold text-gray-900">{linkedSession.clinicalSetting}</span>
                            </div>
                          )}
                          {linkedSession.mentorName && (
                            <div>
                              <span className="text-gray-500 block text-[11px]">Evaluating Mentor</span>
                              <span className="font-semibold text-gray-900">{linkedSession.mentorName}</span>
                            </div>
                          )}
                          {cleanedSessionNotes && (
                            <div className="sm:col-span-2">
                              <span className="text-gray-500 block text-[11px]">Preparation Notes</span>
                              <span className="text-gray-700">{cleanedSessionNotes}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-gray-500">
                          No session time is scheduled yet. Check{" "}
                          <Link href="/mentee/sessions" className="text-[#194611] font-semibold hover:underline">
                            Sessions
                          </Link>{" "}
                          once your mentor sets a date.
                        </p>
                      )}
                    </div>

                    {/* Scores & Mentor Feedback (shown when evaluated) */}
                    {(isEvaluated ||
                      assessment.practicalPercentage !== null ||
                      assessment.practicalScore !== null ||
                      assessment.scorePct !== null ||
                      (rawFeedback && !feedbackIsOnlyStructuredTag)) && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5">
                        <h4 className="font-bold text-[#194611] flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5" />
                          Evaluation Score &amp; Feedback
                        </h4>
                        <div className="flex flex-wrap gap-2">
                          {assessment.practicalPercentage !== null &&
                          assessment.practicalPercentage !== undefined ? (
                            <Badge className="bg-[#194611] text-white">
                              Practical Score: {Math.round(assessment.practicalPercentage)}%
                            </Badge>
                          ) : (
                            assessment.practicalScore !== null &&
                            assessment.practicalScore !== undefined && (
                              <Badge className="bg-[#194611] text-white">
                                Practical Score: {assessment.practicalScore} / 5
                              </Badge>
                            )
                          )}
                          {assessment.scorePct !== null &&
                            assessment.scorePct !== undefined && (
                              <Badge variant="outline" className="bg-white text-[#194611] border-emerald-300 font-bold">
                                Overall Score: {Math.round(assessment.scorePct)}%
                              </Badge>
                            )}
                        </div>
                        {rawFeedback && !feedbackIsOnlyStructuredTag && (
                          <p className="text-gray-700 leading-relaxed">{rawFeedback}</p>
                        )}
                      </div>
                    )}
                  </div>

                  <DialogFooter className="pt-3 border-t border-gray-100">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setMenteeDetailEntry(null);
                        setMenteeDetailChecklist(null);
                      }}
                      className="bg-[#194611] hover:bg-[#13360d] text-white h-8 px-4 text-xs font-semibold cursor-pointer"
                    >
                      Close
                    </Button>
                  </DialogFooter>
                </>
              );
            })()}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
