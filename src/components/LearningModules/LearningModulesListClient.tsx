"use client";

import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { LearningModule, ModuleContent } from "@/types/learning";
import type { ThematicArea } from "@/types/thematic-area";
import type { AdminResource } from "@/types/resource";
import {
  BookOpen,
  Search,
  ArrowRight,
  ArrowLeft,
  GraduationCap,
  Sparkles,
  FileText,
  Plus,
  ChevronDown,
  ClipboardCheck,
  ShieldAlert,
  ExternalLink,
  Upload,
  FolderOpen,
  Edit2,
  Trash2,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Lock,
  Users,
  Stethoscope,
} from "lucide-react";
import { ExamsManagerModal } from "@/components/LearningModules/ExamsManagerModal";
import { TimedExamRunner } from "@/components/LearningModules/TimedExamRunner";
import { ThematicAreaCertificatesSection } from "@/components/Certificates/ThematicAreaCertificatesSection";
import {
  ResourceFormDialog,
  type WizardMaterialCategory,
} from "@/components/ResourceLibrary/ResourceFormDialog";
import { cn } from "@/lib/utils";
import { getThematicAreas } from "@/services/thematic-areas.service";
import {
  getMenteeParticipantManuals,
  getModuleAssignedMentees,
  getModules,
  getThematicAreaGuidesAndManuals,
  getThematicAreaNameMap,
  resolveThematicAreaTitle,
} from "@/services/learning.service";
import {
  deleteResource,
  downloadAssignedResource,
  getResources,
  isPracticalAssessmentResource,
  openResourceInNewTab,
} from "@/services/resources.service";
import {
  getMenteePostTestAccessStatus,
  listExams,
  type ExamStageResult,
  type ExamSummary,
} from "@/services/exams.service";
import {
  getCachedMenteeCourseFlow,
  getMenteeCourseFlowContext,
  invalidateMenteeFlowCache,
  saveCachedMenteeCourseFlow,
  type MenteeCourseFlowContext,
  type StageExamBank,
} from "@/services/mentee-module-flow.service";
import { getMyMentees } from "@/services/my-mentees.service";

interface LearningModulesListClientProps {
  initialModules: LearningModule[];
  initialThematicAreas?: ThematicArea[];
  initialCourseFlows?: Record<string, MenteeCourseFlowContext>;
  initialSelectedAreaId?: string;
  userRole?: string;
  currentUserId?: string | number;
  currentUserEmail?: string;
  currentUserName?: string;
  mentorThematicAreaId?: number | string;
}

type AreaHierarchyTab = "all" | "exams" | "manuals" | "guides" | "modules" | "certificates";

interface AreaSummaryEntry {
  key: string;
  id?: number | string;
  code?: string;
  name: string;
  description: string;
  modules: LearningModule[];
  manuals: AdminResource[];
  guides: AdminResource[];
  exams: ExamSummary[];
}

