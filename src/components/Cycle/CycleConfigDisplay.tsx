"use client";

import { FileText, Info, SlidersHorizontal, Tag } from "lucide-react";
import type { Cycle } from "@/types/cycle";

interface Props {
    cycle: Cycle;
}

export default function CycleConfigDisplay({ cycle }: Props) {
    const formatFreq = (freq?: string) => {
        if (!freq) return null;
        switch (freq.toUpperCase()) {
            case "WEEKLY":
                return "Weekly";
            case "BI_WEEKLY":
                return "Bi-weekly";
            case "MONTHLY":
                return "Monthly";
            default:
                return freq;
        }
    };

    const frequencyLabel = formatFreq(cycle.assessmentFrequency);
    const hasGovernanceFields =
        Boolean(cycle.code) ||
        typeof cycle.maxMenteesPerMentor === "number" ||
        typeof cycle.maxFacilitiesPerMentor === "number" ||
        Boolean(frequencyLabel) ||
        typeof cycle.durationWeeks === "number";

    if (!hasGovernanceFields && !cycle.description && !cycle.notes) {
        return null;
    }

    return (
        <div className="space-y-6">
            {/* GOVERNANCE & MENTORSHIP RULES CARD (Rendered only from real backend values) */}
            {hasGovernanceFields && (
                <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                            <SlidersHorizontal className="h-4 w-4 text-[#194611]" />
                            Cycle Schedule &amp; Configuration
                        </h2>
                        {cycle.code && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-[#194611] border border-emerald-200">
                                <Tag className="h-3 w-3" />
                                Code: {cycle.code}
                            </span>
                        )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 pt-1">
                        {typeof cycle.maxMenteesPerMentor === "number" && (
                            <div className="rounded-lg border border-gray-100 bg-gray-50/80 p-3.5">
                                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                                    Max Mentees / Mentor
                                </p>
                                <p className="mt-1 text-xl font-bold text-gray-900">
                                    {cycle.maxMenteesPerMentor}{" "}
                                    <span className="text-xs font-normal text-gray-500">Mentees</span>
                                </p>
                            </div>
                        )}

                        {typeof cycle.maxFacilitiesPerMentor === "number" && (
                            <div className="rounded-lg border border-gray-100 bg-gray-50/80 p-3.5">
                                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                                    Max Facilities / Mentor
                                </p>
                                <p className="mt-1 text-xl font-bold text-gray-900">
                                    {cycle.maxFacilitiesPerMentor}{" "}
                                    <span className="text-xs font-normal text-gray-500">Facilities</span>
                                </p>
                            </div>
                        )}

                        {frequencyLabel && (
                            <div className="rounded-lg border border-gray-100 bg-gray-50/80 p-3.5">
                                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                                    Assessment Cadence
                                </p>
                                <p className="mt-1 text-xl font-bold text-gray-900">{frequencyLabel}</p>
                            </div>
                        )}

                        {typeof cycle.durationWeeks === "number" && cycle.durationWeeks > 0 && (
                            <div className="rounded-lg border border-gray-100 bg-gray-50/80 p-3.5">
                                <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                                    Cycle Duration
                                </p>
                                <p className="mt-1 text-xl font-bold text-gray-900">
                                    {cycle.durationWeeks}{" "}
                                    <span className="text-xs font-normal text-gray-500">Weeks</span>
                                </p>
                            </div>
                        )}
                    </div>
                </section>
            )}

            {/* DESCRIPTION & OBJECTIVES */}
            {cycle.description && (
                <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-2">
                    <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wide flex items-center gap-2">
                        <FileText className="h-4 w-4 text-[#194611]" />
                        Scope &amp; Objectives
                    </h2>
                    <p className="text-sm text-gray-700 leading-relaxed">{cycle.description}</p>
                </section>
            )}

            {/* OPERATIONAL GUIDANCE & NOTES */}
            {cycle.notes && (
                <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-6 shadow-sm space-y-2">
                    <h2 className="text-sm font-semibold text-amber-900 uppercase tracking-wide flex items-center gap-2">
                        <Info className="h-4 w-4 text-amber-700" />
                        Operational Notes &amp; Guidance
                    </h2>
                    <p className="text-sm text-amber-900 leading-relaxed whitespace-pre-line">
                        {cycle.notes}
                    </p>
                </section>
            )}
        </div>
    );
}
