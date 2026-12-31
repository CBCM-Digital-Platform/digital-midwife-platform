"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  authorizeExam,
  deleteExam,
  getExam,
  getExamAnswerKey,
  importExamFromCsv,
  listExams,
  publishExam,
  setExamQuestionSetDuration,
  updateExamAnswerKey,
  type ExamAnswerKeyPayload,
  type ExamDetail,
  type ExamOption,
  type ExamStage,
  type ExamSummary,
} from "@/services/exams.service";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { parsePositiveInt } from "@/services/learning.service";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";

interface ExamsManagerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialThematicAreaId?: number | string;
}

interface SelectOption {
  id: number;
  name: string;
  status?: string;
}

type ManagerView = "exams" | "import";
type InspectorTab = "questions" | "answer-key";

interface MergedExamQuestion {
  questionId: number;
  order: number;
  text: string;
  marks: number;
  options: ExamOption[];
  correctOptionId: number | null;
  correctAnswerLabel?: string | null;
  correctAnswerText?: string | null;
}

function extractItems(raw: unknown): Array<Record<string, unknown>> {
  let payload = raw;
  for (let i = 0; i < 4; i++) {
    if (Array.isArray(payload)) {
      return payload.filter(
        (x): x is Record<string, unknown> => x !== null && typeof x === "object"
      );
    }
    if (payload && typeof payload === "object") {
      const rec = payload as Record<string, unknown>;
      const list = rec.items ?? rec.cycles ?? rec.thematic_areas ?? rec.data ?? rec.results;
      if (Array.isArray(list)) {
        return list.filter(
          (x): x is Record<string, unknown> => x !== null && typeof x === "object"
        );
      }
      if (rec.data !== undefined && rec.data !== payload) {
        payload = rec.data;
        continue;
      }
    }
    break;
  }
  return [];
}

const KNOWN_STAGE_EXAMS_KEY = "cbcm_known_exam_stage_entries";

function readKnownStageEntries(): ExamSummary[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(KNOWN_STAGE_EXAMS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as ExamSummary[]) : [];
  } catch {
    return [];
  }
}

function writeKnownStageEntry(entry: ExamSummary): void {
  if (typeof window === "undefined") return;
  try {
    const existing = readKnownStageEntries();
    const filtered = existing.filter(
      (e) => !(e.id === entry.id && e.stage === entry.stage)
    );
    window.sessionStorage.setItem(
      KNOWN_STAGE_EXAMS_KEY,
      JSON.stringify([entry, ...filtered].slice(0, 40))
    );
  } catch {
    // ignore storage quota errors
  }
}

function removeKnownStageEntriesForId(examId: number): void {
  if (typeof window === "undefined") return;
  try {
    const existing = readKnownStageEntries();
    window.sessionStorage.setItem(
      KNOWN_STAGE_EXAMS_KEY,
      JSON.stringify(existing.filter((e) => e.id !== examId))
    );
  } catch {
    // ignore
  }
}

function mergeStageExamEntries(
  backendList: ExamSummary[],
  recentlyImported?: ExamSummary
): ExamSummary[] {
  const merged = new Map<string, ExamSummary>();
  for (const ex of backendList) {
    merged.set(`${ex.id}:${ex.stage}`, ex);
  }

  const backendIds = new Set(backendList.map((ex) => ex.id));
  const seenKeys = new Set(
    backendList.map(
      (ex) =>
        `${ex.stage}:${ex.title.trim().toLowerCase()}:${ex.thematicAreaId ?? 0}:${ex.cycleId ?? 0}`
    )
  );
  for (const cached of readKnownStageEntries()) {
    if (!cached.title || (cached.totalQuestions ?? 0) <= 0) continue;
    const key = `${cached.id}:${cached.stage}`;
    const composite = `${cached.stage}:${cached.title.trim().toLowerCase()}:${cached.thematicAreaId ?? 0}:${cached.cycleId ?? 0}`;
    // Only keep cached stage entries if the exam ID exists on the backend (or matches recentlyImported)
    if (
      !merged.has(key) &&
      !seenKeys.has(composite) &&
      (backendIds.has(cached.id) || recentlyImported?.id === cached.id)
    ) {
      merged.set(key, cached);
      seenKeys.add(composite);
    }
  }

  if (recentlyImported && recentlyImported.title && (recentlyImported.totalQuestions ?? 0) > 0) {
    const key = `${recentlyImported.id}:${recentlyImported.stage}`;
    const composite = `${recentlyImported.stage}:${recentlyImported.title.trim().toLowerCase()}:${recentlyImported.thematicAreaId ?? 0}:${recentlyImported.cycleId ?? 0}`;
    const existing = merged.get(key);
    if (existing) {
      merged.set(key, {
        ...recentlyImported,
        ...existing,
        durationMinutes: existing.durationMinutes ?? recentlyImported.durationMinutes,
        questionSetId: existing.questionSetId ?? recentlyImported.questionSetId,
      });
    } else if (!seenKeys.has(composite)) {
      merged.set(key, recentlyImported);
    }
  }

  return Array.from(merged.values());
}

function formatStageLabel(stage: ExamStage): string {
  return stage === "PRE_TEST" ? "Pre-Test" : "Post-Test";
}

