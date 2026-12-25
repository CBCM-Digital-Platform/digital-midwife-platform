import { CheckCircle2, ClipboardCheck, GraduationCap, Star, Users } from "lucide-react";
import { StatCard } from "@/components/common/StatCard";
import type { ReportKpis } from "@/types/report";

export default function ReportKpiCards({ kpis }: { kpis: ReportKpis }) {
    return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard
                title="Mentors"
                value={kpis.totalMentors.toLocaleString()}
                icon={Users}
                iconBgColor="bg-green-50"
                iconColor="text-[#194611]"
                subtext="Registered preceptors"
            />

            <StatCard
                title="Mentees"
                value={kpis.totalMentees.toLocaleString()}
                icon={GraduationCap}
                iconBgColor="bg-emerald-50"
                iconColor="text-emerald-700"
                subtext="Enrolled trainees"
            />

            <StatCard
                title="Active Assignments"
                value={kpis.activeAssignments.toLocaleString()}
                icon={ClipboardCheck}
                iconBgColor="bg-amber-50"
                iconColor="text-amber-700"
                subtext={`${kpis.pairingCapacityPct}% pairing capacity`}
            />

            <StatCard
                title="Avg Knowledge"
                value={`${kpis.avgKnowledgeScore}%`}
                icon={Star}
                iconBgColor="bg-blue-50"
                iconColor="text-blue-700"
                subtext={`+${kpis.scoreDeltaPts} pts cohort delta`}
            />

            <StatCard
                title="Completed Cycles"
                value={String(kpis.completedCycles)}
                icon={CheckCircle2}
                iconBgColor="bg-purple-50"
                iconColor="text-purple-700"
                subtext={`${kpis.onScheduleCompletionPct}% on-schedule`}
            />
        </div>
    );
}
