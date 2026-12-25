"use client";

import { Info } from "lucide-react";
import type { Cycle } from "@/types/cycle";

interface Props {
    cycle: Cycle;
}

export default function CycleConfigDisplay({ cycle }: Props) {
    const notes = cycle.notes?.trim();
    if (!notes) {
        return null;
    }

    return (
        <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-5 shadow-2xs space-y-1.5">
            <h2 className="text-xs font-bold text-amber-900 uppercase tracking-wide flex items-center gap-2">
                <Info className="h-3.5 w-3.5 text-amber-700" />
                Cycle Notes
            </h2>
            <p className="text-xs text-amber-900 leading-relaxed whitespace-pre-line">
                {notes}
            </p>
        </section>
    );
}
