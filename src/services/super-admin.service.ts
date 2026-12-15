import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import type { LearningModule, ModuleContent } from "@/types/learning";
import type {
  LearningExaminationStage,
  LearningMaterialCategory,
} from "@/types/resource";
import {
  createResource,
  deleteResource,
  detectBackendResourceType,
  updateResource,
} from "@/services/resources.service";
import {
  normalizeLearningModule,
  normalizeModuleContent,
} from "@/services/learning.service";

export interface CreateModulePayload {
  title: string;
  description: string;
  thematicAreaId?: string | number;
  status?: "published" | "draft" | "archived" | string;
  isPublished?: boolean;
  isAuthorized?: boolean;
  order?: number;
}

export interface AddContentPayload {
  title: string;
  type: "pdf" | "video" | "audio" | "link" | "document" | "file" | string;
  description?: string;
  url?: string;
  file?: File;
  fileId?: number | string;
  order?: number;
  isRequired?: boolean;
  isPublished?: boolean;
  isAuthorized?: boolean;
  category?: LearningMaterialCategory;
  examinationStage?: LearningExaminationStage;
  thematicAreaId?: string | number;
}

export interface CreateModuleResult {
  success: boolean;
  moduleId: string | number;
  module: LearningModule;
  message?: string;
}

export interface AddContentResult {
  success: boolean;
  contentId: string | number;
  content: ModuleContent;
  message?: string;
}

/**
 * POST /api/v1/learning/modules
 * Creates a new learning module in the platform database.
 * Sets isPublished: true and isAuthorized: true when status is "published" so mentors can be assigned.
 */
export async function createModule(
  payload: CreateModulePayload
): Promise<CreateModuleResult> {
  if (!payload.title || !payload.title.trim()) {
    throw new Error("Module title is required.");
  }
  if (!payload.description || !payload.description.trim()) {
    throw new Error("Module description is required.");
  }

  const numericAreaId = payload.thematicAreaId
    ? Number(payload.thematicAreaId) || payload.thematicAreaId
    : undefined;

  const targetStatus = payload.status || "published";
  const isPublished = targetStatus === "published";

  const requestBody = {
    title: payload.title.trim(),
    description: payload.description.trim(),
    thematic_area_id: numericAreaId,
    thematicAreaId: numericAreaId,
    status: targetStatus,
    isPublished,
    isAuthorized: isPublished,
    order: payload.order ?? 1,
  };

  try {
    const res = await apiClient.post<any>(ENDPOINTS.LEARNING.BASE, requestBody);
    const rawData = res?.data ?? res;
    const moduleId =
      rawData?.id ?? rawData?.moduleId ?? rawData?.module_id ?? Date.now();

    const normalized = normalizeLearningModule({
      ...rawData,
      id: moduleId,
      title: payload.title.trim(),
      description: payload.description.trim(),
      thematic_area_id: numericAreaId,
      status: targetStatus,
      isPublished,
      isAuthorized: isPublished,
    });

    return {
      success: true,
      moduleId,
      module: normalized,
      message: "Module created successfully",
    };
  } catch (error: any) {
    console.error("Live API module creation failed:", error?.message || error);
    throw error;
  }
}

/**
 * POST /api/v1/learning/modules/{moduleId}/contents
 * Attaches a learning resource (PDF, Video, Audio, Link) to an existing module.
 */
export async function addContent(
  moduleId: string | number,
  payload: AddContentPayload
): Promise<AddContentResult> {
  if (!moduleId) {
    throw new Error("moduleId is required to attach material.");
  }
  if (!payload.title || !payload.title.trim()) {
    throw new Error("Material title is required.");
  }

  const trimmedUrl = payload.url?.trim() || "";
  if (payload.type === "link" && !trimmedUrl) {
    throw new Error("A valid URL is required for external link resources.");
  }
  if (!payload.category) {
    throw new Error("A learning material category is required.");
  }

  try {
    if (payload.category === "PRACTICAL_ASSESSMENT") {
      throw new Error(
        "Practical Assessments should be created via POST /api/v1/practical-checklists with module_id."
      );
    }

    const backendCategory = payload.category;
    const isCourseWideCategory =
      backendCategory === "PARTICIPANT_MANUAL" ||
      backendCategory === "FACILITATOR_GUIDE";

    // Detect actual file type from uploaded file to prevent MIME type mismatch errors on the backend
    const resolvedInputType =
      payload.type === "link"
        ? /youtube\.com|youtu\.be|vimeo\.com/i.test(trimmedUrl)
          ? "video"
          : "presentation"
        : payload.type;
    const detectedType = detectBackendResourceType(resolvedInputType, payload.file);

    const rawData = await createResource({
      title: payload.title.trim(),
      type: detectedType,
      description: payload.description,
      url: trimmedUrl || undefined,
      file: payload.file,
      fileId: payload.fileId,
      moduleId: isCourseWideCategory ? undefined : moduleId,
      thematicAreaId: payload.thematicAreaId,
      category: backendCategory,
      examinationStage:
        backendCategory === "EXAMINATION"
          ? payload.examinationStage || "PRETEST"
          : undefined,
      isRequired:
        backendCategory === "FACILITATOR_GUIDE" ? false : payload.isRequired,
    });
    const contentId = rawData?.id ?? Date.now();

    const normalized = normalizeModuleContent(
      {
        ...rawData,
        id: contentId,
        module_id: moduleId,
        title: payload.title.trim(),
        type: payload.type.toLowerCase(),
        description: payload.description?.trim() ?? rawData?.description,
        url: payload.url ?? rawData?.url,
        fileName: payload.file?.name ?? rawData?.fileName,
        fileSizeMb: payload.file ? payload.file.size / (1024 * 1024) : undefined,
        category: payload.category,
      },
      moduleId
    );

    return {
      success: true,
      contentId,
      content: normalized,
      message: "Learning material added successfully",
    };
  } catch (error: any) {
    console.warn("Live API resource creation failed:", error?.message || error);
    throw error;
  }
}

