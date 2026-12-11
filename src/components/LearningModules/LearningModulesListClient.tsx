"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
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
  Layers,
  Sparkles,
  FileText,
  Plus,
  RefreshCw,
  ClipboardCheck,
  ShieldAlert,
  ExternalLink,
  Upload,
  FolderOpen,
  Edit2,
  Trash2,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { ExamsManagerModal } from "@/components/LearningModules/ExamsManagerModal";
import {
  ResourceFormDialog,
  type WizardMaterialCategory,
} from "@/components/ResourceLibrary/ResourceFormDialog";
import { cn } from "@/lib/utils";
import { getThematicAreas } from "@/services/thematic-areas.service";
import {
  getModules,
  getThematicAreaGuidesAndManuals,
  getThematicAreaNameMap,
  resolveThematicAreaTitle,
} from "@/services/learning.service";
import {
  deleteResource,
  getResources,
  openResourceInNewTab,
} from "@/services/resources.service";
import { listExams, type ExamSummary } from "@/services/exams.service";

interface LearningModulesListClientProps {
  initialModules: LearningModule[];
  initialThematicAreas?: ThematicArea[];
  userRole?: string;
  currentUserId?: string | number;
  currentUserEmail?: string;
  currentUserName?: string;
  mentorThematicAreaId?: number | string;
}

