"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
    Calendar,
    CalendarPlus,
    CheckCircle2,
    ClipboardCheck,
    Clock,
    ExternalLink,
    FileText,
    Loader2,
    MapPin,
    Paperclip,
    Video,
    X,
    XCircle,
    Award,
    Building2,
    BookOpen,
} from "lucide-react";
import type { ClinicalSession } from "@/types/clinical-session";
import type { MentorAssessment } from "@/types/mentor-assessment";
import type { MyMentee } from "@/types/my-mentee";
import { MenteeAvatar, formatSessionDate } from "@/components/MyMentees/MenteeParts";
import {
    getAssessmentTheoreticalResults,
    isAssessmentEvaluatedOrSubmitted,
    parseAssessmentSummary,
    type AssessmentTheoreticalResults,
} from "@/services/mentor-assessments.service";
import {
    getAssessmentPracticalChecklists,
    selectPracticalChecklistsForAssessment,
    type PracticalChecklist,
} from "@/services/practical-checklists.service";

interface AssessmentDetailDialogProps {
    assessment: MentorAssessment | null;
    linkedSession?: ClinicalSession | null;
    mentee?: MyMentee | null;
    isOpen: boolean;
    onClose: () => void;
    onAssessmentUpdated?: (updated: MentorAssessment) => void;
}

function formatSessionDateTime(iso?: string): string {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });
}