/**
 * PATCH or PUT /api/v1/learning/modules/{id}
 * Updates an existing learning module.
 * Sets isPublished: true and isAuthorized: true when status is "published".
 */
export async function updateModule(
  id: string | number,
  payload: Partial<CreateModulePayload>
): Promise<{ success: boolean; module?: LearningModule; message?: string }> {
  const numericId = Number(id) || id;
  const body: Record<string, any> = {};
  if (payload.title !== undefined) body.title = payload.title.trim();
  if (payload.description !== undefined) body.description = payload.description.trim();
  if (payload.status !== undefined) {
    body.status = payload.status;
    if (payload.status === "published") {
      body.isPublished = true;
      body.isAuthorized = true;
    } else if (payload.status === "draft") {
      body.isPublished = false;
    }
  }
  if (payload.thematicAreaId !== undefined) {
    const areaId = Number(payload.thematicAreaId) || payload.thematicAreaId;
    body.thematic_area_id = areaId;
    body.thematicAreaId = areaId;
  }

  try {
    const res = await apiClient
      .patch<any>(ENDPOINTS.LEARNING.DETAIL(numericId), body)
      .catch(() => apiClient.put<any>(ENDPOINTS.LEARNING.DETAIL(numericId), body));
    const raw = res?.data ?? res;
    const updatedMod = normalizeLearningModule(raw);
    return {
      success: true,
      module: updatedMod,
      message: "Module updated successfully.",
    };
  } catch (error: any) {
    console.error(`Update module #${id} failed:`, error?.message);
    throw error;
  }
}

/**
 * DELETE /api/v1/learning/modules/{id}
 * Deletes a learning module.
 */
export async function deleteModule(
  id: string | number
): Promise<{ success: boolean; message?: string }> {
  const numericId = Number(id) || id;
  try {
    const res = await apiClient.delete<any>(ENDPOINTS.LEARNING.DETAIL(numericId));
    return {
      success: true,
      message: res?.message || "Module deleted successfully.",
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Failed to delete module.";
    console.warn(`Delete module #${id} rejected:`, message);
    return {
      success: false,
      message,
    };
  }
}


/**
 * PATCH /api/v1/resources/{contentId}
 * Updates an individual resource item inside a module, including optional file replacement.
 */
export async function updateContent(
  moduleId: string | number,
  contentId: string | number,
  payload: Partial<AddContentPayload>
): Promise<{ success: boolean; content?: ModuleContent; message?: string }> {
  const trimmedUrl = payload.url?.trim();
  const isExternalLink =
    trimmedUrl &&
    /^https?:\/\//i.test(trimmedUrl) &&
    !trimmedUrl.includes("/api/v1/");

  const detectedType = payload.type
    ? detectBackendResourceType(
        payload.type === "link" && isExternalLink
          ? /youtube\.com|youtu\.be|vimeo\.com/i.test(trimmedUrl)
            ? "video"
            : "presentation"
          : payload.type,
        payload.file
      )
    : payload.file
      ? detectBackendResourceType(undefined, payload.file)
      : undefined;

  try {
    const isCourseWideCategory =
      payload.category === "PARTICIPANT_MANUAL" ||
      payload.category === "FACILITATOR_GUIDE";
    const updated = await updateResource(contentId, {
      title: payload.title?.trim(),
      description: payload.description?.trim(),
      type:
        detectedType === "pdf"
          ? "document"
          : detectedType === "presentation"
            ? "presentation"
            : detectedType,
      url: isExternalLink ? trimmedUrl : undefined,
      file: payload.file,
      moduleId: isCourseWideCategory ? null : Number(moduleId) || undefined,
      category:
        payload.category === "PRACTICAL_ASSESSMENT"
          ? undefined
          : payload.category,
      examinationStage:
        payload.category === "EXAMINATION" ? payload.examinationStage : undefined,
      isRequired: payload.isRequired,
    });

    return {
      success: true,
      content: normalizeModuleContent(
        {
          ...updated,
          module_id: moduleId,
          file_id: updated.fileId,
        },
        moduleId
      ),
      message: "Resource updated successfully.",
    };
  } catch (error: any) {
    console.error(`Update content #${contentId} failed:`, error?.message);
    throw error;
  }
}

/**
 * DELETE /api/v1/resources/{contentId}
 * Deletes an individual resource item from a module.
 */
export async function deleteContent(
  _moduleId: string | number,
  contentId: string | number
): Promise<{ success: boolean; message?: string }> {
  try {
    await deleteResource(contentId);
    return {
      success: true,
      message: "Resource deleted successfully.",
    };
  } catch (error: any) {
    console.error(`Delete content #${contentId} failed:`, error?.message);
    throw error;
  }
}
