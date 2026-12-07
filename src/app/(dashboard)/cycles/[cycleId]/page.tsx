import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import {
    Building2,
    Calendar,
    Layers,
    Mail,
    Phone,
    UserCheck,
    Users,
} from "lucide-react";
import { getCycleById } from "@/services/cycle-data.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
import CycleStatusBadge from "@/components/Cycle/CycleStatusBadge";
import CycleDetailActions from "@/components/Cycle/CycleDetailActions";
import CycleConfigDisplay from "@/components/Cycle/CycleConfigDisplay";
import CycleThematicAreasManager from "@/components/Cycle/CycleThematicAreasManager";

export const dynamic = "force-dynamic";

interface Props {
    params: Promise<{ cycleId: string }>;
}

export default async function CycleDetailPage({ params }: Props) {
    const { cycleId } = await params;
    const [, cycle, allAvailableAreas] = await Promise.all([
        getServerSession(authOptions),
        getCycleById(cycleId),
        getThematicAreas().catch(() => []),
    ]);

    if (!cycle) {
        notFound();
    }

    const mentorsCount = cycle.mentorList?.length || 0;
    const menteesCount = cycle.menteeList?.length || 0;

    return (
        <div className="max-w-6xl mx-auto space-y-6 pb-8">
            {/* Compact Breadcrumb */}
            <nav className="flex items-center gap-2 text-xs text-gray-500">
                <Link href="/dashboard" className="hover:text-gray-900 transition">
                    Dashboard
                </Link>
                <span>/</span>
                <Link href="/cycles" className="hover:text-gray-900 transition">
                    Mentorship Cycles
                </Link>
                <span>/</span>
                <span className="font-semibold text-[#194611] truncate max-w-xs">{cycle.name}</span>
            </nav>

            {/* Compact Header + Inline Summary Strip */}
            <header className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#194611]">
                                {cycle.name}
                            </h1>
                            <CycleStatusBadge status={cycle.status} />
                        </div>
                        <p className="mt-1.5 flex items-center gap-2 text-xs text-gray-500">
                            <Calendar className="h-3.5 w-3.5 text-gray-400" />
                            <span>
                                {cycle.startDate && cycle.endDate
                                    ? `${cycle.startDate} — ${cycle.endDate}`
                                    : cycle.startDate || cycle.endDate || "Dates not scheduled"}
                            </span>
                            {typeof cycle.durationWeeks === "number" && cycle.durationWeeks > 0 && (
                                <span className="font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full text-[11px]">
                                    {cycle.durationWeeks} Weeks
                                </span>
                            )}
                        </p>
                    </div>

                    <CycleDetailActions
                        cycleId={cycle.id}
                        cycleName={cycle.name}
                        currentStatus={cycle.status}
                    />
                </div>

                {/* Compact Inline KPI Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-gray-100">
                    <div className="flex items-center justify-between rounded-lg bg-gray-50/80 border border-gray-100 px-3 py-2">
                        <span className="text-xs text-gray-500 font-medium">Assigned Mentors</span>
                        <span className="text-sm font-bold text-gray-900">{cycle.mentors}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-gray-50/80 border border-gray-100 px-3 py-2">
                        <span className="text-xs text-gray-500 font-medium">Assigned Mentees</span>
                        <span className="text-sm font-bold text-gray-900">{cycle.mentees}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-gray-50/80 border border-gray-100 px-3 py-2">
                        <span className="text-xs text-gray-500 font-medium">Assignments</span>
                        <span className="text-sm font-bold text-gray-900">{cycle.assignmentsLinked}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-emerald-50/60 border border-emerald-100 px-3 py-2">
                        <span className="text-xs text-emerald-900 font-medium">Progress</span>
                        <span className="text-sm font-bold text-[#194611]">{cycle.progress}%</span>
                    </div>
                </div>
            </header>

            {/* Thematic Areas + Cycle Specifications */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-5">
                    <CycleThematicAreasManager
                        cycleId={cycle.id}
                        cycleName={cycle.name}
                        assignedAreas={cycle.thematicAreaList || []}
                        allAvailableAreas={allAvailableAreas}
                    />
                    <CycleConfigDisplay cycle={cycle} />
                </div>

                <div>
                    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs space-y-3">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-2">
                            <Layers className="h-3.5 w-3.5 text-[#194611]" />
                            Cycle Specifications
                        </h2>
                        <div className="space-y-2.5 text-xs">
                            <div className="flex items-center justify-between py-1.5 border-b border-gray-100">
                                <span className="text-gray-500">Cycle ID</span>
                                <span className="font-semibold text-gray-900">#{cycle.id}</span>
                            </div>
                            <div className="flex items-center justify-between py-1.5 border-b border-gray-100">
                                <span className="text-gray-500">Status</span>
                                <CycleStatusBadge status={cycle.status} />
                            </div>
                            <div className="flex items-center justify-between py-1.5 border-b border-gray-100">
                                <span className="text-gray-500">Assignments Linked</span>
                                <span className="font-semibold text-gray-900">{cycle.assignmentsLinked}</span>
                            </div>
                            <div className="flex items-center justify-between py-1.5 border-b border-gray-100">
                                <span className="text-gray-500">Average Score</span>
                                <span className="font-semibold text-gray-900">{cycle.averageScore}%</span>
                            </div>
                            <div className="flex items-center justify-between py-1.5">
                                <span className="text-gray-500">Thematic Areas</span>
                                <span className="font-semibold text-gray-900">
                                    {cycle.thematicAreaList?.length || 0}
                                </span>
                            </div>
                        </div>
                    </section>
                </div>
            </div>

            {/* Compact Assigned Mentors & Mentees */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Assigned Mentors */}
                <section className="rounded-xl border border-gray-200 bg-white shadow-2xs overflow-hidden">
                    <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 bg-gray-50/50">
                        <h2 className="text-sm font-bold text-[#194611] flex items-center gap-2">
                            <UserCheck className="h-4 w-4" />
                            Assigned Mentors ({mentorsCount})
                        </h2>
                        <span className="text-[11px] text-gray-500">Preceptor Roster</span>
                    </div>

                    {cycle.mentorList && cycle.mentorList.length > 0 ? (
                        <div className="divide-y divide-gray-100">
                            {cycle.mentorList.map((m) => (
                                <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-gray-900 truncate">{m.name}</p>
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-500 mt-0.5">
                                            {(m.highestQualification || m.thematicArea) && (
                                                <span className="text-[#194611] font-medium">
                                                    {m.highestQualification || m.thematicArea}
                                                </span>
                                            )}
                                            {m.facility && (
                                                <span className="inline-flex items-center gap-1 truncate">
                                                    <Building2 className="h-3 w-3 text-gray-400" />
                                                    {m.facility}
                                                </span>
                                            )}
                                            {m.email && (
                                                <span className="inline-flex items-center gap-1 truncate">
                                                    <Mail className="h-3 w-3 text-gray-400" />
                                                    {m.email}
                                                </span>
                                            )}
                                            {m.phone && (
                                                <span className="inline-flex items-center gap-1">
                                                    <Phone className="h-3 w-3 text-gray-400" />
                                                    {m.phone}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <span className="inline-flex shrink-0 items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-[#194611] border border-emerald-200">
                                        {m.assignedMenteesCount ?? 0} Mentees
                                    </span>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="px-5 py-6 text-xs text-gray-500 italic text-center">
                            No mentors assigned to this cycle yet.
                        </p>
                    )}
                </section>

                {/* Assigned Mentees */}
                <section className="rounded-xl border border-gray-200 bg-white shadow-2xs overflow-hidden">
                    <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 bg-gray-50/50">
                        <h2 className="text-sm font-bold text-[#194611] flex items-center gap-2">
                            <Users className="h-4 w-4" />
                            Assigned Mentees ({menteesCount})
                        </h2>
                        <span className="text-[11px] text-gray-500">Resident Cohort</span>
                    </div>

                    {cycle.menteeList && cycle.menteeList.length > 0 ? (
                        <div className="divide-y divide-gray-100">
                            {cycle.menteeList.map((m) => (
                                <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-gray-900 truncate">{m.name}</p>
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-500 mt-0.5">
                                            {m.cadreLevel && <span>{m.cadreLevel}</span>}
                                            {m.facility && (
                                                <span className="inline-flex items-center gap-1 truncate">
                                                    <Building2 className="h-3 w-3 text-gray-400" />
                                                    {m.facility}
                                                </span>
                                            )}
                                            {m.email && (
                                                <span className="inline-flex items-center gap-1 truncate">
                                                    <Mail className="h-3 w-3 text-gray-400" />
                                                    {m.email}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <span className="inline-flex shrink-0 items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                                        {m.mentorName ? `Mentor: ${m.mentorName}` : "Unpaired"}
                                    </span>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="px-5 py-6 text-xs text-gray-500 italic text-center">
                            No mentees assigned to this cycle yet.
                        </p>
                    )}
                </section>
            </div>
        </div>
    );
}
