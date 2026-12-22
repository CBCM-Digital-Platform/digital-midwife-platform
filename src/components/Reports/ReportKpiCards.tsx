import type { ReactNode } from "react";
import { CheckCircle2, ClipboardCheck, GraduationCap, Star, Users } from "lucide-react";
import type { ReportKpis } from "@/types/report";

function KpiCard({
    label,
    value,
    icon,
    iconBg = "bg-emerald-50 text-[#194611]",
    subtext,
}: {
    label: string;
    value: string;
    icon: ReactNode;
    iconBg?: string;
    subtext?: string;
}) {
    return (
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-xs flex items-center justify-between gap-3">
            <div className="min-w-0">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider truncate">
                    {label}
                </p>
                <p className="mt-1 text-2xl font-bold text-gray-900">{value}</p>
                {subtext && <p className="mt-0.5 text-xs text-gray-400 truncate">{subtext}</p>}
            </div>
            <div className={`h-10 w-10 rounded-lg ${iconBg} flex items-center justify-center shrink-0`}>
                {icon}
            </div>
        </div>
    );
}

export default function ReportKpiCards({ kpis }: { kpis: ReportKpis }) {
    return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard
                label="Mentors"
                value={kpis.totalMentors.toLocaleString()}
                icon={<Users className="h-5 w-5" />}
                iconBg="bg-green-50 text-[#194611]"
                subtext="Registered preceptors"
            />

            <KpiCard
                label="Mentees"
                value={kpis.totalMentees.toLocaleString()}
                icon={<GraduationCap className="h-5 w-5" />}
                iconBg="bg-emerald-50 text-emerald-700"
                subtext="Enrolled trainees"
            />

            <KpiCard
                label="Active Assignments"
                value={kpis.activeAssignments.toLocaleString()}
                icon={<ClipboardCheck className="h-5 w-5" />}
                iconBg="bg-amber-50 text-amber-700"
                subtext={`${kpis.pairingCapacityPct}% pairing capacity`}
            />

            <KpiCard
                label="Avg Knowledge"
                value={`${kpis.avgKnowledgeScore}%`}
                icon={<Star className="h-5 w-5" />}
                iconBg="bg-blue-50 text-blue-700"
                subtext={`+${kpis.scoreDeltaPts} pts cohort delta`}
            />

            <KpiCard
                label="Completed Cycles"
                value={String(kpis.completedCycles)}
                icon={<CheckCircle2 className="h-5 w-5" />}
                iconBg="bg-purple-50 text-purple-700"
                subtext={`${kpis.onScheduleCompletionPct}% on-schedule`}
            />
        </div>
    );
}