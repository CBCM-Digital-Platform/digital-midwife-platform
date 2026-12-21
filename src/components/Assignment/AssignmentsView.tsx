"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AlertTriangle, Ban, UserPlus } from "lucide-react";
import type {
    Assignment,
    AssignmentFiltersState,
    AssignmentStats,
} from "@/types/assignment";
import {
    deleteAssignment,
    groupAssignmentsByMentor,
    unassignAssignment,
} from "@/services/assignments.service";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
    const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
    const [assignmentToDelete, setAssignmentToDelete] = useState<Assignment | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [requiresUnassign, setRequiresUnassign] = useState(false);

    // Group assignments by mentor so each mentor appears once with all her assigned mentees
    const allAssignments = useMemo(
        () =>
            groupAssignmentsByMentor(
                serverAssignments.filter((a) => !removedIds.has(String(a.id)))
            ),
        [serverAssignments, removedIds]
    );

    const handleConfirmDelete = async (mode: "delete" | "unassign") => {
        if (!assignmentToDelete) return;
        const targetId = assignmentToDelete.mentees?.[0]?.assignmentId || assignmentToDelete.id;
        setIsDeleting(true);
        setDeleteError(null);
        try {
            if (mode === "delete") {
                await deleteAssignment(targetId);
                setRemovedIds((prev) => new Set(prev).add(String(targetId)));
            } else {
                await unassignAssignment(targetId);
            }
            setAssignmentToDelete(null);
            setRequiresUnassign(false);
            router.refresh();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Unable to update assignment.";
            setDeleteError(msg);
            const httpStatus = (err as { status?: number })?.status;
            if (
                mode === "delete" &&
                (httpStatus === 409 ||
                    msg.toLowerCase().includes("encounter") ||
                    msg.toLowerCase().includes("unassign"))
            ) {
                setRequiresUnassign(true);
            }
        } finally {
            setIsDeleting(false);
        }
    };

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
                        onDeleteClick={(a) => {
                            setDeleteError(null);
                            setRequiresUnassign(false);
                            setAssignmentToDelete(a);
                        }}
                    />
                </div>
            </section>

            <AlertDialog
                open={Boolean(assignmentToDelete)}
                onOpenChange={(open) => {
                    if (!open && !isDeleting) {
                        setAssignmentToDelete(null);
                        setDeleteError(null);
                        setRequiresUnassign(false);
                    }
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {requiresUnassign ? "Unassign Mentor–Mentee Pair" : "Delete Assignment"}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {requiresUnassign ? (
                                <>
                                    This assignment between{" "}
                                    <span className="font-semibold text-gray-900">
                                        {assignmentToDelete?.mentor.name}
                                    </span>{" "}
                                    and{" "}
                                    <span className="font-semibold text-gray-900">
                                        {assignmentToDelete?.mentee.name}
                                    </span>{" "}
                                    has recorded clinical encounters and cannot be permanently deleted. Unassign (cancel) it instead?
                                </>
                            ) : (
                                <>
                                    Are you sure you want to permanently delete the assignment between{" "}
                                    <span className="font-semibold text-gray-900">
                                        {assignmentToDelete?.mentor.name}
                                    </span>{" "}
                                    and{" "}
                                    <span className="font-semibold text-gray-900">
                                        {assignmentToDelete?.mentee.name}
                                    </span>
                                    ?
                                </>
                            )}
                        </AlertDialogDescription>
                    </AlertDialogHeader>

                    {deleteError && (
                        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                            <AlertTriangle className="size-4 shrink-0 mt-0.5 text-red-600" />
                            <span>{deleteError}</span>
                        </div>
                    )}

                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
                        {requiresUnassign ? (
                            <AlertDialogAction
                                disabled={isDeleting}
                                onClick={(e) => {
                                    e.preventDefault();
                                    void handleConfirmDelete("unassign");
                                }}
                                className="bg-amber-600 hover:bg-amber-700 text-white"
                            >
                                <Ban className="size-3.5 mr-1.5" />
                                {isDeleting ? "Unassigning..." : "Unassign Pair"}
                            </AlertDialogAction>
                        ) : (
                            <AlertDialogAction
                                disabled={isDeleting}
                                onClick={(e) => {
                                    e.preventDefault();
                                    void handleConfirmDelete("delete");
                                }}
                                className="bg-red-600 hover:bg-red-700 text-white"
                            >
                                {isDeleting ? "Deleting..." : "Delete Assignment"}
                            </AlertDialogAction>
                        )}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
