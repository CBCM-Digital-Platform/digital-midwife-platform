import React from "react";
import Link from "next/link";
import { Building2, Clock, MessageSquare } from "lucide-react";
import type { MyMentee } from "@/types/my-mentee";
import type { MentorAssessment } from "@/types/mentor-assessment";
import {
    AssessmentStatusBadge,
    CompetencyBadge,
    LastSession,
    MenteeAvatar,
    formatSessionDate,
} from "./MenteeParts";
import { cn } from "@/lib/utils";

interface MenteeCardsProps {
    mentees: MyMentee[];
    onSelectMentee?: (mentee: MyMentee) => void;
    onSelectAssessment?: (assessment: MentorAssessment, mentee: MyMentee) => void;
    highlightMenteeId?: string | null;
}

export function MenteeCards({
    mentees,
    onSelectMentee,
    onSelectAssessment,
    highlightMenteeId,
}: MenteeCardsProps) {
    if (mentees.length === 0) {
        return (
            <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
                No mentees match these filters.
            </p>
        );
    }

    return (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {mentees.map((m) => {
                const isHighlighted = highlightMenteeId === m.id;
                const assigned = m.assignedAssessment;

                return (
                    <li
                        key={m.id}
                        id={`mentee-card-${m.id}`}
                        onClick={(e) => {
                            const target = e.target as HTMLElement;
                            if (target.closest("button, a")) return;
                            onSelectMentee?.(m);
                        }}
                        className={cn(
                            "flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-5 shadow-xs transition duration-150 hover:shadow-md",
                            onSelectMentee && "cursor-pointer hover:border-[#194611]/30",
                            isHighlighted && "bg-emerald-50/70 ring-2 ring-emerald-500/40"
                        )}
                    >
                        <div>
                            {/* Card Header */}
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    <MenteeAvatar name={m.name} avatarUrl={m.avatarUrl} className="h-12 w-12" />
                                    <div className="min-w-0">
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onSelectMentee?.(m);
                                            }}
                                            className="truncate font-semibold text-gray-900 hover:text-[#194611] hover:underline text-left block max-w-full cursor-pointer"
                                        >
                                            {m.name}
                                        </button>
                                        <p className="text-xs text-gray-500">{m.title || "Resident Midwife"}</p>
                                    </div>
                                </div>
                                {isHighlighted && (
                                    <span className="shrink-0 rounded-full bg-[#194611] px-2 py-0.5 text-[10px] font-bold uppercase text-white shadow-2xs">
                                        Just Assigned
                                    </span>
                                )}
                            </div>

                            {/* Facility & Level */}
                            <p className="mt-4 flex items-center gap-1.5 text-sm text-gray-800">
                                <Building2 className="h-4 w-4 text-gray-500 shrink-0" />
                                <span className="truncate">{m.facility}</span>
                            </p>

                            <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                                <CompetencyBadge level={m.level} />
                                <LastSession iso={m.lastSession} overdue={m.overdue} />
                            </div>

                            {/* Assigned Assessment Block */}
                            <div className="mt-4 border-t border-gray-100 pt-3">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                                    Assigned Assessment
                                </span>

                                {assigned ? (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onSelectAssessment?.(assigned, m);
                                        }}
                                        className="mt-1.5 w-full text-left rounded-lg border border-gray-200/90 bg-gray-50/70 hover:border-[#194611]/30 p-3 space-y-2 transition cursor-pointer"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-xs font-semibold text-gray-900 line-clamp-1 min-w-0">
                                                {assigned.type}
                                            </p>
                                            <AssessmentStatusBadge assessment={assigned} />
                                        </div>

                                        <div className="flex items-center justify-between gap-1 text-[11px] text-gray-600">
                                            <span className="inline-flex items-center gap-1 font-medium">
                                                <Clock className="h-3 w-3 text-gray-400" />
                                                {assigned.dueDate || assigned.date
                                                    ? `Due ${formatSessionDate(assigned.dueDate || assigned.date)}`
                                                    : "Active"}
                                            </span>
                                        </div>
                                    </button>
                                ) : (
                                    <div className="mt-1.5 rounded-lg border border-dashed border-gray-200 p-2.5 text-xs text-gray-500">
                                        <span>No active assessment</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Card Bottom Actions */}
                        <div className="mt-4 flex items-center justify-end border-t border-gray-100 pt-3 gap-2">
                            <Link
                                href={m.id ? `/messaging?userId=${String(m.id).replace(/\D/g, "") || m.id}&name=${encodeURIComponent(m.name)}` : "/messaging"}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-emerald-50 text-gray-700 hover:text-[#194611] text-xs font-semibold transition shadow-2xs"
                                title={`Send direct message to ${m.name}`}
                            >
                                <MessageSquare className="h-3.5 w-3.5 text-[#194611]" />
                                <span>Message</span>
                            </Link>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}