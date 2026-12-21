"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ColumnDef } from "@tanstack/react-table";
import {
    Calendar,
    Plus,
    AlertCircle,
    CheckCircle2,
    RefreshCw,
    PlayCircle,
    UserCheck,
    Users,
    Eye,
    Clock,
    Trash2,
    X,
} from "lucide-react";
import type { Cycle, CycleStatus } from "@/types/cycle";
import {
    cancelCycle,
    deleteCycle,
    transitionCycleStatus,
} from "@/services/cycle-data.service";
import { DataTable } from "@/components/common/DataTable";
import { ActionMenu, ActionMenuItem } from "@/components/common/ActionMenu";
import { StatCard } from "@/components/common/StatCard";
import { buttonVariants } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import CycleStatusBadge from "./CycleStatusBadge";

function formatRange(start?: string, end?: string): string {
    if (!start && !end) return "Dates not scheduled";
    const opts: Intl.DateTimeFormatOptions = {
        month: "short",
        day: "2-digit",
        timeZone: "UTC",
    };
    const startTime = start ? new Date(start).getTime() : NaN;
    const endTime = end ? new Date(end).getTime() : NaN;
    if (!Number.isFinite(startTime) && !Number.isFinite(endTime)) return "Dates not scheduled";
    const s = Number.isFinite(startTime) ? new Date(startTime).toLocaleDateString("en-US", opts) : "TBD";
    const e = Number.isFinite(endTime)
        ? new Date(endTime).toLocaleDateString("en-US", { ...opts, year: "numeric" })
        : "TBD";
    return `${s} – ${e}`;
}