export function AssessmentDetailDialog({
    assessment,
    linkedSession = null,
    mentee,
    isOpen,
    onClose,
}: AssessmentDetailDialogProps) {
    const [practicalChecklists, setPracticalChecklists] = useState<PracticalChecklist[]>([]);
    const [isLoadingChecklists, setIsLoadingChecklists] = useState(false);
    const [theoreticalResults, setTheoreticalResults] =
        useState<AssessmentTheoreticalResults | null>(null);

    useEffect(() => {
        if (!isOpen || !assessment?.id) return;
        let isMounted = true;
        (async () => {
            setIsLoadingChecklists(true);
            const [chkOutcome, theoryOutcome] = await Promise.allSettled([
                getAssessmentPracticalChecklists(assessment.id, {
                    thematicAreaId: assessment.thematicAreaId,
                }),
                getAssessmentTheoreticalResults(assessment.id),
            ]);
            if (!isMounted) return;
            setPracticalChecklists(
                chkOutcome.status === "fulfilled" ? chkOutcome.value : []
            );
            setTheoreticalResults(
                theoryOutcome.status === "fulfilled" ? theoryOutcome.value : null
            );
            setIsLoadingChecklists(false);
        })();
        return () => {
            isMounted = false;
        };
    }, [isOpen, assessment?.id, assessment?.thematicAreaId]);

    if (!isOpen || !assessment) return null;

    const summary = parseAssessmentSummary(assessment);
    const hasPracticalResult =
        assessment.practicalScore !== null &&
        assessment.practicalScore !== undefined &&
        Number(assessment.practicalScore) > 0;
    const isFinalizedOrPassed = ["PASS", "FINALIZED", "REVIEWED"].includes(assessment.status);
    const isAlreadyEvaluated = isAssessmentEvaluatedOrSubmitted(assessment);

    const { scoped: scopedChecklists } = selectPracticalChecklistsForAssessment(
        practicalChecklists,
        {
            feedback: assessment.feedback,
            instructions: assessment.instructions,
            type: assessment.type,
        }
    );

    const preTestScore =
        theoreticalResults?.preTest.score ?? assessment.preTestScore ?? null;
    const postTestScore =
        theoreticalResults?.postTest.score ??
        assessment.postTestScore ??
        assessment.theoryScore ??
        null;
    const practicalRating =
        hasPracticalResult
            ? Number(assessment.practicalScore)
            : theoreticalResults?.practicalScore ?? null;
    const practicalPercentage =
        theoreticalResults?.practicalPercentage ??
        assessment.practicalPercentage ??
        (practicalRating !== null && practicalRating >= 1 && practicalRating <= 5
            ? Math.round(practicalRating * 20)
            : null);
    const practicalStatusLabel =
        theoreticalResults?.practicalStatus &&
        theoreticalResults.practicalStatus.toLowerCase() !== "pending"
            ? theoreticalResults.practicalStatus
            : practicalPercentage !== null
              ? "Submitted"
              : "Pending";

    const cleanTags = (text: string) =>
        text
            .replace(/\s*\|\s*\[(?:Checklist|Module)\s*#\d+\]/gi, "")
            .replace(/\[(?:Checklist|Module)\s*#\d+\]/gi, "")
            .trim();
    const realNotes = cleanTags(assessment.instructions || "") || summary.notes || null;
    const rawFeedback = cleanTags(assessment.feedback || "");
    const hasCustomFeedback =
        Boolean(rawFeedback) && !rawFeedback.toLowerCase().startsWith("practical assessment:");

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <div
                className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
                onClick={onClose}
                aria-hidden="true"
            />

            {/* Modal Dialog Card */}
            <div className="relative z-50 flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl overflow-hidden border border-gray-200 animate-in fade-in zoom-in-95 duration-150">
                {/* Header */}
                <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/80 px-6 py-4">
                    <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-[#194611]">
                            <FileText className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                                {summary.courseName}
                                {summary.topic ? ` · ${summary.topic}` : ""}
                            </span>
                            <h2 className="text-lg font-bold text-gray-900 leading-tight truncate">
                                {summary.title}
                            </h2>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-200 hover:text-gray-700 transition cursor-pointer shrink-0"
                        aria-label="Close modal"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Body Content (scrollable) */}
                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                    {/* Mentee Profile Summary Card */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-gray-200 bg-linear-to-r from-gray-50 to-white p-4">
                        <div className="flex items-center gap-3">
                            <MenteeAvatar
                                name={mentee?.name || assessment.menteeName}
                                avatarUrl={mentee?.avatarUrl}
                                className="h-12 w-12 text-sm shadow-xs"
                            />
                            <div>
                                <h3 className="text-base font-bold text-gray-900">
                                    {mentee?.name || assessment.menteeName}
                                </h3>
                                <p className="text-xs text-gray-600">
                                    {mentee?.title || assessment.menteeTitle}
                                </p>
                                {(mentee?.facility || assessment.facilityName) && (
                                    <p className="flex items-center gap-1 text-xs text-gray-500 mt-0.5">
                                        <Building2 className="h-3 w-3" />
                                        {mentee?.facility || assessment.facilityName}
                                    </p>
                                )}
                            </div>
                        </div>

                        {summary.deliveryMode && (
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-[#194611]">
                                {summary.deliveryMode === "Virtual" ? (
                                    <Video className="h-3.5 w-3.5" />
                                ) : (
                                    <MapPin className="h-3.5 w-3.5" />
                                )}
                                {summary.deliveryMode} Session Format
                            </span>
                        )}
                    </div>

                    {/* Real Metadata Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="rounded-xl border border-gray-200/80 bg-gray-50/60 p-3">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                                Status
                            </span>
                            <div className="mt-1.5 flex items-center gap-1.5">
                                {["PENDING", "DRAFT", "IN_REVIEW"].includes(assessment.status) ? (
                                    hasPracticalResult ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-[#194611]">
                                            <CheckCircle2 className="h-3 w-3" />
                                            Evaluated · Awaiting Review
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                                            <Clock className="h-3 w-3" />
                                            Pending Evaluation
                                        </span>
                                    )
                                ) : ["PASS", "FINALIZED", "REVIEWED"].includes(assessment.status) ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                                        <CheckCircle2 className="h-3 w-3" />
                                        {assessment.status === "PASS" ? "Passed" : assessment.status}
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                                        <XCircle className="h-3 w-3" />
                                        Needs Review
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="rounded-xl border border-gray-200/80 bg-gray-50/60 p-3">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                                Created Date
                            </span>
                            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-gray-900">
                                <Calendar className="h-3.5 w-3.5 text-gray-500" />
                                {assessment.date ? formatSessionDate(assessment.date) : "—"}
                            </p>
                        </div>

                        <div className="rounded-xl border border-gray-200/80 bg-gray-50/60 p-3">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                                Linked Session
                            </span>
                            {linkedSession ? (
                                <div className="mt-1 space-y-0.5">
                                    <p className="text-xs font-semibold text-[#194611]">
                                        {linkedSession.status === "completed"
                                            ? "Completed"
                                            : linkedSession.status === "in_progress"
                                            ? "In Progress"
                                            : "Scheduled"}
                                        {linkedSession.scheduledAt
                                            ? ` · ${formatSessionDateTime(linkedSession.scheduledAt)}`
                                            : ""}
                                    </p>
                                    {linkedSession.clinicalSetting && (
                                        <p className="text-[11px] text-gray-500 truncate">
                                            {linkedSession.clinicalSetting}
                                        </p>
                                    )}
                                </div>
                            ) : (
                                <div className="mt-1.5 flex items-center justify-between gap-2">
                                    <span className="text-xs text-gray-500">Not scheduled</span>
                                    {!isAlreadyEvaluated && (
                                        <Link
                                            href={`/sessions?${new URLSearchParams({
                                                schedule: "1",
                                                fromAssessment: "1",
                                                assessmentId: String(assessment.id),
                                                menteeId: String(assessment.menteeId),
                                                goals: `Practical Assessment: ${summary.title}`,
                                            }).toString()}`}
                                            onClick={onClose}
                                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#194611] hover:underline"
                                        >
                                            <CalendarPlus className="h-3 w-3" />
                                            Schedule
                                        </Link>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Real Performance Scores (Theoretical & Practical) */}
                    <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/25 p-4 space-y-2.5">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-[#194611] flex items-center gap-1.5">
                            <BookOpen className="h-3.5 w-3.5" />
                            Recorded Scores
                        </h4>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div className="rounded-lg bg-white border border-gray-200/80 p-2.5">
                                <p className="text-[10px] font-semibold uppercase text-gray-500">Pre-Test</p>
                                <p className="mt-0.5 text-sm font-bold text-gray-900">
                                    {preTestScore !== null ? `${Math.round(preTestScore)}%` : "Pending"}
                                </p>
                            </div>
                            <div className="rounded-lg bg-white border border-gray-200/80 p-2.5">
                                <p className="text-[10px] font-semibold uppercase text-gray-500">Post-Test</p>
                                <p className="mt-0.5 text-sm font-bold text-[#194611]">
                                    {postTestScore !== null ? `${Math.round(postTestScore)}%` : "Pending"}
                                </p>
                            </div>
                            <div className="rounded-lg bg-white border border-gray-200/80 p-2.5">
                                <p className="text-[10px] font-semibold uppercase text-gray-500">Practical</p>
                                <p className="mt-0.5 text-sm font-bold text-gray-900 flex items-center gap-1">
                                    <Award className="h-3.5 w-3.5 text-[#194611]" />
                                    {practicalPercentage !== null
                                        ? `${Math.round(practicalPercentage)}%`
                                        : practicalRating !== null
                                          ? `${practicalRating} / 5`
                                          : "Pending"}
                                </p>
                                {practicalStatusLabel !== "Pending" && (
                                    <p className="text-[10px] capitalize text-gray-500 mt-0.5">
                                        {practicalStatusLabel}
                                    </p>
                                )}
                            </div>
                            <div className="rounded-lg bg-white border border-gray-200/80 p-2.5">
                                <p className="text-[10px] font-semibold uppercase text-gray-500">
                                    {theoreticalResults?.practicalRequiredModules &&
                                    theoreticalResults.practicalRequiredModules > 0
                                        ? "Modules Evaluated"
                                        : "Course Outcome"}
                                </p>
                                {theoreticalResults?.practicalRequiredModules &&
                                theoreticalResults.practicalRequiredModules > 0 ? (
                                    <>
                                        <p className="mt-0.5 text-sm font-bold text-gray-900">
                                            {theoreticalResults.practicalCompletedModules ?? 0} /{" "}
                                            {theoreticalResults.practicalRequiredModules}
                                        </p>
                                        <p className="text-[10px] text-gray-500 mt-0.5">
                                            {(theoreticalResults.practicalPendingModules ?? 0) === 0
                                                ? "All modules complete"
                                                : `${theoreticalResults.practicalPendingModules} remaining`}
                                        </p>
                                    </>
                                ) : (
                                    <p className="mt-0.5 text-sm font-bold text-gray-900 capitalize">
                                        {theoreticalResults?.eligibleForCertificate
                                            ? "Passed"
                                            : theoreticalResults?.eligibilityStatus === "not_eligible"
                                              ? "Not Passed"
                                              : assessment.status === "FINALIZED" ||
                                                  assessment.status === "PASS"
                                                ? "Finalized"
                                                : "In Progress"}
                                    </p>
                                )}
                            </div>
                        </div>

                        {theoreticalResults && (
                            <div className="pt-2 border-t border-emerald-200/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-gray-700">
                                        Certificate Status:
                                    </span>
                                    <span
                                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                                            theoreticalResults.eligibleForCertificate
                                                ? "bg-emerald-100 text-[#194611] border-emerald-300"
                                                : theoreticalResults.eligibilityStatus === "not_eligible" ||
                                                    theoreticalResults.noActivePassingRule
                                                ? "bg-rose-100 text-rose-800 border-rose-200"
                                                : "bg-amber-50 text-amber-800 border-amber-200"
                                        }`}
                                    >
                                        {theoreticalResults.eligibleForCertificate
                                            ? "Eligible for Certificate"
                                            : theoreticalResults.noActivePassingRule
                                            ? "No Active Passing Rule"
                                            : theoreticalResults.eligibilityStatus === "not_eligible"
                                            ? "Not Eligible (Below Threshold)"
                                            : "Pending Eligibility"}
                                    </span>
                                </div>
                                {(theoreticalResults.postTest.minimumScore !== null ||
                                    theoreticalResults.practicalMinimum !== null) && (
                                    <span className="text-[11px] text-gray-500">
                                        Passing Rule:{" "}
                                        {theoreticalResults.postTest.minimumScore !== null
                                            ? `Post-Test ≥ ${theoreticalResults.postTest.minimumScore}%`
                                            : ""}
                                        {theoreticalResults.postTest.minimumScore !== null &&
                                        theoreticalResults.practicalMinimum !== null
                                            ? " · "
                                            : ""}
                                        {theoreticalResults.practicalMinimum !== null
                                            ? `Practical ≥ ${theoreticalResults.practicalMinimum * 20}% (${theoreticalResults.practicalMinimum}/5)`
                                            : ""}
                                    </span>
                                )}
                                {!theoreticalResults.eligibleForCertificate &&
                                    (theoreticalResults.unmetRequirements?.length ?? 0) > 0 && (
                                        <p className="w-full text-[11px] text-rose-700">
                                            {theoreticalResults.unmetRequirements?.join(" · ")}
                                        </p>
                                    )}
                            </div>
                        )}
                    </div>

                    {/* Real Assessment Notes / Instructions (only shown if present) */}
                    {realNotes && (
                        <div className="space-y-1.5">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                                Assessment Notes
                            </h4>
                            <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-3.5 text-xs text-gray-800 leading-relaxed whitespace-pre-wrap">
                                {realNotes}
                            </div>
                        </div>
                    )}

                    {/* Super Admin Practical Assessment Checklist */}
                    <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-[#194611] flex items-center gap-1.5">
                                <ClipboardCheck className="h-3.5 w-3.5" />
                                Practical Checklist
                            </h4>
                            {(!isFinalizedOrPassed || assessment.status === "NEEDS_REVIEW") && (
                                <Link
                                    href={`/my-assessments/${assessment.id}`}
                                    onClick={onClose}
                                    className="text-xs font-semibold text-[#194611] hover:underline"
                                >
                                    {isAlreadyEvaluated ? "Review & Finalize →" : "Evaluate Checklist →"}
                                </Link>
                            )}
                        </div>

                        {isLoadingChecklists ? (
                            <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50/60 p-4 text-xs text-gray-500">
                                <Loader2 className="h-4 w-4 animate-spin text-[#194611]" />
                                Loading practical checklist...
                            </div>
                        ) : scopedChecklists.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 p-3.5 text-xs text-gray-500">
                                No published Super Admin practical checklist found for {summary.courseName}.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {scopedChecklists.map((chk) => {
                                    const evalMap = new Map(
                                        (chk.evaluation?.responses ?? []).map((r) => [
                                            r.checklist_item_id,
                                            r.status,
                                        ])
                                    );
                                    return (
                                    <div
                                        key={chk.id}
                                        className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-3.5 space-y-2"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <p className="text-sm font-bold text-gray-900">
                                                    {chk.title}
                                                </p>
                                                {chk.procedure && (
                                                    <p className="text-xs text-gray-600">
                                                        Topic: {chk.procedure}
                                                    </p>
                                                )}
                                            </div>
                                            <span className="rounded-full bg-white border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-[#194611]">
                                                v{chk.version || 1} · {chk.items.length} steps
                                            </span>
                                        </div>

                                        {chk.items.length > 0 && (
                                            <ul className="space-y-1 pt-1">
                                                {chk.items.map((item, idx) => {
                                                    const evalStatus = item.id
                                                        ? evalMap.get(item.id)
                                                        : undefined;
                                                    return (
                                                    <li
                                                        key={item.id ?? idx}
                                                        className="flex items-start justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs border border-gray-100"
                                                    >
                                                        <span className="text-gray-800">
                                                            {idx + 1}. {item.item_text}
                                                        </span>
                                                        <span className="shrink-0 flex items-center gap-1">
                                                            {evalStatus && (
                                                                <span
                                                                    className={
                                                                        evalStatus === "performed_correctly"
                                                                            ? "rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#194611] border border-emerald-200"
                                                                            : "rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200"
                                                                    }
                                                                >
                                                                    {evalStatus.replace(/_/g, " ")}
                                                                </span>
                                                            )}
                                                            {item.is_critical && (
                                                                <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 border border-red-200">
                                                                    Critical
                                                                </span>
                                                            )}
                                                        </span>
                                                    </li>
                                                    );
                                                })}
                                            </ul>
                                        )}
                                    </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Attached Files (only when present) */}
                    {assessment.attachmentNames && assessment.attachmentNames.length > 0 && (
                        <div className="space-y-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                                Attached Files ({assessment.attachmentNames.length})
                            </h4>
                            <ul className="grid gap-2 sm:grid-cols-2">
                                {assessment.attachmentNames.map((name, i) => (
                                    <li
                                        key={i}
                                        className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-2xs"
                                    >
                                        <div className="flex min-w-0 items-center gap-2">
                                            <Paperclip className="h-3.5 w-3.5 shrink-0 text-[#194611]" />
                                            <span className="truncate font-medium text-gray-800">
                                                {name}
                                            </span>
                                        </div>
                                        <span className="shrink-0 text-[10px] font-semibold text-gray-500">
                                            Attached
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {/* Reference Link */}
                    {assessment.referenceLink && (
                        <div className="space-y-1.5">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                                Reference Protocol Link
                            </h4>
                            <a
                                href={assessment.referenceLink}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#194611] hover:underline"
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                                {assessment.referenceLink}
                            </a>
                        </div>
                    )}

                    {/* Mentor Feedback (only when custom evaluation notes exist) */}
                    {hasCustomFeedback && (
                        <div className="space-y-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                                Preceptor Feedback
                            </h4>
                            <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-4 text-xs text-gray-800 leading-relaxed whitespace-pre-wrap">
                                {rawFeedback}
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer Actions */}
                <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-6 py-3.5">
                    <div className="flex items-center gap-4">
                        {(!isFinalizedOrPassed || assessment.status === "NEEDS_REVIEW") && (
                            <Link
                                href={`/my-assessments/${assessment.id}`}
                                onClick={onClose}
                                className="text-xs font-semibold text-[#194611] hover:underline flex items-center gap-1"
                            >
                                {assessment.status === "NEEDS_REVIEW"
                                    ? "Re-Evaluate Assessment →"
                                    : isAlreadyEvaluated
                                      ? "Continue / Finalize Assessment →"
                                      : "Evaluate Assessment →"}
                            </Link>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 shadow-2xs hover:bg-gray-50 transition cursor-pointer"
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
}
