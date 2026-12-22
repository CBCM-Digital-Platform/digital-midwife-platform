"use client";

import { Info, SlidersHorizontal } from "lucide-react";
import type { Cycle } from "@/types/cycle";

interface Props {
    cycle: Cycle;
}

export default function CycleConfigDisplay({ cycle }: Props) {
    const hasDuration = typeof cycle.durationWeeks === "number" && cycle.durationWeeks > 0;
    const hasNotes = Boolean(cycle.notes);

    if (!hasDuration && !hasNotes) {
        return null;
    }

    return (
        <div className="space-y-6">
            {hasDuration && (
                <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                            <SlidersHorizontal className="h-4 w-4 text-[#194611]" />
                            Cycle Schedule &amp; Duration
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 pt-1">
                        <div className="rounded-lg border border-gray-100 bg-gray-50/80 p-3.5">
                            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">
                                Cycle Duration
                            </p>
                            <p className="mt-1 text-xl font-bold text-gray-900">
                                {cycle.durationWeeks}{" "}
                                <span className="text-xs font-normal text-gray-500">Weeks</span>
                            </p>
                        </div>
                    </div>
                </section>
            )}

            {hasNotes && (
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