export default function CyclesView({
    cycles,
    isFacilityAdmin = false,
    loadError = null,
}: {
    cycles: Cycle[];
    facilityId?: string | number | null;
    isFacilityAdmin?: boolean;
    loadError?: string | null;
}) {
    const router = useRouter();
    const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
    const [statusOverrides, setStatusOverrides] = useState<Record<string, CycleStatus>>({});
    const [statusFilter, setStatusFilter] = useState<"ALL" | CycleStatus>("ALL");
    const [yearFilter, setYearFilter] = useState("ALL");
    const [cycleToDelete, setCycleToDelete] = useState<Cycle | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [deleteModalError, setDeleteModalError] = useState<string | null>(null);
    const [canOfferCancelCycle, setCanOfferCancelCycle] = useState(false);
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

    const cycleList = useMemo(
        () =>
            cycles
                .filter((c) => !removedIds.has(c.id))
                .map((c) => (statusOverrides[c.id] ? { ...c, status: statusOverrides[c.id] } : c)),
        [cycles, removedIds, statusOverrides]
    );

    const showFeedback = (type: "success" | "error", message: string) => {
        setFeedback({ type, message });
        window.setTimeout(() => setFeedback(null), 4000);
    };

    const handleConfirmDelete = async (mode: "delete" | "cancel" = "delete") => {
        if (!cycleToDelete) return;
        setIsDeleting(true);
        setDeleteModalError(null);
        try {
            if (mode === "cancel") {
                await cancelCycle(cycleToDelete.id);
                setStatusOverrides((prev) => ({ ...prev, [cycleToDelete.id]: "CANCELLED" }));
                showFeedback("success", `Cycle "${cycleToDelete.name}" was cancelled.`);
            } else {
                await deleteCycle(cycleToDelete.id);
                setRemovedIds((prev) => new Set(prev).add(cycleToDelete.id));
                showFeedback("success", `Cycle "${cycleToDelete.name}" was permanently deleted.`);
            }
            setCycleToDelete(null);
            setCanOfferCancelCycle(false);
            router.refresh();
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : "Failed to delete cycle.";
            setDeleteModalError(message);
            const httpStatus = (err as { status?: number })?.status;
            if (
                mode === "delete" &&
                (httpStatus === 409 ||
                    httpStatus === 400 ||
                    message.toLowerCase().includes("cancel") ||
                    message.toLowerCase().includes("assignment") ||
                    message.toLowerCase().includes("assessment") ||
                    message.toLowerCase().includes("exam"))
            ) {
                setCanOfferCancelCycle(true);
            }
        } finally {
            setIsDeleting(false);
        }
    };

    const handleStatusChange = async (id: string, newStatus: CycleStatus) => {
        try {
            const backendStatus =
                newStatus === "PLANNING"
                    ? "planned"
                    : (newStatus.toLowerCase() as "draft" | "planned" | "active" | "completed" | "cancelled");

            await transitionCycleStatus(id, backendStatus);
            setStatusOverrides((prev) => ({ ...prev, [id]: newStatus }));
            showFeedback("success", `Cycle status updated to ${newStatus}.`);
            router.refresh();
        } catch (err: unknown) {
            console.error("Status transition error:", err);
            const message = err instanceof Error ? err.message : "Failed to update cycle status.";
            showFeedback("error", message);
        }
    };

    const years = useMemo(
        () =>
            Array.from(
                new Set(
                    cycleList
                        .map((c) => (c.startDate ? new Date(c.startDate).getUTCFullYear() : NaN))
                        .filter((yr) => Number.isFinite(yr))
                )
            ).sort((a, b) => b - a),
        [cycleList]
    );

    const filteredCycles = useMemo(
        () =>
            cycleList.filter(
                (c) =>
                    (statusFilter === "ALL" || c.status === statusFilter) &&
                    (yearFilter === "ALL" ||
                        (Boolean(c.startDate) && new Date(c.startDate).getUTCFullYear() === Number(yearFilter)))
            ),
        [cycleList, statusFilter, yearFilter]
    );

    const activeCount = useMemo(
        () => cycleList.filter((c) => c.status === "ACTIVE").length,
        [cycleList]
    );
    const totalMentors = useMemo(
        () => cycleList.reduce((acc, c) => acc + (c.mentors || 0), 0),
        [cycleList]
    );
    const totalMentees = useMemo(
        () => cycleList.reduce((acc, c) => acc + (c.mentees || 0), 0),
        [cycleList]
    );

    const columns = useMemo<ColumnDef<Cycle>[]>(
        () => [
            {
                accessorKey: "name",
                header: "Mentorship Cycle",
                cell: ({ row }) => {
                    const cycle = row.original;
                    return (
                        <div className="flex items-center gap-3 py-0.5">
                            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-[#194611] flex items-center justify-center shrink-0">
                                <Calendar className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-gray-900 truncate max-w-xs">
                                    {cycle.name}
                                </p>
                                <p className="text-xs text-gray-500">
                                    {formatRange(cycle.startDate, cycle.endDate)}
                                </p>
                            </div>
                        </div>
                    );
                },
            },
            {
                accessorKey: "status",
                header: "Status",
                cell: ({ row }) => <CycleStatusBadge status={row.original.status} />,
            },
            {
                accessorKey: "mentors",
                header: "Mentors",
                cell: ({ row }) => (
                    <span className="inline-flex items-center gap-1 rounded-full bg-gray-50 border border-gray-200 px-2.5 py-0.5 text-xs font-semibold text-gray-800">
                        <UserCheck className="w-3 h-3 text-[#194611]" />
                        {row.original.mentors}
                    </span>
                ),
            },
            {
                accessorKey: "mentees",
                header: "Mentees",
                cell: ({ row }) => (
                    <span className="inline-flex items-center gap-1 rounded-full bg-gray-50 border border-gray-200 px-2.5 py-0.5 text-xs font-semibold text-gray-800">
                        <Users className="w-3 h-3 text-teal-700" />
                        {row.original.mentees}
                    </span>
                ),
            },
            {
                accessorKey: "assignmentsLinked",
                header: "Assignments",
                cell: ({ row }) => (
                    <span className="text-xs font-medium text-gray-700">
                        {row.original.assignmentsLinked} linked
                    </span>
                ),
            },
            {
                accessorKey: "progress",
                header: "Progress",
                cell: ({ row }) => {
                    const cycle = row.original;
                    const barColor =
                        cycle.status === "PLANNING" || cycle.status === "DRAFT"
                            ? "bg-[#FDD028]"
                            : "bg-[#194611]";
                    return (
                        <div className="flex items-center gap-2.5 min-w-[110px]">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-gray-200">
                                <div
                                    className={`h-full rounded-full ${barColor}`}
                                    style={{ width: `${cycle.progress}%` }}
                                />
                            </div>
                            <span className="text-xs font-semibold text-gray-800">
                                {cycle.progress}%
                            </span>
                        </div>
                    );
                },
            },
            {
                id: "actions",
                header: () => <div className="text-right">Actions</div>,
                cell: ({ row }) => {
                    const cycle = row.original;
                    const items: ActionMenuItem[] = [
                        {
                            label: "View Details",
                            icon: <Eye className="w-4 h-4 text-[#194611]" />,
                            onClick: () => router.push(`/cycles/${cycle.id}`),
                        },
                    ];

                    if (cycle.status !== "ACTIVE") {
                        items.push({
                            label: "Set as Active",
                            icon: <PlayCircle className="w-4 h-4 text-emerald-600" />,
                            onClick: () => void handleStatusChange(cycle.id, "ACTIVE"),
                        });
                    }
                    if (cycle.status !== "PLANNING") {
                        items.push({
                            label: "Set as Planning",
                            icon: <Clock className="w-4 h-4 text-amber-600" />,
                            onClick: () => void handleStatusChange(cycle.id, "PLANNING"),
                        });
                    }
                    if (cycle.status !== "COMPLETED") {
                        items.push({
                            label: "Mark Completed",
                            icon: <CheckCircle2 className="w-4 h-4 text-purple-600" />,
                            onClick: () => void handleStatusChange(cycle.id, "COMPLETED"),
                        });
                    }

                    items.push({
                        label: "Delete Cycle",
                        icon: <Trash2 className="w-4 h-4 text-red-500" />,
                        variant: "destructive",
                        onClick: () => setCycleToDelete(cycle),
                    });

                    return (
                        <div className="flex items-center justify-end">
                            <ActionMenu items={items} triggerAriaLabel="Cycle actions" />
                        </div>
                    );
                },
            },
        ],
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [router]
    );

    return (
        <div className="space-y-6">
            {/* Page Header matching Super Admin / Facility Admin tables */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-gray-100">
                <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#194611]">
                            Mentorship Cycles
                        </h1>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#194611]/10 text-[#194611] border border-[#194611]/20">
                            <Calendar className="w-3 h-3 text-[#FDD028]" />
                            {isFacilityAdmin ? "Facility Admin" : "Super Admin"}
                        </span>
                    </div>
                    <p className="mt-1 text-sm text-gray-600 max-w-2xl">
                        Plan, launch, and monitor mentorship cohorts, thematic focus areas, and assigned clinical teams.
                    </p>
                </div>

                <Link
                    href="/cycles/new"
                    className={cn(
                        buttonVariants({ size: "default" }),
                        "bg-[#194611] hover:bg-[#14380e] text-white font-semibold rounded-xl h-10 px-4 text-sm shadow-xs inline-flex items-center gap-2 shrink-0"
                    )}
                >
                    <Plus className="h-4 w-4 text-[#FDD028]" />
                    <span>Create New Cycle</span>
                </Link>
            </header>

            {feedback && (
                <div
                    className={cn(
                        "flex items-center justify-between gap-3 rounded-xl border p-4 text-sm font-medium shadow-2xs",
                        feedback.type === "success"
                            ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                            : "bg-red-50 text-red-900 border-red-200"
                    )}
                >
                    <div className="flex items-center gap-2.5">
                        {feedback.type === "success" ? (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                        ) : (
                            <AlertCircle className="h-5 w-5 shrink-0 text-red-600" />
                        )}
                        <span>{feedback.message}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setFeedback(null)}
                        className="text-gray-400 hover:text-gray-700 cursor-pointer"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
            )}

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                    title="Total Cycles"
                    value={cycleList.length}
                    icon={RefreshCw}
                    iconColor="text-[#194611]"
                    iconBgColor="bg-[#194611]/10"
                    subtext="Configured mentorship cohorts"
                />
                <StatCard
                    title="Active Cycles"
                    value={activeCount}
                    icon={PlayCircle}
                    iconColor="text-emerald-700"
                    iconBgColor="bg-emerald-50"
                    subtext="Currently in clinical session"
                />
                <StatCard
                    title="Assigned Mentors"
                    value={totalMentors}
                    icon={UserCheck}
                    iconColor="text-teal-700"
                    iconBgColor="bg-teal-50"
                    subtext="Linked via cycle assignments"
                />
                <StatCard
                    title="Assigned Mentees"
                    value={totalMentees}
                    icon={Users}
                    iconColor="text-amber-700"
                    iconBgColor="bg-amber-50"
                    subtext="Enrolled clinical trainees"
                />
            </div>

            {loadError ? (
                <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
                >
                    <span>{loadError}</span>
                    <button
                        type="button"
                        onClick={() => router.refresh()}
                        className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100 cursor-pointer"
                    >
                        Retry
                    </button>
                </div>
            ) : (
                <DataTable
                    columns={columns}
                    data={filteredCycles}
                    onRowClick={(cycle) => router.push(`/cycles/${cycle.id}`)}
                    searchPlaceholder="Search mentorship cycles by name..."
                    emptyMessage="No mentorship cycles found. Create a new cycle to begin scheduling cohorts."
                    pageSize={10}
                    filters={
                        <div className="flex items-center gap-2 flex-wrap">
                            <select
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value as "ALL" | CycleStatus)}
                                className="h-9 px-3 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#194611] cursor-pointer"
                            >
                                <option value="ALL">All Statuses ({cycleList.length})</option>
                                <option value="ACTIVE">Active ({activeCount})</option>
                                <option value="PLANNING">Planning</option>
                                <option value="DRAFT">Draft</option>
                                <option value="COMPLETED">Completed</option>
                                <option value="CANCELLED">Cancelled</option>
                            </select>

                            <select
                                value={yearFilter}
                                onChange={(e) => setYearFilter(e.target.value)}
                                className="h-9 px-3 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#194611] cursor-pointer"
                            >
                                <option value="ALL">All Years</option>
                                {years.map((y) => (
                                    <option key={y} value={y}>
                                        {y}
                                    </option>
                                ))}
                            </select>
                        </div>
                    }
                />
            )}

            {/* Delete Confirmation AlertDialog */}
            <AlertDialog
                open={Boolean(cycleToDelete)}
                onOpenChange={(open) => {
                    if (!open && !isDeleting) {
                        setCycleToDelete(null);
                        setDeleteModalError(null);
                        setCanOfferCancelCycle(false);
                    }
                }}
            >
                <AlertDialogContent className="bg-white rounded-2xl border border-gray-100 shadow-2xl p-6 sm:max-w-md">
                    <AlertDialogHeader>
                        <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mb-2">
                            <Trash2 className="w-5 h-5" />
                        </div>
                        <AlertDialogTitle className="text-lg font-bold text-gray-900">
                            {canOfferCancelCycle ? "Cancel Mentorship Cycle?" : "Delete Mentorship Cycle?"}
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-xs text-gray-500 leading-relaxed">
                            {canOfferCancelCycle ? (
                                <>
                                    <span className="font-semibold text-gray-800">
                                        &ldquo;{cycleToDelete?.name}&rdquo;
                                    </span>{" "}
                                    has linked operational records and cannot be permanently deleted. Cancel this cycle instead?
                                </>
                            ) : (
                                <>
                                    Are you sure you want to permanently delete{" "}
                                    <span className="font-semibold text-gray-800">
                                        &ldquo;{cycleToDelete?.name}&rdquo;
                                    </span>
                                    ? Cycles without assignments, assessments, or exams will be permanently removed.
                                </>
                            )}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {deleteModalError && (
                        <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                            {deleteModalError}
                        </div>
                    )}
                    <AlertDialogFooter className="mt-5 flex items-center gap-3">
                        <AlertDialogCancel
                            disabled={isDeleting}
                            className="h-10 px-4 text-xs font-medium rounded-xl border-gray-200 text-gray-700 hover:bg-gray-50 cursor-pointer"
                        >
                            Close
                        </AlertDialogCancel>
                        {canOfferCancelCycle ? (
                            <AlertDialogAction
                                disabled={isDeleting}
                                onClick={(e) => {
                                    e.preventDefault();
                                    void handleConfirmDelete("cancel");
                                }}
                                className="h-10 px-4 text-xs font-semibold rounded-xl bg-amber-600 hover:bg-amber-700 text-white shadow-xs cursor-pointer"
                            >
                                {isDeleting ? "Cancelling..." : "Cancel Cycle Instead"}
                            </AlertDialogAction>
                        ) : (
                            <AlertDialogAction
                                disabled={isDeleting}
                                onClick={(e) => {
                                    e.preventDefault();
                                    void handleConfirmDelete("delete");
                                }}
                                className="h-10 px-4 text-xs font-semibold rounded-xl bg-red-600 hover:bg-red-700 text-white shadow-xs cursor-pointer"
                            >
                                {isDeleting ? "Deleting..." : "Delete Cycle"}
                            </AlertDialogAction>
                        )}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
