"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
    BookOpenCheck,
    CheckCircle2,
    ChevronRight,
    ClipboardCheck,
    Search,
    X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ClinicalSession } from "@/types/clinical-session";
import type { MentorAssessment } from "@/types/mentor-assessment";
import {
    deleteAssessment,
    parseAssessmentSummary,
} from "@/services/mentor-assessments.service";
import { AssessmentsTable, type SortKey, type SortState } from "./AssessmentsTable";
import { AssessmentsPagination } from "./AssessmentsPagination";
import { AssessmentDetailDialog } from "./AssessmentDetailDialog";
import { TheoreticalExamsPanel } from "./TheoreticalExamsPanel";
import { PracticalAssessmentFlow } from "./PracticalAssessmentFlow";

type Tab = "ALL" | "PENDING" | "COMPLETED";
const PENDING_STATUSES = new Set(["PENDING", "DRAFT", "IN_REVIEW", "NEEDS_REVIEW"]);

function isAssessmentEvaluatedOrFinalized(a: MentorAssessment): boolean {
    if (!PENDING_STATUSES.has(a.status)) return true;
    return a.practicalScore !== null && a.practicalScore !== undefined && Number(a.practicalScore) > 0;
}

function findLinkedSession(
    assessment: MentorAssessment,
    sessions: ClinicalSession[]
): ClinicalSession | null {
    const activeSessions = sessions.filter(
        (s) => s.status !== "cancelled" && s.status !== "no_show"
    );
    const idTag = `[assessment #${String(assessment.id).toLowerCase()}]`;
    return (
        activeSessions.find(
            (s) =>
                String(s.preparationNotes ?? "").toLowerCase().includes(idTag) ||
                String(s.sessionGoals ?? "").toLowerCase().includes(idTag)
        ) ?? null
    );
}

const PAGE_SIZE = 8; // 24 entries = 3 pages, like the design