type AreaHierarchyTab = "all" | "exams" | "manuals" | "guides" | "modules";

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
  userRole,
}: LearningModulesListClientProps) {
  const [thematicAreasList, setThematicAreasList] = useState<ThematicArea[]>(initialThematicAreas);
  const [modules, setModules] = useState<LearningModule[]>(initialModules);
  const [resources, setResources] = useState<AdminResource[]>([]);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [search, setSearch] = useState("");
  const [selectedAreaKey, setSelectedAreaKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AreaHierarchyTab>("all");
  const [isLoading, setIsLoading] = useState(false);
  const [openingResourceId, setOpeningResourceId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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

  // Normalize User Role
  const rawRole = String(userRole || "mentor")
    .toLowerCase()
    .replace(/[-_\s]/g, "");
  const isSuperAdmin = rawRole === "superadmin" || rawRole === "admin";
  const isMentor = rawRole === "mentor";
  const isMentee = rawRole === "mentee" || (!isSuperAdmin && !isMentor);

  const loadCurriculumData = useCallback(async () => {
    setIsLoading(true);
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
      }
      if (areaRes.status === "fulfilled" && areaRes.value.length > 0) {
        setThematicAreasList(areaRes.value);
      }

      if (!isMentee && resRes.status === "fulfilled") {
        setResources(resRes.value);
      } else if (isMentee) {
        const areaIds = Array.from(
          new Set(
            loadedModules
              .map((m) => m.thematicAreaId)
              .filter((id): id is string | number => id !== undefined && id !== null && String(id) !== "")
          )
        );
        const menteeItems = await Promise.all(
          areaIds.map(async (aid) => {
            const list = await getThematicAreaGuidesAndManuals(aid).catch(() => []);
            return list
              .filter((item) => item.category === "PARTICIPANT_MANUAL")
              .map((item) => mapContentToAdminResource(item, aid));
          })
        );
        setResources(menteeItems.flat());
      }

      if (isSuperAdmin && examRes.status === "fulfilled") {
        setExams(examRes.value);
      }
    } catch (err) {
      console.error("Failed to refresh learning materials:", err);
    } finally {
      setIsLoading(false);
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
            "Clinical thematic area containing examinations, reference manuals, learning modules, and OSCE checklists.",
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
          "Clinical thematic area containing reference manuals, learning modules, and OSCE checklists.",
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
      entry.modules.push(mod);
    }

    for (const res of resources) {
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

  // Filter Thematic Areas on top directory & matching modules for quick search
  const filteredAreas = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return areaEntries;
    return areaEntries.filter(
      (area) =>
        area.name.toLowerCase().includes(q) ||
        (area.code && area.code.toLowerCase().includes(q)) ||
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
      await openResourceInNewTab(res.id, res.fileId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to open this resource file."
      );
    } finally {
      setOpeningResourceId(null);
    }
  };

  const handleConfirmDeleteResource = async () => {
    if (!deletingResource) return;
    setIsDeletingResource(true);
    setActionError(null);
    try {
      await deleteResource(deletingResource.id);
      setResources((prev) => prev.filter((r) => r.id !== deletingResource.id));
      setDeletingResource(null);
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

  // Filtered modules inside selected Thematic Area
  const areaFilteredModules = useMemo(() => {
    if (!selectedArea) return [];
    const q = search.trim().toLowerCase();
    if (!q) return selectedArea.modules;
    return selectedArea.modules.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
    );
  }, [selectedArea, search]);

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
                  All Courses
                </button>
                {selectedArea.code && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[#194611] font-semibold text-[11px] border border-emerald-200">
                    {selectedArea.code}
                  </span>
                )}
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
              <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-[#194611] border border-emerald-200">
                  <GraduationCap className="w-3.5 h-3.5 text-[#194611]" />
                  Clinical Curriculum Courses
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#194611]">
                Learning Materials
              </h1>
              <p className="text-xs sm:text-sm text-gray-600 mt-1 max-w-2xl">
                {isMentee &&
                  "Select a course below to open its Pre-Exam, Participant Manual, learning modules, and practical checklists."}
                {isMentor &&
                  "Select a course to review Facilitator Guides, Participant Manuals, and course training materials for your mentees."}
                {isSuperAdmin &&
                  "Manage clinical courses by Thematic Area — configure Theoretical Exam, Participant Manual, Facilitator Guide, and module lessons."}
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void loadCurriculumData()}
            disabled={isLoading}
            className="text-xs text-gray-600 hover:text-gray-900 cursor-pointer h-8 px-2.5"
          >
            <RefreshCw className={cn("w-3.5 h-3.5 mr-1", isLoading && "animate-spin")} />
            Refresh
          </Button>

          {isSuperAdmin && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openExamsModalForArea(selectedArea?.id)}
                className="border-[#194611] text-[#194611] hover:bg-emerald-50 font-semibold h-8 px-3 text-xs cursor-pointer"
              >
                <ClipboardCheck className="w-3.5 h-3.5 mr-1" />
                Manage Exams
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  openUploadDialog(
                    "PARTICIPANT_MANUAL",
                    selectedArea?.id
                  )
                }
                className="border-gray-200 text-gray-800 hover:bg-gray-50 font-semibold h-8 px-3 text-xs cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 mr-1 text-[#194611]" />
                Add Resource
              </Button>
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
            </>
          )}
        </div>
      </div>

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
                placeholder="Search courses or modules..."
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
              {filteredAreas.map((area) => (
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
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-gray-100 text-gray-700 tracking-wide uppercase truncate">
                            {area.code || "Course"}
                          </span>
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
                    <CardContent className="p-5 pt-4 space-y-4">
                      <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
                        {area.description}
                      </p>

                      {/* Syllabus Structure Chips */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-100">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-gray-50 text-gray-700 text-[11px] font-medium border border-gray-200/80">
                          <BookOpen className="w-3 h-3 text-[#194611]" />
                          {area.manuals.length} Participant Manual
                        </span>

                        {!isMentee && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-gray-50 text-gray-700 text-[11px] font-medium border border-gray-200/80">
                            <ShieldAlert className="w-3 h-3 text-amber-600" />
                            {area.guides.length} Facilitator Guide
                          </span>
                        )}

                        {isSuperAdmin && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-gray-50 text-gray-700 text-[11px] font-medium border border-gray-200/80">
                            <ClipboardCheck className="w-3 h-3 text-indigo-600" />
                            {area.exams.length} Theoretical Exam
                          </span>
                        )}
                      </div>
                    </CardContent>
                  </div>

                  <CardFooter className="px-5 py-3.5 border-t border-gray-100 bg-gray-50/70 flex items-center justify-between text-xs font-semibold text-[#194611] group-hover:bg-emerald-50/70 transition-colors">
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
                  </CardFooter>
                </Card>
              ))}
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
          {/* Category Tabs inside Course */}
          <div className="flex items-center gap-2 flex-wrap border-b border-gray-200 pb-3">
            {(
              [
                { id: "all", label: "Course Outline" },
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
                {
                  id: "manuals",
                  label: `Participant Manual (${selectedArea.manuals.length})`,
                },
                ...(!isMentee
                  ? [
                      {
                        id: "guides" as const,
                        label: `Facilitator Guide (${selectedArea.guides.length})`,
                      },
                    ]
                  : []),
                {
                  id: "modules",
                  label: `Course Modules (${selectedArea.modules.length})`,
                },
              ] as Array<{ id: AreaHierarchyTab; label: string }>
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

          {/* TIER 1 CATEGORIES: COURSE FOUNDATIONS (Theoretical Exam, Participant Manual, Facilitator Guide) */}
          {(activeTab === "all" || (activeTab === "exams" && !isMentor) || activeTab === "manuals" || (activeTab === "guides" && !isMentee)) && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#194611]" />
                  Course Foundations
                </h2>
                <span className="text-[11px] text-gray-500">
                  Shared across {selectedArea.name}
                </span>
              </div>

              <div
                className={cn(
                  "grid grid-cols-1 gap-5",
                  activeTab === "all"
                    ? isSuperAdmin
                      ? "lg:grid-cols-3"
                      : "lg:grid-cols-2"
                    : "lg:grid-cols-1"
                )}
              >
                {/* CATEGORY 1: THEORETICAL EXAMS (Super Admin & Mentee; Mentors manage exams in Assessments) */}
                {!isMentor && (activeTab === "all" || activeTab === "exams") && (
                  <Card className="border-indigo-200/80 bg-white rounded-2xl shadow-2xs flex flex-col justify-between">
                    <CardHeader className="pb-3 border-b border-gray-100">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                            <ClipboardCheck className="w-4 h-4" />
                          </div>
                          <div>
                            <CardTitle className="text-sm font-bold text-gray-900">
                              Theoretical Exam
                            </CardTitle>
                            <CardDescription className="text-[11px]">
                              Pre-Test &amp; Post-Test under this area
                            </CardDescription>
                          </div>
                        </div>
                        {isSuperAdmin && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openExamsModalForArea(selectedArea.id)}
                            className="h-7 px-2.5 text-[11px] border-indigo-200 text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                          >
                            Manage
                          </Button>
                        )}
                      </div>
                    </CardHeader>

                    <CardContent className="pt-4 space-y-2.5 flex-1">
                      {isSuperAdmin ? (
                        selectedArea.exams.length === 0 ? (
                          <p className="text-xs text-gray-500 py-2">
                            No Pre-Test or Post-Test imported yet for this thematic area.
                          </p>
                        ) : (
                          selectedArea.exams.map((exam) => (
                            <div
                              key={exam.id}
                              className="p-2.5 rounded-xl border border-gray-100 bg-gray-50/70 flex items-center justify-between gap-2"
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
                          ))
                        )
                      ) : isMentor ? (
                        <div className="space-y-2.5">
                          <p className="text-xs text-gray-600 leading-relaxed">
                            Manage Pre-Exam &amp; Post-Exam authorization and mentee access from your mentor assessment workspace.
                          </p>
                          <Link
                            href="/my-assessments"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:underline"
                          >
                            Open Theoretical Exams Panel
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <p className="text-xs text-gray-600 leading-relaxed">
                            Your baseline Pre-Exam opens automatically when you enter an assigned module below; Post-Exam unlocks after Mentor approval.
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* CATEGORY 2: PARTICIPANT MANUALS */}
                {(activeTab === "all" || activeTab === "manuals") && (
                  <Card className="border-emerald-200/80 bg-white rounded-2xl shadow-2xs flex flex-col justify-between">
                    <CardHeader className="pb-3 border-b border-gray-100">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#194611] flex items-center justify-center">
                            <BookOpen className="w-4 h-4" />
                          </div>
                          <div>
                            <CardTitle className="text-sm font-bold text-gray-900">
                              Participant Manual
                            </CardTitle>
                            <CardDescription className="text-[11px]">
                              {isMentee
                                ? "Available inside modules before Pre-Exam"
                                : "Reference guide for participants"}
                            </CardDescription>
                          </div>
                        </div>
                        {isSuperAdmin && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openUploadDialog("PARTICIPANT_MANUAL", selectedArea.id)}
                            className="h-7 px-2.5 text-[11px] border-emerald-200 text-[#194611] hover:bg-emerald-50 cursor-pointer"
                          >
                            + Upload
                          </Button>
                        )}
                      </div>
                    </CardHeader>

                    <CardContent className="pt-4 space-y-2.5 flex-1">
                      {selectedArea.manuals.length === 0 ? (
                        <p className="text-xs text-gray-500 py-2">
                          {isMentee
                            ? "Participant Manual linked to your assigned modules appears inside the module before submitting the Pre-Exam."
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
                              {!isMentee ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={openingResourceId === manual.id}
                                  onClick={() => void handleOpenResource(manual)}
                                  className="h-7 px-2.5 text-[11px] border-emerald-200 text-[#194611] hover:bg-emerald-50 cursor-pointer"
                                >
                                  {openingResourceId === manual.id ? "..." : "Open"}
                                  <ExternalLink className="w-3 h-3 ml-1" />
                                </Button>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-[9px] bg-emerald-50 text-[#194611] border-emerald-200"
                                >
                                  Open in Module
                                </Badge>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* CATEGORY 3: FACILITATOR GUIDES (ADMIN & MENTOR ONLY) */}
                {!isMentee && (activeTab === "all" || activeTab === "guides") && (
                  <Card className="border-amber-200/80 bg-white rounded-2xl shadow-2xs flex flex-col justify-between">
                    <CardHeader className="pb-3 border-b border-gray-100">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                            <ShieldAlert className="w-4 h-4" />
                          </div>
                          <div>
                            <CardTitle className="text-sm font-bold text-gray-900">
                              Facilitator Guide
                            </CardTitle>
                            <CardDescription className="text-[11px] text-amber-800">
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
                            className="h-7 px-2.5 text-[11px] border-amber-300 text-amber-900 hover:bg-amber-50 cursor-pointer"
                          >
                            + Upload
                          </Button>
                        )}
                      </div>
                    </CardHeader>

                    <CardContent className="pt-4 space-y-2.5 flex-1">
                      {selectedArea.guides.length === 0 ? (
                        <p className="text-xs text-gray-500 py-2">
                          No Facilitator Guide uploaded under this thematic area yet.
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
          )}

          {/* TIER 2 CATEGORIES: COURSE MODULES (Lessons -> Training Material & Practical Assessment) */}
          {(activeTab === "all" || activeTab === "modules") && (
            <div className="space-y-4 pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
                    <FileText className="w-4 h-4 text-purple-700" />
                    Course Modules ({areaFilteredModules.length})
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Open a module to study Training Material and complete Practical Assessment checklists.
                  </p>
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
                    return (
                      <Link
                        key={mod.id}
                        href={`/learning/modules/${mod.id}`}
                        className="group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#194611] rounded-2xl block"
                      >
                        <Card className="h-full border border-gray-200 hover:border-[#194611]/60 bg-white hover:shadow-md transition-all duration-200 flex flex-col justify-between overflow-hidden rounded-2xl">
                          <CardContent className="p-5 flex items-start gap-4">
                            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-[#194611] font-bold text-sm flex items-center justify-center shrink-0 group-hover:bg-[#194611] group-hover:text-white transition-colors">
                              {moduleNumber}
                            </div>

                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="text-sm sm:text-base font-bold text-gray-900 group-hover:text-[#194611] transition-colors leading-snug">
                                  {mod.title}
                                </h3>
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
                              </div>

                              <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
                                {mod.description ||
                                  "Course module covering clinical training materials and practical competency checklists."}
                              </p>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-[11px] text-gray-500">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-800 font-medium border border-purple-100">
                                    Training Material
                                  </span>
                                  {!isMentor && (
                                    <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 font-medium border border-rose-100">
                                      Practical Assessment
                                    </span>
                                  )}
                                  {mod.contentsCount !== undefined && (
                                    <span className="text-gray-500 font-medium">
                                      • {mod.contentsCount}{" "}
                                      {mod.contentsCount === 1 ? "Item" : "Items"}
                                    </span>
                                  )}
                                </div>

                                <span className="inline-flex items-center gap-1 font-semibold text-[#194611]">
                                  {isMentee
                                    ? "Start Module"
                                    : isMentor
                                    ? "Open Module"
                                    : "Manage"}
                                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                                </span>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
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
            onSuccess={() => {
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
    </div>
  );
}
