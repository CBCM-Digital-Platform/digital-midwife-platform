"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api-client";
import type { LearningModule, ModuleContent } from "@/types/learning";
import type { MyMentee } from "@/types/my-mentee";
import type { ThematicArea } from "@/types/thematic-area";
import {
  getMenteePostTestAccessStatus,
  grantMenteePostTestAccess,
  listExams,
  type ExamSummary,
  type MenteePostTestAccessStatus,
} from "@/services/exams.service";
import {
  assignModuleResourceToMentee,
  getMenteeResourceAssignments,
  getModuleAssignedMentees,
  getModuleContents,
  getModules,
  grantModuleAccessToMentee,
  isAssessmentMaterial,
  type MenteeResourceAssignmentStatus,
  type ModuleAssignedMenteeStatus,
} from "@/services/learning.service";
import { getMyMentees } from "@/services/my-mentees.service";
import {
  getThematicAreas,
  resolveThematicAreaName,
} from "@/services/thematic-areas.service";

interface LegacyModuleExamData {
  module: LearningModule;
  preExams: ModuleContent[];
  postExams: ModuleContent[];
  trainingResources: ModuleContent[];
}

interface ThematicExamGroup {
  thematicAreaId: number; // 0 for unassigned/general fallback
  code?: string;
  name: string;
  description?: string;
  modules: LearningModule[];
  apiExams: ExamSummary[];
  legacyEntries: LegacyModuleExamData[];
}

interface TheoreticalExamsPanelProps {
  onBack: () => void;
  initialThematicAreaId?: string;
  initialStage?: "PRETEST" | "POST_TEST";
  initialMenteeId?: string;
}

function classifyExamStage(item: ModuleContent): "PRETEST" | "POST_TEST" | "UNIFIED" {
  const desc = String(item.description ?? "").toLowerCase();
  const title = String(item.title ?? "").toLowerCase();
  if (desc.includes("unified") || (title.includes("pre") && title.includes("post"))) {
    return "UNIFIED";
  }
  const stage = String(item.examinationStage ?? "").toUpperCase();
  if (stage === "POST_TEST" || title.includes("post-test") || title.includes("post exam")) {
    return "POST_TEST";
  }
  return "PRETEST";
}

