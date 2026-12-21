import { useState } from "react";
import Link from "next/link";
import {
    ArrowUpDown,
    Calendar,
    CalendarPlus,
    CheckCircle2,
    ChevronDown,
    Clock,
    Eye,
    Loader2,
    Trash2,
    type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ClinicalSession } from "@/types/clinical-session";
import type { MentorAssessment } from "@/types/mentor-assessment";
import {
    isAssessmentEvaluatedOrSubmitted,
    parseAssessmentSummary,
} from "@/services/mentor-assessments.service";
import { MenteeAvatar } from "@/components/MyMentees/MenteeParts";

export type SortKey = "name" | "date" | "type";
export type SortState = { key: SortKey; dir: "asc" | "desc" } | null;

function formatShortDate(iso?: string): string {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
    });
}

function StatusBadge({ a }: { a: MentorAssessment }) {
    const hasPracticalScore =
        a.practicalScore !== null &&
        a.practicalScore !== undefined &&
        Number(a.practicalScore) > 0;
    const hasPracticalPct =
        a.practicalPercentage !== null && a.practicalPercentage !== undefined;
    const hasPracticalResult =
        Boolean(a.hasSubmittedPractical) || hasPracticalScore || hasPracticalPct;

    if (["PENDING", "DRAFT", "IN_REVIEW"].includes(a.status)) {
        if (hasPracticalResult) {
            const labelSuffix = hasPracticalPct
                ? ` (${Math.round(Number(a.practicalPercentage))}%)`
                : hasPracticalScore
                  ? ` (${a.practicalScore}/5)`
                  : "";
            return (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                    <Clock className="h-3 w-3 text-amber-600" />
                    Draft · Checklist Saved{labelSuffix}
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                <Clock className="h-3 w-3" />
                {a.status === "IN_REVIEW" ? "In Review" : a.status === "DRAFT" ? "Draft" : "Pending"}
            </span>
        );
    }

    const needsReview = a.status === "NEEDS_REVIEW";
    const statusLabel = needsReview
        ? "Needs Review"
        : a.status === "PASS"
        ? "Passed"
        : a.status === "FINALIZED"
        ? "Finalized"
        : a.status === "REVIEWED"
        ? "Reviewed"
        : "Completed";
    return (
        <span
            className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                needsReview
                    ? "bg-rose-50 border-rose-200 text-rose-700"
                    : "bg-emerald-50 border-emerald-200 text-[#194611]"
            )}
        >
            <span
                className={cn("h-1.5 w-1.5 rounded-full", needsReview ? "bg-rose-600" : "bg-[#194611]")}
            />
            {statusLabel}
            {a.scorePct !== null && a.scorePct !== undefined ? ` (${Math.round(a.scorePct)}%)` : ""}
        </span>
    );
}

function SessionCell({
    session,
    canSchedule,
    scheduleHref,
}: {
    session: ClinicalSession | null;
    canSchedule: boolean;
    scheduleHref: string;
}) {
    if (!session) {
        if (canSchedule) {
            return (
                <Link
                    href={scheduleHref}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:border-[#194611] hover:text-[#194611] transition whitespace-nowrap"
                >
                    <CalendarPlus className="h-3.5 w-3.5 shrink-0" />
                    <span>Schedule Session</span>
                </Link>
            );
        }
        return (
            <span className="text-xs text-gray-400 whitespace-nowrap">
                Not scheduled
            </span>
        );
    }

    const statusBadgeClass =
        session.status === "completed"
            ? "bg-emerald-50 text-[#194611] border-emerald-200"
            : session.status === "in_progress"
            ? "bg-blue-50 text-blue-700 border-blue-200"
            : "bg-sky-50 text-sky-800 border-sky-200";

    const statusText =
        session.status === "completed"
            ? "Completed"
            : session.status === "in_progress"
            ? "In Progress"
            : "Scheduled";

    const dateShort = formatShortDate(session.scheduledAt);

    return (
        <span
            className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
                statusBadgeClass
            )}
        >
            <Calendar className="h-3 w-3 shrink-0" />
            {statusText}
            {dateShort ? ` · ${dateShort}` : ""}
        </span>
    );
}

function SortHeader({
    label,
    sortKey,
    sort,
    onSort,
    icon: Icon = ArrowUpDown,
}: {
    label: string;
    sortKey: SortKey;
    sort: SortState;
    onSort: (key: SortKey) => void;
    icon?: LucideIcon;
}) {
    const active = sort?.key === sortKey;
    return (
        <th
            className="px-4 py-3.5"
            aria-sort={active ? (sort?.dir === "asc" ? "ascending" : "descending") : "none"}
        >
            <button
                type="button"
                onClick={() => onSort(sortKey)}
                className={cn(
                    "inline-flex items-center gap-1 uppercase tracking-wide hover:text-gray-900 cursor-pointer",
                    active && "text-gray-900"
                )}
            >
                {label}
                <Icon className="h-3 w-3" />
            </button>
        </th>
    );
}