function getMenteeAreaProgressSummary(
  area: AreaSummaryEntry,
  flow?: MenteeCourseFlowContext
) {
  const stage = flow?.stage ?? 1;
  const sortedModules = [...area.modules].sort((a, b) => {
    const orderDiff = Number(a.order ?? 0) - Number(b.order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    const idA = Number(a.id);
    const idB = Number(b.id);
    if (Number.isFinite(idA) && Number.isFinite(idB) && idA !== idB) {
      return idA - idB;
    }
    return a.title.localeCompare(b.title, undefined, { numeric: true });
  });
  const currentModule =
    sortedModules.find(
      (m) => !flow?.moduleProgressMap?.[String(m.id)]?.completed
    ) ?? sortedModules[0] ?? null;
  const currentModProg = currentModule
    ? flow?.moduleProgressMap?.[String(currentModule.id)]
    : undefined;
  const currentResourceId = currentModProg?.nextResourceId ?? null;
  const currentResourceTitle = currentModProg?.nextResourceTitle ?? null;
  const doneCount = flow?.completedModuleIds.length ?? 0;
  const totalModules = flow?.totalModules ?? sortedModules.length;

  return {
    stage,
    currentModule,
    currentResourceId,
    currentResourceTitle,
    doneCount,
    totalModules,
    pretestExam: flow?.pretestExam ?? null,
    postTestExam: flow?.postTestExam ?? null,
  };
}

function mapContentToAdminResource(item: ModuleContent, areaId?: number | string): AdminResource {
  return {
    id: String(item.id),
    title: item.title,
    description: item.description || "",
    type: item.type === "video" || item.type === "link" ? item.type : "document",
    url: item.url,
    fileId: item.fileId,
    fileName: item.fileName,
    fileSizeMb: item.fileSizeMb,
    thematicAreaId: areaId,
    moduleId: item.moduleId,
    category: item.category,
    examinationStage: item.examinationStage,
    isRequired: item.isRequired,
    createdAt: item.createdAt || new Date().toISOString(),
    updatedAt: item.updatedAt || item.createdAt || new Date().toISOString(),
  };
}

export function LearningModulesListClient({
  initialModules = [],
  initialThematicAreas = [],
  initialCourseFlows = {},
  initialSelectedAreaId,
  userRole,
  mentorThematicAreaId,
}: LearningModulesListClientProps) {
  const router = useRouter();
  const [thematicAreasList, setThematicAreasList] = useState<ThematicArea[]>(initialThematicAreas);
  const [modules, setModules] = useState<LearningModule[]>(initialModules);
  const [resources, setResources] = useState<AdminResource[]>([]);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [search, setSearch] = useState("");
  const [selectedAreaKey, setSelectedAreaKey] = useState<string | null>(() =>
    initialSelectedAreaId ? `id:${String(initialSelectedAreaId)}` : null
  );
  const [activeTab, setActiveTab] = useState<AreaHierarchyTab>("all");
  const [openingResourceId, setOpeningResourceId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [areaAccessNotice, setAreaAccessNotice] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!actionSuccess) return;
    const timer = window.setTimeout(() => setActionSuccess(null), 5000);
    return () => window.clearTimeout(timer);
  }, [actionSuccess]);

  // Course-level Mentee progression & inline Exam state
  const [courseFlow, setCourseFlow] = useState<MenteeCourseFlowContext | null>(() =>
    initialSelectedAreaId
      ? initialCourseFlows[`id:${String(initialSelectedAreaId)}`] ?? null
      : null
  );
  const [courseFlowByAreaKey, setCourseFlowByAreaKey] = useState<
    Record<string, MenteeCourseFlowContext>
  >(initialCourseFlows);
  const [isLoadingCourseFlow, setIsLoadingCourseFlow] = useState(false);
  const [activeExamModalBank, setActiveExamModalBank] = useState<StageExamBank | null>(null);
  const [examSubmitResult, setExamSubmitResult] = useState<ExamStageResult | null>(null);
  const [isExamSessionLocked, setIsExamSessionLocked] = useState(false);

  // Mentor Cohort Readiness summary for active Thematic Area
  const [cohortReadiness, setCohortReadiness] = useState<{
    areaId: string;
    readyCount: number;
    totalMentees: number;
  } | null>(null);

  // Modals pre-scoped by Thematic Area / Category
  const [isExamsModalOpen, setIsExamsModalOpen] = useState(false);
  const [examsModalAreaId, setExamsModalAreaId] = useState<number | string | undefined>(undefined);
  const [isResourceModalOpen, setIsResourceModalOpen] = useState(false);
  const [resourceModalCategory, setResourceModalCategory] =
    useState<WizardMaterialCategory>("PARTICIPANT_MANUAL");
  const [resourceModalAreaId, setResourceModalAreaId] = useState<number | string | undefined>(
    undefined
  );
  const [editingResource, setEditingResource] = useState<AdminResource | null>(null);
  const [deletingResource, setDeletingResource] = useState<AdminResource | null>(null);
  const [isDeletingResource, setIsDeletingResource] = useState(false);
  const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isActionsMenuOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setIsActionsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, [isActionsMenuOpen]);

  // Normalize User Role
  const rawRole = String(userRole || "mentor")
    .toLowerCase()
    .replace(/[-_\s]/g, "");
  const isFacilityAdmin = rawRole.includes("facilityadmin") || rawRole === "facility";
  const isSuperAdmin = rawRole === "superadmin" || rawRole === "admin";
  const isMentor = rawRole === "mentor";
  const isMentee = rawRole === "mentee" || (!isSuperAdmin && !isMentor && !isFacilityAdmin);

  useEffect(() => {
    if (!isMentee) return;
    for (const ctx of Object.values(initialCourseFlows)) {
      saveCachedMenteeCourseFlow(ctx);
    }
  }, [isMentee, initialCourseFlows]);

  useEffect(() => {
    if (isFacilityAdmin) {
      router.replace("/dashboard");
    }
  }, [isFacilityAdmin, router]);

  const loadCurriculumData = useCallback(async () => {
    setActionError(null);
    try {
      const [modRes, areaRes, resRes, examRes] = await Promise.allSettled([
        getModules(),
        getThematicAreas(),
        isMentee ? Promise.resolve([] as AdminResource[]) : getResources(),
        isSuperAdmin ? listExams() : Promise.resolve([] as ExamSummary[]),
      ]);

      const loadedModules = modRes.status === "fulfilled" ? modRes.value : modules;
      if (modRes.status === "fulfilled") {
        setModules(loadedModules);
      } else {
        setActionError(
          modRes.reason instanceof Error
            ? `Unable to load your courses: ${modRes.reason.message}`
            : "Unable to load your courses right now. Please try refreshing."
        );
      }
      const loadedAreas =
        areaRes.status === "fulfilled" && areaRes.value.length > 0
          ? areaRes.value
          : thematicAreasList;
      if (areaRes.status === "fulfilled" && areaRes.value.length > 0) {
        setThematicAreasList(areaRes.value);
      }

      if (!isMentee) {
        const baseList = resRes.status === "fulfilled" ? [...resRes.value] : [];
        if (!isSuperAdmin) {
          // For Mentors, explicitly fetch course manuals & guides per thematic area too
          const candidateAreaIds = Array.from(
            new Set([
              ...loadedModules
                .map((m) => m.thematicAreaId)
                .filter((id): id is string | number => id !== undefined && id !== null && String(id) !== ""),
              ...loadedAreas
                .map((a) => a.id)
                .filter((id): id is string => Boolean(id) && String(id) !== ""),
              ...(mentorThematicAreaId ? [mentorThematicAreaId] : []),
            ])
          );
          if (candidateAreaIds.length > 0) {
            const nextNotices: Record<string, string> = {};
            const perAreaGuides = await Promise.all(
              candidateAreaIds.map(async (aid) => {
                const list = await getThematicAreaGuidesAndManuals(aid).catch(() => []);
                if (list.length === 0) {
                  // Probe /api/v1/resources directly to detect if backend returned 403/4xx for this area
                  try {
                    const { apiClient } = await import("@/lib/api-client");
                    await apiClient.get(
                      `/api/v1/resources?thematic_area_id=${aid}&category=PARTICIPANT_MANUAL&limit=10`
                    );
                  } catch (probeErr: unknown) {
                    if (probeErr instanceof Error && probeErr.message) {
                      nextNotices[String(aid)] = probeErr.message;
                    }
                  }
                }
                return list.map((item) => mapContentToAdminResource(item, aid));
              })
            );
            setAreaAccessNotice(nextNotices);
            const seenById = new Map<string, number>();
            baseList.forEach((r, idx) => seenById.set(String(r.id), idx));
            for (const item of perAreaGuides.flat()) {
              const existingIdx = seenById.get(String(item.id));
              if (existingIdx === undefined) {
                seenById.set(String(item.id), baseList.length);
                baseList.push(item);
              } else if (!baseList[existingIdx].thematicAreaId && item.thematicAreaId) {
                baseList[existingIdx] = {
                  ...baseList[existingIdx],
                  thematicAreaId: item.thematicAreaId,
                };
              }
            }
          }
        }
        setResources(baseList);
      } else if (isMentee) {
        const directMyManuals = await getMenteeParticipantManuals().catch(() => []);
        const areaIds = Array.from(
          new Set([
            ...loadedModules
              .map((m) => m.thematicAreaId)
              .filter((id): id is string | number => id !== undefined && id !== null && String(id) !== ""),
            ...directMyManuals
              .map((m) => m.thematicAreaId)
              .filter((id): id is string | number => id !== undefined && id !== null && String(id) !== ""),
            ...(loadedModules.length === 0
              ? loadedAreas
                  .map((a) => a.id)
                  .filter((id): id is string => Boolean(id) && String(id) !== "")
              : []),
          ])
        );
        const [perAreaLists, globalManualRes] = await Promise.all([
          Promise.all(
            areaIds.map(async (aid) => {
              const list = await getThematicAreaGuidesAndManuals(aid).catch(() => []);
              return list
                .filter(
                  (item) =>
                    item.category === "PARTICIPANT_MANUAL" ||
                    String(item.title || "").toLowerCase().includes("participant manual")
                )
                .map((item) => mapContentToAdminResource(item, aid));
            })
          ),
          getResources({ category: "PARTICIPANT_MANUAL" }).catch(() => [] as AdminResource[]),
        ]);

        const merged = [...perAreaLists.flat()];
        const seen = new Set(merged.map((r) => String(r.id)));
        const areaIdSet = new Set(areaIds.map((id) => String(id)));

        for (const entry of directMyManuals) {
          const aid = entry.thematicAreaId ?? (areaIds.length === 1 ? areaIds[0] : undefined);
          const mapped = mapContentToAdminResource(entry.content, aid);
          if (!seen.has(String(mapped.id))) {
            seen.add(String(mapped.id));
            merged.push(mapped);
          }
        }

        for (const res of globalManualRes) {
          const cat = String(res.category || "").toUpperCase();
          const lowerTitle = String(res.title || "").toLowerCase();
          if (cat !== "PARTICIPANT_MANUAL" && !lowerTitle.includes("participant manual")) {
            continue;
          }
          if (
            areaIdSet.size > 0 &&
            res.thematicAreaId !== undefined &&
            res.thematicAreaId !== null &&
            !areaIdSet.has(String(res.thematicAreaId))
          ) {
            continue;
          }
          const resolvedAreaId =
            res.thematicAreaId ?? (areaIds.length === 1 ? areaIds[0] : undefined);
          if (!seen.has(String(res.id))) {
            seen.add(String(res.id));
            merged.push({ ...res, thematicAreaId: resolvedAreaId });
          }
        }
        setResources(merged);
      }

      if (isSuperAdmin && examRes.status === "fulfilled") {
        setExams(examRes.value);
      }
    } catch (err) {
      console.error("Failed to refresh learning materials:", err);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMentee, isSuperAdmin]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCurriculumData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCurriculumData]);

  // Ensure all module thematic area titles are resolved from IDs if generic
  useEffect(() => {
    const hasUnresolved = modules.some(
      (m) =>
        !m.thematicAreaName ||
        m.thematicAreaName.startsWith("Thematic Area #") ||
        !isNaN(Number(m.thematicAreaName))
    );

    if (hasUnresolved) {
      getThematicAreaNameMap().then((map) => {
        setModules((prev) =>
          prev.map((m) => {
            if (
              !m.thematicAreaName ||
              m.thematicAreaName.startsWith("Thematic Area #") ||
              !isNaN(Number(m.thematicAreaName))
            ) {
              const resolved = resolveThematicAreaTitle(
                m.thematicAreaId,
                m.thematicAreaName,
                map
              );
              if (resolved && resolved !== m.thematicAreaName) {
                return { ...m, thematicAreaName: resolved };
              }
            }
            return m;
          })
        );
      });
    }
  }, [modules]);

  // Build unified Thematic Area hierarchy map combining areas, modules, manuals/guides, and exams
  const areaEntries = useMemo<AreaSummaryEntry[]>(() => {
    const map = new Map<string, AreaSummaryEntry>();

    for (const area of thematicAreasList) {
      const key = `id:${String(area.id)}`;
      map.set(key, {
        key,
        id: area.id,
        code: area.code,
        name: area.name,
        description:
          area.description ||
          "Structured clinical thematic area containing examinations, manuals, training modules, and practical checklists.",
        modules: [],
        manuals: [],
        guides: [],
        exams: [],
      });
    }

    const ensureEntryForIdOrName = (
      id: number | string | undefined,
      fallbackName?: string
    ): AreaSummaryEntry => {
      if (id !== undefined && id !== null && String(id).trim() !== "") {
        const key = `id:${String(id)}`;
        const existing = map.get(key);
        if (existing) return existing;
        const created: AreaSummaryEntry = {
          key,
          id,
          name: fallbackName || `Thematic Area #${id}`,
          description:
            "Clinical thematic area containing examinations, reference manuals, learning modules, and practical assessment checklists.",
          modules: [],
          manuals: [],
          guides: [],
          exams: [],
        };
        map.set(key, created);
        return created;
      }

      const cleanName = (fallbackName || "Clinical Midwifery").trim();
      const byName = Array.from(map.values()).find(
        (e) => e.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (byName) return byName;

      const key = `name:${cleanName.toLowerCase()}`;
      const existing = map.get(key);
      if (existing) return existing;
      const created: AreaSummaryEntry = {
        key,
        name: cleanName,
        description:
          "Clinical thematic area containing reference manuals, learning modules, and practical assessment checklists.",
        modules: [],
        manuals: [],
        guides: [],
        exams: [],
      };
      map.set(key, created);
      return created;
    };

    for (const mod of modules) {
      const modAreaId =
        mod.thematicAreaId ??
        (mod.thematicArea && typeof mod.thematicArea === "object" ? mod.thematicArea.id : undefined);
      const entry = ensureEntryForIdOrName(modAreaId, mod.thematicAreaName);
      if (!entry.modules.some((m) => String(m.id) === String(mod.id))) {
        entry.modules.push(mod);
      }
    }

    for (const res of resources) {
      if (isPracticalAssessmentResource(res)) continue;
      const cat = String(res.category || "").toUpperCase();
      const lowerTitle = res.title.toLowerCase();
      const isManual = cat === "PARTICIPANT_MANUAL" || lowerTitle.includes("participant manual");
      const isGuide = cat === "FACILITATOR_GUIDE" || lowerTitle.includes("facilitator guide");
      if (!isManual && !isGuide) continue;
      if (isMentee && isGuide) continue;

      let targetAreaId = res.thematicAreaId;
      if (!targetAreaId && res.moduleId) {
        const parentMod = modules.find((m) => String(m.id) === String(res.moduleId));
        if (parentMod) targetAreaId = parentMod.thematicAreaId;
      }
      const entry = ensureEntryForIdOrName(targetAreaId, res.thematicAreaName);
      if (isManual) entry.manuals.push(res);
      else if (isGuide && !isMentee) entry.guides.push(res);
    }

    if (isSuperAdmin) {
      for (const exam of exams) {
        if (!exam.thematicAreaId) continue;
        const entry = ensureEntryForIdOrName(exam.thematicAreaId);
        entry.exams.push(exam);
      }
    }

    const list = Array.from(map.values());

    // Super Admins see all Thematic Areas so they can populate new ones; Mentors/Mentees see areas with accessible content
    const visible = isSuperAdmin
      ? list
      : list.filter(
          (e) => e.modules.length > 0 || e.manuals.length > 0 || e.guides.length > 0
        );

    return visible.sort((a, b) => a.name.localeCompare(b.name));
  }, [thematicAreasList, modules, resources, exams, isSuperAdmin, isMentee]);

  const selectedArea = useMemo(
    () => areaEntries.find((a) => a.key === selectedAreaKey) ?? null,
    [areaEntries, selectedAreaKey]
  );

  // Load Mentee course-level flow (Pre-Exam, All-Modules completion, Post-Exam, Answer Key) when viewing a Thematic Area
  const loadCourseFlowForArea = useCallback(
    async (
      area: AreaSummaryEntry | null,
      knownExamIds: number[] = [],
      forceRefresh = false
    ) => {
      if (!isMentee || !area || (!area.id && area.modules.length === 0)) {
        setCourseFlow(null);
        return;
      }
      const sessionCached = getCachedMenteeCourseFlow(area.id);
      const cached = courseFlowByAreaKey[area.key] ?? sessionCached;
      if (cached && knownExamIds.length === 0) {
        setCourseFlow(cached);
        setCourseFlowByAreaKey((prev) =>
          prev[area.key] ? prev : { ...prev, [area.key]: cached }
        );
        // Once the mentee's pre-exam status is already known in session cache, don't re-show the checking spinner
        if (!forceRefresh && cached.stage >= 2) {
          return;
        }
      }
      if (!cached) {
        setIsLoadingCourseFlow(true);
      }
      try {
        const ctx = await getMenteeCourseFlowContext(
          area.id ?? 0,
          area.modules.map((m) => m.id),
          { knownExamIds }
        );
        saveCachedMenteeCourseFlow(ctx);
        setCourseFlow(ctx);
        setCourseFlowByAreaKey((prev) => ({ ...prev, [area.key]: ctx }));
      } catch {
        if (!cached) {
          setCourseFlow(null);
        }
      } finally {
        setIsLoadingCourseFlow(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isMentee]
  );

  // Load lightweight progression summary for all visible Mentee courses in View 1
  useEffect(() => {
    if (!isMentee || selectedArea || areaEntries.length === 0) return;
    let active = true;
    const preCached: Record<string, MenteeCourseFlowContext> = {};
    const areasNeedingFetch: AreaSummaryEntry[] = [];
    for (const area of areaEntries) {
      const existing = courseFlowByAreaKey[area.key] ?? getCachedMenteeCourseFlow(area.id);
      if (existing) {
        preCached[area.key] = existing;
      } else {
        areasNeedingFetch.push(area);
      }
    }
    if (Object.keys(preCached).length > 0) {
      setCourseFlowByAreaKey((prev) => ({ ...prev, ...preCached }));
    }
    if (areasNeedingFetch.length === 0) return;

    (async () => {
      const results = await Promise.allSettled(
        areasNeedingFetch.map(async (area) => {
          const ctx = await getMenteeCourseFlowContext(
            area.id ?? 0,
            area.modules.map((m) => m.id)
          );
          saveCachedMenteeCourseFlow(ctx);
          return [area.key, ctx] as const;
        })
      );
      if (!active) return;
      const nextMap: Record<string, MenteeCourseFlowContext> = {};
      for (const r of results) {
        if (r.status === "fulfilled") {
          nextMap[r.value[0]] = r.value[1];
        }
      }
      if (Object.keys(nextMap).length > 0) {
        setCourseFlowByAreaKey((prev) => ({ ...prev, ...nextMap }));
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMentee, selectedArea, areaEntries]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCourseFlowForArea(selectedArea);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedArea, loadCourseFlowForArea]);

  // Load Mentor cohort readiness badge when viewing a Thematic Area
  useEffect(() => {
    let active = true;
    if (!isMentor || !selectedArea?.id) {
      return;
    }
    const targetAreaId = String(selectedArea.id);

    (async () => {
      try {
        const [menteeList, examList] = await Promise.all([
          getMyMentees().catch(() => []),
          listExams().catch(() => [] as ExamSummary[]),
        ]);
        if (!active) return;

        const totalMentees = menteeList.length;
        if (totalMentees === 0) {
          setCohortReadiness({ areaId: targetAreaId, readyCount: 0, totalMentees: 0 });
          return;
        }

        const areaPostExam = examList.find(
          (e) =>
            e.stage === "POST_TEST" &&
            Number(e.thematicAreaId) === Number(selectedArea.id)
        );

        if (areaPostExam) {
          const statuses = await Promise.all(
            menteeList.map((m) =>
              getMenteePostTestAccessStatus(areaPostExam.id, m.id).catch(() => null)
            )
          );
          if (!active) return;
          const readyCount = statuses.filter(
            (s) => s && (s.eligibleToGrant || s.accessGranted || s.requiredModules.complete)
          ).length;
          setCohortReadiness({ areaId: targetAreaId, readyCount, totalMentees });
          return;
        }

        // Fallback if /api/v1/exams is 403 for mentor accounts: derive from module grants & 100% completion
        if (selectedArea.modules.length > 0) {
          const modGrants = await Promise.all(
            selectedArea.modules.map((m) => getModuleAssignedMentees(m.id).catch(() => []))
          );
          if (!active) return;
          let readyCount = 0;
          for (const m of menteeList) {
            const modStatuses = modGrants.map((rows) =>
              rows.find((r) => String(r.menteeId) === String(m.id))
            );
            const hasGrantedAny = modStatuses.some(Boolean);
            const allCompleted =
              hasGrantedAny &&
              modStatuses.every(
                (st) =>
                  st &&
                  (st.completionPercentage >= 100 ||
                    String(st.status).toLowerCase() === "completed")
              );
            if (allCompleted) readyCount += 1;
          }
          setCohortReadiness({ areaId: targetAreaId, readyCount, totalMentees });
        } else {
          setCohortReadiness({ areaId: targetAreaId, readyCount: 0, totalMentees });
        }
      } catch {
        if (active) setCohortReadiness(null);
      }
    })();

    return () => {
      active = false;
    };
  }, [isMentor, selectedArea]);

  // Filter Thematic Areas on top directory & matching modules for quick search
  const filteredAreas = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return areaEntries;
    return areaEntries.filter(
      (area) =>
        area.name.toLowerCase().includes(q) ||
        area.description.toLowerCase().includes(q) ||
        area.modules.some(
          (m) =>
            m.title.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q)
        )
    );
  }, [areaEntries, search]);

  const matchingModulesForSearch = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return modules.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        (m.thematicAreaName && m.thematicAreaName.toLowerCase().includes(q))
    );
  }, [modules, search]);

  const enterThematicArea = (areaKey: string) => {
    setSelectedAreaKey(areaKey);
    setActiveTab("all");
    setSearch("");
  };

  const openUploadDialog = (
    category: WizardMaterialCategory,
    areaId?: number | string,
    resourceToEdit?: AdminResource
  ) => {
    setEditingResource(resourceToEdit || null);
    setResourceModalCategory(category);
    setResourceModalAreaId(areaId);
    setIsResourceModalOpen(true);
  };

  const openExamsModalForArea = (areaId?: number | string) => {
    setExamsModalAreaId(areaId);
    setIsExamsModalOpen(true);
  };

  const handleOpenResource = async (res: AdminResource) => {
    setActionError(null);
    if (res.url && /^https?:\/\//i.test(res.url) && !res.url.includes("/api/v1/")) {
      window.open(res.url, "_blank", "noopener,noreferrer");
      return;
    }
    setOpeningResourceId(res.id);
    try {
      if (isMentee) {
        try {
          const blob = await downloadAssignedResource(res.id);
          const objectUrl = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = objectUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
          return;
        } catch {
          // Fall through to general authenticated resource stream
        }
      }
      await openResourceInNewTab(res.id, res.fileId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to open this resource file."
      );
    } finally {
      setOpeningResourceId(null);
    }
  };

  const handleOpenCourseExam = (bank: StageExamBank) => {
    setExamSubmitResult(null);
    setIsExamSessionLocked(false);
    setActiveExamModalBank(bank);
  };

  const handleExamAttemptFinalized = async (
    bank: StageExamBank,
    result: ExamStageResult
  ): Promise<void> => {
    setExamSubmitResult(result);
    invalidateMenteeFlowCache({ thematicAreaId: selectedArea?.id ?? bank.thematicAreaId });
    await loadCourseFlowForArea(selectedArea, [bank.id], true);
  };

  const handleConfirmDeleteResource = async () => {
    if (!deletingResource) return;
    const deletedTitle = deletingResource.title;
    setIsDeletingResource(true);
    setActionError(null);
    try {
      await deleteResource(deletingResource.id);
      setResources((prev) => prev.filter((r) => r.id !== deletingResource.id));
      setDeletingResource(null);
      setActionSuccess(`"${deletedTitle}" deleted successfully.`);
      await loadCurriculumData();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to delete resource."
      );
      setDeletingResource(null);
    } finally {
      setIsDeletingResource(false);
    }
  };

  // Filtered modules inside selected Thematic Area: keep curriculum order (orderNumber / ID ascending),
  // and for Mentees in Stage 2+, place incomplete/current modules ahead of completed modules.
  const areaFilteredModules = useMemo(() => {
    if (!selectedArea) return [];
    const q = search.trim().toLowerCase();
    const baseList = q
      ? selectedArea.modules.filter(
          (m) =>
            m.title.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q)
        )
      : selectedArea.modules;

    const compareOrder = (a: LearningModule, b: LearningModule) => {
      const orderDiff = Number(a.order ?? 0) - Number(b.order ?? 0);
      if (orderDiff !== 0) return orderDiff;
      const idA = Number(a.id);
      const idB = Number(b.id);
      if (Number.isFinite(idA) && Number.isFinite(idB) && idA !== idB) {
        return idA - idB;
      }
      return a.title.localeCompare(b.title, undefined, { numeric: true });
    };

    return [...baseList].sort(compareOrder);
  }, [selectedArea, search]);

  if (isFacilityAdmin) {
    return null;
  }

  const courseDoneCount = courseFlow?.completedModuleIds.length ?? 0;
  const courseTotalModules =
    courseFlow?.totalModules ?? selectedArea?.modules.length ?? 0;
  const menteeCourseStage = courseFlow?.stage ?? 1;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
        <div className="min-w-0">
          {selectedArea ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAreaKey(null);
                    setSearch("");
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-700 hover:text-[#194611] hover:border-[#194611]/40 transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  All Thematic Areas
                </button>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#194611] truncate">
                {selectedArea.name}
              </h1>
              <p className="text-xs text-gray-500 line-clamp-1 max-w-2xl">
                {selectedArea.description}
              </p>
            </div>
          ) : (
            <>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#194611]">
                Learning Materials
              </h1>
              <p className="text-xs sm:text-sm text-gray-600 mt-1 max-w-2xl">
                {isMentee
                  ? "Select an enrolled Thematic Area below to access your Pre-Exam, manuals, and modules."
                  : isMentor
                  ? "Select an assigned Thematic Area below to review Facilitator Guides and course modules."
                  : "Courses organized by Thematic Area. Select one to manage manuals, modules, and exams."}
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isMentor && selectedArea?.id && (
            <div className="flex flex-wrap items-center gap-2">
              {cohortReadiness && cohortReadiness.areaId === String(selectedArea.id) && (
                <Badge
                  variant="outline"
                  className={cn(
                    "h-8 px-3 text-xs font-semibold flex items-center gap-1.5",
                    cohortReadiness.readyCount > 0
                      ? "bg-emerald-50 text-[#194611] border-emerald-200"
                      : "bg-gray-50 text-gray-700 border-gray-200"
                  )}
                >
                  <Users className="w-3.5 h-3.5 text-[#194611]" />
                  {cohortReadiness.readyCount}/{cohortReadiness.totalMentees} Mentees Ready for Post-Exam
                </Badge>
              )}
              <Link
                href={`/my-assessments?tab=theory&thematicAreaId=${selectedArea.id}`}
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "bg-[#194611] hover:bg-[#13360d] text-white h-8 px-3 text-xs font-semibold cursor-pointer shadow-2xs"
                )}
              >
                <ClipboardCheck className="w-3.5 h-3.5 mr-1.5" />
                Manage Pre/Post Exam Access
              </Link>
            </div>
          )}

          {isSuperAdmin && (
            <div className="flex items-center gap-2">
              <div className="relative" ref={actionsMenuRef}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsActionsMenuOpen((prev) => !prev)}
                  className="border-gray-200 text-gray-800 hover:bg-gray-50 font-semibold h-8 px-3 text-xs cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 mr-1.5 text-[#194611]" />
                  Manage Materials
                  <ChevronDown className="w-3.5 h-3.5 ml-1 text-gray-500" />
                </Button>

                {isActionsMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-gray-200 bg-white py-1 shadow-lg z-30">
                    <button
                      type="button"
                      onClick={() => {
                        setIsActionsMenuOpen(false);
                        openUploadDialog("PARTICIPANT_MANUAL", selectedArea?.id);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-emerald-50 hover:text-[#194611] flex items-center gap-2 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#194611]" />
                      Add Resource
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsActionsMenuOpen(false);
                        openExamsModalForArea(selectedArea?.id);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium text-gray-700 hover:bg-emerald-50 hover:text-[#194611] flex items-center gap-2 cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5 text-indigo-600" />
                      Manage Exams
                    </button>
                  </div>
                )}
              </div>

              <Link
                href={
                  selectedArea?.id
                    ? `/admin/modules/create?thematicAreaId=${selectedArea.id}`
                    : "/admin/modules/create"
                }
                className={cn(
                  buttonVariants(),
                  "bg-[#194611] hover:bg-[#13360d] text-white shadow-2xs font-semibold h-8 px-3 text-xs cursor-pointer"
                )}
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Create Module
              </Link>
            </div>
          )}
        </div>
      </div>

      {actionSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="text-emerald-700 hover:text-emerald-950 font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {actionError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* VIEW 1: THEMATIC AREAS DIRECTORY */}
      {!selectedArea ? (
        <div className="space-y-6">
          {/* Search Bar & Course Count Strip */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search thematic areas (courses) or modules..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-10 text-sm bg-white border-gray-200 shadow-2xs focus-visible:ring-[#194611]"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-gray-500">
              <span className="font-semibold text-gray-900">{filteredAreas.length}</span>{" "}
              {filteredAreas.length === 1 ? "Course" : "Courses"}
              <span>•</span>
              <span className="font-semibold text-gray-900">{modules.length}</span>{" "}
              {modules.length === 1 ? "Module" : "Modules"}
            </div>
          </div>

          <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wider">
            {isMentee
              ? "Enrolled Courses (Thematic Areas)"
              : isMentor
              ? "Assigned Courses (Thematic Areas)"
              : "Courses (Thematic Areas)"}
          </h2>

          {filteredAreas.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-white p-12 text-center space-y-4">
              <div className="mx-auto w-12 h-12 rounded-full bg-emerald-50 text-[#194611] flex items-center justify-center">
                <FolderOpen className="w-6 h-6 text-[#194611]" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-gray-900">
                  {isMentor ? "No Assigned Courses Available" : "No Courses Found"}
                </h3>
                <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
                  {search
                    ? `No courses or modules matched "${search}".`
                    : isMentee
                    ? "Once your mentor grants you module access, your clinical courses will appear here."
                    : "No thematic area courses are currently available."}
                </p>
              </div>
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="text-xs font-semibold text-[#194611] hover:underline cursor-pointer"
                >
                  Clear search
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredAreas.map((area) => {
                const areaFlow = isMentee ? courseFlowByAreaKey[area.key] : undefined;
                const menteeTarget = isMentee
                  ? getMenteeAreaProgressSummary(area, areaFlow)
                  : null;

                return (
                <Card
                  key={area.key}
                  onClick={() => enterThematicArea(area.key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      enterThematicArea(area.key);
                    }
                  }}
                  className="h-full border border-gray-200 hover:border-[#194611]/60 bg-white hover:shadow-lg transition-all duration-200 flex flex-col justify-between overflow-hidden rounded-2xl cursor-pointer group hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#194611]"
                >
                  <div>
                    {/* Clean Course Card Header */}
                    <CardHeader className="p-5 pb-3 space-y-3 border-b border-gray-100">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/80 text-[#194611] flex items-center justify-center shrink-0">
                            <GraduationCap className="w-4 h-4" />
                          </div>
                        </div>

                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold bg-white text-gray-700 border-gray-200 shrink-0"
                        >
                          {area.modules.length}{" "}
                          {area.modules.length === 1 ? "Module" : "Modules"}
                        </Badge>
                      </div>

                      <CardTitle className="text-base sm:text-lg font-bold leading-snug line-clamp-2 text-gray-900 group-hover:text-[#194611] transition-colors">
                        {area.name}
                      </CardTitle>
                    </CardHeader>

                    {/* Course Body */}
                    <CardContent className="p-5 pt-4 space-y-2.5">
                      <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
                        {area.description}
                      </p>
                      {isMentee && areaFlow && menteeTarget && (
                        <div className="rounded-lg border border-emerald-100 bg-emerald-50/50 px-2.5 py-1.5 text-[11px] font-medium text-[#194611] truncate">
                          {menteeTarget.stage === 1
                            ? "Next: Complete Baseline Pre-Exam"
                            : menteeTarget.stage === 2 && menteeTarget.currentModule
                            ? `Current: ${
                                menteeTarget.currentResourceTitle
                                  ? `${menteeTarget.currentResourceTitle} (${menteeTarget.currentModule.title})`
                                  : `${menteeTarget.currentModule.title} (${menteeTarget.doneCount}/${menteeTarget.totalModules} done)`
                              }`
                            : menteeTarget.stage === 3
                            ? menteeTarget.postTestExam
                              ? "All modules complete · Post-Exam ready"
                              : "All modules complete · Awaiting Post-Exam unlock"
                            : "Course theory completed"}
                        </div>
                      )}
                    </CardContent>
                  </div>

                  <CardFooter className="px-5 py-3.5 border-t border-gray-100 bg-gray-50/70 flex items-center justify-between gap-2 text-xs font-semibold text-[#194611] group-hover:bg-emerald-50/70 transition-colors">
                    {isMentee && areaFlow && menteeTarget ? (
                      <>
                        <span className="text-[11px] text-gray-600 group-hover:text-[#194611] shrink-0">
                          Course Overview
                        </span>
                        {menteeTarget.stage === 1 && menteeTarget.pretestExam ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              enterThematicArea(area.key);
                              handleOpenCourseExam(menteeTarget.pretestExam as StageExamBank);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#194611] hover:bg-[#13360d] text-white px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer shrink-0"
                          >
                            <span>Take Pre-Exam</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        ) : menteeTarget.stage === 2 && menteeTarget.currentModule ? (
                          <Link
                            href={`/learning/modules/${menteeTarget.currentModule.id}${
                              menteeTarget.currentResourceId
                                ? `#resource-${menteeTarget.currentResourceId}`
                                : ""
                            }`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#194611] hover:bg-[#13360d] text-white px-3 py-1.5 text-[11px] font-semibold transition min-w-0 max-w-[215px]"
                          >
                            <span className="truncate">
                              {menteeTarget.currentResourceTitle
                                ? `Continue: ${menteeTarget.currentResourceTitle}`
                                : `Continue: ${menteeTarget.currentModule.title}`}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </Link>
                        ) : menteeTarget.stage === 3 && menteeTarget.postTestExam ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              enterThematicArea(area.key);
                              handleOpenCourseExam(menteeTarget.postTestExam as StageExamBank);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#194611] hover:bg-[#13360d] text-white px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer shrink-0"
                          >
                            <span>Take Post-Exam</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#194611]">
                            <span>Open Course</span>
                            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#FDD028]" />
                          <span>
                            {isMentee
                              ? "Open Course"
                              : isMentor
                              ? "Review Course"
                              : "Manage Course"}
                          </span>
                        </span>
                        <ArrowRight className="w-4 h-4 text-[#194611] group-hover:translate-x-1 transition-transform" />
                      </>
                    )}
                  </CardFooter>
                </Card>
                );
              })}
            </div>
          )}

          {/* Direct Module Search Matches when typing a query */}
          {search.trim().length > 0 && matchingModulesForSearch.length > 0 && (
            <div className="pt-4 border-t border-gray-200 space-y-3">
              <h2 className="text-sm font-bold text-gray-900">
                Matching Modules ({matchingModulesForSearch.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {matchingModulesForSearch.map((mod) => (
                  <Link
                    key={mod.id}
                    href={`/learning/modules/${mod.id}`}
                    className="p-4 rounded-xl border border-gray-200 bg-white hover:border-[#194611]/50 hover:shadow-xs transition flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold text-[#194611] uppercase">
                        {mod.thematicAreaName || "Learning Module"}
                      </p>
                      <p className="text-sm font-bold text-gray-900 truncate">{mod.title}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#194611] shrink-0" />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* VIEW 2: SELECTED THEMATIC AREA — HIERARCHICAL CATEGORIES */
        <div className="space-y-5">
          {/* MENTEE VISUAL 4-STEP COURSE PROGRESS STEPPER */}
          {isMentee && (
            <div className="rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[#194611]">
                      Course Progression &amp; Unlock Roadmap
                    </h2>
                    <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px] font-bold">
                      Step {menteeCourseStage} of 4
                    </Badge>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Participant Manual stays unlocked throughout the entire course. Complete all {courseTotalModules} module{courseTotalModules === 1 ? "" : "s"} to unlock the Post-Exam.
                  </p>
                </div>
                {isLoadingCourseFlow && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-gray-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#194611]" />
                    Syncing course progress...
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Step 1: Baseline Pre-Exam */}
                <div
                  className={cn(
                    "p-3.5 rounded-xl border flex flex-col justify-between gap-2.5",
                    menteeCourseStage === 1
                      ? "bg-amber-50/70 border-amber-300 ring-1 ring-amber-300"
                      : "bg-emerald-50/50 border-emerald-200"
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-600">
                      1. Baseline Pre-Exam
                    </span>
                    {menteeCourseStage > 1 ? (
                      <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px]">
                        <CheckCircle2 className="w-3 h-3 mr-1" />
                        {courseFlow?.pretestScore !== null && courseFlow?.pretestScore !== undefined
                          ? `${courseFlow.pretestScore}%`
                          : "Done"}
                      </Badge>
                    ) : (
                      <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px]">
                        Active
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-600 leading-snug">
                    {menteeCourseStage > 1
                      ? "Baseline complete. All modules unlocked."
                      : "Submit the course Pre-Exam to unlock all modules."}
                  </p>
                  {menteeCourseStage === 1 && courseFlow?.pretestExam && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleOpenCourseExam(courseFlow.pretestExam as StageExamBank)}
                      className="h-7 bg-[#194611] hover:bg-[#13360d] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {courseFlow.pretestExam.activeAttempt
                        ? "Resume Pre-Exam"
                        : "Take Pre-Exam"}
                    </Button>
                  )}
                </div>

                {/* Step 2: Complete All Modules */}
                <div
                  className={cn(
                    "p-3.5 rounded-xl border flex flex-col justify-between gap-2.5",
                    menteeCourseStage === 2
                      ? "bg-amber-50/70 border-amber-300 ring-1 ring-amber-300"
                      : menteeCourseStage > 2 || courseFlow?.allModulesCompleted
                      ? "bg-emerald-50/50 border-emerald-200"
                      : "bg-gray-50 border-gray-200 opacity-80"
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-600">
                      2. Complete All Modules
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px] font-bold",
                        courseFlow?.allModulesCompleted
                          ? "bg-emerald-100 text-[#194611] border-emerald-200"
                          : "bg-white text-gray-700 border-gray-200"
                      )}
                    >
                      {courseDoneCount}/{courseTotalModules} Done
                    </Badge>
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full rounded-full bg-gray-200 overflow-hidden">
                      <div
                        className="h-full bg-[#194611] transition-all"
                        style={{
                          width: `${
                            courseTotalModules > 0
                              ? Math.round((courseDoneCount / courseTotalModules) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-gray-600 leading-snug">
                      {menteeCourseStage === 1
                        ? "Unlocks immediately after Pre-Exam submission."
                        : courseFlow?.allModulesCompleted
                        ? "All course modules completed!"
                        : `Finish remaining ${Math.max(0, courseTotalModules - courseDoneCount)} module(s) to unlock Post-Exam.`}
                    </p>
                  </div>
                </div>

                {/* Step 3: Final Post-Exam */}
                <div
                  className={cn(
                    "p-3.5 rounded-xl border flex flex-col justify-between gap-2.5",
                    menteeCourseStage === 3
                      ? "bg-amber-50/70 border-amber-300 ring-1 ring-amber-300"
                      : menteeCourseStage === 4
                      ? "bg-emerald-50/50 border-emerald-200"
                      : "bg-gray-50 border-gray-200 opacity-80"
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-600">
                      3. Post-Exam
                    </span>
                    {menteeCourseStage === 4 ? (
                      <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px]">
                        <CheckCircle2 className="w-3 h-3 mr-1" />
                        {courseFlow?.postTestScore !== null && courseFlow?.postTestScore !== undefined
                          ? `${courseFlow.postTestScore}%`
                          : "Done"}
                      </Badge>
                    ) : menteeCourseStage === 3 ? (
                      <Badge className="bg-[#194611] text-white text-[10px]">Unlocked</Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] text-gray-600 bg-white">
                        <Lock className="w-2.5 h-2.5 mr-1" /> Locked
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-600 leading-snug">
                    {menteeCourseStage === 4
                      ? "Post-Exam completed and score recorded."
                      : menteeCourseStage === 3
                      ? "Ready to take! Submit Post-Exam to see your results."
                      : !courseFlow?.allModulesCompleted
                      ? "Requires all modules completed + mentor authorization."
                      : "Waiting for mentor to unlock Post-Exam access."}
                  </p>
                  {menteeCourseStage === 3 && courseFlow?.postTestExam && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleOpenCourseExam(courseFlow.postTestExam as StageExamBank)}
                      className="h-7 bg-[#194611] hover:bg-[#13360d] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {courseFlow.postTestExam.activeAttempt
                        ? "Resume Post-Exam"
                        : "Take Post-Exam"}
                    </Button>
                  )}
                </div>

                {/* Step 4: Practical Assessments */}
                <div
                  className={cn(
                    "p-3.5 rounded-xl border flex flex-col justify-between gap-2.5",
                    menteeCourseStage === 4
                      ? "bg-emerald-50/50 border-emerald-200"
                      : "bg-gray-50 border-gray-200 opacity-80"
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-600">
                      4. Practical Assessments
                    </span>
                    {menteeCourseStage === 4 ? (
                      <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px]">
                        Ready
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] text-gray-600 bg-white">
                        <Lock className="w-2.5 h-2.5 mr-1" /> Pending Theory
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-600 leading-snug">
                    {menteeCourseStage === 4
                      ? courseFlow?.practicalScore !== null && courseFlow?.practicalScore !== undefined
                        ? `Practical Assessment evaluated (${courseFlow.practicalScore}/5).`
                        : "Ready for mentor bedside or virtual practical observation."
                      : "Locked until Post-Exam theory completion."}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Category Tabs inside Course (Mentee: Modules -> Manual -> Exams; Admin/Mentor: Manuals -> Modules -> Exams) */}
          <div className="flex items-center gap-2 flex-wrap border-b border-gray-200 pb-3">
            {(isMentee
              ? ([
                  { id: "all", label: "Course Outline" },
                  {
                    id: "modules",
                    label: `Course Modules (${selectedArea.modules.length})`,
                  },
                  {
                    id: "manuals",
                    label: `Participant Manual (${selectedArea.manuals.length})`,
                  },
                  {
                    id: "exams",
                    label: "Theoretical Exam",
                  },
                  {
                    id: "certificates",
                    label: "Certificates",
                  },
                ] as Array<{ id: AreaHierarchyTab; label: string }>)
              : ([
                  { id: "all", label: "Course Outline" },
                  {
                    id: "modules",
                    label: `Course Modules (${selectedArea.modules.length})`,
                  },
                  {
                    id: "manuals",
                    label: `Participant Manual (${selectedArea.manuals.length})`,
                  },
                  {
                    id: "guides",
                    label: `Facilitator Guide (${selectedArea.guides.length})`,
                  },
                  ...(!isMentor
                    ? [
                        {
                          id: "exams" as const,
                          label: isSuperAdmin
                            ? `Theoretical Exam (${selectedArea.exams.length})`
                            : "Theoretical Exam",
                        },
                      ]
                    : []),
                ] as Array<{ id: AreaHierarchyTab; label: string }>)
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer",
                  activeTab === tab.id
                    ? "bg-[#194611] text-white border-[#194611] shadow-2xs"
                    : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {(() => {
            const currentMenteeModuleId =
              isMentee && menteeCourseStage >= 2
                ? areaFilteredModules.find(
                    (m) => !courseFlow?.moduleProgressMap?.[String(m.id)]?.completed
                  )?.id ?? null
                : null;

            const manualsSection = (activeTab === "all" || activeTab === "manuals" || (activeTab === "guides" && !isMentee)) ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#194611]" />
                  {isMentee ? "Participant Manual" : "Manuals & Guides"}
                </h2>
                {isSuperAdmin && (
                  <Badge
                    variant="outline"
                    className="text-[10px] font-semibold bg-emerald-50 text-[#194611] border-emerald-200"
                  >
                    Course-Wide
                  </Badge>
                )}
              </div>

              <div
                className={cn(
                  "grid grid-cols-1 gap-4",
                  activeTab === "all" && !isMentee ? "md:grid-cols-2" : "md:grid-cols-1"
                )}
              >
                {/* PARTICIPANT MANUAL */}
                {(activeTab === "all" || activeTab === "manuals") && (
                  <Card className="border-emerald-200/80 bg-white rounded-2xl shadow-2xs overflow-hidden">
                    <CardHeader className="px-4 py-3 border-b border-gray-100 flex flex-row items-center justify-between gap-2 space-y-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#194611] flex items-center justify-center shrink-0">
                          <BookOpen className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <CardTitle className="text-sm font-bold text-gray-900">
                            Participant Manual
                          </CardTitle>
                          <CardDescription className="text-[11px] truncate">
                            {isMentee
                              ? "Unlocked throughout the course"
                              : "Course reference manual"}
                          </CardDescription>
                        </div>
                      </div>
                      {isSuperAdmin && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openUploadDialog("PARTICIPANT_MANUAL", selectedArea.id)}
                          className="h-7 px-2.5 text-[11px] border-emerald-200 text-[#194611] hover:bg-emerald-50 cursor-pointer shrink-0"
                        >
                          + Upload
                        </Button>
                      )}
                    </CardHeader>

                    <CardContent className="p-4 space-y-2">
                      {selectedArea.manuals.length === 0 ? (
                        <p className="text-xs text-gray-500">
                          {selectedArea.id && areaAccessNotice[String(selectedArea.id)]
                            ? `Cannot load Participant Manual from server: ${areaAccessNotice[String(selectedArea.id)]}`
                            : "No Participant Manual uploaded under this thematic area yet."}
                        </p>
                      ) : (
                        selectedArea.manuals.map((manual) => (
                          <div
                            key={manual.id}
                            className="p-2.5 rounded-xl border border-gray-100 bg-gray-50/70 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-gray-900 truncate">
                                {manual.title}
                              </p>
                              {manual.fileName && (
                                <p className="text-[10px] text-gray-500 truncate mt-0.5">
                                  {manual.fileName}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {isSuperAdmin && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() =>
                                      openUploadDialog("PARTICIPANT_MANUAL", selectedArea.id, manual)
                                    }
                                    className="h-7 w-7 p-0 text-gray-500 hover:text-gray-900 cursor-pointer"
                                    title="Edit Participant Manual"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setDeletingResource(manual)}
                                    className="h-7 w-7 p-0 text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                    title="Delete Participant Manual"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={openingResourceId === manual.id}
                                onClick={() => void handleOpenResource(manual)}
                                className="h-7 px-2.5 text-[11px] border-emerald-200 text-[#194611] hover:bg-emerald-50 cursor-pointer"
                              >
                                {openingResourceId === manual.id ? "..." : isMentee ? "Open Manual" : "Open"}
                                <ExternalLink className="w-3 h-3 ml-1" />
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* FACILITATOR GUIDE (ADMIN & MENTOR ONLY) */}
                {!isMentee && (activeTab === "all" || activeTab === "guides") && (
                  <Card className="border-amber-200/80 bg-white rounded-2xl shadow-2xs overflow-hidden">
                    <CardHeader className="px-4 py-3 border-b border-gray-100 flex flex-row items-center justify-between gap-2 space-y-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                          <ShieldAlert className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <CardTitle className="text-sm font-bold text-gray-900">
                            Facilitator Guide
                          </CardTitle>
                          <CardDescription className="text-[11px] text-amber-800 truncate">
                            Mentor Only — Hidden from Mentees
                          </CardDescription>
                        </div>
                      </div>
                      {isSuperAdmin && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openUploadDialog("FACILITATOR_GUIDE", selectedArea.id)}
                          className="h-7 px-2.5 text-[11px] border-amber-300 text-amber-900 hover:bg-amber-50 cursor-pointer shrink-0"
                        >
                          + Upload
                        </Button>
                      )}
                    </CardHeader>

                    <CardContent className="p-4 space-y-2">
                      {selectedArea.guides.length === 0 ? (
                        <p className="text-xs text-gray-500">
                          {selectedArea.id && areaAccessNotice[String(selectedArea.id)]
                            ? `Cannot load Facilitator Guide from server: ${areaAccessNotice[String(selectedArea.id)]}`
                            : "No Facilitator Guide uploaded under this thematic area yet."}
                        </p>
                      ) : (
                        selectedArea.guides.map((guide) => (
                          <div
                            key={guide.id}
                            className="p-2.5 rounded-xl border border-amber-100 bg-amber-50/40 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-gray-900 truncate">
                                {guide.title}
                              </p>
                              {guide.fileName && (
                                <p className="text-[10px] text-gray-500 truncate mt-0.5">
                                  {guide.fileName}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {isSuperAdmin && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() =>
                                      openUploadDialog("FACILITATOR_GUIDE", selectedArea.id, guide)
                                    }
                                    className="h-7 w-7 p-0 text-gray-500 hover:text-gray-900 cursor-pointer"
                                    title="Edit Facilitator Guide"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setDeletingResource(guide)}
                                    className="h-7 w-7 p-0 text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                    title="Delete Facilitator Guide"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={openingResourceId === guide.id}
                                onClick={() => void handleOpenResource(guide)}
                                className="h-7 px-2.5 text-[11px] border-amber-300 text-amber-900 hover:bg-amber-50 cursor-pointer"
                              >
                                {openingResourceId === guide.id ? "..." : "Open"}
                                <ExternalLink className="w-3 h-3 ml-1" />
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          ) : null;

          const modulesSection = (activeTab === "all" || activeTab === "modules") ? (
            <div className="space-y-4 pt-1">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
                    <FileText className="w-4 h-4 text-purple-700" />
                    Course Modules ({areaFilteredModules.length})
                  </h2>
                  {isSuperAdmin && (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-semibold bg-purple-50 text-purple-800 border-purple-200"
                    >
                      Module-Specific
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-56">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                    <Input
                      placeholder="Filter course modules..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-8 h-8 text-xs bg-white border-gray-200"
                    />
                  </div>
                  {isSuperAdmin && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openUploadDialog("POWERPOINT_PRESENTATION", selectedArea.id)}
                      className="h-8 text-xs border-purple-200 text-purple-800 hover:bg-purple-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      Training / Practical
                    </Button>
                  )}
                </div>
              </div>

              {areaFilteredModules.length === 0 ? (
                <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-white p-10 text-center space-y-3">
                  <BookOpen className="w-8 h-8 text-gray-300 mx-auto" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-gray-900">
                      No Modules in {selectedArea.name}
                    </h3>
                    <p className="text-xs text-gray-500 max-w-md mx-auto">
                      {search
                        ? `No modules matched "${search}".`
                        : isSuperAdmin
                        ? "Create the first module in this course to add Training Material and Practical Assessment checklists."
                        : "No course modules are currently available under this thematic area."}
                    </p>
                  </div>
                  {isSuperAdmin && !search && (
                    <Link
                      href={
                        selectedArea.id
                          ? `/admin/modules/create?thematicAreaId=${selectedArea.id}`
                          : "/admin/modules/create"
                      }
                      className={cn(
                        buttonVariants({ size: "sm" }),
                        "bg-[#194611] hover:bg-[#13360d] text-white text-xs"
                      )}
                    >
                      <Plus className="w-3.5 h-3.5 mr-1.5" />
                      Create First Module
                    </Link>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {areaFilteredModules.map((mod, idx) => {
                    const isPublished = mod.status.toLowerCase() === "published";
                    const moduleNumber = String(idx + 1).padStart(2, "0");
                    const modProgress = courseFlow?.moduleProgressMap?.[String(mod.id)];
                    const isModuleCompleted = Boolean(modProgress?.completed);
                    const isCurrentMenteeModule =
                      currentMenteeModuleId !== null &&
                      String(mod.id) === String(currentMenteeModuleId);
                    const isModuleLockedForMentee = isMentee && menteeCourseStage === 1;

                    return (
                      <Card
                        key={`${mod.id}-${idx}`}
                        role={isModuleLockedForMentee ? undefined : "button"}
                        tabIndex={isModuleLockedForMentee ? -1 : 0}
                        onClick={() => {
                          if (!isModuleLockedForMentee) {
                            router.push(`/learning/modules/${mod.id}`);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (!isModuleLockedForMentee && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            router.push(`/learning/modules/${mod.id}`);
                          }
                        }}
                        className={cn(
                          "h-full border bg-white transition-all duration-200 flex flex-col justify-between overflow-hidden rounded-2xl group",
                          isCurrentMenteeModule
                            ? "border-[#194611]/70 ring-1 ring-[#194611]/20"
                            : "border-gray-200",
                          isModuleLockedForMentee
                            ? "opacity-75 cursor-not-allowed"
                            : "hover:border-[#194611]/60 hover:shadow-md cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#194611]"
                        )}
                      >
                        <CardContent className="p-5 flex items-start gap-4 flex-1">
                          <div
                            className={cn(
                              "w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-[#194611] font-bold text-sm flex items-center justify-center shrink-0 transition-colors",
                              !isModuleLockedForMentee && "group-hover:bg-[#194611] group-hover:text-white"
                            )}
                          >
                            {isModuleLockedForMentee ? (
                              <Lock className="w-4 h-4 text-amber-700" />
                            ) : (
                              moduleNumber
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <h3
                                className={cn(
                                  "text-sm sm:text-base font-bold text-gray-900 leading-snug transition-colors",
                                  !isModuleLockedForMentee && "group-hover:text-[#194611]"
                                )}
                              >
                                {mod.title}
                              </h3>
                              {isMentee ? (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0",
                                    isModuleLockedForMentee
                                      ? "bg-amber-50 text-amber-800 border-amber-200"
                                      : isModuleCompleted
                                      ? "bg-emerald-100 text-[#194611] border-emerald-200"
                                      : isCurrentMenteeModule
                                      ? "bg-[#194611] text-white border-[#194611]"
                                      : "bg-blue-50 text-blue-800 border-blue-200"
                                  )}
                                >
                                  {isModuleLockedForMentee
                                    ? "Pre-Exam Required"
                                    : isModuleCompleted
                                    ? "Completed"
                                    : isCurrentMenteeModule
                                    ? "Current Module"
                                    : `${modProgress?.completionPercentage ?? 0}% Done`}
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[10px] capitalize font-semibold px-2 py-0.5 rounded-full shrink-0",
                                    isPublished
                                      ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                      : "bg-amber-100 text-amber-800 border-amber-200"
                                  )}
                                >
                                  {mod.status
                                    ? mod.status.charAt(0).toUpperCase() + mod.status.slice(1).toLowerCase()
                                    : "Draft"}
                                </Badge>
                              )}
                            </div>

                            <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
                              {mod.description ||
                                "Course module covering clinical training materials and practical competency checklists."}
                            </p>

                            {(isMentor || mod.contentsCount !== undefined) && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-[11px] text-gray-500">
                                {mod.contentsCount !== undefined && (
                                  <span className="text-gray-600 font-medium">
                                    {mod.contentsCount}{" "}
                                    {mod.contentsCount === 1 ? "Item" : "Items"}
                                  </span>
                                )}

                                {isMentor && selectedArea?.id && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      router.push(
                                        `/my-assessments?tab=practical&thematicAreaId=${selectedArea.id}&moduleId=${mod.id}`
                                      );
                                    }}
                                    className="ml-auto bg-[#194611] hover:bg-[#13360d] text-white font-bold h-8 px-3 text-xs shadow-2xs cursor-pointer"
                                  >
                                    <Stethoscope className="w-3.5 h-3.5 mr-1.5" />
                                    Evaluate Practical Assessment
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null;

            return (
              <>
                {modulesSection}
                {manualsSection}
              </>
            );
          })()}

          {/* 3. THEORETICAL EXAM (Pre-Test & Post-Test — Compact Card After Modules) */}
          {!isMentor && (activeTab === "all" || activeTab === "exams") && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-indigo-700" />
                  Theoretical Examination
                </h2>
                {isSuperAdmin && (
                  <Badge
                    variant="outline"
                    className="text-[10px] font-semibold bg-indigo-50 text-indigo-800 border-indigo-200"
                  >
                    Course-Wide
                  </Badge>
                )}
              </div>

              <Card className="border-indigo-200/80 bg-white rounded-2xl shadow-2xs overflow-hidden">
                <CardHeader className="px-4 py-3 border-b border-gray-100 flex flex-row items-center justify-between gap-2 space-y-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                      <ClipboardCheck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-sm font-bold text-gray-900">
                        Theoretical Exam (Pre-Test &amp; Post-Test)
                      </CardTitle>
                      <CardDescription className="text-[11px] truncate">
                        Course-wide baseline &amp; completion assessments
                      </CardDescription>
                    </div>
                  </div>
                  {isSuperAdmin && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openExamsModalForArea(selectedArea.id)}
                      className="h-7 px-2.5 text-[11px] border-indigo-200 text-indigo-700 hover:bg-indigo-50 cursor-pointer shrink-0"
                    >
                      Manage
                    </Button>
                  )}
                </CardHeader>

                <CardContent className="p-4">
                  {isSuperAdmin ? (
                    selectedArea.exams.length === 0 ? (
                      <p className="text-xs text-gray-500">
                        No Pre-Test or Post-Test imported yet for this thematic area.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {selectedArea.exams.map((exam) => (
                          <div
                            key={`${exam.id}-${exam.stage}`}
                            className="p-3 rounded-xl border border-gray-100 bg-gray-50/70 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-gray-900 truncate">
                                {exam.title}
                              </p>
                              <div className="flex items-center gap-1.5 mt-1">
                                <Badge
                                  variant="outline"
                                  className="text-[9px] px-1.5 py-0 bg-indigo-50 text-indigo-700 border-indigo-200"
                                >
                                  {exam.stage === "PRE_TEST" ? "Pre-Test" : "Post-Test"}
                                </Badge>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[9px] px-1.5 py-0",
                                    exam.isPublished
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : "bg-amber-50 text-amber-800 border-amber-200"
                                  )}
                                >
                                  {exam.isPublished ? "Published" : "Draft"}
                                </Badge>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {menteeCourseStage === 1 ? (
                        isLoadingCourseFlow ? (
                          <p className="text-xs text-gray-500 flex items-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#194611]" />
                            Checking your Baseline Pre-Exam availability...
                          </p>
                        ) : courseFlow?.pretestExam ? (
                          <>
                            <p className="text-xs text-gray-600">
                              Complete the Baseline Pre-Exam to unlock all modules in {selectedArea.name}.
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                handleOpenCourseExam(courseFlow.pretestExam as StageExamBank)
                              }
                              className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-8 px-4 shrink-0 cursor-pointer"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5 mr-1.5" />
                              {courseFlow.pretestExam.activeAttempt
                                ? "Resume Pre-Exam"
                                : "Take Pre-Exam"}{" "}
                              ({courseFlow.pretestExam.totalQuestions} Qs
                              {courseFlow.pretestExam.durationMinutes
                                ? ` · ${courseFlow.pretestExam.durationMinutes}m`
                                : ""}
                              )
                            </Button>
                          </>
                        ) : (
                          <p className="text-xs text-gray-600">
                            {courseFlow?.examsNotice ||
                              "Your Baseline Pre-Exam will open here once published and authorized for your cycle."}
                          </p>
                        )
                      ) : menteeCourseStage === 2 ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px]">
                            Pre-Exam Passed{" "}
                            {courseFlow?.pretestScore !== null && courseFlow?.pretestScore !== undefined
                              ? `(${courseFlow.pretestScore}%)`
                              : ""}
                          </Badge>
                          <p className="text-xs text-gray-600">
                            {courseFlow?.allModulesCompleted
                              ? "All modules completed! Post-Exam unlocks once your mentor authorizes access."
                              : `Complete all ${courseTotalModules} course modules (${courseDoneCount}/${courseTotalModules} done) to unlock the Post-Exam.`}
                          </p>
                        </div>
                      ) : menteeCourseStage === 3 && courseFlow?.postTestExam ? (
                        <>
                          <p className="text-xs text-gray-600">
                            All modules completed and Post-Exam unlocked! Submit to view your score and exam feedback.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() =>
                              handleOpenCourseExam(courseFlow.postTestExam as StageExamBank)
                            }
                            className="bg-[#194611] hover:bg-[#13360d] text-white text-xs font-semibold h-8 px-4 shrink-0 cursor-pointer"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5 mr-1.5" />
                            {courseFlow.postTestExam.activeAttempt
                              ? "Resume Post-Exam"
                              : "Take Post-Exam"}{" "}
                            ({courseFlow.postTestExam.totalQuestions} Qs
                            {courseFlow.postTestExam.durationMinutes
                              ? ` · ${courseFlow.postTestExam.durationMinutes}m`
                              : ""}
                            )
                          </Button>
                        </>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge className="bg-emerald-100 text-[#194611] border-emerald-200 text-[10px]">
                            Post-Exam Completed{" "}
                            {courseFlow?.postTestScore !== null && courseFlow?.postTestScore !== undefined
                              ? `(${courseFlow.postTestScore}%)`
                              : ""}
                          </Badge>
                          <span className="text-xs text-gray-600">
                            Theory examination completed.
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* 4. CERTIFICATES (Mentee-only per Thematic Area) */}
          {isMentee &&
            (activeTab === "all" || activeTab === "certificates") &&
            Number(selectedArea.id) > 0 && (
              <ThematicAreaCertificatesSection
                thematicAreaId={Number(selectedArea.id)}
                thematicAreaName={selectedArea.name}
                menteeId={courseFlow?.menteeId ?? null}
                cycleId={courseFlow?.cycleId ?? null}
              />
            )}
        </div>
      )}

      {isSuperAdmin && (
        <>
          <ExamsManagerModal
            open={isExamsModalOpen}
            initialThematicAreaId={examsModalAreaId}
            onOpenChange={(nextOpen) => {
              setIsExamsModalOpen(nextOpen);
              if (!nextOpen) {
                void loadCurriculumData();
              }
            }}
          />

          <ResourceFormDialog
            open={isResourceModalOpen}
            onOpenChange={setIsResourceModalOpen}
            resource={editingResource}
            defaultCategory={resourceModalCategory}
            defaultThematicAreaId={resourceModalAreaId}
            onSuccess={(savedRes) => {
              const actionWord = editingResource ? "updated" : "added";
              setActionSuccess(
                `Resource "${savedRes.title}" ${actionWord} successfully.`
              );
              void loadCurriculumData();
            }}
          />

          <Dialog
            open={Boolean(deletingResource)}
            onOpenChange={(open) => {
              if (!open && !isDeletingResource) setDeletingResource(null);
            }}
          >
            <DialogContent className="bg-white rounded-2xl max-w-md p-6">
              <DialogHeader>
                <DialogTitle className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
                  Delete Resource?
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-600 pt-1">
                  Are you sure you want to permanently delete{" "}
                  <strong>&quot;{deletingResource?.title}&quot;</strong>? This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="pt-4 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isDeletingResource}
                  onClick={() => setDeletingResource(null)}
                  className="text-xs h-9 cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={isDeletingResource}
                  onClick={() => void handleConfirmDeleteResource()}
                  className="text-xs h-9 bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                >
                  {isDeletingResource && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  Delete Resource
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}

      {/* Mentee Course-Wide Timed Exam Modal (Pre-Exam & Post-Exam in place) */}
      {isMentee && (
        <Dialog
          open={Boolean(activeExamModalBank)}
          disablePointerDismissal={isExamSessionLocked}
          onOpenChange={(open) => {
            if (!open && isExamSessionLocked) {
              return;
            }
            if (!open) {
              setIsExamSessionLocked(false);
              setActiveExamModalBank(null);
              setExamSubmitResult(null);
            }
          }}
        >
          <DialogContent
            showCloseButton={!isExamSessionLocked}
            className={cn(
              "bg-white overflow-y-auto shadow-xl",
              isExamSessionLocked
                ? "w-screen h-screen max-w-none sm:max-w-none rounded-none border-0 p-4 sm:p-8 max-h-screen"
                : "w-[95vw] max-w-4xl sm:max-w-4xl p-6 sm:p-8 rounded-2xl max-h-[90vh]"
            )}
          >
            {activeExamModalBank && (
              <>
                <DialogHeader className="pb-3 border-b border-gray-100 max-w-5xl mx-auto w-full">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="bg-[#194611] text-white text-[10px]">
                      {activeExamModalBank.stage === "PRE_TEST"
                        ? "Course Pre-Exam"
                        : "Course Post-Exam"}
                    </Badge>
                    {selectedArea && (
                      <Badge variant="outline" className="text-[10px] text-gray-700">
                        {selectedArea.name}
                      </Badge>
                    )}
                  </div>
                  <DialogTitle className="text-lg font-bold text-[#194611] pt-1">
                    {activeExamModalBank.title}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-500">
                    {activeExamModalBank.stage === "PRE_TEST"
                      ? "Submitting establishes your baseline and unlocks all modules in this course."
                      : "Submitting completes your course theory and displays your results right here."}
                  </DialogDescription>
                </DialogHeader>

                <div className="py-3 max-w-5xl mx-auto w-full">
                  <TimedExamRunner
                    key={`${activeExamModalBank.id}-${activeExamModalBank.stage}`}
                    bank={activeExamModalBank}
                    submitResult={examSubmitResult}
                    submitLabel={
                      activeExamModalBank.stage === "PRE_TEST"
                        ? "Submit Pre-Exam & Unlock Modules"
                        : "Submit Post-Exam"
                    }
                    onRunningStateChange={setIsExamSessionLocked}
                    onAttemptFinalized={(result) =>
                      handleExamAttemptFinalized(activeExamModalBank, result)
                    }
                    onDone={() => {
                      setIsExamSessionLocked(false);
                      setActiveExamModalBank(null);
                      setExamSubmitResult(null);
                    }}
                  />
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