export function TheoreticalExamsPanel({
  onBack,
  initialThematicAreaId,
  initialStage,
  initialMenteeId,
}: TheoreticalExamsPanelProps) {
  const [selectedAreaId, setSelectedAreaId] = useState<number | null>(() => {
    const parsed = Number(initialThematicAreaId);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  });
  const [stageTab, setStageTab] = useState<"PRETEST" | "POST_TEST">(
    initialStage === "POST_TEST" ? "POST_TEST" : "PRETEST"
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [examsApiWarning, setExamsApiWarning] = useState<string | null>(null);

  const [thematicAreas, setThematicAreas] = useState<ThematicArea[]>([]);
  const [modules, setModules] = useState<LearningModule[]>([]);
  const [apiExams, setApiExams] = useState<ExamSummary[]>([]);
  const [legacyModuleExams, setLegacyModuleExams] = useState<LegacyModuleExamData[]>([]);
  const [mentees, setMentees] = useState<MyMentee[]>([]);

  const [moduleGrantedMap, setModuleGrantedMap] = useState<
    Record<string, ModuleAssignedMenteeStatus[]>
  >({});
  const [selectedModuleByArea, setSelectedModuleByArea] = useState<Record<number, string>>({});
  const [postTestAccessMap, setPostTestAccessMap] = useState<
    Record<string, MenteePostTestAccessStatus>
  >({});
  const [menteeAssignmentsMap, setMenteeAssignmentsMap] = useState<
    Record<string, MenteeResourceAssignmentStatus[]>
  >({});

  const [grantingKey, setGrantingKey] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    let isMounted = true;

    (async () => {
      try {
        const [modulesList, menteesList, areasList, examsOutcome] = await Promise.all([
          getModules(),
          getMyMentees(),
          getThematicAreas().catch(() => [] as ThematicArea[]),
          listExams()
            .then((data) => ({ ok: true as const, data }))
            .catch((err: unknown) => ({ ok: false as const, err })),
        ]);
        if (!isMounted) return;

        setModules(modulesList);
        setMentees(menteesList);
        setThematicAreas(areasList);

        let loadedExams: ExamSummary[] = [];
        if (examsOutcome.ok) {
          loadedExams = examsOutcome.data;
          setExamsApiWarning(null);
        } else {
          const err = examsOutcome.err;
          if (err instanceof ApiError && err.status === 403) {
            setExamsApiWarning(
              "The server restricted listing /api/v1/exams for mentor accounts (403 Forbidden). You can still grant mentees module access directly from your modules below."
            );
          } else {
            setExamsApiWarning(
              err instanceof Error
                ? `Could not load centralized examinations: ${err.message}`
                : "Could not load centralized examinations."
            );
          }
        }

        // GET /api/v1/exams already scopes results to the mentor's active cycle & thematic-area assignments
        const scopedExams = loadedExams;
        setApiExams(scopedExams);

        // Preselect default starting module per thematic area
        const defaultModulesByArea: Record<number, string> = {};
        for (const mod of modulesList) {
          const areaId = Number(mod.thematicAreaId) || 0;
          if (!defaultModulesByArea[areaId]) {
            defaultModulesByArea[areaId] = String(mod.id);
          }
        }
        setSelectedModuleByArea(defaultModulesByArea);

        // Probe post-test access status across ALL scoped exam IDs (not just rows tagged POST_TEST),
        // because GET /api/v1/exams may return only one row per exam ID even after POST_TEST is imported/published.
        const uniqueExamIdsForPostProbe = Array.from(
          new Map(scopedExams.map((e) => [e.id, e])).values()
        );

        // Load granted mentees per module + legacy exam resources + mentee post-test eligibility in parallel
        const [moduleGrantPairs, contentEntries, assignmentPairs, postStatusPairs] =
          await Promise.all([
            Promise.all(
              modulesList.map(async (mod) => {
                try {
                  const assigned = await getModuleAssignedMentees(mod.id);
                  return [String(mod.id), assigned] as const;
                } catch {
                  return [String(mod.id), [] as ModuleAssignedMenteeStatus[]] as const;
                }
              })
            ),
            Promise.all(
              modulesList.map(async (mod) => {
                const contents = await getModuleContents(mod.id);
                const exams = contents.filter((c) => {
                  const cat = String(c.category ?? "").toUpperCase();
                  const title = String(c.title ?? "").toLowerCase();
                  return (
                    cat === "EXAMINATION" ||
                    cat === "PRETEST" ||
                    cat === "POST_TEST" ||
                    title.includes("course examination") ||
                    title.includes("pre-test") ||
                    title.includes("post-test")
                  );
                });
                const preExams: ModuleContent[] = [];
                const postExams: ModuleContent[] = [];
                for (const exam of exams) {
                  const kind = classifyExamStage(exam);
                  if (kind === "UNIFIED") {
                    preExams.push(exam);
                    postExams.push(exam);
                  } else if (kind === "POST_TEST") {
                    postExams.push(exam);
                  } else {
                    preExams.push(exam);
                  }
                }
                const trainingResources = contents.filter(
                  (c) =>
                    !isAssessmentMaterial(c) &&
                    String(c.category ?? "").toUpperCase() !== "ANSWER_KEY"
                );
                return {
                  module: mod,
                  preExams,
                  postExams,
                  trainingResources,
                } satisfies LegacyModuleExamData;
              })
            ),
            Promise.all(
              menteesList.map(async (m) => {
                try {
                  const items = await getMenteeResourceAssignments(m.id);
                  return [String(m.id), items] as const;
                } catch {
                  return [String(m.id), [] as MenteeResourceAssignmentStatus[]] as const;
                }
              })
            ),
            Promise.all(
              uniqueExamIdsForPostProbe.flatMap((exam) =>
                menteesList.map(async (mentee) => {
                  try {
                    const status = await getMenteePostTestAccessStatus(exam.id, mentee.id);
                    return [`${exam.id}:${mentee.id}`, status] as const;
                  } catch {
                    return null;
                  }
                })
              )
            ),
          ]);

        if (!isMounted) return;

        const nextModGrants: Record<string, ModuleAssignedMenteeStatus[]> = {};
        for (const [modId, list] of moduleGrantPairs) {
          nextModGrants[modId] = list;
        }
        setModuleGrantedMap(nextModGrants);

        setLegacyModuleExams(
          contentEntries.filter(
            (entry) => entry.preExams.length > 0 || entry.postExams.length > 0
          )
        );

        const nextAssignMap: Record<string, MenteeResourceAssignmentStatus[]> = {};
        for (const [mId, items] of assignmentPairs) {
          nextAssignMap[mId] = items;
        }
        setMenteeAssignmentsMap(nextAssignMap);

        const nextPostStatus: Record<string, MenteePostTestAccessStatus> = {};
        for (const pair of postStatusPairs) {
          if (pair) {
            nextPostStatus[pair[0]] = pair[1];
          }
        }
        setPostTestAccessMap(nextPostStatus);

        // Synthesize POST_TEST rows for any exam ID whose post-test-access status confirms
        // a published/authorized/active POST_TEST when GET /api/v1/exams omitted it.
        const postTestExistsForId = new Set(
          scopedExams.filter((e) => e.stage === "POST_TEST").map((e) => e.id)
        );
        const discoveredPostExams: ExamSummary[] = [];
        for (const exam of uniqueExamIdsForPostProbe) {
          if (postTestExistsForId.has(exam.id)) continue;
          const matchingStatuses = menteesList
            .map((m) => nextPostStatus[`${exam.id}:${m.id}`])
            .filter((s): s is MenteePostTestAccessStatus => Boolean(s));
          const hasPostTest = matchingStatuses.some(
            (s) =>
              s.postTestPublished ||
              s.postTestAuthorized ||
              s.accessGranted ||
              s.eligibleToGrant
          );
          if (hasPostTest) {
            discoveredPostExams.push({
              ...exam,
              stage: "POST_TEST",
              isPublished: matchingStatuses.some((s) => s.postTestPublished),
              isAuthorized: matchingStatuses.some((s) => s.postTestAuthorized),
            });
          }
        }
        if (discoveredPostExams.length > 0) {
          setApiExams([...scopedExams, ...discoveredPostExams]);
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Unable to load theoretical exams and mentee progress."
        );
      } finally {
        if (isMounted) setIsLoading(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, []);

  const thematicGroups = useMemo<ThematicExamGroup[]>(() => {
    const areaLookup = new Map<number, ThematicArea>();
    for (const area of thematicAreas) {
      const idNum = Number(area.id);
      if (Number.isFinite(idNum) && idNum > 0) {
        areaLookup.set(idNum, area);
      }
    }

    const groupMap = new Map<number, ThematicExamGroup>();

    const getOrCreateGroup = (
      rawAreaId: number | string | null | undefined,
      fallbackName?: string
    ): ThematicExamGroup => {
      const parsed = Number(rawAreaId);
      const areaId = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
      const existing = groupMap.get(areaId);
      if (existing) {
        if (
          fallbackName &&
          existing.name.startsWith("Thematic Area #") &&
          !fallbackName.startsWith("Thematic Area #")
        ) {
          existing.name = fallbackName;
        }
        return existing;
      }
      const apiArea = areaId > 0 ? areaLookup.get(areaId) : undefined;
      const created: ThematicExamGroup = {
        thematicAreaId: areaId,
        code: apiArea?.code,
        name:
          apiArea?.name ||
          fallbackName ||
          (areaId > 0 ? resolveThematicAreaName(areaId) : undefined) ||
          (areaId > 0 ? `Thematic Area #${areaId}` : "General Theoretical Examinations"),
        description: apiArea?.description,
        modules: [],
        apiExams: [],
        legacyEntries: [],
      };
      groupMap.set(areaId, created);
      return created;
    };

    for (const mod of modules) {
      const group = getOrCreateGroup(mod.thematicAreaId, mod.thematicAreaName);
      group.modules.push(mod);
    }

    for (const exam of apiExams) {
      const group = getOrCreateGroup(exam.thematicAreaId);
      group.apiExams.push(exam);
    }

    for (const entry of legacyModuleExams) {
      const group = getOrCreateGroup(
        entry.module.thematicAreaId,
        entry.module.thematicAreaName
      );
      group.legacyEntries.push(entry);
    }

    return Array.from(groupMap.values()).filter(
      (g) => g.apiExams.length > 0 || g.legacyEntries.length > 0 || g.modules.length > 0
    );
  }, [thematicAreas, modules, apiExams, legacyModuleExams]);

  const activeArea = useMemo(() => {
    if (selectedAreaId === null) return null;
    return thematicGroups.find((g) => g.thematicAreaId === selectedAreaId) ?? null;
  }, [thematicGroups, selectedAreaId]);

  const visibleApiExams = useMemo(() => {
    if (!activeArea) return [];
    const targetStage = stageTab === "PRETEST" ? "PRE_TEST" : "POST_TEST";
    return activeArea.apiExams.filter((e) => e.stage === targetStage);
  }, [activeArea, stageTab]);

  const visibleLegacyEntries = useMemo(() => {
    if (!activeArea) return [];
    return activeArea.legacyEntries
      .map((entry) => ({
        ...entry,
        exams: stageTab === "PRETEST" ? entry.preExams : entry.postExams,
      }))
      .filter((entry) => entry.exams.length > 0);
  }, [activeArea, stageTab]);

  const handleGrantModuleAccessForPretest = async (
    examTitle: string,
    examKey: string,
    moduleId: string | number,
    mentee: MyMentee
  ) => {
    const key = `api-pre:${examKey}:${moduleId}:${mentee.id}`;
    setGrantingKey(key);
    setStatusBanner(null);

    try {
      await grantModuleAccessToMentee(moduleId, mentee.id);
      const updated = await getModuleAssignedMentees(moduleId).catch(() => null);
      if (updated) {
        setModuleGrantedMap((prev) => ({ ...prev, [String(moduleId)]: updated }));
      } else {
        setModuleGrantedMap((prev) => {
          const existing = prev[String(moduleId)] ?? [];
          if (existing.some((item) => String(item.menteeId) === String(mentee.id))) {
            return prev;
          }
          return {
            ...prev,
            [String(moduleId)]: [
              ...existing,
              {
                menteeId: Number(mentee.id),
                name: mentee.name,
                cycleId: null,
                status: "active",
                completionPercentage: 0,
              },
            ],
          };
        });
      }
      setStatusBanner({
        type: "success",
        text: `Granted ${mentee.name} access to ${examTitle} and its course module.`,
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : `Unable to grant ${mentee.name} access to this module.`,
      });
    } finally {
      setGrantingKey(null);
    }
  };

  const handleGrantApiPostTestAccess = async (exam: ExamSummary, mentee: MyMentee) => {
    const key = `api-post:${exam.id}:${mentee.id}`;
    setGrantingKey(key);
    setStatusBanner(null);

    try {
      await grantMenteePostTestAccess(exam.id, mentee.id);
      const refreshedStatus = await getMenteePostTestAccessStatus(exam.id, mentee.id).catch(
        () => null
      );
      if (refreshedStatus) {
        setPostTestAccessMap((prev) => ({
          ...prev,
          [`${exam.id}:${mentee.id}`]: refreshedStatus,
        }));
      } else {
        setPostTestAccessMap((prev) => {
          const existing = prev[`${exam.id}:${mentee.id}`];
          if (!existing) return prev;
          return {
            ...prev,
            [`${exam.id}:${mentee.id}`]: {
              ...existing,
              accessGranted: true,
              eligibleToGrant: false,
            },
          };
        });
      }
      setStatusBanner({
        type: "success",
        text: `Unlocked Post-Exam "${exam.title}" for ${mentee.name}.`,
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : `Unable to unlock Post-Exam for ${mentee.name}.`,
      });
    } finally {
      setGrantingKey(null);
    }
  };

  const handleGiveLegacyAccess = async (
    moduleId: string | number,
    examResource: ModuleContent,
    mentee: MyMentee
  ) => {
    const key = `${moduleId}:${examResource.id}:${mentee.id}`;
    setGrantingKey(key);
    setStatusBanner(null);

    try {
      try {
        await grantModuleAccessToMentee(moduleId, mentee.id);
      } catch {
        // Module access may already exist
      }
      await assignModuleResourceToMentee(moduleId, examResource.id, mentee.id);

      const refreshed = await getMenteeResourceAssignments(mentee.id).catch(() => null);
      setMenteeAssignmentsMap((prev) => {
        if (refreshed) {
          return { ...prev, [String(mentee.id)]: refreshed };
        }
        const existing = prev[String(mentee.id)] ?? [];
        const rId = Number(examResource.id);
        if (existing.some((a) => a.resourceId === rId)) return prev;
        return {
          ...prev,
          [String(mentee.id)]: [
            ...existing,
            {
              assignmentId: null,
              resourceId: rId,
              moduleId: Number(moduleId) || null,
              title: examResource.title,
              category: String(examResource.category ?? "EXAMINATION"),
              status: "active",
              isCompleted: false,
            },
          ],
        };
      });

      setStatusBanner({
        type: "success",
        text: `Granted ${mentee.name} access to "${examResource.title}" (${stageTab === "PRETEST" ? "Pre-Exam" : "Post-Exam"}).`,
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : `Unable to grant ${mentee.name} access to this examination.`,
      });
    } finally {
      setGrantingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Hierarchy Navigation */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-gray-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-gray-600">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 hover:text-[#194611] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Assessments
            </button>
            <ChevronRight className="h-3.5 w-3.5 text-gray-400" />
            <button
              type="button"
              onClick={() => {
                setSelectedAreaId(null);
                setStatusBanner(null);
              }}
              className={cn(
                "hover:text-[#194611] cursor-pointer",
                !activeArea && "text-[#194611]"
              )}
            >
              Theoretical Exams (Thematic Areas)
            </button>
            {activeArea && (
              <>
                <ChevronRight className="h-3.5 w-3.5 text-gray-400" />
                <span className="text-[#194611] truncate max-w-[260px]">
                  {activeArea.name}
                </span>
              </>
            )}
          </div>
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-[#194611]">
            {activeArea
              ? `${activeArea.name} — Theoretical Exams`
              : "Theoretical Exams — Select Thematic Area"}
          </h2>
          <p className="text-xs text-gray-600 mt-0.5">
            {activeArea
              ? "Manage Pre-Exam access and unlock Post-Exams once mentees finish this thematic area's course modules. Exam questions remain hidden."
              : "Theoretical Pre-Exams and Post-Exams belong to each Thematic Area (Course). Choose a course to manage mentee exam access."}
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-700 shrink-0">
          <EyeOff className="h-3.5 w-3.5 text-[#194611]" />
          Exam content hidden for mentors
        </div>
      </div>

      {examsApiWarning && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <span>{examsApiWarning}</span>
        </div>
      )}

      {statusBanner && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium",
            statusBanner.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-red-300 bg-red-50 text-red-900"
          )}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusBanner.text}</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-14 space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-[#194611]" />
          <p className="text-xs font-medium text-gray-600">
            Loading thematic areas, theoretical exams, and mentee progress...
          </p>
        </div>
      ) : loadError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          {loadError}
        </div>
      ) : !activeArea ? (
        /* LEVEL 1: THEMATIC AREAS (COURSES) */
        thematicGroups.length === 0 ? (
          <Card className="border-dashed border-gray-300">
            <CardContent className="py-12 text-center space-y-2">
              <BookOpenCheck className="mx-auto h-9 w-9 text-gray-300" />
              <p className="text-sm font-semibold text-gray-800">
                No Thematic Areas or Theoretical Exams Found
              </p>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                Once a Super Admin creates modules or publishes Theoretical Examinations under your assigned thematic areas, they will appear here.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {thematicGroups.map((area) => {
              const preCount =
                area.apiExams.filter((e) => e.stage === "PRE_TEST").length +
                area.legacyEntries.reduce((acc, e) => acc + e.preExams.length, 0);
              const postCount =
                area.apiExams.filter((e) => e.stage === "POST_TEST").length +
                area.legacyEntries.reduce((acc, e) => acc + e.postExams.length, 0);

              return (
                <button
                  key={area.thematicAreaId}
                  type="button"
                  onClick={() => {
                    setSelectedAreaId(area.thematicAreaId);
                    setStatusBanner(null);
                  }}
                  className="group text-left rounded-2xl border border-gray-200 bg-white p-5 shadow-xs hover:border-[#194611] hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800 border border-amber-200">
                        <BookOpenCheck className="h-5 w-5" />
                      </span>
                      {area.code && (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold text-[#194611] border-emerald-200 bg-emerald-50/40"
                        >
                          {area.code}
                        </Badge>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-gray-900 group-hover:text-[#194611] leading-snug">
                      {area.name}
                    </h3>
                    {area.description && (
                      <p className="text-xs text-gray-500 line-clamp-2">
                        {area.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-gray-100 pt-3 text-xs font-semibold text-gray-700">
                    <span>
                      {preCount} Pre-Exam{preCount === 1 ? "" : "s"} ·{" "}
                      {postCount} Post-Exam{postCount === 1 ? "" : "s"} ·{" "}
                      {area.modules.length} Module{area.modules.length === 1 ? "" : "s"}
                    </span>
                    <span className="text-[#194611] inline-flex items-center gap-1">
                      Open <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )
      ) : (
        /* LEVEL 2: SELECTED THEMATIC AREA EXAMS (PRE-EXAM & POST-EXAM) */
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStageTab("PRETEST")}
                className={cn(
                  "rounded-lg px-4 py-2 text-xs font-semibold border transition cursor-pointer",
                  stageTab === "PRETEST"
                    ? "bg-[#194611] text-white border-[#194611] shadow-2xs"
                    : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                )}
              >
                Pre-Exam (Course Entry)
              </button>
              <button
                type="button"
                onClick={() => setStageTab("POST_TEST")}
                className={cn(
                  "rounded-lg px-4 py-2 text-xs font-semibold border transition cursor-pointer",
                  stageTab === "POST_TEST"
                    ? "bg-[#194611] text-white border-[#194611] shadow-2xs"
                    : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                )}
              >
                Post-Exam (After Modules)
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedAreaId(null);
                setStatusBanner(null);
              }}
              className="text-xs font-semibold cursor-pointer"
            >
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              All Thematic Areas
            </Button>
          </div>

          {visibleApiExams.length === 0 && visibleLegacyEntries.length === 0 ? (
            stageTab === "PRETEST" && activeArea.modules.length > 0 ? (
              (() => {
                const areaModules = activeArea.modules;
                const selectedModuleId =
                  selectedModuleByArea[activeArea.thematicAreaId] ??
                  String(areaModules[0].id);
                const selectedModule =
                  areaModules.find((m) => String(m.id) === selectedModuleId) ??
                  areaModules[0];
                const moduleGrantedMentees =
                  moduleGrantedMap[String(selectedModule.id)] ?? [];

                return (
                  <Card className="border-gray-200 shadow-xs">
                    <CardHeader className="border-b border-gray-100 bg-gray-50/70 pb-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge className="bg-[#194611] text-white text-[10px]">
                              Pre-Exam &amp; Course Entry
                            </Badge>
                            <Badge variant="outline" className="bg-white text-[10px] text-gray-700">
                              {activeArea.name}
                            </Badge>
                          </div>
                          <CardTitle className="mt-1.5 text-base font-bold text-gray-900">
                            Course Entry &amp; Pre-Exam Access
                          </CardTitle>
                          <CardDescription className="text-xs text-gray-600 mt-0.5">
                            Grant mentees access to this thematic area&apos;s starting module so they take the Pre-Exam first and unlock module resources.
                          </CardDescription>
                        </div>

                        {areaModules.length > 1 && (
                          <div className="flex flex-col items-end gap-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                              Course Entry Module
                            </span>
                            <select
                              value={selectedModuleId}
                              onChange={(e) =>
                                setSelectedModuleByArea((prev) => ({
                                  ...prev,
                                  [activeArea.thematicAreaId]: e.target.value,
                                }))
                              }
                              className="h-8 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-800"
                            >
                              {areaModules.map((m) => (
                                <option key={m.id} value={String(m.id)}>
                                  {m.title}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </CardHeader>

                    <CardContent className="pt-4">
                      {mentees.length === 0 ? (
                        <p className="text-xs text-gray-500 italic">
                          No mentees are currently assigned to your account.
                        </p>
                      ) : (
                        <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
                          {mentees.map((mentee) => {
                            const hasModuleAccess = moduleGrantedMentees.some(
                              (g) => String(g.menteeId) === String(mentee.id)
                            );
                            const grantKey = `api-pre:area-${activeArea.thematicAreaId}:${selectedModule.id}:${mentee.id}`;
                            return (
                              <div
                                key={mentee.id}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3"
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-gray-900 truncate">
                                    {mentee.name}
                                  </p>
                                  <p className="text-[11px] text-gray-500">
                                    {hasModuleAccess
                                      ? `Open via ${selectedModule.title} — Pre-Exam & Participant Manual accessible.`
                                      : `Grant access via ${selectedModule.title} to begin Pre-Exam.`}
                                  </p>
                                </div>
                                <div className="shrink-0">
                                  {hasModuleAccess ? (
                                    <Badge className="bg-emerald-50 text-[#194611] border border-emerald-200 text-xs">
                                      <UserCheck className="mr-1 h-3.5 w-3.5" />
                                      Module &amp; Pre-Exam Open
                                    </Badge>
                                  ) : (
                                    <Button
                                      type="button"
                                      size="sm"
                                      disabled={grantingKey === grantKey}
                                      onClick={() =>
                                        void handleGrantModuleAccessForPretest(
                                          activeArea.name,
                                          `area-${activeArea.thematicAreaId}`,
                                          selectedModule.id,
                                          mentee
                                        )
                                      }
                                      className="bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold cursor-pointer"
                                    >
                                      {grantingKey === grantKey ? (
                                        <>
                                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                          Granting...
                                        </>
                                      ) : (
                                        "Give Access"
                                      )}
                                    </Button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })()
            ) : (
              <Card className="border-dashed border-gray-300">
                <CardContent className="py-12 text-center space-y-2">
                  <BookOpenCheck className="mx-auto h-9 w-9 text-gray-300" />
                  <p className="text-sm font-semibold text-gray-800">
                    No {stageTab === "PRETEST" ? "Pre-Exams" : "Post-Exams"} found in {activeArea.name}
                  </p>
                  <p className="text-xs text-gray-500 max-w-md mx-auto">
                    {examsApiWarning
                      ? "The backend currently returns 403 Forbidden when Mentor accounts call GET /api/v1/exams, so centralized Post-Exams cannot be listed for mentors until the backend allows mentor read access on /api/v1/exams (metadata only)."
                      : `Once a Super Admin imports and publishes a ${
                          stageTab === "PRETEST" ? "PRE_TEST" : "POST_TEST"
                        } examination under ${activeArea.name}, it will appear here.`}
                  </p>
                </CardContent>
              </Card>
            )
          ) : (
            <div className="space-y-5">
              {/* 1. Centralized Examinations (/api/v1/exams) under this Thematic Area */}
              {visibleApiExams.map((exam) => {
                const matchingModules = activeArea.modules;
                const selectedModuleId =
                  selectedModuleByArea[activeArea.thematicAreaId] ??
                  (matchingModules[0] ? String(matchingModules[0].id) : "");
                const selectedModule =
                  matchingModules.find((m) => String(m.id) === selectedModuleId) ??
                  matchingModules[0] ??
                  null;
                const moduleGrantedMentees = selectedModule
                  ? moduleGrantedMap[String(selectedModule.id)] ?? []
                  : [];

                return (
                  <Card key={`api-exam-${exam.id}-${stageTab}`} className="border-gray-200 shadow-xs">
                    <CardHeader className="border-b border-gray-100 bg-gray-50/70 pb-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge className="bg-[#194611] text-white text-[10px]">
                              {stageTab === "PRETEST" ? "Pre-Exam" : "Post-Exam"}
                            </Badge>
                            {!(exam.isMentorSummary && stageTab === "PRETEST") && (
                              <>
                                {exam.isPublished ? (
                                  <Badge className="bg-emerald-100 text-emerald-800 text-[10px]">
                                    Published
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="text-[10px] text-amber-800 border-amber-300 bg-amber-50">
                                    Draft (Not Published)
                                  </Badge>
                                )}
                                {exam.isAuthorized ? (
                                  <Badge className="bg-[#FDD028]/30 text-[#194611] text-[10px]">
                                    Authorized
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="text-[10px] text-gray-600">
                                    Pending Authorization
                                  </Badge>
                                )}
                              </>
                            )}
                            {exam.cycleId ? (
                              <Badge variant="outline" className="bg-white text-[10px] text-gray-700">
                                Cycle #{exam.cycleId}
                              </Badge>
                            ) : null}
                            <Badge variant="outline" className="bg-white text-[10px] text-gray-700">
                              {activeArea.name}
                            </Badge>
                          </div>

                          <CardTitle className="mt-1.5 text-base font-bold text-gray-900">
                            {exam.title}
                          </CardTitle>
                          <CardDescription className="text-xs text-gray-600 mt-0.5">
                            {exam.isMentorSummary
                              ? `Thematic Area Exam${exam.cycleId ? ` · Cycle #${exam.cycleId}` : ""} · Questions hidden`
                              : `Thematic Area Exam · ${exam.totalQuestions} questions · ${exam.totalMarks} total marks · v${exam.version} · Questions hidden`}
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="pt-4">
                      {mentees.length === 0 ? (
                        <p className="text-xs text-gray-500 italic">
                          No mentees are currently assigned to your account.
                        </p>
                      ) : stageTab === "PRETEST" ? (
                        matchingModules.length === 0 ? (
                          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                            No published learning module found in {activeArea.name} yet. Publish a module in this thematic area to grant mentees course entry and Pre-Exam access.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                                Grant Course &amp; Pre-Exam Access
                              </p>
                              {matchingModules.length > 1 ? (
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-medium text-gray-500">
                                    Entry Module:
                                  </span>
                                  <select
                                    value={selectedModuleId}
                                    onChange={(e) =>
                                      setSelectedModuleByArea((prev) => ({
                                        ...prev,
                                        [activeArea.thematicAreaId]: e.target.value,
                                      }))
                                    }
                                    className="h-7 rounded-lg border border-gray-200 bg-white px-2 text-xs font-medium text-gray-800"
                                  >
                                    {matchingModules.map((m) => (
                                      <option key={m.id} value={String(m.id)}>
                                        {m.title}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ) : (
                                <span className="text-[11px] font-medium text-gray-600">
                                  Entry Module: {selectedModule?.title}
                                </span>
                              )}
                            </div>

                            <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
                              {mentees.map((mentee) => {
                                const hasModuleAccess = moduleGrantedMentees.some(
                                  (g) => String(g.menteeId) === String(mentee.id)
                                );
                                const grantKey = `api-pre:${exam.id}:${selectedModule?.id}:${mentee.id}`;
                                return (
                                  <div
                                    key={mentee.id}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3"
                                  >
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-gray-900 truncate">
                                        {mentee.name}
                                      </p>
                                      <p className="text-[11px] text-gray-500">
                                        {hasModuleAccess
                                          ? "Granted — Pre-Exam & Participant Manual are immediately accessible."
                                          : "Grant access so this mentee starts the thematic area with this Pre-Exam."}
                                      </p>
                                    </div>
                                    <div className="shrink-0">
                                      {hasModuleAccess ? (
                                        <Badge className="bg-emerald-50 text-[#194611] border border-emerald-200 text-xs">
                                          <UserCheck className="mr-1 h-3.5 w-3.5" />
                                          Module &amp; Pre-Exam Open
                                        </Badge>
                                      ) : (
                                        <Button
                                          type="button"
                                          size="sm"
                                          disabled={!selectedModule || grantingKey === grantKey}
                                          onClick={() =>
                                            selectedModule &&
                                            void handleGrantModuleAccessForPretest(
                                              `"${exam.title}"`,
                                              String(exam.id),
                                              selectedModule.id,
                                              mentee
                                            )
                                          }
                                          className="bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold cursor-pointer"
                                        >
                                          {grantingKey === grantKey ? (
                                            <>
                                              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                              Granting...
                                            </>
                                          ) : (
                                            "Give Access"
                                          )}
                                        </Button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )
                      ) : (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                        Mentee Post-Exam Eligibility &amp; Access
                      </p>
                      <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
                        {mentees.map((mentee) => {
                          const status = postTestAccessMap[`${exam.id}:${mentee.id}`];
                          const grantKey = `api-post:${exam.id}:${mentee.id}`;
                          const modulesDone = status?.requiredModules.completedRequiredModuleCount ?? 0;
                          const modulesTotal = status?.requiredModules.requiredModuleCount ?? 0;
                          const isHighlightedMentee =
                            Boolean(initialMenteeId) &&
                            String(mentee.id) === String(initialMenteeId);

                          return (
                            <div
                              key={mentee.id}
                              className={cn(
                                "flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3",
                                isHighlightedMentee && !status?.accessGranted && "bg-emerald-50/60"
                              )}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-semibold text-gray-900 truncate">
                                    {mentee.name}
                                  </p>
                                  {isHighlightedMentee && !status?.accessGranted && (
                                    <Badge className="bg-amber-100 text-amber-900 border border-amber-200 text-[10px]">
                                      Action Needed
                                    </Badge>
                                  )}
                                </div>
                                {status ? (
                                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        "text-[10px]",
                                        status.preTestSubmitted
                                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                          : "bg-amber-50 text-amber-800 border-amber-200"
                                      )}
                                    >
                                      {status.preTestSubmitted ? "Pre-Exam Submitted" : "Pre-Exam Pending"}
                                    </Badge>
                                    <span
                                      className={cn(
                                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                                        status.requiredModules.complete
                                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                          : "bg-amber-50 text-amber-800 border border-amber-200"
                                      )}
                                    >
                                      {status.requiredModules.complete ? (
                                        <ShieldCheck className="h-3 w-3" />
                                      ) : (
                                        <Clock className="h-3 w-3" />
                                      )}
                                      {modulesDone} / {modulesTotal} required modules finished
                                    </span>
                                    {status.postTestSubmitted && (
                                      <Badge className="bg-emerald-100 text-[#194611] border border-emerald-200 text-[10px]">
                                        Post-Exam Submitted
                                        {status.postTestScore
                                          ? ` · ${Math.round(status.postTestScore.percentage)}% (${status.postTestScore.earnedMarks}/${status.postTestScore.totalMarks})`
                                          : ""}
                                      </Badge>
                                    )}
                                  </div>
                                ) : (
                                  <p className="text-[11px] text-gray-500 mt-0.5">
                                    Eligibility status checked for active cycle &amp; thematic area
                                  </p>
                                )}
                              </div>

                              <div className="shrink-0 flex items-center gap-2">
                                {status?.postTestSubmitted ? (
                                  <Badge className="bg-[#194611] text-white text-xs">
                                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                                    {status.postTestScore
                                      ? `Scored ${Math.round(status.postTestScore.percentage)}%`
                                      : "Completed"}
                                  </Badge>
                                ) : status?.accessGranted ? (
                                  <Badge className="bg-emerald-50 text-[#194611] border border-emerald-200 text-xs">
                                    <UserCheck className="mr-1 h-3.5 w-3.5" />
                                    Access Granted
                                  </Badge>
                                ) : status?.eligibleToGrant ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={grantingKey === grantKey}
                                    onClick={() => void handleGrantApiPostTestAccess(exam, mentee)}
                                    className="bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    {grantingKey === grantKey ? (
                                      <>
                                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                        Unlocking...
                                      </>
                                    ) : (
                                      "Unlock Post-Exam"
                                    )}
                                  </Button>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-[11px] font-medium text-gray-500">
                                    <Lock className="h-3.5 w-3.5" />
                                    {!status
                                      ? "Outside active scope"
                                      : !status.preTestSubmitted
                                        ? "Complete Pre-Exam first"
                                        : !status.requiredModules.complete
                                          ? "Finish modules first"
                                          : "Pending Admin publish/authorize"}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}

          {/* 2. Legacy Module-Attached Examination Resources (if any remain) */}
          {visibleLegacyEntries.map(({ module, exams, trainingResources }) => {
            const trainingIds = new Set(
              trainingResources.map((r) => Number(r.id)).filter((n) => Number.isFinite(n))
            );
            const totalTrainingCount = trainingIds.size;

            return exams.map((exam) => (
              <Card key={`${module.id}-${exam.id}-${stageTab}`} className="border-gray-200 shadow-xs">
                <CardHeader className="border-b border-gray-100 bg-gray-50/70 pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="bg-[#194611] text-white text-[10px]">
                          {stageTab === "PRETEST" ? "Pre-Exam" : "Post-Exam"}
                        </Badge>
                        {module.thematicAreaName && (
                          <Badge variant="outline" className="bg-white text-[10px] text-gray-700">
                            {module.thematicAreaName}
                          </Badge>
                        )}
                      </div>
                      <CardTitle className="mt-1.5 text-base font-bold text-gray-900">
                        {exam.title}
                      </CardTitle>
                      <CardDescription className="text-xs text-gray-600 mt-0.5">
                        Module: <span className="font-semibold text-gray-800">{module.title}</span> ·{" "}
                        {totalTrainingCount} training resource{totalTrainingCount === 1 ? "" : "s"} in module · Questions hidden
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="pt-4">
                  {mentees.length === 0 ? (
                    <p className="text-xs text-gray-500 italic">
                      No mentees are currently assigned to your account.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                        Assigned Mentees &amp; Resource Completion
                      </p>
                      <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
                        {mentees.map((mentee) => {
                          const assignments = menteeAssignmentsMap[String(mentee.id)] ?? [];
                          const completedTrainingCount = assignments.filter(
                            (a) =>
                              a.isCompleted &&
                              (trainingIds.size > 0
                                ? trainingIds.has(a.resourceId)
                                : !isAssessmentMaterial({
                                    title: a.title,
                                    category: a.category,
                                  }))
                          ).length;
                          const finishedResources =
                            totalTrainingCount === 0 ||
                            completedTrainingCount >= totalTrainingCount;

                          const examAssignment = assignments.find(
                            (a) => a.resourceId === Number(exam.id) && a.status !== "revoked"
                          );
                          const hasAccess = Boolean(examAssignment);
                          const isCompletedExam = Boolean(examAssignment?.isCompleted);
                          const canGrantPostExam =
                            stageTab === "PRETEST" || finishedResources;
                          const grantKey = `${module.id}:${exam.id}:${mentee.id}`;

                          return (
                            <div
                              key={mentee.id}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-gray-900 truncate">
                                  {mentee.name}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                                  {totalTrainingCount > 0 ? (
                                    <span
                                      className={cn(
                                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                                        finishedResources
                                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                          : "bg-amber-50 text-amber-800 border border-amber-200"
                                      )}
                                    >
                                      {finishedResources ? (
                                        <ShieldCheck className="h-3 w-3" />
                                      ) : (
                                        <Clock className="h-3 w-3" />
                                      )}
                                      {completedTrainingCount} / {totalTrainingCount} resources completed
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-gray-500">
                                      No prerequisite resources listed
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="shrink-0 flex items-center gap-2">
                                {isCompletedExam ? (
                                  <Badge className="bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs">
                                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                                    Completed
                                  </Badge>
                                ) : hasAccess ? (
                                  <Badge className="bg-emerald-50 text-[#194611] border border-emerald-200 text-xs">
                                    <UserCheck className="mr-1 h-3.5 w-3.5" />
                                    Access Granted
                                  </Badge>
                                ) : !canGrantPostExam ? (
                                  <span className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-[11px] font-medium text-gray-500">
                                    <Lock className="h-3.5 w-3.5" />
                                    Finish resources first
                                  </span>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={grantingKey === grantKey}
                                    onClick={() => handleGiveLegacyAccess(module.id, exam, mentee)}
                                    className="bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    {grantingKey === grantKey ? (
                                      <>
                                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                        Granting...
                                      </>
                                    ) : (
                                      "Give Access"
                                    )}
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ));
          })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
