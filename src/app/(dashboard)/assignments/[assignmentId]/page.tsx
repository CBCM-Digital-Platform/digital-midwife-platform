import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import {
    ArrowLeft,
    Building2,
    Calendar,
    CheckCircle2,
    Clock,
    FileText,
    ShieldCheck,
    Stethoscope,
    Users,
    Sparkles,
} from "lucide-react";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import Avatar from "@/components/Assignment/Avatar";
import AssignmentActionsClient from "@/components/Assignment/AssignmentActionsClient";
import { getAssignmentById } from "@/services/assignments.service";
import { isAdminRole } from "@/types/navigation";

function formatDate(iso?: string) {
    if (!iso) return "Date not specified";
    try {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return iso;
        return d.toLocaleDateString("en-US", {
            month: "long",
            day: "numeric",
            year: "numeric",
        });
    } catch {
        return iso;
    }
}

export default async function AssignmentDetailPage({
    params,
}: {
    params: Promise<{ assignmentId: string }>;
}) {
    const session = await getServerSession(authOptions);
    const role = (session?.user as { role?: string } | undefined)?.role;
    if (!isAdminRole(role)) redirect("/dashboard");

    const { assignmentId } = await params;
    if (!/^\d+$/.test(assignmentId)) notFound();

    let assignment;
    try {
        assignment = await getAssignmentById(assignmentId);
    } catch (error) {
        console.error(`Could not load assignment ${assignmentId} from the backend:`, error);
        return (
            <main className="mx-auto max-w-4xl space-y-6">
                <Link
                    href="/assignments"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#194611] hover:underline"
                >
                    <ArrowLeft className="size-4" />
                    Back to Assignments
                </Link>
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
                    <h1 className="font-semibold text-base">Unable to load assignment details</h1>
                    <p className="mt-1 text-red-700">
                        {error instanceof Error ? error.message : "The backend request failed. Please try again."}
                    </p>
                </div>
            </main>
        );
    }

    if (!assignment) notFound();

    const mentees = assignment.mentees?.length ? assignment.mentees : [assignment.mentee];
    const isActive = assignment.status === "active";

    // Clean up matching reason by stripping any internal tagging bracket if present
    const cleanMatchingReason = assignment.matchingReason
        ? assignment.matchingReason.replace(/\[Domain:\s*[^\]]+\]/i, "").trim()
        : null;

    return (
        <main className="mx-auto max-w-5xl space-y-5 pb-8">
            {/* Back Navigation */}
            <div>
                <Link
                    href="/assignments"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:border-[#194611]/40 hover:text-[#194611] transition"
                >
                    <ArrowLeft className="size-3.5" />
                    Back to Assignments
                </Link>
            </div>

            {/* Compact Header + Summary Metadata Strip */}
            <header className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#194611]/10 text-[#194611]">
                            <Stethoscope className="size-5" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-[11px] font-semibold tracking-wider text-gray-500 uppercase">
                                Thematic Area
                            </p>
                            <h1 className="mt-0.5 text-lg sm:text-xl font-bold tracking-tight text-[#194611] truncate">
                                {assignment.thematicDomain}
                            </h1>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        {assignment.isNew && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                                <Sparkles className="size-3" />
                                New
                            </span>
                        )}
                        <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                isActive
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                    : "border-amber-200 bg-amber-50 text-amber-800"
                            }`}
                        >
                            {isActive ? (
                                <CheckCircle2 className="size-3.5 text-emerald-600" />
                            ) : (
                                <Clock className="size-3.5 text-amber-600" />
                            )}
                            {isActive ? "Active" : "Pending"}
                        </span>
                    </div>
                </div>

                {/* Facility, Cycle & Effective Date Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-gray-100">
                    <div className="flex items-center gap-2.5 rounded-lg bg-gray-50/80 border border-gray-100 px-3 py-2.5">
                        <Building2 className="size-4 shrink-0 text-[#194611]" />
                        <div className="min-w-0">
                            <p className="text-[11px] text-gray-500">Assigned Facility</p>
                            <p className="truncate text-xs font-semibold text-gray-900">
                                {assignment.facility}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 rounded-lg bg-gray-50/80 border border-gray-100 px-3 py-2.5">
                        <Calendar className="size-4 shrink-0 text-[#194611]" />
                        <div className="min-w-0">
                            <p className="text-[11px] text-gray-500">Mentorship Cycle</p>
                            {assignment.cycleId ? (
                                <Link
                                    href={`/cycles/${assignment.cycleId}`}
                                    className="truncate text-xs font-semibold text-[#194611] hover:underline block"
                                >
                                    {assignment.cycleName || "View Mentorship Cycle"}
                                </Link>
                            ) : (
                                <p className="truncate text-xs font-semibold text-gray-900">
                                    {assignment.cycleName || "Mentorship Cycle"}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 rounded-lg bg-gray-50/80 border border-gray-100 px-3 py-2.5">
                        <Clock className="size-4 shrink-0 text-[#194611]" />
                        <div className="min-w-0">
                            <p className="text-[11px] text-gray-500">Assigned Date</p>
                            <p className="truncate text-xs font-semibold text-gray-900">
                                {formatDate(assignment.assignedDate)}
                            </p>
                        </div>
                    </div>
                </div>
            </header>

            {/* Paired Participants Grid */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {/* 1. MENTOR CARD */}
                <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs space-y-4">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <h2 className="text-sm font-bold text-[#194611] flex items-center gap-2">
                            <ShieldCheck className="size-4" />
                            Lead Mentor
                        </h2>
                        <span className="text-xs font-medium text-gray-500">
                            {mentees.length} {mentees.length === 1 ? "Mentee" : "Mentees"}
                        </span>
                    </div>

                    <div className="flex items-center gap-3.5">
                        <Avatar
                            person={assignment.mentor}
                            size="lg"
                            className="size-12 text-sm ring-2 ring-emerald-500/15 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                            <h3 className="text-sm font-bold text-gray-900 truncate">
                                {assignment.mentor.name}
                            </h3>
                            <p className="text-xs text-gray-600 truncate">
                                {assignment.mentor.subtitle || "Clinical Mentor"}
                            </p>
                            <p className="mt-1 flex items-center gap-1 text-xs text-gray-500 truncate">
                                <Building2 className="size-3.5 text-gray-400 shrink-0" />
                                <span className="truncate">{assignment.facility}</span>
                            </p>
                        </div>
                    </div>
                </section>

                {/* 2. ASSIGNED MENTEES CARD */}
                <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <h2 className="text-sm font-bold text-[#194611] flex items-center gap-2">
                            <Users className="size-4" />
                            Assigned Mentees ({mentees.length})
                        </h2>
                    </div>

                    <AssignmentActionsClient
                        fallbackAssignmentId={assignment.id}
                        mentees={mentees}
                    />
                </section>
            </div>

            {/* Notes Card (only shown when backend returns matching reason or notes) */}
            {(cleanMatchingReason || assignment.notes) && (
                <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs space-y-3">
                    <div className="flex items-center gap-2 border-b border-gray-100 pb-2.5">
                        <FileText className="size-4 text-[#194611]" />
                        <h2 className="text-sm font-bold text-gray-800">
                            Assignment Notes
                        </h2>
                    </div>

                    <div className="space-y-3 text-xs text-gray-700">
                        {cleanMatchingReason && (
                            <div>
                                <p className="font-semibold text-gray-500 uppercase tracking-wide text-[11px]">
                                    Matching Focus
                                </p>
                                <p className="mt-1 rounded-lg bg-gray-50 p-3 text-xs text-gray-800 border border-gray-100">
                                    {cleanMatchingReason}
                                </p>
                            </div>
                        )}

                        {assignment.notes && (
                            <div>
                                <p className="font-semibold text-gray-500 uppercase tracking-wide text-[11px]">
                                    Notes
                                </p>
                                <p className="mt-1 rounded-lg bg-gray-50 p-3 text-xs text-gray-800 border border-gray-100">
                                    {assignment.notes}
                                </p>
                            </div>
                        )}
                    </div>
                </section>
            )}
        </main>
    );
}
