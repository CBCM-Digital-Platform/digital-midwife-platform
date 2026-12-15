"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  createResource,
  updateResource,
  createDocumentPdfFile,
  detectBackendResourceType,
  isAllowedResourceFile,
  RESOURCE_ALLOWED_ERROR_MESSAGE,
  RESOURCE_FILE_ACCEPT_STANDARD,
  RESOURCE_FILE_ACCEPT_TRAINING,
} from "@/services/resources.service";
import { getModules, getModuleContents } from "@/services/learning.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
import type { ThematicArea } from "@/types/thematic-area";
import {
  createPracticalChecklist,
  uploadChecklistReferenceFile,
  type PracticalChecklistItem,
} from "@/services/practical-checklists.service";
import type { LearningModule, ModuleContent } from "@/types/learning";
import type {
  AdminResource,
  AdminResourceType,
  LearningMaterialCategory,
} from "@/types/resource";
import {
  FileText,
  Video,
  UploadCloud,
  X,
  Loader2,
  AlertCircle,
  AlertTriangle,
  BookOpen,
  ShieldAlert,
  ClipboardCheck,
  CheckCircle2,
  Lock,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Plus,
  Trash2,
  Layers,
  ExternalLink,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type WizardMaterialCategory =
  | "PARTICIPANT_MANUAL"
  | "POWERPOINT_PRESENTATION"
  | "FACILITATOR_GUIDE"
  | "PRACTICAL_ASSESSMENT";

export interface ChecklistRowItem {
  id: string;
  item_text: string;
  weight: number;
  is_critical: boolean;
}

interface ResourceFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resource?: AdminResource | null;
  defaultCategory?: WizardMaterialCategory;
  defaultThematicAreaId?: number | string;
  onSuccess: (resource: AdminResource) => void;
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

function getDefaultResourceTitle(cat: WizardMaterialCategory, scopeTitle?: string): string {
  const isAreaOnly = cat === "PARTICIPANT_MANUAL" || cat === "FACILITATOR_GUIDE";
  const base = scopeTitle?.trim() || (isAreaOnly ? "Thematic Area" : "Clinical Module");
  switch (cat) {
    case "POWERPOINT_PRESENTATION":
      return `${base} - Training Material`;
    case "FACILITATOR_GUIDE":
      return `${base} - Facilitator Guide (Mentor Only)`;
    case "PRACTICAL_ASSESSMENT":
      return `${base} - Practical Assessment Checklist`;
    case "PARTICIPANT_MANUAL":
    default:
      return `${base} - Participant Manual`;
  }
}

function isThematicAreaOnlyCategory(cat: WizardMaterialCategory): boolean {
  return cat === "PARTICIPANT_MANUAL" || cat === "FACILITATOR_GUIDE";
}

function getModuleThematicAreaId(mod?: LearningModule): string {
  if (!mod) return "";
  if (mod.thematicAreaId !== undefined && mod.thematicAreaId !== null && String(mod.thematicAreaId).trim() !== "") {
    return String(mod.thematicAreaId);
  }
  if (mod.thematicArea && typeof mod.thematicArea === "object" && mod.thematicArea.id) {
    return String(mod.thematicArea.id);
  }
  return "";
}

export function ResourceFormDialog({
  open,
  onOpenChange,
  resource,
  defaultCategory,
  defaultThematicAreaId,
  onSuccess,
}: ResourceFormDialogProps) {
  const isEditing = Boolean(resource);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form Sub-page State: 1 = Category & Metadata, 2 = Tailored Upload / OSCE Builder
  const [page, setPage] = useState<1 | 2>(1);

  // Category Selector placed right at the very top
  const [materialCategory, setMaterialCategory] =
    useState<WizardMaterialCategory>("PARTICIPANT_MANUAL");

  // Thematic Areas, Modules & Topics under the Module
  const [availableThematicAreas, setAvailableThematicAreas] = useState<ThematicArea[]>([]);
  const [selectedThematicAreaId, setSelectedThematicAreaId] = useState<string>("");
  const [availableModules, setAvailableModules] = useState<LearningModule[]>([]);
  const [selectedModuleId, setSelectedModuleId] = useState<string>("");
  const [moduleTopics, setModuleTopics] = useState<ModuleContent[]>([]);
  const [isLoadingTopics, setIsLoadingTopics] = useState<boolean>(false);
  const [selectedTopicId, setSelectedTopicId] = useState<string>("");
  const [customTopicName, setCustomTopicName] = useState<string>("");

  // Practical Assessment Fields
  const [procedureName, setProcedureName] = useState("");
  const [practicalBenchmark, setPracticalBenchmark] = useState("Level 3 (Competent Benchmark)");
  const [checklistItems, setChecklistItems] = useState<ChecklistRowItem[]>(DEFAULT_OSCE_PRESETS);

  // General Metadata Fields
  const [title, setTitle] = useState("");
  const [isTitleCustomized, setIsTitleCustomized] = useState(false);
  const [description, setDescription] = useState("");
  const [resourceType, setResourceType] = useState<AdminResourceType>("document");
  const [isRequired, setIsRequired] = useState(true);

  // Upload Fields for Page 2
  const [trainingUploadMethod, setTrainingUploadMethod] = useState<"file" | "link">("file");
  const [externalUrl, setExternalUrl] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [existingFileName, setExistingFileName] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [addedResourcesCount, setAddedResourcesCount] = useState(0);

  // Submission & Errors
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<{
    title?: string;
    thematicAreaId?: string;
    moduleId?: string;
    procedure?: string;
    fileOrUrl?: string;
    checklist?: string;
  }>({});
  const [serverError, setServerError] = useState<string | null>(null);

  // Load thematic areas & modules on mount
  useEffect(() => {
    getThematicAreas()
      .then((areas) => {
        if (Array.isArray(areas)) setAvailableThematicAreas(areas);
      })
      .catch(() => {});

    getModules()
      .then((list) => {
        if (Array.isArray(list)) setAvailableModules(list);
      })
      .catch(() => {});
  }, []);

  // When selectedModuleId changes, fetch module topics / resources
  useEffect(() => {
    if (!selectedModuleId) {
      setModuleTopics([]);
      setSelectedTopicId("");
      return;
    }
    setIsLoadingTopics(true);
    getModuleContents(selectedModuleId)
      .then((contents) => {
        if (Array.isArray(contents)) {
          const trainingTopics = contents.filter((item) => {
            const cat = String(item.category || "").toUpperCase();
            const title = String(item.title || "").toLowerCase();
            return (
              cat !== "PARTICIPANT_MANUAL" &&
              cat !== "FACILITATOR_GUIDE" &&
              cat !== "EXAMINATION" &&
              cat !== "ANSWER_KEY" &&
              cat !== "PRACTICAL_ASSESSMENT" &&
              !title.includes("participant manual") &&
              !title.includes("facilitator guide") &&
              !title.includes("practical assessment") &&
              !title.includes("osce")
            );
          });
          setModuleTopics(trainingTopics);
        }
      })
      .catch(() => setModuleTopics([]))
      .finally(() => setIsLoadingTopics(false));
  }, [selectedModuleId]);

  const resolveScopeTitle = (
    cat: WizardMaterialCategory,
    areaId: string,
    modId: string
  ): string | undefined => {
    if (isThematicAreaOnlyCategory(cat)) {
      return availableThematicAreas.find((a) => String(a.id) === String(areaId))?.name;
    }
    return availableModules.find((m) => String(m.id) === String(modId))?.title;
  };

  // Synchronize form when dialog opens or resource prop changes
  useEffect(() => {
    if (open) {
      setPage(1);
      setServerError(null);
      setErrors({});

      if (resource) {
        setTitle(resource.title || "");
        setIsTitleCustomized(true);
        setDescription(resource.description || "");
        setResourceType(resource.type || "document");
        const matchedMod = availableModules.find(
          (m) => String(m.id) === String(resource.moduleId ?? "")
        );
        const initialAreaId = resource.thematicAreaId
          ? String(resource.thematicAreaId)
          : getModuleThematicAreaId(matchedMod) ||
            (availableThematicAreas[0] ? String(availableThematicAreas[0].id) : "");
        setSelectedThematicAreaId(initialAreaId);
        setSelectedModuleId(resource.moduleId ? String(resource.moduleId) : "");
        setIsRequired(resource.isRequired !== undefined ? resource.isRequired : true);

        // Map Category
        const rawCat = resource.category as string | undefined;
        const cat: WizardMaterialCategory =
          rawCat === "PRACTICAL_ASSESSMENT" ||
          rawCat === "POWERPOINT_PRESENTATION" ||
          rawCat === "FACILITATOR_GUIDE"
            ? rawCat
            : "PARTICIPANT_MANUAL";
        setMaterialCategory(cat);

        setExternalUrl(resource.url || "");
        setTrainingUploadMethod(
          resource.url && /^https?:\/\//i.test(resource.url) && !resource.url.includes("/api/v1/")
            ? "link"
            : "file"
        );
        setExistingFileName(
          resource.fileName || (resource.fileId ? `Attached File (ID: ${resource.fileId})` : null)
        );
        setSelectedFile(null);
        setAddedResourcesCount(0);
      } else {
        const initialCat: WizardMaterialCategory = defaultCategory || "PARTICIPANT_MANUAL";
        const defaultAreaId = defaultThematicAreaId
          ? String(defaultThematicAreaId)
          : availableThematicAreas.length > 0
          ? String(availableThematicAreas[0].id)
          : getModuleThematicAreaId(availableModules[0]);
        const defaultAreaName =
          availableThematicAreas.find((a) => String(a.id) === defaultAreaId)?.name || "";
        const matchingModule =
          availableModules.find((m) => getModuleThematicAreaId(m) === defaultAreaId) ||
          availableModules[0];
        const defaultModuleId = matchingModule ? String(matchingModule.id) : "";
        const scopeTitle = isThematicAreaOnlyCategory(initialCat)
          ? defaultAreaName
          : matchingModule?.title;

        setIsTitleCustomized(false);
        setSelectedThematicAreaId(defaultAreaId);
        setSelectedModuleId(defaultModuleId);
        setTitle(getDefaultResourceTitle(initialCat, scopeTitle));
        setDescription("");
        setResourceType(initialCat === "POWERPOINT_PRESENTATION" ? "presentation" : "document");
        setSelectedTopicId("");
        setCustomTopicName("");
        setProcedureName("");
        setMaterialCategory(initialCat);
        setIsRequired(initialCat !== "FACILITATOR_GUIDE");
        setTrainingUploadMethod("file");
        setExternalUrl("");
        setExistingFileName(null);
        setSelectedFile(null);
        setChecklistItems(DEFAULT_OSCE_PRESETS);
        setAddedResourcesCount(0);
      }
    }
  }, [open, resource, availableModules, availableThematicAreas, defaultCategory, defaultThematicAreaId]);

  // Handle Category Change
  const handleCategoryChange = (newCat: WizardMaterialCategory) => {
    setMaterialCategory(newCat);
    setErrors({});

    let nextModuleId = selectedModuleId;
    if (!isThematicAreaOnlyCategory(newCat)) {
      const matchingMods = selectedThematicAreaId
        ? availableModules.filter((m) => getModuleThematicAreaId(m) === String(selectedThematicAreaId))
        : availableModules;
      const stillValid = matchingMods.some((m) => String(m.id) === String(selectedModuleId));
      if (!stillValid) {
        nextModuleId = matchingMods[0] ? String(matchingMods[0].id) : "";
        setSelectedModuleId(nextModuleId);
      }
    }

    if (!isTitleCustomized || !title.trim()) {
      setTitle(
        getDefaultResourceTitle(
          newCat,
          resolveScopeTitle(newCat, selectedThematicAreaId, nextModuleId)
        )
      );
    }

    if (newCat === "POWERPOINT_PRESENTATION") {
      setResourceType("presentation");
      setIsRequired(true);
    } else if (newCat === "FACILITATOR_GUIDE") {
      setResourceType("document");
      setIsRequired(false);
    } else if (newCat === "PRACTICAL_ASSESSMENT") {
      setResourceType("document");
      setIsRequired(true);
    } else {
      setResourceType("document");
      setIsRequired(true);
    }
  };

  // Handle Topic Selection under the Module
  const handleTopicChange = (topicVal: string) => {
    setSelectedTopicId(topicVal);
    if (topicVal && topicVal !== "__custom__") {
      const foundTopic = moduleTopics.find((t) => String(t.id) === topicVal || t.title === topicVal);
      const chosenTitle = foundTopic ? foundTopic.title : topicVal;
      setProcedureName(chosenTitle);
      setTitle(`${chosenTitle} - OSCE Practical Checklist`);
    } else if (topicVal === "__custom__") {
      setProcedureName(customTopicName);
    }
  };

  // Validate Page 1
  const validatePage1 = (): boolean => {
    const errs: {
      title?: string;
      thematicAreaId?: string;
      moduleId?: string;
      procedure?: string;
    } = {};

    if (!title.trim()) {
      errs.title = "Resource title is required.";
    }

    if (!selectedThematicAreaId) {
      errs.thematicAreaId = "Please select an associated thematic area.";
    }

    if (!isThematicAreaOnlyCategory(materialCategory) && !selectedModuleId) {
      errs.moduleId = "Please select an associated learning module.";
    }

    if (materialCategory === "PRACTICAL_ASSESSMENT") {
      const effProcedure = selectedTopicId === "__custom__" ? customTopicName : procedureName;
      if (!effProcedure.trim()) {
        errs.procedure = "Please select or specify the clinical topic/procedure under this module.";
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleProceedToNextPage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validatePage1()) return;
    setPage(2);
  };

  // Validate Page 2
  const validatePage2 = (): boolean => {
    const errs: { fileOrUrl?: string; checklist?: string } = {};

    if (materialCategory === "PRACTICAL_ASSESSMENT") {
      if (checklistItems.length === 0) {
        errs.checklist = "At least one OSCE checklist step is required.";
      } else {
        const hasEmpty = checklistItems.some((i) => !i.item_text.trim());
        if (hasEmpty) {
          errs.checklist = "All checklist steps must have a task description.";
        }
      }
    } else if (materialCategory === "POWERPOINT_PRESENTATION" && trainingUploadMethod === "link") {
      const trimmedUrl = externalUrl.trim();
      if (!trimmedUrl) {
        errs.fileOrUrl = "Please enter a valid video or external training URL (e.g., YouTube link).";
      } else if (!/^https?:\/\/\S+\.\S+/i.test(trimmedUrl)) {
        errs.fileOrUrl = "URL must start with https:// or http:// (e.g., https://www.youtube.com/watch?v=...).";
      }
    } else {
      if (!isEditing && !selectedFile) {
        errs.fileOrUrl = "Please select or upload a document file for this resource.";
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // OSCE Row Handlers
  const handleAddChecklistRow = () => {
    setChecklistItems((prev) => [
      ...prev,
      {
        id: `step-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        item_text: "",
        weight: 10,
        is_critical: false,
      },
    ]);
    setErrors((prev) => ({ ...prev, checklist: undefined }));
  };

  const handleRemoveChecklistRow = (id: string) => {
    if (checklistItems.length <= 1) return;
    setChecklistItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleUpdateChecklistItem = (
    id: string,
    field: keyof ChecklistRowItem,
    val: any
  ) => {
    setChecklistItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: val } : item))
    );
  };

  const handleLoadPresets = () => {
    setChecklistItems(DEFAULT_OSCE_PRESETS);
  };

  // File Handlers
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!isAllowedResourceFile(file)) {
        e.target.value = "";
        setSelectedFile(null);
        setErrors((prev) => ({
          ...prev,
          fileOrUrl: RESOURCE_ALLOWED_ERROR_MESSAGE,
        }));
        return;
      }
      setSelectedFile(file);
      setExistingFileName(null);
      setErrors((prev) => ({ ...prev, fileOrUrl: undefined }));
    }
  };

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (!isAllowedResourceFile(file)) {
        setSelectedFile(null);
        setErrors((prev) => ({
          ...prev,
          fileOrUrl: RESOURCE_ALLOWED_ERROR_MESSAGE,
        }));
        return;
      }
      setSelectedFile(file);
      setExistingFileName(null);
      setErrors((prev) => ({ ...prev, fileOrUrl: undefined }));
    }
  }, []);

  const getAcceptedExtensions = (): string => {
    switch (materialCategory) {
      case "POWERPOINT_PRESENTATION":
        return RESOURCE_FILE_ACCEPT_TRAINING;
      default:
        return RESOURCE_FILE_ACCEPT_STANDARD;
    }
  };

  const resetFormForNextResource = () => {
    setIsTitleCustomized(false);
    setTitle(
      getDefaultResourceTitle(
        materialCategory,
        resolveScopeTitle(materialCategory, selectedThematicAreaId, selectedModuleId)
      )
    );
    setDescription("");
    setSelectedFile(null);
    setExistingFileName(null);
    setExternalUrl("");
    setTrainingUploadMethod("file");
    setChecklistItems(DEFAULT_OSCE_PRESETS);
    setErrors({});
    setPage(1);
  };

  // Final Form Submission
  const saveResourceSubmission = async (closeAfterSave: boolean) => {
    if (!validatePage2()) return;

    setIsSubmitting(true);
    setServerError(null);

    try {
      const isAreaOnly = isThematicAreaOnlyCategory(materialCategory);
      const linkedModule = availableModules.find(
        (mod) => String(mod.id) === String(selectedModuleId)
      );
      const effectiveThematicAreaId =
        Number(selectedThematicAreaId) ||
        Number(getModuleThematicAreaId(linkedModule)) ||
        1;
      const effectiveModuleId =
        !isAreaOnly && selectedModuleId ? Number(selectedModuleId) : undefined;
      const effectiveProcedure =
        selectedTopicId === "__custom__"
          ? customTopicName.trim()
          : procedureName.trim() || title.trim();

      if (materialCategory === "PRACTICAL_ASSESSMENT") {
        if (!effectiveModuleId) {
          throw new Error("Select a learning module for this practical assessment.");
        }

        const referenceFileId = selectedFile
          ? await uploadChecklistReferenceFile(selectedFile)
          : undefined;

        const createdChecklist = await createPracticalChecklist({
          thematic_area_id: Number(effectiveThematicAreaId),
          module_id: Number(effectiveModuleId),
          procedure: effectiveProcedure,
          title: title.trim(),
          description: description.trim() || undefined,
          reference_file_id: referenceFileId,
          items: checklistItems.map((item) => ({
            item_text: item.item_text.trim(),
            is_required: true,
            is_critical: item.is_critical,
            weight: item.weight,
          })),
        });

        const syntheticResource: AdminResource = {
          id: `chk-${createdChecklist.id}`,
          title: createdChecklist.title,
          description:
            createdChecklist.description ||
            `Practical checklist: ${createdChecklist.procedure} (${createdChecklist.items.length} steps)`,
          type: "document",
          url: referenceFileId ? `/api/v1/uploads/${referenceFileId}/content` : "",
          fileId: referenceFileId,
          thematicAreaId: createdChecklist.thematic_area_id,
          moduleId: createdChecklist.module_id ?? effectiveModuleId,
          category: "PRACTICAL_ASSESSMENT",
          isRequired: false,
          createdAt: createdChecklist.created_at || new Date().toISOString(),
          updatedAt:
            createdChecklist.updated_at ||
            createdChecklist.created_at ||
            new Date().toISOString(),
        };

        onSuccess(syntheticResource);
        if (closeAfterSave) {
          onOpenChange(false);
        } else {
          setAddedResourcesCount((c) => c + 1);
          resetFormForNextResource();
        }
      } else {
        const targetCategory = materialCategory as LearningMaterialCategory;
        const isUsingTrainingLink =
          materialCategory === "POWERPOINT_PRESENTATION" && trainingUploadMethod === "link";

        const resourceFile = isUsingTrainingLink
          ? undefined
          : selectedFile || undefined;

        const detectedBackend = detectBackendResourceType(resourceType, resourceFile);
        const effectiveType: AdminResourceType = isUsingTrainingLink
          ? /youtube\.com|youtu\.be|vimeo\.com/i.test(externalUrl.trim())
            ? "video"
            : "link"
          : detectedBackend === "pdf"
            ? "document"
            : detectedBackend;

        if (isEditing && resource) {
          const updated = await updateResource(resource.id, {
            title: title.trim(),
            description: description.trim() || undefined,
            type: effectiveType,
            url: isUsingTrainingLink ? externalUrl.trim() : undefined,
            file: resourceFile,
            moduleId: isAreaOnly ? null : effectiveModuleId,
            thematicAreaId: effectiveThematicAreaId,
            category: targetCategory,
            isRequired: targetCategory !== "FACILITATOR_GUIDE",
          });
          onSuccess(updated);
          onOpenChange(false);
        } else {
          const created = await createResource({
            title: title.trim(),
            description: description.trim() || undefined,
            type: effectiveType,
            url: isUsingTrainingLink ? externalUrl.trim() : undefined,
            file: resourceFile,
            moduleId: effectiveModuleId,
            thematicAreaId: effectiveThematicAreaId,
            category: targetCategory,
            isRequired: targetCategory !== "FACILITATOR_GUIDE",
          });
          onSuccess(created);
          if (closeAfterSave) {
            onOpenChange(false);
          } else {
            setAddedResourcesCount((c) => c + 1);
            resetFormForNextResource();
          }
        }
      }
    } catch (err: any) {
      console.warn("Resource creation failed:", err);
      setServerError(err?.message || "An error occurred while saving the clinical resource.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveResourceSubmission(true);
  };

  const totalPoints = checklistItems.reduce((acc, i) => acc + (Number(i.weight) || 0), 0);
  const totalCritical = checklistItems.filter((i) => i.is_critical).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-3xl md:max-w-4xl lg:max-w-5xl p-0 bg-white border border-gray-100 shadow-2xl rounded-2xl overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Modal Header */}
        <DialogHeader className="p-5 sm:p-6 bg-gray-50/90 border-b border-gray-100 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#194611] flex items-center justify-center shrink-0">
                {materialCategory === "PRACTICAL_ASSESSMENT" ? (
                  <ClipboardCheck className="w-5 h-5 text-rose-600" />
                ) : materialCategory === "FACILITATOR_GUIDE" ? (
                  <ShieldAlert className="w-5 h-5 text-amber-600" />
                ) : materialCategory === "POWERPOINT_PRESENTATION" ? (
                  <FileText className="w-5 h-5 text-purple-600" />
                ) : (
                  <BookOpen className="w-5 h-5 text-[#194611]" />
                )}
              </div>
              <div>
                <DialogTitle className="text-lg font-bold text-gray-900">
                  {isEditing
                    ? "Edit Resource"
                    : materialCategory === "PRACTICAL_ASSESSMENT"
                    ? "Add Practical Assessment"
                    : materialCategory === "POWERPOINT_PRESENTATION"
                    ? "Add Training Material"
                    : materialCategory === "FACILITATOR_GUIDE"
                    ? "Add Facilitator Guide"
                    : "Add Participant Manual"}
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500 mt-0.5">
                  Participant Manual &amp; Facilitator Guide attach directly to a Thematic Area; Training Material &amp; Practical Assessment attach under a Learning Module.
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px] font-semibold",
                  materialCategory === "PRACTICAL_ASSESSMENT" ||
                    materialCategory === "POWERPOINT_PRESENTATION"
                    ? "bg-purple-50 text-purple-800 border-purple-200"
                    : "bg-emerald-50 text-[#194611] border-emerald-200"
                )}
              >
                {materialCategory === "PRACTICAL_ASSESSMENT" ||
                materialCategory === "POWERPOINT_PRESENTATION"
                  ? "Module-Specific Scope"
                  : "Course-Wide Scope"}
              </Badge>
              <Badge variant="outline" className="text-[10px] bg-white text-gray-700 border-gray-200">
                Page {page} of 2
              </Badge>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Form Body */}
        {page === 1 ? (
          <form onSubmit={handleProceedToNextPage} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {serverError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{serverError}</span>
              </div>
            )}

            {/* CATEGORY SELECTOR PLACED RIGHT AT THE VERY TOP */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-bold text-gray-900 uppercase tracking-wider block">
                  Resource Category <span className="text-red-500">*</span>
                </Label>
                <span className="text-[11px] text-gray-500">
                  Thematic Area Level vs Module Level
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {/* 1. PARTICIPANT_MANUAL */}
                <div
                  onClick={() => handleCategoryChange("PARTICIPANT_MANUAL")}
                  className={cn(
                    "p-3 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between select-none text-left min-h-[96px]",
                    materialCategory === "PARTICIPANT_MANUAL"
                      ? "border-[#194611] bg-emerald-50/60 shadow-2xs"
                      : "border-gray-200 hover:border-gray-300 bg-white"
                  )}
                >
                  <BookOpen className="w-4 h-4 text-[#194611]" />
                  <div className="mt-2">
                    <p className="text-[11px] font-bold text-gray-900 leading-tight">Participant Manual</p>
                    <p className="text-[9px] text-[#194611] font-semibold mt-0.5 leading-none">Thematic Area • Pre-Exam Ref</p>
                  </div>
                </div>

                {/* 2. FACILITATOR_GUIDE */}
                <div
                  onClick={() => handleCategoryChange("FACILITATOR_GUIDE")}
                  className={cn(
                    "p-3 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between select-none text-left min-h-[96px]",
                    materialCategory === "FACILITATOR_GUIDE"
                      ? "border-amber-600 bg-amber-50/60 shadow-2xs"
                      : "border-gray-200 hover:border-gray-300 bg-white"
                  )}
                >
                  <ShieldAlert className="w-4 h-4 text-amber-700" />
                  <div className="mt-2">
                    <p className="text-[11px] font-bold text-gray-900 leading-tight">Facilitator Guide</p>
                    <p className="text-[9px] text-amber-800 font-bold mt-0.5 leading-none">Thematic Area • Mentor Only</p>
                  </div>
                </div>

                {/* 3. POWERPOINT_PRESENTATION */}
                <div
                  onClick={() => handleCategoryChange("POWERPOINT_PRESENTATION")}
                  className={cn(
                    "p-3 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between select-none text-left min-h-[96px]",
                    materialCategory === "POWERPOINT_PRESENTATION"
                      ? "border-purple-600 bg-purple-50/60 shadow-2xs"
                      : "border-gray-200 hover:border-gray-300 bg-white"
                  )}
                >
                  <FileText className="w-4 h-4 text-purple-700" />
                  <div className="mt-2">
                    <p className="text-[11px] font-bold text-gray-900 leading-tight">Training Material</p>
                    <p className="text-[9px] text-purple-700 font-semibold mt-0.5 leading-none">Under Module • Course Content</p>
                  </div>
                </div>

                {/* 4. PRACTICAL_ASSESSMENT */}
                <div
                  onClick={() => handleCategoryChange("PRACTICAL_ASSESSMENT")}
                  className={cn(
                    "p-3 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between select-none text-left min-h-[96px]",
                    materialCategory === "PRACTICAL_ASSESSMENT"
                      ? "border-rose-600 bg-rose-50/60 shadow-2xs"
                      : "border-gray-200 hover:border-gray-300 bg-white"
                  )}
                >
                  <ClipboardCheck className="w-4 h-4 text-rose-700" />
                  <div className="mt-2">
                    <p className="text-[11px] font-bold text-gray-900 leading-tight">Practical Assessment</p>
                    <p className="text-[9px] text-rose-700 font-bold mt-0.5 leading-none">Under Module • Skill Checklist</p>
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-gray-500">
                Note: Theoretical Exam (Pre-Test &amp; Post-Test) is managed at the Thematic Area level using{" "}
                <span className="font-semibold text-gray-700">Manage Exams</span> in Learning Materials.
              </p>
            </div>

            {/* ASSOCIATED THEMATIC AREA SELECTOR (REQUIRED FOR ALL CATEGORIES) */}
            <div className="space-y-1.5 pt-1">
              <Label htmlFor="res-thematic-area" className="text-xs font-semibold text-gray-700">
                Associated Thematic Area <span className="text-red-500">*</span>
              </Label>
              <select
                id="res-thematic-area"
                value={selectedThematicAreaId}
                onChange={(e) => {
                  const nextAreaId = e.target.value;
                  setSelectedThematicAreaId(nextAreaId);
                  const matchingMods = nextAreaId
                    ? availableModules.filter((m) => getModuleThematicAreaId(m) === String(nextAreaId))
                    : availableModules;
                  const nextModId = matchingMods[0] ? String(matchingMods[0].id) : "";
                  setSelectedModuleId(nextModId);
                  if (!isEditing && (!isTitleCustomized || !title.trim())) {
                    setTitle(
                      getDefaultResourceTitle(
                        materialCategory,
                        resolveScopeTitle(materialCategory, nextAreaId, nextModId)
                      )
                    );
                  }
                  if (errors.thematicAreaId) {
                    setErrors((prev) => ({ ...prev, thematicAreaId: undefined, moduleId: undefined }));
                  }
                }}
                className={cn(
                  "h-10 w-full rounded-md border border-gray-200 bg-white px-3 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]",
                  errors.thematicAreaId && "border-red-500 focus:ring-red-500"
                )}
              >
                <option value="">Select a thematic area...</option>
                {availableThematicAreas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.code ? `[${area.code}] ` : ""}
                    {area.name}
                  </option>
                ))}
              </select>
              {errors.thematicAreaId && (
                <p className="text-[11px] font-medium text-red-600">{errors.thematicAreaId}</p>
              )}
            </div>

            {/* SCOPE BANNER FOR THEMATIC-AREA-LEVEL RESOURCES OR MODULE SELECTOR FOR MODULE-LEVEL RESOURCES */}
            {isThematicAreaOnlyCategory(materialCategory) ? (
              <div
                className={cn(
                  "flex items-start gap-2.5 p-3 rounded-xl border text-xs",
                  materialCategory === "FACILITATOR_GUIDE"
                    ? "bg-amber-50/80 border-amber-200 text-amber-950"
                    : "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                )}
              >
                {materialCategory === "FACILITATOR_GUIDE" ? (
                  <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
                ) : (
                  <Layers className="w-4 h-4 shrink-0 text-[#194611] mt-0.5" />
                )}
                <div>
                  <p className="font-bold">
                    {materialCategory === "FACILITATOR_GUIDE"
                      ? "Thematic Area Level • Mentor Only (Hidden from Mentees)"
                      : "Thematic Area Level Placement"}
                  </p>
                  <p
                    className={cn(
                      "text-[11px] mt-0.5",
                      materialCategory === "FACILITATOR_GUIDE"
                        ? "text-amber-800"
                        : "text-emerald-800"
                    )}
                  >
                    {materialCategory === "PARTICIPANT_MANUAL"
                      ? "Participant Manual attaches directly to the selected Thematic Area and appears in that Thematic Area card."
                      : "Facilitator Guide attaches directly to the selected Thematic Area for preceptor use and is hidden from mentees."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 pt-1">
                <Label htmlFor="res-module" className="text-xs font-semibold text-gray-700">
                  Associated Learning Module <span className="text-red-500">*</span>
                </Label>
                <select
                  id="res-module"
                  value={selectedModuleId}
                  onChange={(e) => {
                    const nextModId = e.target.value;
                    setSelectedModuleId(nextModId);
                    if (!isEditing && (!isTitleCustomized || !title.trim())) {
                      const modTitle = availableModules.find(
                        (m) => String(m.id) === String(nextModId)
                      )?.title;
                      setTitle(getDefaultResourceTitle(materialCategory, modTitle));
                    }
                    if (errors.moduleId) setErrors((prev) => ({ ...prev, moduleId: undefined }));
                  }}
                  className={cn(
                    "h-10 w-full rounded-md border border-gray-200 bg-white px-3 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]",
                    errors.moduleId && "border-red-500 focus:ring-red-500"
                  )}
                >
                  <option value="">
                    {selectedThematicAreaId
                      ? "Select a learning module under this thematic area..."
                      : "Select a learning module..."}
                  </option>
                  {(selectedThematicAreaId
                    ? availableModules.filter(
                        (mod) => getModuleThematicAreaId(mod) === String(selectedThematicAreaId)
                      )
                    : availableModules
                  ).map((mod) => (
                    <option key={mod.id} value={mod.id}>
                      #{mod.id} - {mod.title}
                    </option>
                  ))}
                </select>
                {selectedThematicAreaId &&
                  availableModules.filter(
                    (mod) => getModuleThematicAreaId(mod) === String(selectedThematicAreaId)
                  ).length === 0 && (
                    <p className="text-[11px] text-amber-700 font-medium">
                      No learning modules exist under this thematic area yet. Create a module first before attaching a Training Material or Practical Assessment.
                    </p>
                  )}
                {errors.moduleId && (
                  <p className="text-[11px] font-medium text-red-600">{errors.moduleId}</p>
                )}
              </div>
            )}

            {/* DYNAMIC FIELDS CONDITIONALLY RENDERED */}
            <div className="pt-2 border-t border-gray-100 space-y-4">

              {/* CASE 3: PRACTICAL ASSESSMENT (LINKED TO SPECIFIC TOPIC/RESOURCE UNDER MODULE) */}
              {materialCategory === "PRACTICAL_ASSESSMENT" && (
                <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-rose-900 text-xs font-bold">
                      <ClipboardCheck className="w-4 h-4 text-rose-700" />
                      <span>Topic / Resource Practical Skill Scope</span>
                    </div>
                    <Badge className="bg-rose-600 text-white text-[9px]">Assessment Checklist</Badge>
                  </div>

                  {/* Topic / Resource under the Module */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-gray-800">
                      Evaluate Topic / Resource under this Module <span className="text-red-500">*</span>
                    </Label>
                    <select
                      value={selectedTopicId}
                      onChange={(e) => handleTopicChange(e.target.value)}
                      className="h-9 w-full rounded-md border border-gray-200 bg-white px-3 text-xs"
                    >
                      <option value="">Select topic/resource under this module...</option>
                      {moduleTopics.map((topic) => (
                        <option key={topic.id} value={topic.title}>
                          Topic: {topic.title}
                        </option>
                      ))}
                      <option value="__custom__">+ Custom Clinical Topic / Procedure...</option>
                    </select>
                    <p className="text-[10px] text-gray-500">
                      Links this practical checklist to the specific topic or skill taught in this module.
                    </p>
                  </div>

                  {/* Custom Procedure Input if selected or no existing topic picked */}
                  {(selectedTopicId === "__custom__" || moduleTopics.length === 0) && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-gray-800">
                        Clinical Procedure / Practical Skill Name <span className="text-red-500">*</span>
                      </Label>
                      <Input
                        type="text"
                        placeholder="e.g., Active Management of Third Stage of Labor (AMTSL)"
                        value={selectedTopicId === "__custom__" ? customTopicName : procedureName}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (selectedTopicId === "__custom__") setCustomTopicName(val);
                          setProcedureName(val);
                          if (errors.procedure) setErrors((prev) => ({ ...prev, procedure: undefined }));
                        }}
                        className="h-9 text-xs bg-white"
                      />
                      {errors.procedure && (
                        <p className="text-[11px] font-medium text-red-600">{errors.procedure}</p>
                      )}
                    </div>
                  )}

                  {/* Benchmark Level */}
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-gray-800">
                      Target Competency Benchmark
                    </Label>
                    <select
                      value={practicalBenchmark}
                      onChange={(e) => setPracticalBenchmark(e.target.value)}
                      className="h-9 w-full rounded-md border border-gray-200 bg-white px-3 text-xs"
                    >
                      <option value="Level 1 (Novice)">Level 1 (Novice)</option>
                      <option value="Level 2 (Advanced Beginner)">Level 2 (Advanced Beginner)</option>
                      <option value="Level 3 (Competent Benchmark)">Level 3 (Competent — National Benchmark)</option>
                      <option value="Level 4 (Proficient)">Level 4 (Proficient)</option>
                      <option value="Level 5 (Master / Expert)">Level 5 (Master / Expert)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Title Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="res-title" className="text-xs font-semibold text-gray-700">
                    {materialCategory === "PRACTICAL_ASSESSMENT"
                      ? "Checklist Title"
                      : "Resource Title"}{" "}
                    <span className="text-red-500">*</span>
                  </Label>
                  {isTitleCustomized && !isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        const linkedModTitle = availableModules.find(
                          (m) => String(m.id) === String(selectedModuleId)
                        )?.title;
                        setIsTitleCustomized(false);
                        setTitle(getDefaultResourceTitle(materialCategory, linkedModTitle));
                      }}
                      className="text-[11px] font-semibold text-[#194611] hover:underline cursor-pointer"
                    >
                      Reset to category default
                    </button>
                  )}
                </div>
                <Input
                  id="res-title"
                  placeholder="e.g., Postpartum Hemorrhage Clinical Guidelines"
                  value={title}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setTitle(nextVal);
                    setIsTitleCustomized(nextVal.trim().length > 0);
                    if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                  }}
                  className={cn(
                    "h-10 text-sm bg-white border-gray-200 focus-visible:ring-[#194611]",
                    errors.title && "border-red-300 focus-visible:ring-red-400"
                  )}
                />
                {errors.title && (
                  <p className="text-[11px] font-medium text-red-600">{errors.title}</p>
                )}
              </div>

              {/* Description Input */}
              <div className="space-y-1.5">
                <Label htmlFor="res-desc" className="text-xs font-semibold text-gray-700">
                  Instructions / Guidance (Optional)
                </Label>
                <Textarea
                  id="res-desc"
                  rows={2}
                  placeholder="Instructions for preceptors and mentees..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="text-xs bg-white border-gray-200 focus-visible:ring-[#194611]"
                />
              </div>

              {/* Required Completion Checkbox */}
              {materialCategory !== "PRACTICAL_ASSESSMENT" && (
                <label
                  className={cn(
                    "flex items-center gap-2 text-xs text-gray-800 cursor-pointer pt-1",
                    materialCategory === "FACILITATOR_GUIDE" &&
                      "opacity-60 cursor-not-allowed"
                  )}
                >
                  <input
                    type="checkbox"
                    checked={materialCategory === "FACILITATOR_GUIDE" ? false : isRequired}
                    disabled={materialCategory === "FACILITATOR_GUIDE"}
                    onChange={(e) => setIsRequired(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-[#194611] focus:ring-[#194611]"
                  />
                  <span>Required for mentee module completion</span>
                </label>
              )}
            </div>

            {/* Modal Footer Page 1 */}
            <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="h-10 px-4 text-xs font-medium rounded-xl border-gray-200 text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="h-10 px-5 text-xs font-semibold rounded-xl bg-[#194611] hover:bg-[#14380e] text-white shadow-xs cursor-pointer flex items-center gap-2"
              >
                <span>
                  {materialCategory === "PRACTICAL_ASSESSMENT"
                    ? "Continue to Practical Assessment Checklist"
                    : "Continue to File Upload"}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </form>
        ) : (
          /* PAGE 2: TAILORED NEXT PAGE (DOCUMENT UPLOAD OR OSCE CHECKLIST BUILDER) */
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {serverError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{serverError}</span>
              </div>
            )}

            {/* Top Bar on Page 2 */}
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPage(1)}
                className="text-xs text-gray-600 hover:text-gray-900 h-8 px-2 -ml-2"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                Category & Metadata
              </Button>

              <Badge className="bg-[#194611] text-white text-[10px]">
                {materialCategory.replace(/_/g, " ")}
              </Badge>
            </div>

            {/* VIEW 1: OSCE PRACTICAL CHECKLIST BUILDER */}
            {materialCategory === "PRACTICAL_ASSESSMENT" ? (
              <div className="space-y-4">
                {/* Header with Procedure & Presets */}
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <p className="text-xs font-bold text-rose-950">
                      Topic: {selectedTopicId === "__custom__" ? customTopicName : procedureName}
                    </p>
                    <p className="text-[11px] text-rose-800">
                      Benchmark: {practicalBenchmark}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleLoadPresets}
                    className="bg-white border-rose-300 text-rose-900 hover:bg-rose-100 text-xs h-7"
                  >
                    <Sparkles className="w-3.5 h-3.5 mr-1 text-rose-600" />
                    Load Standard Midwifery Steps
                  </Button>
                </div>

                {/* Summary Metrics */}
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-gray-50 rounded-lg border text-center text-xs">
                    <div>
                      <span className="text-[10px] text-gray-500">Steps:</span>{" "}
                      <strong>{checklistItems.length}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-500">Total Points:</span>{" "}
                      <strong className="text-emerald-800">{totalPoints} pts</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-500">Critical:</span>{" "}
                      <strong className="text-amber-800">{totalCritical}</strong>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Badge
                      variant="outline"
                      className="bg-white text-[10px] font-semibold text-[#194611] border-emerald-200"
                    >
                      Composite Score Breakdown: Theory Weight + Practical Weight = 100%
                    </Badge>
                  </div>
                </div>

                {/* Steps List */}
                <div className="space-y-2.5">
                  {checklistItems.map((item, index) => (
                    <div
                      key={item.id}
                      className={cn(
                        "p-3 rounded-xl border space-y-2",
                        item.is_critical ? "bg-amber-50/50 border-amber-300" : "bg-white border-gray-200"
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-gray-200 text-gray-800 text-[11px] font-bold flex items-center justify-center shrink-0 mt-1">
                          {index + 1}
                        </span>
                        <div className="flex-1 space-y-2">
                          <Textarea
                            rows={2}
                            placeholder={`Step ${index + 1}: e.g. Prepares sterile instruments and sterile gloves...`}
                            value={item.item_text}
                            onChange={(e) =>
                              handleUpdateChecklistItem(item.id, "item_text", e.target.value)
                            }
                            className="text-xs bg-white"
                          />

                          <div className="flex items-center justify-between gap-3 pt-1">
                            <div className="flex items-center gap-3">
                              <div className="flex items-center gap-1">
                                <span className="text-[11px] text-gray-600">Points:</span>
                                <Input
                                  type="number"
                                  min="1"
                                  max="100"
                                  value={item.weight}
                                  onChange={(e) =>
                                    handleUpdateChecklistItem(
                                      item.id,
                                      "weight",
                                      Number(e.target.value) || 0
                                    )
                                  }
                                  className="h-7 w-16 text-xs text-center bg-white"
                                />
                              </div>

                              <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={item.is_critical}
                                  onChange={(e) =>
                                    handleUpdateChecklistItem(item.id, "is_critical", e.target.checked)
                                  }
                                  className="h-3.5 w-3.5 rounded border-amber-400 text-amber-600"
                                />
                                <span
                                  className={cn(
                                    item.is_critical ? "text-amber-900 font-bold" : "text-gray-600"
                                  )}
                                >
                                  Critical Step (Must Pass)
                                </span>
                              </label>
                            </div>

                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveChecklistRow(item.id)}
                              className="text-gray-400 hover:text-red-600 text-xs h-6 px-1.5"
                            >
                              <Trash2 className="w-3 h-3 mr-1" />
                              Remove
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAddChecklistRow}
                    className="w-full border-dashed border-gray-300 text-xs text-gray-700 h-8"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1 text-[#194611]" />
                    Add Checklist Step
                  </Button>
                </div>
              </div>
            ) : (
              /* VIEW 2: TAILORED DOCUMENT / PRESENTATION / EXAM UPLOAD */
              <div className="space-y-4">
                {addedResourcesCount > 0 && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-[#194611] text-xs flex items-center gap-2 font-medium">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {addedResourcesCount} {addedResourcesCount === 1 ? "resource" : "resources"} saved in this session. Add another or click Publish & Finish.
                    </span>
                  </div>
                )}

                {materialCategory === "FACILITATOR_GUIDE" && (
                  <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-amber-950 text-xs flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Mentor Only — This guide will be hidden from mentees.</span>
                  </div>
                )}

                {materialCategory === "POWERPOINT_PRESENTATION" && (
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-gray-800">
                      Upload Method <span className="text-red-500">*</span>
                    </Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setTrainingUploadMethod("file");
                          setErrors((prev) => ({ ...prev, fileOrUrl: undefined }));
                        }}
                        className={cn(
                          "p-3 rounded-xl border-2 text-left transition cursor-pointer flex items-start gap-2.5",
                          trainingUploadMethod === "file"
                            ? "border-[#194611] bg-emerald-50/60"
                            : "border-gray-200 bg-white hover:border-gray-300"
                        )}
                      >
                        <UploadCloud className="w-4 h-4 text-[#194611] shrink-0 mt-0.5" />
                        <div>
                          <div className="text-xs font-bold text-gray-900">Upload File</div>
                          <p className="text-[11px] text-gray-500">
                            Slides (.ppt/.pptx), PDF, Video (.mp4), or Audio
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTrainingUploadMethod("link");
                          setErrors((prev) => ({ ...prev, fileOrUrl: undefined }));
                        }}
                        className={cn(
                          "p-3 rounded-xl border-2 text-left transition cursor-pointer flex items-start gap-2.5",
                          trainingUploadMethod === "link"
                            ? "border-[#194611] bg-emerald-50/60"
                            : "border-gray-200 bg-white hover:border-gray-300"
                        )}
                      >
                        <ExternalLink className="w-4 h-4 text-purple-700 shrink-0 mt-0.5" />
                        <div>
                          <div className="text-xs font-bold text-gray-900">Video / External Link</div>
                          <p className="text-[11px] text-gray-500">
                            YouTube, Vimeo, or external clinical training link
                          </p>
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {materialCategory === "POWERPOINT_PRESENTATION" && trainingUploadMethod === "link" ? (
                  <div className="space-y-2">
                    <Label htmlFor="res-external-url" className="text-xs font-bold text-gray-800">
                      Training Video / External URL <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative">
                      <Video className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
                      <Input
                        id="res-external-url"
                        type="url"
                        value={externalUrl}
                        onChange={(e) => {
                          setExternalUrl(e.target.value);
                          if (errors.fileOrUrl) setErrors((prev) => ({ ...prev, fileOrUrl: undefined }));
                        }}
                        placeholder="https://www.youtube.com/watch?v=..."
                        className={cn(
                          "pl-9 h-10 text-sm bg-white",
                          errors.fileOrUrl
                            ? "border-red-400 focus-visible:ring-red-400"
                            : "border-gray-200 focus-visible:ring-[#194611]"
                        )}
                      />
                    </div>
                    {errors.fileOrUrl && (
                      <p className="text-[11px] font-medium text-red-600">{errors.fileOrUrl}</p>
                    )}
                  </div>
                ) : (
                /* Upload Area */
                <div className="space-y-2">
                  <Label className="text-xs font-bold text-gray-800">
                    Upload{" "}
                    {materialCategory === "POWERPOINT_PRESENTATION"
                      ? "Training Materials (Slides, Video, or Audio)"
                      : "Document"}{" "}
                    <span className="text-red-500">*</span>
                  </Label>

                  <input
                    type="file"
                    ref={fileInputRef}
                    accept={getAcceptedExtensions()}
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  {!selectedFile && !existingFileName ? (
                    <div
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={cn(
                        "border-2 border-dashed rounded-xl p-6 text-center transition cursor-pointer flex flex-col items-center justify-center gap-2",
                        isDragOver
                          ? "border-[#194611] bg-emerald-50/70"
                          : errors.fileOrUrl
                          ? "border-red-400 bg-red-50/20"
                          : "border-gray-300 bg-gray-50/50 hover:bg-gray-100/60"
                      )}
                    >
                      <UploadCloud className="w-8 h-8 text-[#194611]" />
                      <div>
                        <p className="text-xs font-semibold text-gray-900">
                          Click to browse or drag and drop file here
                        </p>
                        <p className="text-[10px] text-gray-500 mt-0.5">
                          {materialCategory === "POWERPOINT_PRESENTATION"
                            ? "PPT, PPTX, PDF, Video, or Audio files"
                            : "PDF or PowerPoint (.ppt, .pptx) files"}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-5 h-5 text-[#194611] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-900 truncate">
                            {selectedFile?.name || existingFileName}
                          </p>
                          {selectedFile && (
                            <p className="text-[10px] text-gray-500">
                              {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => fileInputRef.current?.click()}
                          className="h-7 text-[11px] border-gray-300"
                        >
                          Change
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setSelectedFile(null);
                            setExistingFileName(null);
                          }}
                          className="h-7 w-7 text-gray-400 hover:text-red-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  )}

                  {errors.fileOrUrl && (
                    <p className="text-[11px] font-medium text-red-600">{errors.fileOrUrl}</p>
                  )}
                </div>
                )}
              </div>
            )}

            {serverError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{serverError}</span>
              </div>
            )}

            {/* Modal Footer Page 2 */}
            <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPage(1)}
                className="h-10 px-4 text-xs font-medium rounded-xl border-gray-200 text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                Back to Metadata
              </Button>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onOpenChange(false)}
                  className="h-10 px-3 text-xs text-gray-500 cursor-pointer"
                >
                  {addedResourcesCount > 0 ? "Done & Close" : "Cancel"}
                </Button>
                {!isEditing && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={() => void saveResourceSubmission(false)}
                    className="h-10 px-4 text-xs font-semibold rounded-xl border-[#194611] text-[#194611] hover:bg-emerald-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Save & Add Another
                  </Button>
                )}
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-10 px-5 text-xs font-semibold rounded-xl bg-[#194611] hover:bg-[#14380e] text-white shadow-xs cursor-pointer flex items-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Publishing...</span>
                    </>
                  ) : materialCategory === "PRACTICAL_ASSESSMENT" ? (
                    <>
                      <span>Save & Publish Practical Checklist</span>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      <span>{isEditing ? "Save Changes" : "Publish Resource & Finish"}</span>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </>
                  )}
                </Button>
              </div>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
