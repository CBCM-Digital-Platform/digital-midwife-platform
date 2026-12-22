"use client";

import { Users, UserCheck, GraduationCap, Clock } from "lucide-react";
import type { AssignmentStats } from "@/types/assignment";

interface AssignmentStatsCardsProps {
    stats: AssignmentStats;
    totalAssignments?: number;
    activeAssignments?: number;
    assignedMentorsCount?: number;
    assignedMenteesCount?: number;
    newAssignmentsCount?: number;
}

export default function AssignmentStatsCards({
    stats,
    totalAssignments = 0,
    activeAssignments = 0,
    assignedMentorsCount = 0,
    assignedMenteesCount = 0,
    newAssignmentsCount = 0,
}: AssignmentStatsCardsProps) {
    const cards = [
        {
            title: "Active Pairings",
            value: activeAssignments,
            subtitle:
                newAssignmentsCount > 0
                    ? `${newAssignmentsCount} new this week`
                    : `${totalAssignments} total pairings`,
            icon: Users,
            iconBg: "bg-[#194611]/10 text-[#194611]",
        },
        {
            title: "Assigned Mentors",
            value: assignedMentorsCount,
            subtitle: `${stats.availableMentors.readyToIntake} available for intake`,
            icon: UserCheck,
            iconBg: "bg-emerald-50 text-emerald-800",
        },
        {
            title: "Mentees Supervised",
            value: assignedMenteesCount,
            subtitle: "Assigned to a clinical mentor",
            icon: GraduationCap,
            iconBg: "bg-teal-50 text-teal-800",
        },
        {
            title: "Awaiting Placement",
            value: stats.unassignedMentees.total,
            subtitle:
                stats.unassignedMentees.urgent > 0
                    ? `${stats.unassignedMentees.urgent} pending activation`
                    : "Unassigned mentees in facility",
            icon: Clock,
            iconBg: "bg-amber-50 text-amber-800",
        },
    ];

    return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((card) => {
                const Icon = card.icon;
                return (
                    <div
                        key={card.title}
                        className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-xs transition hover:border-gray-300"
                    >
                        <div className="min-w-0">
                            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider truncate">
                                {card.title}
                            </p>
                            <p className="mt-1 text-2xl font-bold tracking-tight text-gray-900">
                                {card.value}
                            </p>
                            <p className="mt-0.5 text-xs text-gray-400 truncate">
                                {card.subtitle}
                            </p>
                        </div>
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${card.iconBg}`}>
                            <Icon className="h-5 w-5" />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
