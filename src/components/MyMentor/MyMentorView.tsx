"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Calendar,
  Clock,
  ExternalLink,
  LayoutGrid,
  List,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  UserRound,
  Users,
  Video,
  AlertCircle,
  BookOpen,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getMyMentorData,
  joinMentorSession,
  type MentorshipAssignmentDetail,
  type MentorSessionSummary,
  type MyMentorPageData,
} from "@/services/my-mentor.service";

interface MyMentorViewProps {
  initialData: MyMentorPageData;
}

const ITEMS_PER_PAGE = 10;

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getStatusBadgeClass(status?: string | null): string {
  const normalized = (status || "").toLowerCase();
  if (
    normalized === "active" ||
    normalized === "approved" ||
    normalized === "completed" ||
    normalized === "confirmed"
  ) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (normalized === "pending" || normalized === "scheduled") {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  if (normalized === "cancelled" || normalized === "inactive" || normalized === "ended") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-gray-100 text-gray-700 border-gray-200";
}

function formatStatusLabel(status?: string | null): string {
  if (!status) return "Active";
  return status
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getMentorSublabel(assignment: MentorshipAssignmentDetail): string {
  const { mentor } = assignment;
  return (
    mentor.highestQualification ||
    mentor.profession ||
    mentor.specialty ||
    mentor.department ||
    mentor.systemId ||
    "Clinical Mentor"
  );
}

function getMentorFacilityName(
  assignment: MentorshipAssignmentDetail,
  fallbackFacility: string | null
): string {
  return assignment.mentor.facility?.name || fallbackFacility || "—";
}

function getMessagingHref(assignment: MentorshipAssignmentDetail): string {
  return `/messaging?userId=${encodeURIComponent(assignment.mentor.id)}&name=${encodeURIComponent(
    assignment.mentor.fullName
  )}`;
}

function getSessionsForAssignment(
  assignment: MentorshipAssignmentDetail,
  sessions: MentorSessionSummary[]
): MentorSessionSummary[] {
  const filtered = sessions.filter(
    (session) =>
      (session.assignmentId && session.assignmentId === assignment.id) ||
      (session.mentorId && session.mentorId === assignment.mentor.id)
  );
  return [...filtered].sort((a, b) => {
    const tA = new Date(a.scheduledAt).getTime();
    const tB = new Date(b.scheduledAt).getTime();
    return (Number.isNaN(tB) ? 0 : tB) - (Number.isNaN(tA) ? 0 : tA);
  });
}

function getPrimarySessionDisplay(
  assignment: MentorshipAssignmentDetail,
  sessions: MentorSessionSummary[]
): { label: string; isUpcoming: boolean } {
  const scoped = getSessionsForAssignment(assignment, sessions);
  if (scoped.length === 0) {
    return { label: "None scheduled", isUpcoming: false };
  }
  const now = Date.now();
  const upcoming = [...scoped]
    .filter((s) => {
      const t = new Date(s.scheduledAt).getTime();
      const status = (s.status || "").toLowerCase();
      return !Number.isNaN(t) && t >= now && status !== "cancelled" && status !== "completed";
    })
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());

  if (upcoming.length > 0) {
    return { label: `Next: ${formatDate(upcoming[0].scheduledAt)}`, isUpcoming: true };
  }
  return { label: formatDate(scoped[0].scheduledAt), isUpcoming: false };
}

export function MyMentorView({ initialData }: MyMentorViewProps) {
  const [data, setData] = useState<MyMentorPageData>(initialData);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [thematicFilter, setThematicFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [currentPage, setCurrentPage] = useState(1);

  const [selectedAssignment, setSelectedAssignment] =
    useState<MentorshipAssignmentDetail | null>(null);
  const [joiningSessionId, setJoiningSessionId] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setSessionError(null);
    try {
      const fresh = await getMyMentorData();
      setData(fresh);
      if (selectedAssignment) {
        const updatedMatch = fresh.assignments.find((a) => a.id === selectedAssignment.id);
        if (updatedMatch) setSelectedAssignment(updatedMatch);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const thematicOptions = useMemo(() => {
    const areas = new Set<string>();
    data.assignments.forEach((a) => {
      if (a.thematicDomain) areas.add(a.thematicDomain);
    });
    return Array.from(areas).sort();
  }, [data.assignments]);

  const filteredAssignments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return data.assignments.filter((assignment) => {
      if (thematicFilter !== "all" && assignment.thematicDomain !== thematicFilter) {
        return false;
      }
      if (!query) return true;

      const haystack = [
        assignment.mentor.fullName,
        assignment.mentor.email,
        assignment.mentor.systemId,
        assignment.mentor.specialty,
        assignment.mentor.highestQualification,
        assignment.thematicDomain,
        assignment.cycle?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [data.assignments, thematicFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredAssignments.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedAssignments = useMemo(() => {
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredAssignments.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredAssignments, safePage]);

  const uniqueMentorCount = useMemo(() => {
    return new Set(data.assignments.map((a) => a.mentor.id)).size;
  }, [data.assignments]);

  const selectedSessions = useMemo(() => {
    if (!selectedAssignment) return [];
    return getSessionsForAssignment(selectedAssignment, data.sessions);
  }, [selectedAssignment, data.sessions]);

  const handleJoinSession = async (session: MentorSessionSummary) => {
    setSessionError(null);
    if (session.joinUrl) {
      window.open(session.joinUrl, "_blank", "noopener,noreferrer");
      return;
    }
    setJoiningSessionId(session.id);
    try {
      const result = await joinMentorSession(session.id);
      if (result.joinUrl) {
        window.open(result.joinUrl, "_blank", "noopener,noreferrer");
      } else {
        setSessionError("No virtual meeting link is available for this session yet.");
      }
    } catch (err) {
      setSessionError(
        err instanceof Error ? err.message : "Unable to launch this session right now."
      );
    } finally {
      setJoiningSessionId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#194611]">Mentors</h1>
          <p className="mt-1 text-sm text-gray-600">
            {data.assignments.length > 0
              ? `Assigned to ${uniqueMentorCount} clinical ${
                  uniqueMentorCount === 1 ? "mentor" : "mentors"
                } across ${data.assignments.length} mentorship ${
                  data.assignments.length === 1 ? "placement" : "placements"
                }.`
              : "View your assigned clinical mentors, placement details, and supervision sessions."}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="w-fit border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Error Banner */}
      {data.error && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{data.error}</span>
        </div>
      )}

      {/* Empty State */}
      {data.assignments.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white px-6 py-14 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-[#194611]">
            <Users className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-gray-900">No Mentors Assigned Yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-gray-500">
            Once your facility administrator pairs you with a clinical mentor for a thematic area
            and mentorship cycle, their details and scheduled sessions will appear here.
          </p>
        </div>
      ) : (
        <>
          {/* Filter & View Bar */}
          <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search mentor, thematic area, or cycle..."
                  className="h-9 w-full rounded-lg border border-gray-200 bg-gray-50/70 pr-3 pl-9 text-sm text-gray-900 placeholder:text-gray-400 focus:border-[#194611] focus:bg-white focus:outline-none"
                />
              </div>

              {thematicOptions.length > 0 && (
                <select
                  aria-label="Filter by thematic area"
                  value={thematicFilter}
                  onChange={(e) => {
                    setThematicFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 focus:border-[#194611] focus:outline-none"
                >
                  <option value="all">All Thematic Areas</option>
                  {thematicOptions.map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center justify-end gap-1 rounded-lg border border-gray-200 bg-gray-50 p-1 self-end sm:self-auto">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label="List view"
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  viewMode === "list"
                    ? "bg-[#194611] text-white shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Grid view"
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  viewMode === "grid"
                    ? "bg-[#194611] text-white shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Grid
              </button>
            </div>
          </div>

          {/* Filtered Empty State */}
          {filteredAssignments.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white px-6 py-12 text-center shadow-xs">
              <UserRound className="mx-auto h-8 w-8 text-gray-400" />
              <h3 className="mt-3 text-sm font-semibold text-gray-900">
                No matching mentors found
              </h3>
              <p className="mt-1 text-xs text-gray-500">
                Try adjusting your search query or filters.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setSearchQuery("");
                  setThematicFilter("all");
                  setCurrentPage(1);
                }}
              >
                Clear Filters
              </Button>
            </div>
          ) : viewMode === "list" ? (
            /* Clean List View (Table) */
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50/80 text-xs font-semibold tracking-wide text-gray-500 uppercase">
                      <th className="px-5 py-3.5">Mentor</th>
                      <th className="px-4 py-3.5">Thematic Area</th>
                      <th className="px-4 py-3.5">Cycle</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Session</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {paginatedAssignments.map((assignment) => {
                      const { mentor } = assignment;
                      const sessionInfo = getPrimarySessionDisplay(assignment, data.sessions);

                      return (
                        <tr
                          key={assignment.id}
                          onClick={() => setSelectedAssignment(assignment)}
                          className="cursor-pointer transition-colors hover:bg-gray-50/80"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <Avatar className="h-9 w-9 border border-gray-200 bg-emerald-50">
                                {mentor.avatarUrl ? (
                                  <AvatarImage src={mentor.avatarUrl} alt={mentor.fullName} />
                                ) : null}
                                <AvatarFallback className="bg-emerald-50 text-xs font-semibold text-[#194611]">
                                  {mentor.initials}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-gray-900">
                                  {mentor.fullName}
                                </div>
                                <div className="truncate text-xs text-gray-500">
                                  {getMentorSublabel(assignment)}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            {assignment.thematicDomain ? (
                              <Badge
                                variant="outline"
                                className="border-emerald-200 bg-emerald-50/70 font-medium text-[#194611]"
                              >
                                {assignment.thematicDomain}
                              </Badge>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>

                          <td className="px-4 py-3.5">
                            <span className="text-xs font-medium text-gray-700">
                              {assignment.cycle?.name || "Mentorship Cycle"}
                            </span>
                          </td>

                          <td className="px-4 py-3.5">
                            <Badge
                              variant="outline"
                              className={`text-[11px] font-medium ${getStatusBadgeClass(
                                assignment.status
                              )}`}
                            >
                              {formatStatusLabel(assignment.status)}
                            </Badge>
                          </td>

                          <td className="px-4 py-3.5">
                            <span
                              className={`text-xs font-medium ${
                                sessionInfo.isUpcoming ? "text-[#194611]" : "text-gray-500"
                              }`}
                            >
                              {sessionInfo.label}
                            </span>
                          </td>

                          <td className="px-5 py-3.5 text-right">
                            <div
                              className="inline-flex items-center justify-end gap-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Link
                                href={getMessagingHref(assignment)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:border-[#194611]/30 hover:bg-emerald-50 hover:text-[#194611]"
                              >
                                <MessageSquare className="h-3.5 w-3.5" />
                                Message
                              </Link>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2.5 text-xs font-medium text-[#194611] hover:bg-emerald-50"
                                onClick={() => setSelectedAssignment(assignment)}
                              >
                                Details
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer */}
              {filteredAssignments.length > ITEMS_PER_PAGE && (
                <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-xs text-gray-500">
                  <span>
                    Showing {(safePage - 1) * ITEMS_PER_PAGE + 1}–
                    {Math.min(safePage * ITEMS_PER_PAGE, filteredAssignments.length)} of{" "}
                    {filteredAssignments.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Clean Grid View (Cards) */
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {paginatedAssignments.map((assignment) => {
                const { mentor } = assignment;
                const sessionInfo = getPrimarySessionDisplay(assignment, data.sessions);

                return (
                  <div
                    key={assignment.id}
                    onClick={() => setSelectedAssignment(assignment)}
                    className="group flex cursor-pointer flex-col justify-between rounded-xl border border-gray-200 bg-white p-5 shadow-xs transition-all hover:border-[#194611]/30 hover:shadow-sm"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar className="h-11 w-11 border border-gray-200 bg-emerald-50">
                            {mentor.avatarUrl ? (
                              <AvatarImage src={mentor.avatarUrl} alt={mentor.fullName} />
                            ) : null}
                            <AvatarFallback className="bg-emerald-50 text-sm font-semibold text-[#194611]">
                              {mentor.initials}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <h3 className="truncate font-semibold text-gray-900 group-hover:text-[#194611]">
                              {mentor.fullName}
                            </h3>
                            <p className="truncate text-xs text-gray-500">
                              {getMentorSublabel(assignment)}
                            </p>
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className={`shrink-0 text-[11px] font-medium ${getStatusBadgeClass(
                            assignment.status
                          )}`}
                        >
                          {formatStatusLabel(assignment.status)}
                        </Badge>
                      </div>

                      <div className="mt-4 space-y-2 border-t border-gray-100 pt-3.5 text-xs text-gray-600">
                        <div className="flex items-center gap-2">
                          <BookOpen className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                          <span className="truncate">
                            {assignment.thematicDomain || "General Mentorship"}
                            {assignment.cycle?.name ? ` • ${assignment.cycle.name}` : ""}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Calendar className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                          <span
                            className={
                              sessionInfo.isUpcoming ? "font-medium text-[#194611]" : ""
                            }
                          >
                            {sessionInfo.label}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      className="mt-4 flex items-center gap-2 border-t border-gray-100 pt-3.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Link
                        href={getMessagingHref(assignment)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:border-[#194611]/30 hover:bg-emerald-50 hover:text-[#194611]"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        Message
                      </Link>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 flex-1 border-[#194611]/20 text-xs font-medium text-[#194611] hover:bg-emerald-50"
                        onClick={() => setSelectedAssignment(assignment)}
                      >
                        View Details
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Mentor Details Modal */}
      <Dialog
        open={Boolean(selectedAssignment)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedAssignment(null);
            setSessionError(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] w-[95vw] max-w-2xl overflow-y-auto p-6 sm:max-w-2xl">
          {selectedAssignment && (
            <>
              <DialogHeader>
                <div className="flex flex-col gap-4 pr-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3.5">
                    <Avatar className="h-12 w-12 border border-gray-200 bg-emerald-50">
                      {selectedAssignment.mentor.avatarUrl ? (
                        <AvatarImage
                          src={selectedAssignment.mentor.avatarUrl}
                          alt={selectedAssignment.mentor.fullName}
                        />
                      ) : null}
                      <AvatarFallback className="bg-emerald-50 text-sm font-semibold text-[#194611]">
                        {selectedAssignment.mentor.initials}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <DialogTitle className="text-lg font-bold text-[#194611]">
                        {selectedAssignment.mentor.fullName}
                      </DialogTitle>
                      <DialogDescription className="text-xs text-gray-500">
                        {getMentorSublabel(selectedAssignment)}
                        {selectedAssignment.mentor.systemId
                          ? ` • ID: ${selectedAssignment.mentor.systemId}`
                          : ""}
                      </DialogDescription>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className={getStatusBadgeClass(selectedAssignment.status)}
                    >
                      {formatStatusLabel(selectedAssignment.status)}
                    </Badge>
                    <Link
                      href={getMessagingHref(selectedAssignment)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#194611] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#194611]/90"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Message
                    </Link>
                  </div>
                </div>
              </DialogHeader>

              <div className="mt-4 space-y-5 text-sm">
                {/* Contact & Clinical Profile */}
                <section className="rounded-xl border border-gray-200 bg-gray-50/50 p-4">
                  <h4 className="mb-3 text-xs font-semibold tracking-wide text-gray-500 uppercase">
                    Mentor Profile &amp; Contact
                  </h4>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {selectedAssignment.mentor.email && (
                      <div className="flex items-center gap-2 text-gray-700">
                        <Mail className="h-4 w-4 shrink-0 text-gray-400" />
                        <a
                          href={`mailto:${selectedAssignment.mentor.email}`}
                          className="truncate hover:underline"
                        >
                          {selectedAssignment.mentor.email}
                        </a>
                      </div>
                    )}
                    {selectedAssignment.mentor.phone && (
                      <div className="flex items-center gap-2 text-gray-700">
                        <Phone className="h-4 w-4 shrink-0 text-gray-400" />
                        <a
                          href={`tel:${selectedAssignment.mentor.phone}`}
                          className="hover:underline"
                        >
                          {selectedAssignment.mentor.phone}
                        </a>
                      </div>
                    )}
                    {selectedAssignment.mentor.specialty && (
                      <div className="text-xs text-gray-600">
                        <span className="font-medium text-gray-800">Specialty:</span>{" "}
                        {selectedAssignment.mentor.specialty}
                      </div>
                    )}
                    {selectedAssignment.mentor.department && (
                      <div className="text-xs text-gray-600">
                        <span className="font-medium text-gray-800">Department:</span>{" "}
                        {selectedAssignment.mentor.department}
                      </div>
                    )}
                    {selectedAssignment.mentor.yearsOfExperience !== null && (
                      <div className="text-xs text-gray-600">
                        <span className="font-medium text-gray-800">Experience:</span>{" "}
                        {selectedAssignment.mentor.yearsOfExperience}{" "}
                        {selectedAssignment.mentor.yearsOfExperience === 1 ? "year" : "years"}
                      </div>
                    )}
                    {selectedAssignment.assignedAt && (
                      <div className="text-xs text-gray-600">
                        <span className="font-medium text-gray-800">Assigned:</span>{" "}
                        {formatDate(selectedAssignment.assignedAt)}
                      </div>
                    )}
                  </div>
                  {selectedAssignment.mentor.bio && (
                    <p className="mt-3 border-t border-gray-200/80 pt-3 text-xs leading-relaxed text-gray-600">
                      {selectedAssignment.mentor.bio}
                    </p>
                  )}
                </section>

                {/* Placement & Facility */}
                <section className="rounded-xl border border-gray-200 bg-white p-4">
                  <h4 className="mb-3 text-xs font-semibold tracking-wide text-gray-500 uppercase">
                    Placement &amp; Facility
                  </h4>
                  <div className="grid grid-cols-1 gap-3 text-xs text-gray-600 sm:grid-cols-2">
                    <div>
                      <span className="font-medium text-gray-800">Thematic Area:</span>{" "}
                      {selectedAssignment.thematicDomain || "—"}
                    </div>
                    <div>
                      <span className="font-medium text-gray-800">Mentorship Cycle:</span>{" "}
                      {selectedAssignment.cycle?.name || "—"}
                    </div>
                    {selectedAssignment.cycle?.startDate && (
                      <div>
                        <span className="font-medium text-gray-800">Cycle Period:</span>{" "}
                        {formatDate(selectedAssignment.cycle.startDate)}
                        {selectedAssignment.cycle.endDate
                          ? ` – ${formatDate(selectedAssignment.cycle.endDate)}`
                          : ""}
                      </div>
                    )}
                    <div className="flex items-start gap-1.5">
                      <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" />
                      <span>
                        <span className="font-medium text-gray-800">Facility:</span>{" "}
                        {getMentorFacilityName(selectedAssignment, data.mentee.facilityName)}
                        {selectedAssignment.mentor.facility?.type
                          ? ` (${selectedAssignment.mentor.facility.type})`
                          : ""}
                      </span>
                    </div>
                    {(selectedAssignment.mentor.facility?.region ||
                      selectedAssignment.mentor.facility?.zone ||
                      selectedAssignment.mentor.facility?.woreda ||
                      selectedAssignment.mentor.facility?.address) && (
                      <div className="flex items-start gap-1.5 sm:col-span-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" />
                        <span>
                          {[
                            selectedAssignment.mentor.facility?.address,
                            selectedAssignment.mentor.facility?.woreda,
                            selectedAssignment.mentor.facility?.zone,
                            selectedAssignment.mentor.facility?.region,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </div>
                    )}
                  </div>
                </section>

                {/* Mentorship Sessions */}
                <section className="rounded-xl border border-gray-200 bg-white p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h4 className="text-xs font-semibold tracking-wide text-gray-500 uppercase">
                      Mentorship Sessions ({selectedSessions.length})
                    </h4>
                  </div>

                  {sessionError && (
                    <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      {sessionError}
                    </div>
                  )}

                  {selectedSessions.length === 0 ? (
                    <p className="text-xs text-gray-500">
                      No mentorship sessions recorded with this mentor yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {selectedSessions.map((session) => {
                        const isVirtual = (session.mode || "").toLowerCase().includes("virtual");
                        const normalizedStatus = (session.status || "").toLowerCase();
                        const canJoin =
                          isVirtual &&
                          normalizedStatus !== "cancelled" &&
                          normalizedStatus !== "completed";

                        return (
                          <div
                            key={session.id}
                            className="flex flex-col gap-2.5 rounded-lg border border-gray-100 bg-gray-50/70 p-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-gray-900 text-xs">
                                  {session.title}
                                </span>
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] ${getStatusBadgeClass(session.status)}`}
                                >
                                  {formatStatusLabel(session.status)}
                                </Badge>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="h-3 w-3" />
                                  {formatDateTime(session.scheduledAt)}
                                </span>
                                {session.durationMinutes && (
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3 w-3" />
                                    {session.durationMinutes} min
                                  </span>
                                )}
                                <span>{formatStatusLabel(session.mode)}</span>
                              </div>
                              {session.sessionGoals && (
                                <p className="text-[11px] text-gray-600">{session.sessionGoals}</p>
                              )}
                            </div>

                            {canJoin && (
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 shrink-0 bg-[#194611] px-2.5 text-xs text-white hover:bg-[#194611]/90"
                                disabled={joiningSessionId === session.id}
                                onClick={() => handleJoinSession(session)}
                              >
                                <Video className="mr-1.5 h-3 w-3" />
                                {joiningSessionId === session.id ? "Joining..." : "Join Session"}
                                <ExternalLink className="ml-1 h-3 w-3" />
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
