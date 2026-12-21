"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { UserPlus, Users } from "lucide-react";
import type {
    Assignment,
    AssignmentFiltersState,
    AssignmentStats,
} from "@/types/assignment";
import { groupAssignmentsByMentor } from "@/services/assignments.service";
import AssignmentFilters, { DEFAULT_FILTERS } from "./AssignmentFilters";
import AssignmentStatsCards from "./AssignmentStatsCards";
import AssignmentTable from "./AssignmentTable";

interface AssignmentsViewProps {
    assignments: Assignment[];
    stats: AssignmentStats;
}

const STATUS_LABELS: Record<string, string> = {
    assigned: "Assigned",
    active: "Active",
    pending_match: "Pending Match",
    pending: "Pending",
    completed: "Completed",
    cancelled: "Cancelled",
    unassigned: "Unassigned",
};

function formatStatusLabel(status: string): string {
    const normalized = status.trim().toLowerCase();
    return (
        STATUS_LABELS[normalized] ??
        normalized
            .split("_")
            .filter(Boolean)
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(" ")
    );
}

export default function AssignmentsView({
    assignments: serverAssignments,
    stats,
}: AssignmentsViewProps) {
    const router = useRouter();
    const [filters, setFilters] = useState<AssignmentFiltersState>(DEFAULT_FILTERS);

    // Group assignments by mentor so each mentor appears once with all her assigned mentees
    const allAssignments = useMemo(
        () => groupAssignmentsByMentor(serverAssignments),
        [serverAssignments]
    );

    // Filter options for dropdowns
    const options = useMemo(() => {
        const mentorsMap = new Map<string, string>();
        for (const a of allAssignments) {
            if (a.mentor && a.mentor.id) {
                mentorsMap.set(String(a.mentor.id), a.mentor.name);
            }
        }

        const rawDomains = allAssignments
            .map((a) => a.thematicDomain?.trim())
            .filter((d): d is string => Boolean(d));
        const uniqueDomains = [...new Set(rawDomains)].sort();

        const rawStatuses = allAssignments
            .map((a) => (a.backendStatus || a.status || "").trim().toLowerCase())
            .filter(Boolean);
        const uniqueStatuses = [...new Set(rawStatuses)].sort();

        return {
            mentors: [...mentorsMap.entries()].map(([value, label]) => ({ value, label })),
            domains: uniqueDomains.map((v) => ({ value: v, label: v })),
            statuses: uniqueStatuses.map((v) => ({ value: v, label: formatStatusLabel(v) })),
        };
    }, [allAssignments]);

    // Compute key facility mentorship metrics
    const activeAssignments = useMemo(
        () => allAssignments.filter((a) => a.status === "active").length,
        [allAssignments],
    );
    const assignedMentorsCount = useMemo(
        () => new Set(allAssignments.map((a) => a.mentor.id)).size,
        [allAssignments],
    );
    const assignedMenteesCount = useMemo(
        () =>
            allAssignments.reduce(
                (sum, a) => sum + (a.mentees && a.mentees.length > 0 ? a.mentees.length : 1),
                0,
            ),
        [allAssignments],
    );
    const newAssignmentsCount = useMemo(
        () => allAssignments.filter((a) => a.isNew).length,
        [allAssignments],
    );

    // Apply active filters across assignments
    const filteredAssignments = useMemo(() => {
        return allAssignments.filter((a) => {
            // 1. Status Filter
            if (filters.status !== "all") {
                const effectiveStatus = (a.backendStatus || a.status || "").trim().toLowerCase();
                if (effectiveStatus !== filters.status.toLowerCase()) {
                    return false;
                }
            }

            // 2. Mentor Filter
            if (
                filters.mentorId !== "all" &&
                String(a.mentor.id).trim() !== String(filters.mentorId).trim()
            ) {
                return false;
            }

            // 3. Thematic Area Filter
            if (filters.domain !== "all") {
                const aDomain = (a.thematicDomain || "").toLowerCase().trim();
                const fDomain = filters.domain.toLowerCase().trim();
                if (aDomain !== fDomain && !aDomain.includes(fDomain)) {
                    return false;
                }
            }

            // 4. Search Filter
            const q = filters.search.trim().toLowerCase();
            if (q) {
                const menteeNames =
                    a.mentees && a.mentees.length > 0
                        ? a.mentees.map((m) => m.name).join(" ")
                        : a.mentee?.name || "";
                const idStr = String(a.id || "");
                const mentorCode = String(a.mentor?.code || "");
                const mentorName = String(a.mentor?.name || "");
                const thematicDomain = String(a.thematicDomain || "");
                const facility = String(a.facility || "");

                const haystack = `${idStr} #${idStr} ${mentorName} ${mentorCode} ${menteeNames} ${thematicDomain} ${facility}`.toLowerCase();
                if (!haystack.includes(q)) return false;
            }

            return true;
        });
    }, [allAssignments, filters]);

    return (
        <div className="space-y-6">
            {/* Header */}
            <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-[#194611]">Mentorship Assignments</h1>
                    <p className="mt-1 text-sm text-gray-600">
                        Pair certified clinical mentors with midwifery trainees, oversee clinical cohorts, and track thematic mentorship pathways.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <Link
                        href="/assignments/new"
                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#194611] px-4 text-sm font-semibold text-white transition hover:bg-[#194611]/90 shadow-xs"
                    >
                        <UserPlus className="size-4" />
                        Add New Assignment
                    </Link>
                </div>
            </header>

            {/* Stats Cards */}
            <AssignmentStatsCards
                stats={stats}
                totalAssignments={allAssignments.length}
                activeAssignments={activeAssignments}
                assignedMentorsCount={assignedMentorsCount}
                assignedMenteesCount={assignedMenteesCount}
                newAssignmentsCount={newAssignmentsCount}
            />

            {/* Main Table and Filters Card */}
            <section className="rounded-xl border border-gray-200 bg-white shadow-2xs">
                {/* Filters */}
                <div className="border-b border-gray-100 p-4">
                    <AssignmentFilters
                        filters={filters}
                        onChange={setFilters}
                        mentorOptions={options.mentors}
                        domainOptions={options.domains}
                        statusOptions={options.statuses}
                    />
                </div>

                {/* Assignments Table */}
                <div className="p-4">
                    <AssignmentTable
                        data={filteredAssignments}
                        onRowClick={(a) => router.push(`/assignments/${a.id}`)}
                    />
                </div>
            </section>
        </div>
    );
}