export function ExamsManagerModal({
  open,
  onOpenChange,
  initialThematicAreaId,
}: ExamsManagerModalProps) {
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [cycles, setCycles] = useState<SelectOption[]>([]);
  const [thematicAreas, setThematicAreas] = useState<SelectOption[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const [activeView, setActiveView] = useState<ManagerView>("exams");
  const [stageFilter, setStageFilter] = useState<"ALL" | ExamStage>("ALL");
  const [areaFilterId, setAreaFilterId] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Master-detail inspector state
  const [inspectedTarget, setInspectedTarget] = useState<{
    id: number;
    stage: ExamStage;
  } | null>(null);
  const [inspectedExamFallback, setInspectedExamFallback] = useState<ExamSummary | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("questions");
  const [selectedExamDetail, setSelectedExamDetail] = useState<ExamDetail | null>(null);
  const [selectedAnswerKey, setSelectedAnswerKey] = useState<ExamAnswerKeyPayload | null>(null);
  const [draftAnswerSelections, setDraftAnswerSelections] = useState<Record<number, number>>({});
  const [inspectorWarnings, setInspectorWarnings] = useState<string[]>([]);
  const [isLoadingPanel, setIsLoadingPanel] = useState(false);
  const [isSavingAnswerKey, setIsSavingAnswerKey] = useState(false);
  const [inspectorDurationInput, setInspectorDurationInput] = useState<string>("");
  const [isSavingDuration, setIsSavingDuration] = useState(false);

  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Import CSV form state matching ExamImportRequest schema
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [stage, setStage] = useState<ExamStage>("PRE_TEST");
  const [cycleId, setCycleId] = useState<string>("");
  const [thematicAreaId, setThematicAreaId] = useState<string>("");
  const [version, setVersion] = useState("");
  const [importDurationMinutes, setImportDurationMinutes] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const nextAvailableVersion = useMemo(() => {
    const numArea = parsePositiveInt(thematicAreaId);
    const numCycle = parsePositiveInt(cycleId);
    if (!numArea || !numCycle) return 1;
    const sameStageMax = exams
      .filter(
        (ex) =>
          ex.thematicAreaId === numArea &&
          ex.cycleId === numCycle &&
          ex.stage === stage
      )
      .reduce((max, ex) => Math.max(max, ex.version || 1), 0);
    return sameStageMax + 1;
  }, [exams, thematicAreaId, cycleId, stage]);

  const cycleNameMap = useMemo(
    () => new Map(cycles.map((c) => [c.id, c.name])),
    [cycles]
  );
  const areaNameMap = useMemo(
    () => new Map(thematicAreas.map((a) => [a.id, a.name])),
    [thematicAreas]
  );

  const stageCounts = useMemo(() => {
    let pre = 0;
    let post = 0;
    let total = 0;
    for (const exam of exams) {
      if (areaFilterId !== "ALL" && String(exam.thematicAreaId ?? "") !== areaFilterId) {
        continue;
      }
      total++;
      if (exam.stage === "PRE_TEST") pre++;
      else if (exam.stage === "POST_TEST") post++;
    }
    return { all: total, pre, post };
  }, [exams, areaFilterId]);

  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return exams.filter((exam) => {
      if (areaFilterId !== "ALL" && String(exam.thematicAreaId ?? "") !== areaFilterId) {
        return false;
      }
      if (stageFilter !== "ALL" && exam.stage !== stageFilter) return false;
      if (!q) return true;
      const areaName = (exam.thematicAreaId ? areaNameMap.get(exam.thematicAreaId) : "") ?? "";
      const cycleName = (exam.cycleId ? cycleNameMap.get(exam.cycleId) : "") ?? "";
      return (
        exam.title.toLowerCase().includes(q) ||
        areaName.toLowerCase().includes(q) ||
        cycleName.toLowerCase().includes(q)
      );
    });
  }, [exams, areaFilterId, stageFilter, searchQuery, areaNameMap, cycleNameMap]);

  const inspectedExam = useMemo(
    () =>
      inspectedTarget
        ? exams.find(
            (e) => e.id === inspectedTarget.id && e.stage === inspectedTarget.stage
          ) ?? inspectedExamFallback
        : null,
    [exams, inspectedTarget, inspectedExamFallback]
  );

  const loadData = async (recentlyImported?: ExamSummary) => {
    setIsLoading(true);
    try {
      const [examListRes, areasRes, cyclesRes] = await Promise.allSettled([
        listExams(),
        apiClient.get<unknown>(`${ENDPOINTS.THEMATIC_AREAS.BASE}?limit=100`),
        apiClient.get<unknown>(`${ENDPOINTS.CYCLES.BASE}?limit=100`),
      ]);

      if (examListRes.status === "fulfilled") {
        let baseList = mergeStageExamEntries(examListRes.value, recentlyImported);

        // If GET /api/v1/exams returns only one stage row per exam ID, check whether any
        // single-stage exam also has a complementary stage (e.g. POST_TEST) saved on the server.
        const stagesByExamId = new Map<number, Set<ExamStage>>();
        for (const item of baseList) {
          const set = stagesByExamId.get(item.id) ?? new Set<ExamStage>();
          set.add(item.stage);
          stagesByExamId.set(item.id, set);
        }

        // Only probe complementary stage via answer-key for legacy records lacking ExamSummary.questionSets
        const singleStageExams = Array.from(stagesByExamId.entries())
          .filter(([, stageSet]) => stageSet.size === 1)
          .map(([id]) => baseList.find((item) => item.id === id)!)
          .filter((item) => Boolean(item) && !item.questionSetId);

        if (singleStageExams.length > 0) {
          const discovered = await Promise.allSettled(
            singleStageExams.map(async (ex) => {
              const otherStage: ExamStage = ex.stage === "PRE_TEST" ? "POST_TEST" : "PRE_TEST";
              const keyRes = await getExamAnswerKey(ex.id, otherStage);
              if (!keyRes.questions || keyRes.questions.length === 0) return null;
              const hasRealQuestionText = keyRes.questions.some(
                (q) => q.text && !/^Question #\d+$/i.test(q.text)
              );
              if (!hasRealQuestionText) return null;
              const otherMarks = keyRes.questions.reduce(
                (sum, q) => sum + (Number(q.marks) || 1),
                0
              );
              const discoveredEntry: ExamSummary = {
                ...ex,
                stage: otherStage,
                totalQuestions: keyRes.questions.length,
                totalMarks: otherMarks || ex.totalMarks,
              };
              return discoveredEntry;
            })
          );

          const extraEntries: ExamSummary[] = [];
          for (const outcome of discovered) {
            if (outcome.status === "fulfilled" && outcome.value) {
              writeKnownStageEntry(outcome.value);
              extraEntries.push(outcome.value);
            }
          }
          if (extraEntries.length > 0) {
            baseList = mergeStageExamEntries([...baseList, ...extraEntries], recentlyImported);
          }
        }

        setExams(baseList);
      } else {
        if (recentlyImported) {
          setExams((prev) => mergeStageExamEntries(prev, recentlyImported));
        }
        setFeedback({
          type: "error",
          text:
            examListRes.reason instanceof Error
              ? examListRes.reason.message
              : "Failed to load examinations from server.",
        });
      }

      if (areasRes.status === "fulfilled") {
        const mappedAreas = extractItems(areasRes.value)
          .map((a) => ({
            id: parsePositiveInt(a.id) ?? 0,
            name: String(a.name ?? "").trim(),
          }))
          .filter((a) => a.id > 0 && a.name.length > 0);
        setThematicAreas(mappedAreas);
      }

      if (cyclesRes.status === "fulfilled") {
        const mappedCycles = extractItems(cyclesRes.value)
          .map((c) => ({
            id: parsePositiveInt(c.id) ?? 0,
            name: String(c.name ?? c.title ?? "Mentorship Cycle").trim(),
            status: String(c.status ?? "").trim() || undefined,
          }))
          .filter((c) => c.id > 0);
        setCycles(mappedCycles);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setFeedback(null);
      setConfirmDeleteId(null);
      if (initialThematicAreaId !== undefined && initialThematicAreaId !== "") {
        setAreaFilterId(String(initialThematicAreaId));
        setThematicAreaId(String(initialThematicAreaId));
      } else {
        setAreaFilterId("ALL");
      }
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialThematicAreaId]);

  const openInspector = async (
    exam: ExamSummary,
    tab: InspectorTab,
    forceReload = false
  ) => {
    setInspectedTarget({ id: exam.id, stage: exam.stage });
    setInspectedExamFallback(exam);
    setInspectorTab(tab);
    setFeedback(null);

    const alreadyLoadedForExam =
      !forceReload &&
      inspectedTarget?.id === exam.id &&
      inspectedTarget?.stage === exam.stage &&
      (selectedExamDetail?.id === exam.id || selectedAnswerKey?.examId === exam.id);

    if (alreadyLoadedForExam) {
      return;
    }

    setIsLoadingPanel(true);
    setInspectorWarnings([]);
    try {
      const [detailRes, keyRes] = await Promise.allSettled([
        getExam(exam.id, exam.stage),
        getExamAnswerKey(exam.id, exam.stage),
      ]);

      const warnings: string[] = [];
      let loadedDetail: ExamDetail | null = null;
      let loadedKey: ExamAnswerKeyPayload | null = null;

      if (detailRes.status === "fulfilled") {
        loadedDetail = detailRes.value;
        setSelectedExamDetail(detailRes.value);
        const resolvedDuration = detailRes.value.durationMinutes ?? exam.durationMinutes;
        setInspectorDurationInput(
          resolvedDuration !== null && resolvedDuration !== undefined
            ? String(resolvedDuration)
            : ""
        );
      } else {
        setSelectedExamDetail(null);
        setInspectorDurationInput(
          exam.durationMinutes !== null && exam.durationMinutes !== undefined
            ? String(exam.durationMinutes)
            : ""
        );
        warnings.push("Could not load the questions for this exam right now. Please try again.");
      }

      if (keyRes.status === "fulfilled") {
        loadedKey = keyRes.value;
        setSelectedAnswerKey(keyRes.value);
      } else {
        setSelectedAnswerKey(null);
        warnings.push("Could not load the answer key for this exam right now.");
      }

      const selections: Record<number, number> = {};
      if (loadedKey) {
        for (const kq of loadedKey.questions) {
          if (kq.correctOptionId) {
            selections[kq.questionId] = kq.correctOptionId;
            continue;
          }
          const matchingDetailQ = loadedDetail?.questions.find(
            (dq) => dq.id === kq.questionId || dq.order === kq.order
          );
          const pool =
            matchingDetailQ && matchingDetailQ.options.length > 0
              ? matchingDetailQ.options
              : kq.options;
          if (kq.correctAnswerLabel) {
            const byLabel = pool.find((o) => o.label === kq.correctAnswerLabel);
            if (byLabel) selections[kq.questionId] = byLabel.id;
          } else if (kq.correctAnswerText) {
            const byText = pool.find(
              (o) => o.text.toLowerCase() === kq.correctAnswerText?.toLowerCase()
            );
            if (byText) selections[kq.questionId] = byText.id;
          }
        }
      }
      setDraftAnswerSelections(selections);
      setInspectorWarnings(warnings);

      if (detailRes.status === "rejected" && keyRes.status === "rejected") {
        setFeedback({ type: "error", text: warnings.join(" ") });
      }
    } finally {
      setIsLoadingPanel(false);
    }
  };

  const closeInspector = () => {
    setInspectedTarget(null);
    setInspectedExamFallback(null);
    setSelectedExamDetail(null);
    setSelectedAnswerKey(null);
    setDraftAnswerSelections({});
    setInspectorWarnings([]);
  };

  const mergedQuestions = useMemo<MergedExamQuestion[]>(() => {
    const detailQuestions = selectedExamDetail?.questions ?? [];
    const keyQuestions = selectedAnswerKey?.questions ?? [];

    if (detailQuestions.length === 0 && keyQuestions.length === 0) {
      return [];
    }

    // Prefer the stage-specific Answer Key endpoint questions when available, because
    // GET /api/v1/exams/{examId}/{stage}/answer-key is guaranteed to match the inspected stage.
    if (keyQuestions.length > 0) {
      const detailById = new Map(detailQuestions.map((dq) => [dq.id, dq]));
      return keyQuestions
        .map((kq) => {
          const dq = detailById.get(kq.questionId);
          const options = kq.options.length > 0 ? kq.options : dq?.options ?? [];
          return {
            questionId: kq.questionId,
            order: kq.order || dq?.order || 0,
            text: kq.text && !/^Question #\d+$/i.test(kq.text) ? kq.text : dq?.text ?? kq.text,
            marks: kq.marks ?? dq?.marks ?? 1,
            options,
            correctOptionId: kq.correctOptionId,
            correctAnswerLabel: kq.correctAnswerLabel ?? null,
            correctAnswerText: kq.correctAnswerText ?? null,
          };
        })
        .sort((a, b) => a.order - b.order);
    }

    return detailQuestions.map((dq) => ({
      questionId: dq.id,
      order: dq.order,
      text: dq.text,
      marks: dq.marks,
      options: dq.options,
      correctOptionId: null,
      correctAnswerLabel: null,
      correctAnswerText: null,
    }));
  }, [selectedExamDetail, selectedAnswerKey]);

  const handleSaveAnswerKey = async () => {
    if (!inspectedExam || mergedQuestions.length === 0) return;
    const answers = mergedQuestions
      .map((q) => ({
        questionId: q.questionId,
        correctOptionId: draftAnswerSelections[q.questionId] ?? q.correctOptionId ?? 0,
      }))
      .filter((a) => a.correctOptionId > 0);

    if (answers.length !== mergedQuestions.length) {
      setFeedback({
        type: "error",
        text: "Select one correct option for every question before saving the answer key.",
      });
      return;
    }

    setIsSavingAnswerKey(true);
    setFeedback(null);
    try {
      await updateExamAnswerKey(inspectedExam.id, inspectedExam.stage, answers);
      setFeedback({
        type: "success",
        text: `Updated ${formatStageLabel(inspectedExam.stage)} answer key.`,
      });
      setSelectedAnswerKey((prev) => {
        const nextQuestions = mergedQuestions.map((q) => ({
          questionId: q.questionId,
          text: q.text,
          order: q.order,
          marks: q.marks,
          options: q.options,
          correctOptionId: draftAnswerSelections[q.questionId] ?? q.correctOptionId,
        }));
        return prev
          ? { ...prev, questions: nextQuestions }
          : { examId: inspectedExam.id, stage: inspectedExam.stage, questions: nextQuestions };
      });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update answer key.",
      });
    } finally {
      setIsSavingAnswerKey(false);
    }
  };

  const handleSaveInspectorDuration = async () => {
    if (!inspectedExam) return;
    const mins = Math.round(Number(inspectorDurationInput));
    if (!Number.isInteger(mins) || mins < 1 || mins > 180) {
      setFeedback({
        type: "error",
        text: "Duration must be a whole number between 1 and 180 minutes.",
      });
      return;
    }

    setIsSavingDuration(true);
    setFeedback(null);
    try {
      let qSetId = selectedExamDetail?.questionSetId ?? inspectedExam.questionSetId ?? null;
      if (!qSetId) {
        const freshDetail = await getExam(inspectedExam.id, inspectedExam.stage);
        setSelectedExamDetail(freshDetail);
        qSetId = freshDetail.questionSetId ?? null;
      }
      if (!qSetId) {
        throw new Error("Question-set ID not returned by the server for this exam stage.");
      }

      const hadDuration =
        (selectedExamDetail?.durationMinutes ?? inspectedExam.durationMinutes ?? null) !== null;
      const updatedDur = await setExamQuestionSetDuration(
        inspectedExam.id,
        qSetId,
        mins,
        { isUpdate: hadDuration }
      );

      const nextEntry: ExamSummary = {
        ...inspectedExam,
        questionSetId: updatedDur.questionSetId,
        durationMinutes: updatedDur.durationMinutes,
      };
      writeKnownStageEntry(nextEntry);
      setInspectedExamFallback(nextEntry);
      setSelectedExamDetail((prev) =>
        prev
          ? {
              ...prev,
              questionSetId: updatedDur.questionSetId,
              durationMinutes: updatedDur.durationMinutes,
            }
          : prev
      );
      await loadData(nextEntry);
      setFeedback({
        type: "success",
        text: `Set ${formatStageLabel(inspectedExam.stage)} duration to ${updatedDur.durationMinutes} minutes.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save exam duration.",
      });
    } finally {
      setIsSavingDuration(false);
    }
  };

  const handleActivateExam = async (exam: ExamSummary) => {
    const actionKey = `${exam.id}-${exam.stage}`;
    setBusyActionId(`act-${actionKey}`);
    setFeedback(null);
    try {
      let updated: ExamSummary = exam;
      if (!exam.isPublished) {
        updated = await publishExam(exam.id, exam.stage);
      }
      if (!updated.isAuthorized && !exam.isAuthorized) {
        updated = await authorizeExam(exam.id, exam.stage);
      }
      const nextEntry: ExamSummary = {
        ...exam,
        ...updated,
        stage: exam.stage,
        isPublished: true,
        isAuthorized: true,
      };
      writeKnownStageEntry(nextEntry);
      await loadData(nextEntry);
      setFeedback({
        type: "success",
        text: `"${exam.title}" (${formatStageLabel(exam.stage)}) published and authorized for mentees.`,
      });
    } catch (err: unknown) {
      await loadData().catch(() => {});
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to publish & authorize examination.",
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handlePublish = async (exam: ExamSummary) => {
    const actionKey = `${exam.id}-${exam.stage}`;
    setBusyActionId(`pub-${actionKey}`);
    setFeedback(null);
    try {
      const updated = await publishExam(exam.id, exam.stage);
      const nextEntry: ExamSummary = {
        ...exam,
        ...updated,
        stage: exam.stage,
        isPublished: true,
      };
      writeKnownStageEntry(nextEntry);
      await loadData(nextEntry);
      setFeedback({
        type: "success",
        text: `"${exam.title}" (${formatStageLabel(exam.stage)}) published.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to publish examination.",
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAuthorize = async (exam: ExamSummary) => {
    const actionKey = `${exam.id}-${exam.stage}`;
    setBusyActionId(`auth-${actionKey}`);
    setFeedback(null);
    try {
      const updated = await authorizeExam(exam.id, exam.stage);
      const nextEntry: ExamSummary = {
        ...exam,
        ...updated,
        stage: exam.stage,
        isAuthorized: true,
      };
      writeKnownStageEntry(nextEntry);
      await loadData(nextEntry);
      setFeedback({
        type: "success",
        text: `"${exam.title}" (${formatStageLabel(exam.stage)}) authorized.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to authorize examination.",
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDelete = async (exam: ExamSummary) => {
    const actionKey = `${exam.id}-${exam.stage}`;
    setBusyActionId(`del-${actionKey}`);
    setConfirmDeleteId(null);
    setFeedback(null);
    try {
      await deleteExam(exam.id);
      removeKnownStageEntriesForId(exam.id);
      if (inspectedTarget?.id === exam.id) {
        closeInspector();
      }
      await loadData();
      setFeedback({
        type: "success",
        text: `Deleted examination "${exam.title}".`,
      });
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : "Failed to delete examination.";
      const isHistoryBlocked = rawMsg.toLowerCase().includes("submission history");
      setFeedback({
        type: "error",
        text: isHistoryBlocked
          ? `Cannot delete "${exam.title}" because mentees already have submission history on this exam. Use Edit Answer Key to fix answers, or Import CSV as v${(exam.version || 1) + 1} and Publish & Authorize it instead.`
          : rawMsg,
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericCycleId = parsePositiveInt(cycleId);
    const numericAreaId = parsePositiveInt(thematicAreaId);
    let attemptVersion = parsePositiveInt(version) ?? nextAvailableVersion;

    if (!title.trim() || !numericCycleId || !numericAreaId || !csvFile) {
      setFeedback({
        type: "error",
        text: "Please enter a title, choose a cycle and thematic area, and attach a CSV file.",
      });
      return;
    }

    setIsImporting(true);
    setFeedback(null);
    try {
      let result = null;
      let lastErr: unknown = null;

      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          result = await importExamFromCsv({
            title: title.trim(),
            description: description.trim() || undefined,
            stage,
            cycleId: numericCycleId,
            thematicAreaId: numericAreaId,
            version: attemptVersion,
            file: csvFile,
          });
          break;
        } catch (err: unknown) {
          lastErr = err;
          const msg = err instanceof Error ? err.message.toLowerCase() : "";
          const isVersionConflict =
            msg.includes("already exists") ||
            msg.includes("stage and version") ||
            msg.includes("conflict");
          if (!isVersionConflict || attempt >= 3) {
            throw err;
          }
          // Re-check all exams for this cycle & area (any stage) and bump past max existing version
          const latestExams = await listExams().catch(() => exams);
          const maxAreaCycleVer = latestExams
            .filter(
              (ex) =>
                ex.thematicAreaId === numericAreaId && ex.cycleId === numericCycleId
            )
            .reduce((max, ex) => Math.max(max, ex.version || 1), 0);
          attemptVersion = Math.max(attemptVersion, maxAreaCycleVer) + 1;
        }
      }

      if (!result) {
        throw lastErr instanceof Error ? lastErr : new Error("CSV import failed.");
      }

      let resolvedQuestionSetId = result.questionSetId ?? null;
      let configuredDuration: number | null = result.durationMinutes ?? null;
      const requestedDuration = Math.round(Number(importDurationMinutes));
      let durationWarning: string | null = null;

      if (Number.isInteger(requestedDuration) && requestedDuration >= 1 && requestedDuration <= 180) {
        try {
          if (!resolvedQuestionSetId) {
            const detail = await getExam(result.id, stage);
            resolvedQuestionSetId = detail.questionSetId ?? null;
          }
          if (resolvedQuestionSetId) {
            const durRes = await setExamQuestionSetDuration(
              result.id,
              resolvedQuestionSetId,
              requestedDuration
            );
            configuredDuration = durRes.durationMinutes;
          } else {
            durationWarning = "Duration could not be saved yet (open the exam to set duration before starting).";
          }
        } catch (durErr) {
          durationWarning =
            durErr instanceof Error
              ? `Imported, but duration could not be set: ${durErr.message}`
              : "Imported, but duration could not be set.";
        }
      }

      const importedEntry: ExamSummary = {
        ...result,
        stage,
        questionSetId: resolvedQuestionSetId,
        durationMinutes: configuredDuration,
        thematicAreaId: result.thematicAreaId ?? numericAreaId,
        cycleId: result.cycleId ?? numericCycleId,
        totalQuestions: result.totalQuestions || result.questionsCreated || 0,
      };
      writeKnownStageEntry(importedEntry);

      setTitle("");
      setDescription("");
      setVersion("");
      setImportDurationMinutes("");
      setCsvFile(null);
      setSearchQuery("");
      setStageFilter("ALL");
      setAreaFilterId((prev) =>
        prev === "ALL" || prev === String(importedEntry.thematicAreaId ?? "")
          ? prev
          : String(importedEntry.thematicAreaId ?? "ALL")
      );
      setActiveView("exams");
      await loadData(importedEntry);
      await openInspector(importedEntry, "questions", true);
      setFeedback({
        type: durationWarning ? "error" : "success",
        text:
          durationWarning ??
          `Imported "${result.title}" (${formatStageLabel(stage)}, ${result.questionsCreated} questions${
            configuredDuration ? `, ${configuredDuration} min` : ""
          }). Review questions and answers on the right, then click Publish & Authorize.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "CSV import failed.",
      });
    } finally {
      setIsImporting(false);
    }
  };

  const answeredCount = useMemo(() => {
    if (mergedQuestions.length === 0) return 0;
    return mergedQuestions.filter(
      (q) => (draftAnswerSelections[q.questionId] ?? q.correctOptionId ?? 0) > 0
    ).length;
  }, [mergedQuestions, draftAnswerSelections]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-5xl lg:max-w-6xl h-[88vh] max-h-[88vh] flex flex-col gap-0 bg-white p-0 rounded-2xl shadow-2xl overflow-hidden border border-gray-200">
        {/* Top Header */}
        <DialogHeader className="px-6 py-4 pr-12 border-b border-gray-200 bg-white shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#194611] text-white flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold text-[#194611] tracking-tight">
                  Examinations Manager
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500 truncate">
                  Manage Pre-Test and Post-Test exams, inspect questions, update answer keys, publish &amp; authorize.
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* View Switcher */}
              <div className="inline-flex items-center rounded-xl bg-gray-100 p-1 border border-gray-200/80">
                <button
                  type="button"
                  onClick={() => setActiveView("exams")}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
                    activeView === "exams"
                      ? "bg-white text-[#194611] shadow-xs"
                      : "text-gray-600 hover:text-gray-900"
                  )}
                >
                  All Exams ({exams.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView("import")}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5",
                    activeView === "import"
                      ? "bg-[#194611] text-white shadow-xs"
                      : "text-gray-600 hover:text-gray-900"
                  )}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Import CSV
                </button>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadData()}
                disabled={isLoading}
                title="Refresh examinations"
                className="h-8 px-2.5 rounded-xl border-gray-200 text-gray-600 hover:text-[#194611]"
              >
                <RefreshCw className={cn("w-3.5 h-3.5", isLoading && "animate-spin")} />
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={cn(
              "px-6 py-2.5 text-xs font-medium flex items-center justify-between gap-3 border-b shrink-0",
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-900"
            )}
          >
            <div className="flex items-center gap-2 min-w-0">
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span className="leading-relaxed break-words">{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 rounded-md hover:bg-black/5 shrink-0"
              aria-label="Dismiss message"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Workspace */}
        {activeView === "import" ? (
          <div className="flex-1 min-h-0 overflow-y-auto bg-gray-50/50 p-6">
            <form
              onSubmit={handleImportSubmit}
              className="max-w-4xl mx-auto bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#194611] flex items-center justify-center">
                    <FileSpreadsheet className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">
                      Import Examination from CSV
                    </h3>
                    <p className="text-xs text-gray-500">
                      Create a new Pre-Test or Post-Test question bank for a cycle and thematic area.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
                {/* Left Column: Metadata */}
                <div className="md:col-span-7 space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700">
                      Examination Title <span className="text-red-500">*</span>
                    </label>
                    <Input
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., Adolescent Health Pre-Assessment"
                      className="h-10 rounded-xl bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">
                        Exam Stage <span className="text-red-500">*</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(["PRE_TEST", "POST_TEST"] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => {
                              setStage(s);
                              if (importDurationMinutes === "30" || importDurationMinutes === "45") {
                                setImportDurationMinutes(s === "POST_TEST" ? "45" : "30");
                              }
                            }}
                            className={cn(
                              "h-10 rounded-xl border text-xs font-semibold transition-all",
                              stage === s
                                ? "bg-[#194611] text-white border-[#194611]"
                                : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                            )}
                          >
                            {formatStageLabel(s)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-gray-700">
                          Duration (min) <span className="text-red-500">*</span>
                        </label>
                        <Input
                          type="number"
                          required
                          min={1}
                          max={180}
                          value={importDurationMinutes}
                          onChange={(e) => setImportDurationMinutes(e.target.value)}
                          placeholder="e.g., 30"
                          className="h-10 rounded-xl bg-white"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-gray-700">
                          Version
                        </label>
                        <Input
                          type="number"
                          min={1}
                          value={version}
                          placeholder={String(nextAvailableVersion)}
                          onChange={(e) => setVersion(e.target.value)}
                          className="h-10 rounded-xl bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">
                        Cycle <span className="text-red-500">*</span>
                      </label>
                      <select
                        required
                        value={cycleId}
                        onChange={(e) => setCycleId(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]/20 focus:border-[#194611]"
                      >
                        <option value="">
                          {cycles.length === 0 ? "No cycles available" : "Select mentorship cycle..."}
                        </option>
                        {cycles.map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.name}
                            {c.status ? ` (${c.status.toUpperCase()})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">
                        Thematic Area <span className="text-red-500">*</span>
                      </label>
                      <select
                        required
                        value={thematicAreaId}
                        onChange={(e) => setThematicAreaId(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-gray-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]/20 focus:border-[#194611]"
                      >
                        <option value="">
                          {thematicAreas.length === 0 ? "No thematic areas available" : "Select thematic area..."}
                        </option>
                        {thematicAreas.map((a) => (
                          <option key={a.id} value={String(a.id)}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700">
                      Description (optional)
                    </label>
                    <Textarea
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Brief scope or instructions for this examination..."
                      className="rounded-xl bg-white resize-none"
                    />
                  </div>
                </div>

                {/* Right Column: File Upload & Schema Reference */}
                <div className="md:col-span-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-gray-700">
                      CSV Question Bank <span className="text-red-500">*</span>
                    </label>
                    <label
                      htmlFor="exam-csv-upload"
                      className={cn(
                        "flex flex-col items-center justify-center text-center p-6 rounded-2xl border-2 border-dashed cursor-pointer transition-colors min-h-[180px]",
                        csvFile
                          ? "border-emerald-300 bg-emerald-50/40"
                          : "border-gray-200 bg-gray-50/70 hover:border-[#194611]/40 hover:bg-emerald-50/20"
                      )}
                    >
                      <input
                        id="exam-csv-upload"
                        type="file"
                        accept=".csv,text/csv"
                        onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
                        className="sr-only"
                      />
                      <div
                        className={cn(
                          "w-11 h-11 rounded-xl flex items-center justify-center mb-3",
                          csvFile
                            ? "bg-emerald-100 text-[#194611]"
                            : "bg-white text-gray-500 border border-gray-200"
                        )}
                      >
                        <Upload className="w-5 h-5" />
                      </div>
                      {csvFile ? (
                        <>
                          <p className="text-sm font-semibold text-gray-900 break-all">
                            {csvFile.name}
                          </p>
                          <p className="text-xs text-gray-500 mt-1">
                            {(csvFile.size / 1024).toFixed(1)} KB · Click to replace file
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-sm font-semibold text-gray-800">
                            Choose CSV file to upload
                          </p>
                          <p className="text-xs text-gray-500 mt-1">
                            UTF-8 encoded `.csv` question sheet
                          </p>
                        </>
                      )}
                    </label>
                  </div>

                  <div className="rounded-xl bg-gray-50 border border-gray-200 p-3.5 text-xs text-gray-600 space-y-1.5">
                    <p className="font-semibold text-gray-800">Expected CSV Columns</p>
                    <p className="text-[11px] leading-relaxed text-gray-500">
                      UTF-8 CSV containing{" "}
                      <code className="px-1 py-0.5 rounded bg-gray-200/70 text-gray-800">question</code>,{" "}
                      <code className="px-1 py-0.5 rounded bg-gray-200/70 text-gray-800">option_a</code>,{" "}
                      <code className="px-1 py-0.5 rounded bg-gray-200/70 text-gray-800">option_b</code>,{" "}
                      <code className="px-1 py-0.5 rounded bg-gray-200/70 text-gray-800">option_c</code>,{" "}
                      <code className="px-1 py-0.5 rounded bg-gray-200/70 text-gray-800">option_d</code>,{" "}
                      <code className="px-1 py-0.5 rounded bg-gray-200/70 text-gray-800">correct_answer</code>, and{" "}
                      <code className="px-1 py-0.5 rounded bg-gray-200/70 text-gray-800">marks</code>.
                    </p>
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-gray-50/70 border-t border-gray-100 flex items-center justify-end gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveView("exams")}
                  className="rounded-xl"
                >
                  Back to Exams
                </Button>
                <Button
                  type="submit"
                  disabled={isImporting}
                  className="bg-[#194611] hover:bg-[#194611]/90 text-white rounded-xl px-5 font-semibold"
                >
                  {isImporting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Importing CSV...
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 mr-2" />
                      Import Examination
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        ) : (
          <>
            {/* Filter Toolbar */}
            <div className="px-6 py-3 bg-gray-50/70 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { value: "ALL", label: `All (${stageCounts.all})` },
                    { value: "PRE_TEST", label: `Pre-Test (${stageCounts.pre})` },
                    { value: "POST_TEST", label: `Post-Test (${stageCounts.post})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setStageFilter(item.value)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border",
                      stageFilter === item.value
                        ? "bg-[#194611] text-white border-[#194611]"
                        : "bg-white text-gray-600 border-gray-200 hover:bg-gray-100"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                {thematicAreas.length > 0 && (
                  <select
                    value={areaFilterId}
                    onChange={(e) => setAreaFilterId(e.target.value)}
                    aria-label="Filter by thematic area"
                    className="h-9 max-w-[200px] px-2.5 rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#194611]/20"
                  >
                    <option value="ALL">All Thematic Areas</option>
                    {thematicAreas.map((area) => (
                      <option key={area.id} value={String(area.id)}>
                        {area.name}
                      </option>
                    ))}
                  </select>
                )}

                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search title, area, cycle..."
                    className="h-9 pl-9 pr-8 rounded-xl bg-white border-gray-200 text-xs"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      aria-label="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Split Workspace: Exam List + Live Inspector */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
              {/* Left / Full Exam List */}
              <div
                className={cn(
                  "overflow-y-auto p-5 space-y-3 bg-white",
                  inspectedExam ? "lg:col-span-5 border-b lg:border-b-0 lg:border-r border-gray-200" : "lg:col-span-12"
                )}
              >
                {isLoading && exams.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 text-gray-500">
                    <Loader2 className="w-7 h-7 animate-spin text-[#194611] mb-3" />
                    <p className="text-sm font-medium">Loading examinations...</p>
                  </div>
                ) : filteredExams.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 px-4 text-center rounded-2xl border border-dashed border-gray-200 bg-gray-50/50">
                    <FileSpreadsheet className="w-10 h-10 text-gray-300 mb-3" />
                    <p className="text-sm font-semibold text-gray-700">
                      {exams.length === 0 ? "No examinations imported yet" : "No matching examinations"}
                    </p>
                    <p className="text-xs text-gray-500 mt-1 max-w-sm">
                      {exams.length === 0
                        ? "Import a CSV question bank to create a Pre-Test or Post-Test examination."
                        : "Try clearing your search or switching the stage filter."}
                    </p>
                    {exams.length === 0 && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setActiveView("import")}
                        className="mt-4 bg-[#194611] hover:bg-[#194611]/90 text-white rounded-xl"
                      >
                        <Plus className="w-4 h-4 mr-1.5" />
                        Import CSV
                      </Button>
                    )}
                  </div>
                ) : (
                  filteredExams.map((exam) => {
                    const areaLabel = exam.thematicAreaId
                      ? areaNameMap.get(exam.thematicAreaId) ?? "Thematic Area"
                      : null;
                    const cycleLabel = exam.cycleId
                      ? cycleNameMap.get(exam.cycleId) ?? "Cycle"
                      : null;
                    const rowKey = `${exam.id}-${exam.stage}`;
                    const isSelected =
                      inspectedExam?.id === exam.id && inspectedExam?.stage === exam.stage;
                    const isConfirmingDelete = confirmDeleteId === exam.id;

                    return (
                      <div
                        key={rowKey}
                        className={cn(
                          "rounded-xl border p-4 transition-all",
                          isSelected
                            ? "border-[#194611] bg-emerald-50/30 ring-1 ring-[#194611]/15"
                            : "border-gray-200 bg-white hover:border-gray-300"
                        )}
                      >
                        <div
                          className={cn(
                            "flex gap-3",
                            inspectedExam
                              ? "flex-col"
                              : "flex-col lg:flex-row lg:items-center lg:justify-between"
                          )}
                        >
                          {/* Exam Meta */}
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] font-bold px-2 py-0.5 border",
                                  exam.stage === "PRE_TEST"
                                    ? "bg-blue-50 text-blue-700 border-blue-200"
                                    : "bg-purple-50 text-purple-700 border-purple-200"
                                )}
                              >
                                {formatStageLabel(exam.stage)}
                              </Badge>

                              {exam.isPublished ? (
                                <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 text-[10px] font-semibold">
                                  Published
                                </Badge>
                              ) : (
                                <Badge variant="secondary" className="text-[10px] font-medium">
                                  Draft
                                </Badge>
                              )}

                              {exam.isAuthorized && (
                                <Badge className="bg-[#FDD028]/30 text-[#194611] hover:bg-[#FDD028]/30 text-[10px] font-semibold">
                                  Authorized
                                </Badge>
                              )}

                              <span className="text-[11px] font-medium text-gray-400">
                                v{exam.version}
                              </span>

                              {exam.durationMinutes ? (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] font-semibold bg-white text-gray-700 border-gray-200 px-2 py-0.5"
                                >
                                  <Clock className="w-2.5 h-2.5 mr-1 text-[#194611]" />
                                  {exam.durationMinutes} min
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] font-semibold bg-amber-50 text-amber-800 border-amber-200 px-2 py-0.5"
                                >
                                  Duration not set
                                </Badge>
                              )}
                            </div>

                            <h4 className="text-sm font-bold text-gray-900 truncate">
                              {exam.title}
                            </h4>

                            {exam.description && !inspectedExam && (
                              <p className="text-xs text-gray-500 line-clamp-1">
                                {exam.description}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                              <span>
                                <strong className="text-gray-700 font-semibold">{exam.totalQuestions}</strong>{" "}
                                questions
                              </span>
                              <span>·</span>
                              <span>
                                <strong className="text-gray-700 font-semibold">{exam.totalMarks}</strong>{" "}
                                marks
                              </span>
                              {areaLabel && (
                                <>
                                  <span>·</span>
                                  <span className="truncate max-w-[180px]">{areaLabel}</span>
                                </>
                              )}
                              {cycleLabel && (
                                <>
                                  <span>·</span>
                                  <span className="truncate max-w-[160px]">{cycleLabel}</span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Row Actions */}
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <Button
                              type="button"
                              variant={isSelected && inspectorTab === "questions" ? "default" : "outline"}
                              size="sm"
                              onClick={() => void openInspector(exam, "questions")}
                              className={cn(
                                "h-8 px-2.5 text-xs rounded-lg",
                                isSelected && inspectorTab === "questions"
                                  ? "bg-[#194611] text-white hover:bg-[#194611]/90"
                                  : ""
                              )}
                            >
                              <Eye className="w-3.5 h-3.5 mr-1.5" />
                              Questions
                            </Button>

                            <Button
                              type="button"
                              variant={isSelected && inspectorTab === "answer-key" ? "default" : "outline"}
                              size="sm"
                              onClick={() => void openInspector(exam, "answer-key")}
                              className={cn(
                                "h-8 px-2.5 text-xs rounded-lg",
                                isSelected && inspectorTab === "answer-key"
                                  ? "bg-[#194611] text-white hover:bg-[#194611]/90"
                                  : ""
                              )}
                            >
                              <KeyRound className="w-3.5 h-3.5 mr-1.5" />
                              Answer Key
                            </Button>

                            {(!exam.isPublished || !exam.isAuthorized) && (
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyActionId === `act-${rowKey}`}
                                onClick={() => void handleActivateExam(exam)}
                                className="h-8 px-2.5 text-xs rounded-lg bg-[#194611] hover:bg-[#194611]/90 text-white"
                              >
                                {busyActionId === `act-${rowKey}` ? (
                                  <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                                ) : (
                                  <ShieldCheck className="w-3.5 h-3.5 mr-1" />
                                )}
                                Publish &amp; Authorize
                              </Button>
                            )}

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={exam.isPublished || busyActionId === `pub-${rowKey}` || busyActionId === `act-${rowKey}`}
                              onClick={() => void handlePublish(exam)}
                              className={cn(
                                "h-8 px-2.5 text-xs rounded-lg",
                                exam.isPublished && "opacity-60 cursor-default"
                              )}
                            >
                              {busyActionId === `pub-${rowKey}` ? (
                                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                              )}
                              {exam.isPublished ? "Published" : "Publish"}
                            </Button>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={exam.isAuthorized || busyActionId === `auth-${rowKey}` || busyActionId === `act-${rowKey}`}
                              onClick={() => void handleAuthorize(exam)}
                              className={cn(
                                "h-8 px-2.5 text-xs rounded-lg",
                                exam.isAuthorized && "opacity-60 cursor-default"
                              )}
                            >
                              {busyActionId === `auth-${rowKey}` ? (
                                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5 mr-1 text-[#194611]" />
                              )}
                              {exam.isAuthorized ? "Authorized" : "Authorize"}
                            </Button>

                            {isConfirmingDelete ? (
                              <div className="inline-flex items-center gap-1 ml-0.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busyActionId === `del-${rowKey}`}
                                  onClick={() => void handleDelete(exam)}
                                  className="h-8 px-2.5 text-xs rounded-lg bg-red-600 hover:bg-red-700 text-white"
                                >
                                  {busyActionId === `del-${rowKey}` ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    "Confirm"
                                  )}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="h-8 px-2 text-xs rounded-lg text-gray-500"
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setConfirmDeleteId(exam.id)}
                                className="h-8 w-8 p-0 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                                title="Delete examination"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Right Inspector Pane */}
              {inspectedExam && (
                <div className="lg:col-span-7 flex flex-col min-h-0 bg-gray-50/60">
                  {/* Inspector Header */}
                  <div className="px-5 py-3.5 bg-white border-b border-gray-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-gray-900 truncate">
                          {inspectedExam.title}
                        </span>
                        <Badge
                          variant="outline"
                          className="text-[10px] font-semibold shrink-0"
                        >
                          {formatStageLabel(inspectedExam.stage)}
                        </Badge>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {inspectedExam.totalQuestions} questions · {inspectedExam.totalMarks} total marks
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1">
                        <Clock className="w-3.5 h-3.5 text-[#194611] shrink-0" />
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={inspectorDurationInput}
                          onChange={(e) => setInspectorDurationInput(e.target.value)}
                          placeholder="Min"
                          aria-label="Exam duration in minutes"
                          className="w-14 bg-white rounded border border-gray-200 px-1.5 py-0.5 text-xs font-semibold text-gray-900 text-center focus:outline-none focus:border-[#194611]"
                        />
                        <span className="text-[11px] text-gray-500">min</span>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isSavingDuration}
                          onClick={() => void handleSaveInspectorDuration()}
                          className="h-6 px-2 text-[11px] rounded bg-[#194611] hover:bg-[#194611]/90 text-white"
                        >
                          {isSavingDuration ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            "Save"
                          )}
                        </Button>
                      </div>

                      <div className="inline-flex rounded-lg bg-gray-100 p-0.5 border border-gray-200">
                        <button
                          type="button"
                          onClick={() => void openInspector(inspectedExam, "questions")}
                          className={cn(
                            "px-2.5 py-1 rounded-md text-xs font-semibold transition-all",
                            inspectorTab === "questions"
                              ? "bg-white text-[#194611] shadow-xs"
                              : "text-gray-600 hover:text-gray-900"
                          )}
                        >
                          Questions &amp; Answers
                        </button>
                        <button
                          type="button"
                          onClick={() => void openInspector(inspectedExam, "answer-key")}
                          className={cn(
                            "px-2.5 py-1 rounded-md text-xs font-semibold transition-all",
                            inspectorTab === "answer-key"
                              ? "bg-white text-[#194611] shadow-xs"
                              : "text-gray-600 hover:text-gray-900"
                          )}
                        >
                          Edit Answer Key
                        </button>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={closeInspector}
                        className="h-7 w-7 p-0 rounded-lg text-gray-400 hover:text-gray-700"
                        aria-label="Close inspector"
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Inspector Body */}
                  <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-3">
                    {!isLoadingPanel && inspectorWarnings.length > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 space-y-1">
                        {inspectorWarnings.map((warn, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            <span>{warn}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {isLoadingPanel ? (
                      <div className="flex flex-col items-center justify-center py-16 text-gray-500">
                        <Loader2 className="w-6 h-6 animate-spin text-[#194611] mb-2" />
                        <p className="text-xs font-medium">
                          Loading questions and answers...
                        </p>
                      </div>
                    ) : mergedQuestions.length === 0 ? (
                      <div className="text-center py-12 text-xs text-gray-500">
                        No questions returned for this examination.
                      </div>
                    ) : inspectorTab === "questions" ? (
                      mergedQuestions.map((q, idx) => {
                        const correctOption = q.options.find(
                          (opt) => opt.id === q.correctOptionId
                        );
                        const answerDisplay = correctOption
                          ? `${correctOption.label}. ${correctOption.text}`
                          : q.correctAnswerLabel && q.correctAnswerText
                            ? `${q.correctAnswerLabel}. ${q.correctAnswerText}`
                            : q.correctAnswerLabel ?? q.correctAnswerText ?? null;
                        return (
                          <div
                            key={q.questionId}
                            className="rounded-xl bg-white border border-gray-200 p-4 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-sm font-semibold text-gray-900 leading-snug">
                                <span className="text-[#194611] mr-1.5">
                                  Q{q.order || idx + 1}.
                                </span>
                                {q.text}
                              </p>
                              <Badge
                                variant="secondary"
                                className="text-[10px] font-semibold shrink-0"
                              >
                                {q.marks} {q.marks === 1 ? "pt" : "pts"}
                              </Badge>
                            </div>

                            {q.options.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {q.options.map((opt) => {
                                  const isCorrect =
                                    (q.correctOptionId !== null &&
                                      opt.id === q.correctOptionId) ||
                                    (Boolean(q.correctAnswerLabel) &&
                                      opt.label === q.correctAnswerLabel);
                                  return (
                                    <div
                                      key={opt.id}
                                      className={cn(
                                        "px-3 py-2 rounded-lg border text-xs flex items-start justify-between gap-2",
                                        isCorrect
                                          ? "bg-emerald-50 border-emerald-300 text-[#194611] font-semibold"
                                          : "bg-gray-50 border-gray-100 text-gray-700"
                                      )}
                                    >
                                      <div className="flex items-start gap-2 min-w-0">
                                        <span className="font-bold text-[#194611] shrink-0">
                                          {opt.label}.
                                        </span>
                                        <span className="break-words">{opt.text}</span>
                                      </div>
                                      {isCorrect && (
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="text-xs text-gray-400 italic">
                                No answer choices returned for this question.
                              </p>
                            )}

                            {answerDisplay ? (
                              <div className="pt-1.5 border-t border-gray-100 flex items-center gap-1.5 text-xs text-emerald-800">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>
                                  Answer:{" "}
                                  <strong className="font-semibold">
                                    {answerDisplay}
                                  </strong>
                                </span>
                              </div>
                            ) : (
                              <div className="pt-1.5 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                                <span>Answer key not returned for this question.</span>
                                {q.options.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setInspectorTab("answer-key")}
                                    className="font-semibold text-[#194611] hover:underline"
                                  >
                                    Set Answer Key
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      mergedQuestions.map((q, idx) => {
                        const selectedOptId =
                          draftAnswerSelections[q.questionId] ?? q.correctOptionId ?? 0;
                        return (
                          <div
                            key={q.questionId}
                            className="rounded-xl bg-white border border-gray-200 p-4 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-sm font-semibold text-gray-900 leading-snug">
                                <span className="text-[#194611] mr-1.5">
                                  Q{q.order || idx + 1}.
                                </span>
                                {q.text}
                              </p>
                              <Badge
                                variant="secondary"
                                className="text-[10px] font-semibold shrink-0"
                              >
                                {q.marks} {q.marks === 1 ? "pt" : "pts"}
                              </Badge>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {q.options.map((opt) => {
                                const isChecked = selectedOptId === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() =>
                                      setDraftAnswerSelections((prev) => ({
                                        ...prev,
                                        [q.questionId]: opt.id,
                                      }))
                                    }
                                    className={cn(
                                      "px-3 py-2 rounded-lg border text-left text-xs transition-all flex items-start gap-2",
                                      isChecked
                                        ? "bg-emerald-50 border-[#194611] text-[#194611] font-semibold"
                                        : "bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100"
                                    )}
                                  >
                                    <span
                                      className={cn(
                                        "w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 text-[10px] font-bold",
                                        isChecked
                                          ? "bg-[#194611] text-white border-[#194611]"
                                          : "bg-white text-gray-500 border-gray-300"
                                      )}
                                    >
                                      {opt.label}
                                    </span>
                                    <span>{opt.text}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Sticky Answer Key Save Bar */}
                  {inspectorTab === "answer-key" && mergedQuestions.length > 0 && (
                    <div className="px-5 py-3 bg-white border-t border-gray-200 flex items-center justify-between gap-3 shrink-0">
                      <span className="text-xs text-gray-500">
                        <strong className="text-gray-800">{answeredCount}</strong> of{" "}
                        <strong className="text-gray-800">
                          {mergedQuestions.length}
                        </strong>{" "}
                        questions marked
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSavingAnswerKey}
                        onClick={() => void handleSaveAnswerKey()}
                        className="bg-[#194611] hover:bg-[#194611]/90 text-white rounded-xl px-4 text-xs font-semibold"
                      >
                        {isSavingAnswerKey ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          "Save Answer Key"
                        )}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
