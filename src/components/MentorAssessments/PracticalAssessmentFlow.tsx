"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  FolderOpen,
  Layers,
  Loader2,
  MapPin,
  UserCheck,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { LearningModule } from "@/types/learning";
import type { MentorAssessment } from "@/types/mentor-assessment";
import type { MyMentee } from "@/types/my-mentee";
import { getModules } from "@/services/learning.service";
import { getMyMentees } from "@/services/my-mentees.service";
import { createAssessment } from "@/services/mentor-assessments.service";
import {
  getPracticalChecklistById,
  getPracticalChecklists,
  type PracticalChecklist,
} from "@/services/practical-checklists.service";

interface ModuleChecklistGroup {
  key: string;
  moduleId: string | number | null;
  title: string;
  description?: string;
  thematicAreaId: number;
  thematicAreaName: string;
  topics: Array<{
    topicName: string;
    checklists: PracticalChecklist[];
  }>;
  totalChecklists: number;
}

interface PracticalAssessmentFlowProps {
  onBack: () => void;
  onAssessmentCreated: (assessment: MentorAssessment, message: string) => void;
}

export function PracticalAssessmentFlow({
  onBack,
  onAssessmentCreated,
}: PracticalAssessmentFlowProps) {
  const router = useRouter();

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modules, setModules] = useState<LearningModule[]>([]);
  const [checklists, setChecklists] = useState<PracticalChecklist[]>([]);
  const [mentees, setMentees] = useState<MyMentee[]>([]);

  // Step navigation: Module -> Topic & Specific Assessment -> Schedule & Assign Mentee
  const [selectedModuleKey, setSelectedModuleKey] = useState<string | null>(null);
  const [selectedTopicName, setSelectedTopicName] = useState<string | null>(null);
  const [selectedChecklist, setSelectedChecklist] = useState<PracticalChecklist | null>(null);

  // Assessment creation & delivery mode fields
  const [selectedMenteeId, setSelectedMenteeId] = useState<string>("");
  const [deliveryMode, setDeliveryMode] = useState<"in_person" | "virtual">("in_person");
  const [notes, setNotes] = useState<string>("");
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const [mods, chks, menteeList] = await Promise.all([
          getModules(),
          getPracticalChecklists({ status: "published", limit: 100 }),
          getMyMentees(),
        ]);
        if (!isMounted) return;
        setModules(mods);
        setChecklists(chks);
        setMentees(menteeList);
        if (menteeList.length > 0) {
          setSelectedMenteeId(String(menteeList[0].id));
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Unable to load modules and practical OSCE checklists."
        );
      } finally {
        if (isMounted) setIsLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  const moduleGroups = useMemo<ModuleChecklistGroup[]>(() => {
    const byArea = new Map<number, PracticalChecklist[]>();
    for (const chk of checklists) {
      const areaId = Number(chk.thematic_area_id);
      if (!areaId) continue;
      const list = byArea.get(areaId) ?? [];
      list.push(chk);
      byArea.set(areaId, list);
    }

    const groupByTopics = (list: PracticalChecklist[]) => {
      const topicMap = new Map<string, PracticalChecklist[]>();
      for (const chk of list) {
        const topic = chk.procedure?.trim() || "General Clinical Skills";
        const arr = topicMap.get(topic) ?? [];
        arr.push(chk);
        topicMap.set(topic, arr);
      }
      return Array.from(topicMap.entries()).map(([topicName, items]) => ({
        topicName,
        checklists: items,
      }));
    };

    const groups: ModuleChecklistGroup[] = [];
    const matchedAreas = new Set<number>();

    for (const mod of modules) {
      const areaId = Number(mod.thematicAreaId);
      const areaChecklists = areaId ? byArea.get(areaId) ?? [] : [];
      if (areaChecklists.length === 0) continue;
      matchedAreas.add(areaId);
      groups.push({
        key: `mod-${mod.id}`,
        moduleId: mod.id,
        title: mod.title,
        description: mod.description,
        thematicAreaId: areaId,
        thematicAreaName: mod.thematicAreaName || `Thematic Area #${areaId}`,
        topics: groupByTopics(areaChecklists),
        totalChecklists: areaChecklists.length,
      });
    }

    for (const [areaId, list] of byArea.entries()) {
      if (matchedAreas.has(areaId)) continue;
      groups.push({
        key: `area-${areaId}`,
        moduleId: null,
        title: `Clinical Module — Thematic Area #${areaId}`,
        thematicAreaId: areaId,
        thematicAreaName: `Thematic Area #${areaId}`,
        topics: groupByTopics(list),
        totalChecklists: list.length,
      });
    }

    return groups;
  }, [modules, checklists]);

  const activeModule = useMemo(
    () => moduleGroups.find((g) => g.key === selectedModuleKey) ?? null,
    [moduleGroups, selectedModuleKey]
  );

  const activeTopic = useMemo(() => {
    if (!activeModule || !selectedTopicName) return null;
    return (
      activeModule.topics.find((t) => t.topicName === selectedTopicName) ?? null
    );
  }, [activeModule, selectedTopicName]);

  const selectedMentee = useMemo(
    () => mentees.find((m) => String(m.id) === String(selectedMenteeId)) ?? null,
    [mentees, selectedMenteeId]
  );

  const handleSelectModule = (group: ModuleChecklistGroup) => {
    setSelectedModuleKey(group.key);
    setSelectedTopicName(group.topics[0]?.topicName ?? null);
    setSelectedChecklist(null);
    setCreateError(null);
  };

  const handleSelectChecklist = async (chk: PracticalChecklist) => {
    setCreateError(null);
    if (chk.items.length > 0) {
      setSelectedChecklist(chk);
      return;
    }
    try {
      const detailed = await getPracticalChecklistById(chk.id);
      setSelectedChecklist(detailed);
    } catch {
      setSelectedChecklist(chk);
    }
  };

  const buildSessionScheduleUrl = (createdAssessmentId?: string) => {
    if (!selectedChecklist || !selectedMentee) return "/sessions?schedule=1";
    const setting =
      deliveryMode === "in_person"
        ? "Clinical Skills Lab / Ward"
        : "Tele-mentorship Video Room";
    const goals = `Practical OSCE Assessment: ${selectedChecklist.title} (${selectedChecklist.procedure})`;
    const params = new URLSearchParams({
      schedule: "1",
      fromAssessment: "1",
      menteeId: String(selectedMentee.id),
      mode: deliveryMode,
      setting,
      goals,
    });
    if (createdAssessmentId) {
      params.set("assessmentId", createdAssessmentId);
    }
    return `/sessions?${params.toString()}`;
  };

  const handleCreatePracticalAssessment = async (
    redirectToSessionCreation: boolean
  ) => {
    if (!selectedChecklist) return;
    if (!selectedMentee) {
      setCreateError("Select a mentee to create this practical assessment.");
      return;
    }

    setIsCreating(true);
    setCreateError(null);

    try {
      const modeLabel = deliveryMode === "in_person" ? "In-Person" : "Virtual";
      const structuredSummary = [
        `Practical OSCE: ${selectedChecklist.title}`,
        `Topic: ${selectedChecklist.procedure}`,
        `Format: ${modeLabel}`,
        notes.trim() ? `Notes: ${notes.trim()}` : null,
      ]
        .filter(Boolean)
        .join(" | ");

      const created = await createAssessment({
        menteeId: selectedMentee.id,
        thematicAreaId: String(selectedChecklist.thematic_area_id),
        thematicAreaName:
          activeModule?.thematicAreaName ||
          selectedChecklist.title,
        feedback: structuredSummary,
        facilityId: selectedMentee.facilityId,
        cycleId: selectedMentee.cycleId,
        prerequisitesMet: true,
      });

      const enriched: MentorAssessment = {
        ...created,
        type: `${selectedChecklist.title} (${modeLabel})`,
        instructions: structuredSummary,
      };

      if (redirectToSessionCreation) {
        router.push(buildSessionScheduleUrl(String(created.id)));
        router.refresh();
        return;
      }

      onAssessmentCreated(
        enriched,
        `Practical assessment "${selectedChecklist.title}" created for ${selectedMentee.name} (${modeLabel}). Click Evaluate in the list below when ready.`
      );
      router.refresh();
    } catch (err: unknown) {
      setCreateError(
        err instanceof Error
          ? err.message
          : "Unable to create the practical assessment."
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb Navigation */}
      <div className="flex flex-col gap-2 border-b border-gray-200 pb-4">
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
              setSelectedModuleKey(null);
              setSelectedTopicName(null);
              setSelectedChecklist(null);
              setCreateError(null);
            }}
            className={cn(
              "hover:text-[#194611] cursor-pointer",
              !activeModule && "text-[#194611]"
            )}
          >
            Practical Assessment (Modules)
          </button>
          {activeModule && (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-gray-400" />
              <button
                type="button"
                onClick={() => {
                  setSelectedChecklist(null);
                  setCreateError(null);
                }}
                className={cn(
                  "hover:text-[#194611] cursor-pointer truncate max-w-[220px]",
                  !selectedChecklist && "text-[#194611]"
                )}
              >
                {activeModule.title}
              </button>
            </>
          )}
          {selectedChecklist && (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-gray-400" />
              <span className="text-[#194611] truncate max-w-[240px]">
                {selectedChecklist.title}
              </span>
            </>
          )}
        </div>

        <h2 className="text-2xl font-bold tracking-tight text-[#194611]">
          {selectedChecklist
            ? `Schedule & Assign: ${selectedChecklist.title}`
            : activeModule
              ? activeModule.title
              : "Practical Assessment — Select Module"}
        </h2>
        <p className="text-xs text-gray-600">
          {selectedChecklist
            ? "Select the mentee, choose In-Person or Virtual delivery, optionally schedule a session, and create the assessment."
            : activeModule
              ? "Select the topic and practical assessment you want to schedule for your mentee."
              : "Choose a module under your thematic areas to view topics and practical OSCE assessments."}
        </p>
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-14 space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-[#194611]" />
          <p className="text-xs font-medium text-gray-600">
            Loading modules and Super Admin practical assessments...
          </p>
        </div>
      ) : loadError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          {loadError}
        </div>
      ) : moduleGroups.length === 0 ? (
        <Card className="border-dashed border-gray-300">
          <CardContent className="py-12 text-center space-y-2">
            <ClipboardCheck className="mx-auto h-9 w-9 text-gray-300" />
            <p className="text-sm font-semibold text-gray-800">
              No Practical Assessments Published Yet
            </p>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              Once a Super Admin creates and publishes a Practical Assessment under a module in your thematic area, it will appear here.
            </p>
          </CardContent>
        </Card>
      ) : !activeModule ? (
        /* LEVEL 1: MODULES */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {moduleGroups.map((group) => (
            <button
              key={group.key}
              type="button"
              onClick={() => handleSelectModule(group)}
              className="group text-left rounded-2xl border border-gray-200 bg-white p-5 shadow-xs hover:border-[#194611] hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-[#194611]">
                    <Layers className="h-5 w-5" />
                  </span>
                  <Badge variant="outline" className="text-[10px] font-semibold text-[#194611] border-emerald-200 bg-emerald-50/40">
                    {group.thematicAreaName}
                  </Badge>
                </div>
                <h3 className="text-base font-bold text-gray-900 group-hover:text-[#194611] leading-snug">
                  {group.title}
                </h3>
                {group.description && (
                  <p className="text-xs text-gray-500 line-clamp-2">{group.description}</p>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-gray-100 pt-3 text-xs font-semibold text-gray-700">
                <span>
                  {group.topics.length} Topic{group.topics.length === 1 ? "" : "s"} ·{" "}
                  {group.totalChecklists} Practical{group.totalChecklists === 1 ? "" : "s"}
                </span>
                <span className="text-[#194611] inline-flex items-center gap-1">
                  Open <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </button>
          ))}
        </div>
      ) : !selectedChecklist ? (
        /* LEVEL 2: TOPICS & SPECIFIC PRACTICAL ASSESSMENTS */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 px-1">
              Topics / Procedures
            </p>
            {activeModule.topics.map((topic) => (
              <button
                key={topic.topicName}
                type="button"
                onClick={() => setSelectedTopicName(topic.topicName)}
                className={cn(
                  "w-full text-left rounded-xl border p-3.5 transition cursor-pointer flex items-center justify-between gap-3",
                  activeTopic?.topicName === topic.topicName
                    ? "border-[#194611] bg-emerald-50/60 shadow-2xs"
                    : "border-gray-200 bg-white hover:bg-gray-50"
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FolderOpen
                    className={cn(
                      "h-4 w-4 shrink-0",
                      activeTopic?.topicName === topic.topicName
                        ? "text-[#194611]"
                        : "text-gray-400"
                    )}
                  />
                  <span className="text-xs font-bold text-gray-900 truncate">
                    {topic.topicName}
                  </span>
                </div>
                <Badge variant="outline" className="shrink-0 text-[10px] bg-white">
                  {topic.checklists.length}
                </Badge>
              </button>
            ))}
          </div>

          <div className="lg:col-span-2 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              Practical Assessments in {activeTopic?.topicName || "Topic"}
            </p>
            {!activeTopic ? (
              <Card>
                <CardContent className="p-6 text-xs text-gray-500">
                  Select a topic to view its practical assessments.
                </CardContent>
              </Card>
            ) : (
              activeTopic.checklists.map((chk) => (
                <Card
                  key={chk.id}
                  className="border-gray-200 hover:border-[#194611] transition shadow-xs"
                >
                  <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="bg-emerald-50 text-[#194611] border border-emerald-200 text-[10px]">
                          v{chk.version || 1}
                        </Badge>
                        <span className="text-[11px] font-medium text-gray-500">
                          {chk.procedure}
                        </span>
                      </div>
                      <h4 className="text-base font-bold text-gray-900">{chk.title}</h4>
                      {chk.description && (
                        <p className="text-xs text-gray-600 line-clamp-2">{chk.description}</p>
                      )}
                    </div>

                    <Button
                      type="button"
                      onClick={() => handleSelectChecklist(chk)}
                      className="bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      Select &amp; Schedule
                      <ChevronRight className="ml-1 h-4 w-4" />
                    </Button>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </div>
      ) : (
        /* LEVEL 3: SELECT MENTEE, IN-PERSON/VIRTUAL, AND SCHEDULE SESSION */
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreatePracticalAssessment(true);
          }}
          className="max-w-3xl"
        >
          <Card className="border-emerald-200 shadow-xs">
            <CardHeader className="border-b border-gray-100 bg-emerald-50/40 pb-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="bg-[#194611] text-white text-[10px]">
                      {selectedChecklist.items.length} OSCE Steps
                    </Badge>
                    <Badge variant="outline" className="bg-white text-[10px]">
                      Topic: {selectedChecklist.procedure}
                    </Badge>
                  </div>
                  <CardTitle className="mt-1.5 text-lg font-bold text-gray-900">
                    {selectedChecklist.title}
                  </CardTitle>
                  {selectedChecklist.description && (
                    <CardDescription className="text-xs text-gray-600 mt-0.5">
                      {selectedChecklist.description}
                    </CardDescription>
                  )}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedChecklist(null);
                    setCreateError(null);
                  }}
                  className="text-xs font-semibold cursor-pointer"
                >
                  Change Assessment
                </Button>
              </div>
            </CardHeader>

            <CardContent className="pt-5 space-y-5">
              {createError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              {/* 1. Mentee selection */}
              <div className="space-y-1.5">
                <label
                  htmlFor="practical-mentee"
                  className="flex items-center gap-1.5 text-xs font-bold text-gray-800"
                >
                  <UserCheck className="h-4 w-4 text-[#194611]" />
                  Select Mentee *
                </label>
                <select
                  id="practical-mentee"
                  value={selectedMenteeId}
                  onChange={(e) => setSelectedMenteeId(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-[#194611] outline-none"
                  required
                >
                  <option value="">Choose a mentee assigned to you...</option>
                  {mentees.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.name} {m.facility ? `(${m.facility})` : ""}
                    </option>
                  ))}
                </select>
                {mentees.length === 0 && (
                  <p className="text-xs text-amber-700">
                    No mentees are currently assigned to your account.
                  </p>
                )}
              </div>

              {/* 2. Delivery mode: In-Person vs Virtual */}
              <div className="space-y-2">
                <span className="block text-xs font-bold text-gray-800">
                  Assessment Mode *
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDeliveryMode("in_person")}
                    className={cn(
                      "rounded-xl border p-3.5 text-left transition cursor-pointer flex items-start gap-3",
                      deliveryMode === "in_person"
                        ? "border-[#194611] bg-emerald-50/60 ring-1 ring-[#194611]"
                        : "border-gray-200 bg-white hover:bg-gray-50"
                    )}
                  >
                    <MapPin className="h-4 w-4 mt-0.5 shrink-0 text-[#194611]" />
                    <div>
                      <p className="text-xs font-bold text-gray-900">In-Person</p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Direct bedside or skills-lab observation at the facility
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeliveryMode("virtual")}
                    className={cn(
                      "rounded-xl border p-3.5 text-left transition cursor-pointer flex items-start gap-3",
                      deliveryMode === "virtual"
                        ? "border-[#194611] bg-emerald-50/60 ring-1 ring-[#194611]"
                        : "border-gray-200 bg-white hover:bg-gray-50"
                    )}
                  >
                    <Video className="h-4 w-4 mt-0.5 shrink-0 text-[#194611]" />
                    <div>
                      <p className="text-xs font-bold text-gray-900">Virtual</p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Live remote clinical observation &amp; OSCE review session
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* 3. Schedule Session Direct Link Notice */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-[#194611]">
                  <CalendarClock className="h-4 w-4 text-[#194611]" />
                  <span>Session Scheduling</span>
                </div>
                <p className="text-xs text-gray-600">
                  Submitting saves this practical assessment into your Assessments list and takes you directly to Clinical Session creation with the mentee and mode pre-filled.
                </p>
              </div>

              {/* 4. Preparation Notes */}
              <div>
                <label
                  htmlFor="practical-notes"
                  className="block text-xs font-bold text-gray-800 mb-1"
                >
                  Notes / Instructions (optional)
                </label>
                <Textarea
                  id="practical-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any preparation instructions for this practical OSCE assessment..."
                  className="text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-gray-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedChecklist(null)}
                  className="text-xs font-semibold cursor-pointer"
                >
                  Back
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isCreating || !selectedMenteeId}
                  onClick={() => void handleCreatePracticalAssessment(false)}
                  className="text-xs font-semibold cursor-pointer"
                >
                  Create Without Session
                </Button>
                <Button
                  type="submit"
                  disabled={isCreating || !selectedMenteeId}
                  className="bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold cursor-pointer"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Redirecting to Session Creation...
                    </>
                  ) : (
                    <>
                      <CalendarClock className="mr-1.5 h-3.5 w-3.5" />
                      Create &amp; Schedule Session
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      )}
    </div>
  );
}
