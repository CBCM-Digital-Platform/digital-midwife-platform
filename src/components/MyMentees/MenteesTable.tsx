import React from "react";
import Link from "next/link";
import { Building2, FileText, MessageSquare } from "lucide-react";
import type { MyMentee } from "@/types/my-mentee";
import type { MentorAssessment } from "@/types/mentor-assessment";
import {
    AssessmentStatusBadge,
    CompetencyBadge,
    LastSession,
    MenteeAvatar,
} from "./MenteeParts";
import { cn } from "@/lib/utils";

interface MenteesTableProps {
    mentees: MyMentee[];
    onSelectMentee?: (mentee: MyMentee) => void;
    onSelectAssessment?: (assessment: MentorAssessment, mentee: MyMentee) => void;
    highlightMenteeId?: string | null;
}

export function MenteesTable({
    mentees,
    onSelectMentee,
    onSelectAssessment,
    highlightMenteeId,
}: MenteesTableProps) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left text-sm">
                <thead className="bg-gray-100/70 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    <tr>
                        <th className="px-6 py-3.5">Mentee</th>
                        <th className="px-4 py-3.5">Facility</th>
                        <th className="px-4 py-3.5">Competency Level</th>
                        <th className="px-4 py-3.5">Assigned Assessment</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5">Last Session</th>
                        <th className="px-6 py-3.5 text-right">Actions</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {mentees.length === 0 ? (
                        <tr>
                            <td colSpan={7} className="px-6 py-10 text-center text-gray-500">
                                No mentees match these filters.
                            </td>
                        </tr>
                    ) : (
                        mentees.map((m) => {
                            const isHighlighted = highlightMenteeId === m.id;
                            const assigned = m.assignedAssessment;

                            return (
                                <tr
                                    key={m.id}
                                    id={`mentee-row-${m.id}`}
                                    onClick={(e) => {
                                        const target = e.target as HTMLElement;
                                        if (target.closest("button, a, input, select, textarea")) return;
                                        if (onSelectMentee) {
                                            onSelectMentee(m);
                                        } else if (assigned && onSelectAssessment) {
                                            onSelectAssessment(assigned, m);
                                        }
                                    }}
                                    className={cn(
                                        "transition-colors duration-150 hover:bg-gray-50/80",
                                        (onSelectMentee || (assigned && onSelectAssessment)) && "cursor-pointer",
                                        isHighlighted && "bg-emerald-50/80 ring-2 ring-emerald-500/30"
                                    )}
                                >
                                    {/* 1. Mentee Info */}
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-3">
                                            <MenteeAvatar name={m.name} avatarUrl={m.avatarUrl} />
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            onSelectMentee?.(m);
                                                        }}
                                                        className="font-semibold text-gray-900 hover:text-[#194611] hover:underline text-left cursor-pointer"
                                                    >
                                                        {m.name}
                                                    </button>
                                                    {isHighlighted && (
                                                        <span className="rounded-full bg-[#194611] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow-2xs">
                                                            New Assignment
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-xs text-gray-500">{m.title || "Resident Midwife"}</p>
                                            </div>
                                        </div>
                                    </td>

                                    {/* 2. Facility */}
                                    <td className="px-4 py-4 text-gray-800">
                                        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                                            <Building2 className="h-3.5 w-3.5 text-gray-500" />
                                            {m.facility}
                                        </span>
                                    </td>

                                    {/* 3. Competency Level */}
                                    <td className="px-4 py-4">
                                        <CompetencyBadge level={m.level} />
                                    </td>

                                    {/* 4. Assigned Assessment */}
                                    <td className="px-4 py-4">
                                        {assigned ? (
                                            <button
                                                type="button"
                                                onClick={() => onSelectAssessment && onSelectAssessment(assigned, m)}
                                                className="group flex items-center gap-1.5 text-left text-xs font-semibold text-gray-900 hover:text-[#194611] transition"
                                            >
                                                <FileText className="h-3.5 w-3.5 text-[#194611] shrink-0 group-hover:scale-110 transition-transform" />
                                                <span className="underline decoration-gray-300 underline-offset-2 group-hover:decoration-[#194611] truncate max-w-[200px]">
                                                    {assigned.type}
                                                </span>
                                            </button>
                                        ) : (
                                            <span className="text-xs text-gray-500">None active</span>
                                        )}
                                    </td>

                                    {/* 5. Assessment Status */}
                                    <td className="px-4 py-4">
                                        {assigned ? (
                                            <AssessmentStatusBadge assessment={assigned} />
                                        ) : (
                                            <span className="text-xs text-gray-400">—</span>
                                        )}
                                    </td>

                                    {/* 5. Last Session */}
                                    <td className="px-4 py-4 text-xs">
                                        <LastSession iso={m.lastSession} overdue={m.overdue} />
                                    </td>

                                    {/* 6. Actions */}
                                    <td className="px-6 py-4 text-right">
                                        <div className="flex items-center justify-end gap-2">
                                            <Link
                                                href={m.id ? `/messaging?userId=${String(m.id).replace(/\D/g, "") || m.id}&name=${encodeURIComponent(m.name)}` : "/messaging"}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-emerald-50 hover:text-[#194611] transition shadow-2xs"
                                                title={`Send direct message to ${m.name}`}
                                            >
                                                <MessageSquare className="h-3.5 w-3.5 text-[#194611]" />
                                                <span>Message</span>
                                            </Link>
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