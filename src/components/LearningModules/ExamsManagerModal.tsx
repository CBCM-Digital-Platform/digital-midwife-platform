"use client";

import React, { useEffect, useState } from "react";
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
  getExam,
  importExamFromCsv,
  listExams,
  publishExam,
  type ExamDetail,
  type ExamStage,
  type ExamSummary,
} from "@/services/exams.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { parsePositiveInt } from "@/services/learning.service";
import { cn } from "@/lib/utils";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
} from "lucide-react";

interface ExamsManagerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface SelectOption {
  id: number;
  name: string;
}

export function ExamsManagerModal({ open, onOpenChange }: ExamsManagerModalProps) {
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [cycles, setCycles] = useState<SelectOption[]>([]);
  const [thematicAreas, setThematicAreas] = useState<SelectOption[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedExamDetail, setSelectedExamDetail] = useState<ExamDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Import CSV form state
  const [showImportForm, setShowImportForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [stage, setStage] = useState<ExamStage>("PRE_TEST");
  const [cycleId, setCycleId] = useState<string>("");
  const [thematicAreaId, setThematicAreaId] = useState<string>("");
  const [version, setVersion] = useState("1");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const loadData = async () => {
    setIsLoading(true);
    setFeedback(null);
    try {
      const [examList, areasRes, cyclesRes] = await Promise.allSettled([
        listExams(),
        getThematicAreas(),
        apiClient.get<unknown>(ENDPOINTS.CYCLES.BASE),
      ]);

      if (examList.status === "fulfilled") {
        setExams(examList.value);
      } else {
        setFeedback({
          type: "error",
          text:
            examList.reason instanceof Error
              ? examList.reason.message
              : "Failed to load examinations from server.",
        });
      }

      if (areasRes.status === "fulfilled") {
        const mappedAreas = areasRes.value
          .map((a) => ({
            id: parsePositiveInt(a.id) ?? 0,
            name: a.name,
          }))
          .filter((a) => a.id > 0);
        setThematicAreas(mappedAreas);
        if (mappedAreas.length > 0 && !thematicAreaId) {
          setThematicAreaId(String(mappedAreas[0].id));
        }
      }

      if (cyclesRes.status === "fulfilled") {
        const raw = cyclesRes.value as Record<string, unknown>;
        const data = raw?.data ?? raw;
        const arr = Array.isArray(data)
          ? data
          : Array.isArray((data as Record<string, unknown>)?.items)
            ? ((data as Record<string, unknown>).items as unknown[])
            : [];
        const mappedCycles = arr
          .map((c) => {
            const rec = c as Record<string, unknown>;
            const id = parsePositiveInt(rec.id) ?? 0;
            const name = String(rec.name ?? rec.title ?? `Cycle #${id}`);
            return { id, name };
          })
          .filter((c) => c.id > 0);
        setCycles(mappedCycles);
        if (mappedCycles.length > 0 && !cycleId) {
          setCycleId(String(mappedCycles[0].id));
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleViewExam = async (examId: number) => {
    setIsLoadingDetail(true);
    setFeedback(null);
    try {
      const detail = await getExam(examId);
      setSelectedExamDetail(detail);
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load examination details.",
      });
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handlePublish = async (examId: number) => {
    setBusyActionId(`pub-${examId}`);
    setFeedback(null);
    try {
      await publishExam(examId);
      await loadData();
      setFeedback({ type: "success", text: `Examination #${examId} published.` });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to publish examination.",
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAuthorize = async (examId: number) => {
    setBusyActionId(`auth-${examId}`);
    setFeedback(null);
    try {
      await authorizeExam(examId);
      await loadData();
      setFeedback({ type: "success", text: `Examination #${examId} authorized for mentees.` });
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to authorize examination.",
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericCycleId = parsePositiveInt(cycleId);
    const numericAreaId = parsePositiveInt(thematicAreaId);
    const numericVersion = parsePositiveInt(version) ?? 1;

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
      const result = await importExamFromCsv({
        title: title.trim(),
        description: description.trim() || undefined,
        stage,
        cycleId: numericCycleId,
        thematicAreaId: numericAreaId,
        version: numericVersion,
        file: csvFile,
      });
      setFeedback({
        type: "success",
        text: `Imported "${result.title}" (${result.questionsCreated} questions). Remember to Publish and Authorize it for mentees.`,
      });
      setTitle("");
      setDescription("");
      setCsvFile(null);
      setShowImportForm(false);
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "CSV import failed.",
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl bg-white p-6 rounded-2xl shadow-xl">
        <DialogHeader className="pb-3 border-b border-gray-100">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-[#194611] flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-4 h-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-gray-900">
                  Examinations Manager (PRE_TEST & POST_TEST)
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500 mt-0.5">
                  Import CSV exam banks, inspect questions, and publish/authorize examinations for mentees.
                </DialogDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={loadData}
                disabled={isLoading}
                className="h-8 text-xs cursor-pointer"
              >
                <RefreshCw className={cn("w-3.5 h-3.5 mr-1", isLoading && "animate-spin")} />
                Refresh
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setShowImportForm((prev) => !prev)}
                className="bg-[#194611] hover:bg-[#13360d] text-white h-8 text-xs cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 mr-1" />
                {showImportForm ? "Hide Import Form" : "Import CSV Exam"}
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="py-4 space-y-4 max-h-[65vh] overflow-y-auto pr-1 text-xs">
          {feedback && (
            <div
              className={cn(
                "p-3 rounded-xl border flex items-start gap-2",
                feedback.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-red-50 border-red-200 text-red-800"
              )}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {showImportForm && (
            <form
              onSubmit={handleImportSubmit}
              className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3"
            >
              <div className="flex items-center gap-2 font-bold text-[#194611]">
                <FileSpreadsheet className="w-4 h-4" />
                <span>Import Examination from CSV (/api/v1/exams/import)</span>
              </div>
              <p className="text-[11px] text-gray-600">
                Required UTF-8 CSV columns: <code className="font-mono">question, option_a, option_b, option_c, option_d, correct_answer, marks</code>
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Title *</label>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Family Planning Post-Test"
                    className="h-8 text-xs bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Stage *</label>
                  <select
                    value={stage}
                    onChange={(e) => setStage(e.target.value as ExamStage)}
                    className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs"
                  >
                    <option value="PRE_TEST">PRE_TEST</option>
                    <option value="POST_TEST">POST_TEST</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Mentorship Cycle *</label>
                  <select
                    value={cycleId}
                    onChange={(e) => setCycleId(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs"
                    required
                  >
                    <option value="">Select Cycle...</option>
                    {cycles.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name} (#{c.id})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Thematic Area *</label>
                  <select
                    value={thematicAreaId}
                    onChange={(e) => setThematicAreaId(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-md border border-gray-200 bg-white text-xs"
                    required
                  >
                    <option value="">Select Thematic Area...</option>
                    {thematicAreas.map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        {t.name} (#{t.id})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Version</label>
                  <Input
                    type="number"
                    min={1}
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    className="h-8 text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">CSV File *</label>
                  <Input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
                    className="h-8 text-xs bg-white file:text-xs"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Description (Optional)</label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional examination instructions or scope notes..."
                  rows={2}
                  className="text-xs bg-white"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowImportForm(false)}
                  className="h-8 text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isImporting}
                  className="bg-[#194611] hover:bg-[#13360d] text-white h-8 text-xs cursor-pointer"
                >
                  {isImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
                  Upload & Import CSV
                </Button>
              </div>
            </form>
          )}

          {selectedExamDetail && (
            <div className="p-4 rounded-xl border border-gray-200 bg-gray-50/70 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-gray-900">
                    {selectedExamDetail.title} ({selectedExamDetail.stage} • v{selectedExamDetail.version})
                  </h4>
                  <p className="text-[11px] text-gray-500">
                    {selectedExamDetail.questions.length} questions • {selectedExamDetail.totalMarks} total marks
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedExamDetail(null)}
                  className="h-7 text-[11px]"
                >
                  Close Preview
                </Button>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {selectedExamDetail.questions.map((q, idx) => (
                  <div key={q.id} className="p-2.5 rounded-lg border border-gray-200 bg-white space-y-1">
                    <p className="font-semibold text-gray-900">
                      {idx + 1}. {q.text} <span className="text-gray-400">({q.marks}m)</span>
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-gray-600 pl-3">
                      {q.options.map((opt) => (
                        <div key={opt.id}>
                          {opt.label}) {opt.text}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="py-10 text-center text-gray-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#194611]" />
              <span>Loading examinations...</span>
            </div>
          ) : exams.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-gray-200 text-center text-gray-500">
              No examinations imported yet. Click <strong>Import CSV Exam</strong> to upload PRE_TEST or POST_TEST questions.
            </div>
          ) : (
            <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
              {exams.map((exam) => (
                <div
                  key={exam.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-gray-50/50"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-gray-900">{exam.title}</span>
                      <Badge variant="outline" className="text-[10px] font-bold">
                        {exam.stage}
                      </Badge>
                      <Badge
                        className={cn(
                          "text-[10px]",
                          exam.isPublished
                            ? "bg-emerald-100 text-[#194611] border-emerald-200"
                            : "bg-gray-100 text-gray-600"
                        )}
                      >
                        {exam.isPublished ? "Published" : "Draft"}
                      </Badge>
                      <Badge
                        className={cn(
                          "text-[10px]",
                          exam.isAuthorized
                            ? "bg-emerald-100 text-[#194611] border-emerald-200"
                            : "bg-amber-100 text-amber-800 border-amber-200"
                        )}
                      >
                        {exam.isAuthorized ? "Authorized" : "Pending Auth"}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-gray-500">
                      ID #{exam.id} • Cycle #{exam.cycleId ?? "-"} • Thematic Area #{exam.thematicAreaId ?? "-"} • v{exam.version} • {exam.totalQuestions} Qs ({exam.totalMarks} marks)
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isLoadingDetail}
                      onClick={() => handleViewExam(exam.id)}
                      className="h-7 text-[11px] cursor-pointer"
                    >
                      <Eye className="w-3 h-3 mr-1" />
                      Preview
                    </Button>
                    {!exam.isPublished && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyActionId === `pub-${exam.id}`}
                        onClick={() => handlePublish(exam.id)}
                        className="h-7 text-[11px] bg-[#194611] hover:bg-[#13360d] text-white cursor-pointer"
                      >
                        {busyActionId === `pub-${exam.id}` ? (
                          <Loader2 className="w-3 h-3 animate-spin mr-1" />
                        ) : null}
                        Publish
                      </Button>
                    )}
                    {!exam.isAuthorized && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyActionId === `auth-${exam.id}`}
                        onClick={() => handleAuthorize(exam.id)}
                        className="h-7 text-[11px] border-[#194611] text-[#194611] hover:bg-emerald-50 cursor-pointer"
                      >
                        {busyActionId === `auth-${exam.id}` ? (
                          <Loader2 className="w-3 h-3 animate-spin mr-1" />
                        ) : (
                          <ShieldCheck className="w-3 h-3 mr-1" />
                        )}
                        Authorize
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