export function AssessmentsTable({
    rows,
    sort,
    onSort,
    sessionByAssessmentId = {},
    onSelectAssessment,
    onDeleteAssessment,
    deletingAssessmentId = null,
}: {
    rows: MentorAssessment[];
    sort: SortState;
    onSort: (key: SortKey) => void;
    sessionByAssessmentId?: Record<string, ClinicalSession | null>;
    onSelectAssessment?: (assessment: MentorAssessment) => void;
    onDeleteAssessment?: (assessment: MentorAssessment) => void;
    deletingAssessmentId?: string | null;
}) {
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="bg-[#EEF0E6] text-[11px] font-semibold text-gray-600">
                    <tr>
                        <SortHeader label="Mentee" sortKey="name" sort={sort} onSort={onSort} icon={ChevronDown} />
                        <SortHeader label="Practical Assessment" sortKey="type" sort={sort} onSort={onSort} />
                        <th className="px-4 py-3.5 uppercase tracking-wide">Session</th>
                        <th className="px-4 py-3.5 uppercase tracking-wide">Status &amp; Result</th>
                        <th className="px-5 py-3.5 text-right uppercase tracking-wide">Actions</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {rows.length === 0 ? (
                        <tr>
                            <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                                No assessments match these filters.
                            </td>
                        </tr>
                    ) : (
                        rows.map((a) => {
                            const summary = parseAssessmentSummary(a);
                            const linkedSession = sessionByAssessmentId[a.id] ?? null;
                            const isEvaluated = isAssessmentEvaluatedOrSubmitted(a);
                            const isNeedsReview = a.status === "NEEDS_REVIEW";
                            const canScheduleSession =
                                !linkedSession && !isEvaluated && !isNeedsReview;
                            const scheduleHref = `/sessions?${new URLSearchParams({
                                schedule: "1",
                                fromAssessment: "1",
                                assessmentId: String(a.id),
                                menteeId: String(a.menteeId),
                                ...(summary.deliveryMode === "Virtual"
                                    ? { mode: "virtual" }
                                    : summary.deliveryMode === "In-Person"
                                    ? { mode: "in_person" }
                                    : {}),
                                goals: `Practical Assessment: ${summary.title}${
                                    summary.topic ? ` (${summary.topic})` : ""
                                }`,
                            }).toString()}`;

                            return (
                                <tr
                                    key={a.id}
                                    onClick={(e) => {
                                        const target = e.target as HTMLElement;
                                        if (target.closest("button, a, input, select, textarea")) return;
                                        onSelectAssessment?.(a);
                                    }}
                                    className={cn(
                                        "hover:bg-gray-50/80 transition-colors",
                                        onSelectAssessment && "cursor-pointer",
                                        !isEvaluated && !isNeedsReview && "bg-amber-50/25"
                                    )}
                                >
                                    {/* Mentee */}
                                    <td className="px-4 py-3.5">
                                        <div className="flex items-center gap-3">
                                            <MenteeAvatar name={a.menteeName} />
                                            <p className="font-semibold text-gray-900 truncate">
                                                {a.menteeName}
                                            </p>
                                        </div>
                                    </td>

                                    {/* Practical Assessment Info */}
                                    <td className="px-4 py-3.5">
                                        <p className="font-semibold text-gray-900 truncate max-w-xs">
                                            {summary.title}
                                        </p>
                                    </td>

                                    {/* Session */}
                                    <td className="px-4 py-3.5">
                                        <SessionCell
                                            session={linkedSession}
                                            canSchedule={canScheduleSession}
                                            scheduleHref={scheduleHref}
                                        />
                                    </td>

                                    {/* Status & Result */}
                                    <td className="px-4 py-3.5 whitespace-nowrap">
                                        <StatusBadge a={a} />
                                    </td>

                                    {/* Actions */}
                                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                                        <div className="inline-flex items-center justify-end gap-2">
                                            {isNeedsReview ? (
                                                <Link
                                                    href={`/my-assessments/${a.id}`}
                                                    className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 transition"
                                                >
                                                    <span>Re-Evaluate</span>
                                                    <span>→</span>
                                                </Link>
                                            ) : isEvaluated ? (
                                                <button
                                                    type="button"
                                                    onClick={() => onSelectAssessment?.(a)}
                                                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:border-[#194611] hover:text-[#194611] transition cursor-pointer"
                                                >
                                                    <Eye className="h-3.5 w-3.5" />
                                                    <span>View Result</span>
                                                </button>
                                            ) : (
                                                <div className="inline-flex items-center gap-1.5">
                                                    <Link
                                                        href={`/my-assessments/${a.id}`}
                                                        className="inline-flex items-center gap-1 rounded-lg bg-[#194611] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#12330c] transition"
                                                    >
                                                        <span>Evaluate</span>
                                                        <span>→</span>
                                                    </Link>
                                                    {onDeleteAssessment &&
                                                        (a.status === "DRAFT" || a.status === "PENDING") &&
                                                        (confirmDeleteId === String(a.id) ? (
                                                            <div className="inline-flex items-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    disabled={deletingAssessmentId === String(a.id)}
                                                                    onClick={() => {
                                                                        setConfirmDeleteId(null);
                                                                        onDeleteAssessment(a);
                                                                    }}
                                                                    className="rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition cursor-pointer"
                                                                >
                                                                    {deletingAssessmentId === String(a.id) ? (
                                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                    ) : (
                                                                        "Confirm"
                                                                    )}
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setConfirmDeleteId(null)}
                                                                    className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-600 hover:bg-gray-50 transition cursor-pointer"
                                                                >
                                                                    Cancel
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                disabled={deletingAssessmentId === String(a.id)}
                                                                onClick={() => setConfirmDeleteId(String(a.id))}
                                                                className="inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white p-1.5 text-gray-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition cursor-pointer"
                                                                title="Delete draft assessment"
                                                                aria-label={`Delete assessment for ${a.menteeName}`}
                                                            >
                                                                {deletingAssessmentId === String(a.id) ? (
                                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                ) : (
                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                )}
                                                            </button>
                                                        ))}
                                                </div>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })
                    )}
                </tbody>
            </table>
        </div>
    );
}