export function AssessmentsView({
    assessments: initialAssessments,
    sessions = [],
    loadError = null,
    initialNotice = null,
    initialSection = "overview",
    initialThematicAreaId,
    initialModuleId,
    initialStage,
    initialMenteeId,
}: {
    assessments: MentorAssessment[];
    sessions?: ClinicalSession[];
    loadError?: string | null;
    initialNotice?: { text: string; assessmentId: string } | null;
    initialSection?: "overview" | "theoretical" | "practical";
    initialThematicAreaId?: string;
    initialModuleId?: string;
    initialStage?: "PRETEST" | "POST_TEST";
    initialMenteeId?: string;
}) {
    const [assessments, setAssessments] = useState<MentorAssessment[]>(initialAssessments);
    const [activeSection, setActiveSection] = useState<"overview" | "theoretical" | "practical">(initialSection);
    const [tab, setTab] = useState<Tab>("ALL");
    const [search, setSearch] = useState("");
    const [sort, setSort] = useState<SortState>(null);
    const [page, setPage] = useState(1);

    // Detail dialog & creation banner state
    const [selectedAssessment, setSelectedAssessment] = useState<MentorAssessment | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);
    const [creationNotice, setCreationNotice] = useState<{
        text: string;
        assessmentId: string;
    } | null>(initialNotice);
    const [deletingAssessmentId, setDeletingAssessmentId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const sessionByAssessmentId = useMemo(() => {
        const map: Record<string, ClinicalSession | null> = {};
        for (const a of assessments) {
            map[a.id] = findLinkedSession(a, sessions);
        }
        return map;
    }, [assessments, sessions]);

    const pendingCount = useMemo(
        () => assessments.filter((a) => !isAssessmentEvaluatedOrFinalized(a)).length,
        [assessments]
    );

    const evaluatedCount = assessments.length - pendingCount;

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        const rows = assessments.filter((a) => {
            const evaluated = isAssessmentEvaluatedOrFinalized(a);
            const matchesTab =
                tab === "ALL" || (tab === "PENDING" ? !evaluated : evaluated);
            if (!matchesTab) return false;
            if (!q) return true;
            const summary = parseAssessmentSummary(a);
            return (
                a.menteeName.toLowerCase().includes(q) ||
                a.type.toLowerCase().includes(q) ||
                summary.title.toLowerCase().includes(q) ||
                summary.courseName.toLowerCase().includes(q) ||
                (summary.topic?.toLowerCase().includes(q) ?? false)
            );
        });
        if (!sort) return rows;

        const dir = sort.dir === "asc" ? 1 : -1;
        return [...rows].sort((x, y) => {
            const valX =
                sort.key === "name"
                    ? x.menteeName
                    : sort.key === "date"
                    ? x.date
                    : parseAssessmentSummary(x).title;
            const valY =
                sort.key === "name"
                    ? y.menteeName
                    : sort.key === "date"
                    ? y.date
                    : parseAssessmentSummary(y).title;
            return valX.localeCompare(valY) * dir;
        });
    }, [assessments, tab, search, sort]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

    const onSort = (key: SortKey) => {
        setSort((prev) =>
            prev && prev.key === key
                ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
                : { key, dir: "asc" }
        );
        setPage(1);
    };

    const handleSelectAssessment = (a: MentorAssessment) => {
        setSelectedAssessment(a);
        setIsDetailOpen(true);
    };

    const handleAssessmentUpdated = (updated: MentorAssessment) => {
        setSelectedAssessment(updated);
        setAssessments((prev) => {
            const exists = prev.some((a) => a.id === updated.id);
            return exists
                ? prev.map((a) => (a.id === updated.id ? updated : a))
                : [updated, ...prev];
        });
    };

    const handleAssessmentCreated = (created: MentorAssessment, message: string) => {
        setAssessments((prev) => [
            created,
            ...prev.filter((a) => String(a.id) !== String(created.id)),
        ]);
        setCreationNotice({ text: message, assessmentId: String(created.id) });
        setTab("ALL");
        setPage(1);
        setActiveSection("overview");
    };

    const handleDeleteAssessment = async (target: MentorAssessment) => {
        const targetId = String(target.id);
        setDeletingAssessmentId(targetId);
        setActionError(null);
        try {
            await deleteAssessment(targetId);
            setAssessments((prev) => prev.filter((a) => String(a.id) !== targetId));
            if (selectedAssessment && String(selectedAssessment.id) === targetId) {
                setSelectedAssessment(null);
                setIsDetailOpen(false);
            }
            if (creationNotice && creationNotice.assessmentId === targetId) {
                setCreationNotice(null);
            }
        } catch (err) {
            setActionError(
                err instanceof Error ? err.message : "Failed to delete assessment."
            );
        } finally {
            setDeletingAssessmentId(null);
        }
    };

    const tabs: { id: Tab; label: string }[] = [
        { id: "ALL", label: `All (${assessments.length})` },
        { id: "PENDING", label: `Pending (${pendingCount})` },
        { id: "COMPLETED", label: `Evaluated (${evaluatedCount})` },
    ];

    if (activeSection === "theoretical") {
        return (
            <div className="mx-auto max-w-6xl">
                <TheoreticalExamsPanel
                    initialThematicAreaId={initialThematicAreaId}
                    initialStage={initialStage}
                    initialMenteeId={initialMenteeId}
                    onBack={() => setActiveSection("overview")}
                />
            </div>
        );
    }

    if (activeSection === "practical") {
        return (
            <div className="mx-auto max-w-6xl">
                <PracticalAssessmentFlow
                    initialThematicAreaId={initialThematicAreaId}
                    initialModuleId={initialModuleId}
                    initialMenteeId={initialMenteeId}
                    onBack={() => setActiveSection("overview")}
                    onAssessmentCreated={handleAssessmentCreated}
                />
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            {creationNotice && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-950">
                    <span className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#194611]" />
                        <span>{creationNotice.text}</span>
                    </span>
                    <div className="flex items-center gap-3">
                        <Link
                            href={`/my-assessments/${creationNotice.assessmentId}`}
                            className="font-bold text-[#194611] hover:underline"
                        >
                            Evaluate Now →
                        </Link>
                        <button
                            type="button"
                            onClick={() => setCreationNotice(null)}
                            className="rounded p-1 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                            aria-label="Dismiss notice"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                </div>
            )}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-[#194611]">Assessments</h1>
                    <p className="mt-1 max-w-md text-sm text-gray-600">
                        Choose Theoretical Exams (Pre &amp; Post) or Practical Assessments under your thematic areas.
                    </p>
                </div>

                {loadError && (
                    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                        {loadError}
                    </div>
                )}

                <div className="flex shrink-0 items-center gap-3">
                    <label className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 shadow-2xs">
                        <Search className="h-4 w-4 text-gray-600" />
                        <input
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Search mentee, assessment, topic..."
                            className="w-56 bg-transparent text-sm outline-none placeholder:text-gray-400"
                        />
                    </label>
                </div>
            </div>

            {/* 2 Primary Assessment Options */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <button
                    type="button"
                    onClick={() => setActiveSection("theoretical")}
                    className="group rounded-2xl border border-gray-200 bg-white p-6 text-left shadow-xs transition hover:border-[#194611] hover:shadow-md cursor-pointer flex items-start justify-between gap-4"
                >
                    <div className="space-y-2">
                        <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-800 border border-amber-200">
                            <BookOpenCheck className="h-5 w-5" />
                        </span>
                        <div>
                            <h2 className="text-lg font-bold text-gray-900 group-hover:text-[#194611]">
                                Theoretical Exam
                            </h2>
                            <p className="mt-1 text-xs text-gray-600 leading-relaxed">
                                Select a Thematic Area (Course) to manage Pre-Exam entry and unlock Post-Exams once mentees complete its modules.
                            </p>
                        </div>
                        <span className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-[#194611]">
                            Manage Pre &amp; Post Exam Access
                            <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                        </span>
                    </div>
                </button>

                <button
                    type="button"
                    onClick={() => setActiveSection("practical")}
                    className="group rounded-2xl border border-gray-200 bg-white p-6 text-left shadow-xs transition hover:border-[#194611] hover:shadow-md cursor-pointer flex items-start justify-between gap-4"
                >
                    <div className="space-y-2">
                        <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[#194611] border border-emerald-200">
                            <ClipboardCheck className="h-5 w-5" />
                        </span>
                        <div>
                            <h2 className="text-lg font-bold text-gray-900 group-hover:text-[#194611]">
                                Practical Assessment
                            </h2>
                            <p className="mt-1 text-xs text-gray-600 leading-relaxed">
                                Select a Thematic Area (Course), open a module and topic, and evaluate mentees using Super Admin assessment checklists.
                            </p>
                        </div>
                        <span className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-[#194611]">
                            Open Modules &amp; Checklists
                            <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                        </span>
                    </div>
                </button>
            </div>

            <div role="tablist" className="flex gap-6 border-b border-gray-200">
                {tabs.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={tab === t.id}
                        onClick={() => {
                            setTab(t.id);
                            setPage(1);
                        }}
                        className={cn(
                            "-mb-px border-b-2 px-1 pb-3 text-sm font-semibold transition cursor-pointer",
                            tab === t.id
                                ? "border-[#194611] text-[#194611]"
                                : "border-transparent text-gray-600 hover:text-gray-900"
                        )}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
                {actionError && (
                    <div
                        role="alert"
                        className="flex items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
                    >
                        <span>{actionError}</span>
                        <button
                            type="button"
                            onClick={() => setActionError(null)}
                            className="rounded p-0.5 text-red-700 hover:bg-red-100 cursor-pointer"
                            aria-label="Dismiss error"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                )}
                <AssessmentsTable
                    rows={visible}
                    sort={sort}
                    onSort={onSort}
                    sessionByAssessmentId={sessionByAssessmentId}
                    onSelectAssessment={handleSelectAssessment}
                    onDeleteAssessment={(a) => void handleDeleteAssessment(a)}
                    deletingAssessmentId={deletingAssessmentId}
                />
                <AssessmentsPagination
                    page={safePage}
                    totalPages={totalPages}
                    total={filtered.length}
                    pageSize={PAGE_SIZE}
                    onChange={setPage}
                />
            </div>

            {/* Assessment Detail Modal */}
            <AssessmentDetailDialog
                assessment={selectedAssessment}
                linkedSession={
                    selectedAssessment ? sessionByAssessmentId[selectedAssessment.id] ?? null : null
                }
                isOpen={isDetailOpen}
                onClose={() => setIsDetailOpen(false)}
                onAssessmentUpdated={handleAssessmentUpdated}
            />
        </div>
    );
}