"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Award,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  GraduationCap,
  Info,
  Layers,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  UserCheck,
  Video,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  getMyMentorData,
  joinMentorSession,
  type MentorshipAssignmentDetail,
  type MentorSessionSummary,
  type MyMentorPageData,
} from "@/services/my-mentor.service";
import { cn } from "@/lib/utils";

function formatDate(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return "Date TBD";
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

function statusBadgeStyle(status?: string | null): string {
  const s = (status || "").toLowerCase();
  if (s === "active" || s === "completed" || s === "pass" || s === "passed") {
    return "bg-emerald-50 text-emerald-800 border-emerald-200";
  }
  if (s === "in_progress" || s === "ongoing" || s === "in_review") {
    return "bg-blue-50 text-blue-800 border-blue-200";
  }
  if (s === "pending" || s === "planned" || s === "scheduled" || s === "needs_review") {
    return "bg-[#FDD028]/25 text-amber-950 border-[#FDD028]/60";
  }
  if (s === "cancelled" || s === "inactive" || s === "suspended") {
    return "bg-red-50 text-red-700 border-red-200";
  }
  return "bg-gray-100 text-gray-700 border-gray-200";
}

function formatStatusLabel(status?: string | null): string {
  if (!status) return "Active";
  return status
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function MyMentorView({ initialData }: { initialData: MyMentorPageData }) {
  const [data, setData] = useState<MyMentorPageData>(initialData);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(
    initialData.primaryAssignment?.id ?? null,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [joiningSessionId, setJoiningSessionId] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const selectedAssignment: MentorshipAssignmentDetail | null = useMemo(() => {
    if (data.assignments.length === 0) return null;
    return (
      data.assignments.find((a) => a.id === selectedAssignmentId) ??
      data.primaryAssignment ??
      data.assignments[0]
    );
  }, [data.assignments, data.primaryAssignment, selectedAssignmentId]);

  const scopedSessions = useMemo(() => {
    if (!selectedAssignment) return data.sessions;
    return data.sessions.filter(
      (s) =>
        (!s.assignmentId && !s.mentorId) ||
        s.assignmentId === selectedAssignment.id ||
        (selectedAssignment.mentor.id && s.mentorId === selectedAssignment.mentor.id),
    );
  }, [data.sessions, selectedAssignment]);

  const scopedAssessments = useMemo(() => {
    if (!selectedAssignment) return data.assessments;
    return data.assessments.filter(
      (a) =>
        (!a.assignmentId && !a.mentorId) ||
        a.assignmentId === selectedAssignment.id ||
        (selectedAssignment.mentor.id && a.mentorId === selectedAssignment.mentor.id),
    );
  }, [data.assessments, selectedAssignment]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setSessionError(null);
    try {
      const fresh = await getMyMentorData();
      setData(fresh);
      if (fresh.primaryAssignment && !fresh.assignments.some((a) => a.id === selectedAssignmentId)) {
        setSelectedAssignmentId(fresh.primaryAssignment.id);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleJoinSession = async (session: MentorSessionSummary) => {
    setSessionError(null);
    if (session.joinUrl) {
      window.open(session.joinUrl, "_blank", "noopener,noreferrer");
      return;
    }

    setJoiningSessionId(session.id);
    try {
      const result = await joinMentorSession(session.id);
      window.open(result.joinUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setSessionError(
        err instanceof Error
          ? err.message
          : "Unable to launch this virtual mentorship session.",
      );
    } finally {
      setJoiningSessionId(null);
    }
  };

  const mentor = selectedAssignment?.mentor ?? null;
  const facilityLocationParts = [
    mentor?.facility?.region,
    mentor?.facility?.zone,
    mentor?.facility?.woreda ? `Woreda ${mentor.facility.woreda}` : null,
  ].filter(Boolean);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#194611] tracking-tight">My Mentor</h1>
          <p className="text-sm text-gray-500 mt-1 max-w-2xl">
            View your assigned clinical preceptor profile, mentorship cycle assignment, scheduled
            sessions, and direct communication options.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="border-gray-200 bg-white text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className={cn("h-4 w-4 mr-1.5", isRefreshing && "animate-spin")} />
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </div>

      {/* Live Backend Error Banner */}
      {data.error && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to synchronize all mentorship records</p>
              <p className="text-xs text-red-700 mt-0.5">{data.error}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="border-red-300 bg-white text-red-700 hover:bg-red-100 shrink-0 cursor-pointer"
          >
            Retry
          </Button>
        </div>
      )}

      {/* Multiple Assignments Switcher */}
      {data.assignments.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 bg-white border border-gray-200 rounded-xl p-3">
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide px-1">
            Assigned Mentors ({data.assignments.length}):
          </span>
          {data.assignments.map((assignment) => {
            const isSelected = selectedAssignment?.id === assignment.id;
            return (
              <button
                key={assignment.id}
                type="button"
                onClick={() => setSelectedAssignmentId(assignment.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer flex items-center gap-1.5",
                  isSelected
                    ? "bg-[#194611] text-white border-[#194611]"
                    : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100",
                )}
              >
                <span>{assignment.mentor.fullName}</span>
                {assignment.cycle?.name && (
                  <span
                    className={cn(
                      "text-[10px] px-1.5 py-0.2 rounded",
                      isSelected ? "bg-white/20 text-white" : "bg-gray-200 text-gray-600",
                    )}
                  >
                    {assignment.cycle.name}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Unassigned State */}
      {!selectedAssignment || !mentor ? (
        <Card className="bg-white border border-gray-200 shadow-xs">
          <CardContent className="py-12 px-6 flex flex-col items-center text-center max-w-lg mx-auto">
            <div className="h-14 w-14 rounded-full bg-[#FDD028]/20 text-[#194611] flex items-center justify-center mb-4">
              <UserCheck className="h-7 w-7" />
            </div>
            <h2 className="text-lg font-bold text-gray-900">No Mentor Assigned Yet</h2>
            <p className="text-sm text-gray-500 mt-2 leading-relaxed">
              Your facility administrator has not paired your account with a clinical mentor yet.
              Once your mentorship assignment is created, your mentor&apos;s contact information,
              cycle placement, and scheduled sessions will appear here automatically.
            </p>
            {data.mentee.facilityName && (
              <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-gray-100 text-xs font-medium text-gray-700">
                <Building2 className="h-3.5 w-3.5 text-[#194611]" />
                <span>Registered Facility: {data.mentee.facilityName}</span>
              </div>
            )}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/learning"
                className="px-4 py-2 rounded-lg bg-[#194611] text-white text-sm font-semibold hover:bg-[#13360d] transition"
              >
                Go to Learning
              </Link>
              <Link
                href="/dashboard"
                className="px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 text-sm font-medium hover:bg-gray-50 transition"
              >
                Back to Dashboard
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Primary Assigned Mentor Hero Card */}
          <Card className="bg-white border border-gray-200 shadow-xs overflow-hidden">
            <div className="h-2 bg-[#194611]" />
            <CardContent className="p-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <Avatar className="h-20 w-20 rounded-2xl border-2 border-[#194611]/15 shadow-xs">
                    {mentor.avatarUrl && (
                      <AvatarImage src={mentor.avatarUrl} alt={mentor.fullName} />
                    )}
                    <AvatarFallback className="rounded-2xl bg-[#194611] text-white text-xl font-bold">
                      {mentor.initials}
                    </AvatarFallback>
                  </Avatar>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-gray-900">{mentor.fullName}</h2>
                      <Badge
                        variant="outline"
                        className={cn("font-semibold", statusBadgeStyle(selectedAssignment.status))}
                      >
                        {formatStatusLabel(selectedAssignment.status)} Assignment
                      </Badge>
                      {mentor.systemId && (
                        <Badge
                          variant="outline"
                          className="font-mono text-xs bg-gray-50 text-gray-700 border-gray-200"
                        >
                          {mentor.systemId}
                        </Badge>
                      )}
                    </div>

                    <p className="text-sm font-medium text-[#194611]">
                      {[mentor.highestQualification, mentor.profession, mentor.specialty]
                        .filter(Boolean)
                        .join(" • ") || "Assigned Clinical Mentor"}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 pt-1">
                      {mentor.facility?.name && (
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-gray-400" />
                          {mentor.facility.name}
                        </span>
                      )}
                      {mentor.department && (
                        <span className="inline-flex items-center gap-1.5">
                          <Briefcase className="h-3.5 w-3.5 text-gray-400" />
                          {mentor.department}
                        </span>
                      )}
                      {mentor.yearsOfExperience !== null && (
                        <span className="inline-flex items-center gap-1.5">
                          <Award className="h-3.5 w-3.5 text-gray-400" />
                          {mentor.yearsOfExperience} years clinical experience
                        </span>
                      )}
                      {selectedAssignment.assignedAt && (
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-gray-400" />
                          Paired {formatDate(selectedAssignment.assignedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick Contact Actions */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {mentor.id && (
                    <Link
                      href={`/messaging?userId=${encodeURIComponent(mentor.id)}&name=${encodeURIComponent(mentor.fullName)}`}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#194611] hover:bg-[#13360d] text-white text-sm font-semibold transition shadow-xs"
                    >
                      <MessageSquare className="h-4 w-4" />
                      Send Message
                    </Link>
                  )}
                  {mentor.email && (
                    <a
                      href={`mailto:${mentor.email}`}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-sm font-medium transition"
                    >
                      <Mail className="h-4 w-4 text-gray-500" />
                      Email
                    </a>
                  )}
                  {mentor.phone && (
                    <a
                      href={`tel:${mentor.phone}`}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-sm font-medium transition"
                    >
                      <Phone className="h-4 w-4 text-gray-500" />
                      Call
                    </a>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Main Details Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Columns: Profile, Sessions & Assessments */}
            <div className="lg:col-span-2 space-y-6">
              {/* Contact & Professional Details (only rendered when backend returns fields or notes) */}
              {(() => {
                const detailItems: Array<{
                  key: string;
                  label: string;
                  value: string;
                  icon: React.ReactNode;
                  breakAll?: boolean;
                }> = [];

                if (mentor.email) {
                  detailItems.push({
                    key: "email",
                    label: "Email Address",
                    value: mentor.email,
                    icon: <Mail className="h-3.5 w-3.5" />,
                    breakAll: true,
                  });
                }
                if (mentor.phone) {
                  detailItems.push({
                    key: "phone",
                    label: "Phone Number",
                    value: mentor.phone,
                    icon: <Phone className="h-3.5 w-3.5" />,
                  });
                }
                const qualificationText = mentor.highestQualification || mentor.profession;
                if (qualificationText) {
                  detailItems.push({
                    key: "qualification",
                    label: "Qualification / Role",
                    value: qualificationText,
                    icon: <Award className="h-3.5 w-3.5" />,
                  });
                }
                const specialtyText = [
                  mentor.department,
                  mentor.specialty || selectedAssignment.thematicDomain,
                ]
                  .filter(Boolean)
                  .join(" — ");
                if (specialtyText) {
                  detailItems.push({
                    key: "specialty",
                    label: "Department / Focus Area",
                    value: specialtyText,
                    icon: <Briefcase className="h-3.5 w-3.5" />,
                  });
                }
                if (mentor.yearsOfExperience !== null) {
                  detailItems.push({
                    key: "experience",
                    label: "Clinical Experience",
                    value: `${mentor.yearsOfExperience} years`,
                    icon: <GraduationCap className="h-3.5 w-3.5" />,
                  });
                }

                if (detailItems.length === 0 && !mentor.bio) {
                  return null;
                }

                return (
                  <Card className="bg-white border border-gray-200 shadow-xs">
                    <CardHeader className="border-b border-gray-100 pb-4">
                      <CardTitle className="text-base font-bold text-gray-900 flex items-center gap-2">
                        <GraduationCap className="h-4 w-4 text-[#194611]" />
                        Mentor Profile &amp; Contact Information
                      </CardTitle>
                      <CardDescription>
                        Verified clinical credentials and contact details from your mentorship registry.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-5 space-y-5">
                      {detailItems.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {detailItems.map((item) => (
                            <div
                              key={item.key}
                              className="rounded-lg border border-gray-100 bg-gray-50/70 p-3.5"
                            >
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
                                {item.icon} {item.label}
                              </p>
                              <p
                                className={cn(
                                  "text-sm font-medium text-gray-900 mt-1",
                                  item.breakAll && "break-all",
                                )}
                              >
                                {item.value}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {mentor.bio && (
                        <div className="rounded-lg border border-gray-100 bg-gray-50/50 p-4">
                          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1.5">
                            Clinical Biography
                          </p>
                          <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">
                            {mentor.bio}
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })()}

              {/* Scheduled & Completed Sessions with Mentor */}
              <Card className="bg-white border border-gray-200 shadow-xs">
                <CardHeader className="border-b border-gray-100 pb-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base font-bold text-gray-900 flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-[#194611]" />
                        Mentorship Sessions ({scopedSessions.length})
                      </CardTitle>
                      <CardDescription>
                        Scheduled clinical supervisions, case reviews, and virtual check-ins.
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-5 space-y-3">
                  {sessionError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{sessionError}</span>
                    </div>
                  )}

                  {scopedSessions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 py-8 px-4 text-center">
                      <Calendar className="h-7 w-7 text-gray-400 mx-auto mb-2" />
                      <p className="text-sm font-medium text-gray-700">
                        No mentorship sessions scheduled yet
                      </p>
                      <p className="text-xs text-gray-500 mt-1">
                        Message your mentor to coordinate your next bedside observation or virtual debrief.
                      </p>
                    </div>
                  ) : (
                    scopedSessions.map((session) => {
                      const canJoin =
                        session.mode === "virtual" &&
                        session.status !== "completed" &&
                        session.status !== "cancelled";
                      return (
                        <div
                          key={session.id}
                          className="rounded-xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-gray-50/60 transition"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-gray-900">
                                {session.title}
                              </span>
                              <Badge
                                variant="outline"
                                className={cn("text-[11px]", statusBadgeStyle(session.status))}
                              >
                                {formatStatusLabel(session.status)}
                              </Badge>
                              <Badge
                                variant="outline"
                                className="text-[11px] bg-white border-gray-200 text-gray-600"
                              >
                                {session.mode === "virtual"
                                  ? "Virtual"
                                  : session.mode === "hybrid"
                                  ? "Hybrid"
                                  : "In Person"}
                              </Badge>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5" />
                                {formatDateTime(session.scheduledAt)}
                                {session.durationMinutes ? ` (${session.durationMinutes} min)` : ""}
                              </span>
                              {session.clinicalSetting && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3.5 w-3.5" />
                                  {session.clinicalSetting}
                                </span>
                              )}
                            </div>
                            {session.preparationNotes && (
                              <p className="text-xs text-gray-600 pt-1">
                                <span className="font-medium text-gray-700">Prep notes:</span>{" "}
                                {session.preparationNotes}
                              </p>
                            )}
                          </div>

                          {canJoin && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleJoinSession(session)}
                              disabled={joiningSessionId === session.id}
                              className="bg-[#194611] hover:bg-[#13360d] text-white shrink-0 cursor-pointer"
                            >
                              {joiningSessionId === session.id ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                                  Connecting...
                                </>
                              ) : (
                                <>
                                  <Video className="h-3.5 w-3.5 mr-1.5" />
                                  Join Session
                                  <ExternalLink className="h-3 w-3 ml-1" />
                                </>
                              )}
                            </Button>
                          )}
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>

              {/* Assessments Associated with Mentor */}
              <Card className="bg-white border border-gray-200 shadow-xs">
                <CardHeader className="border-b border-gray-100 pb-4">
                  <CardTitle className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-[#194611]" />
                    Competency Assessments ({scopedAssessments.length})
                  </CardTitle>
                  <CardDescription>
                    Clinical evaluations overseen by your assigned mentor.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-5 space-y-3">
                  {scopedAssessments.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 py-8 px-4 text-center">
                      <ClipboardCheck className="h-7 w-7 text-gray-400 mx-auto mb-2" />
                      <p className="text-sm font-medium text-gray-700">
                        No assessments recorded yet
                      </p>
                      <p className="text-xs text-gray-500 mt-1">
                        Assessments assigned or evaluated by your mentor will appear here.
                      </p>
                    </div>
                  ) : (
                    scopedAssessments.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-gray-900">
                              {item.title}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn("text-[11px]", statusBadgeStyle(item.status))}
                            >
                              {formatStatusLabel(item.status)}
                            </Badge>
                          </div>
                          <p className="text-xs text-gray-500">
                            {item.type}
                            {item.dueDate ? ` • Due ${formatDate(item.dueDate)}` : ""}
                          </p>
                        </div>

                        {item.scorePct !== null && (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 shrink-0">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Score: {item.scorePct}%</span>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right Column: Assignment Cycle & Facility Info */}
            <div className="space-y-6">
              {/* Assignment & Cycle Summary */}
              <Card className="bg-white border border-gray-200 shadow-xs">
                <CardHeader className="border-b border-gray-100 pb-4">
                  <CardTitle className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[#194611]" />
                    Mentorship Assignment
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-5 space-y-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">Status</span>
                    <Badge
                      variant="outline"
                      className={cn("font-semibold", statusBadgeStyle(selectedAssignment.status))}
                    >
                      {formatStatusLabel(selectedAssignment.status)}
                    </Badge>
                  </div>

                  {selectedAssignment.assignedAt && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-500">Assigned Date</span>
                      <span className="font-medium text-gray-900">
                        {formatDate(selectedAssignment.assignedAt)}
                      </span>
                    </div>
                  )}

                  {selectedAssignment.thematicDomain && (
                    <div className="pt-2 border-t border-gray-100">
                      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                        Thematic Focus Area
                      </p>
                      <p className="font-medium text-gray-900 mt-1">
                        {selectedAssignment.thematicDomain}
                      </p>
                    </div>
                  )}

                  {selectedAssignment.cycle && (
                    <div className="pt-2 border-t border-gray-100 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                          Mentorship Cycle
                        </p>
                        {selectedAssignment.cycle.status && (
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px]",
                              statusBadgeStyle(selectedAssignment.cycle.status),
                            )}
                          >
                            {formatStatusLabel(selectedAssignment.cycle.status)}
                          </Badge>
                        )}
                      </div>
                      <p className="font-semibold text-gray-900">{selectedAssignment.cycle.name}</p>
                      {(selectedAssignment.cycle.startDate || selectedAssignment.cycle.endDate) && (
                        <p className="text-xs text-gray-500">
                          {formatDate(selectedAssignment.cycle.startDate) || "TBD"} —{" "}
                          {formatDate(selectedAssignment.cycle.endDate) || "Ongoing"}
                        </p>
                      )}
                    </div>
                  )}

                  {selectedAssignment.matchingReason && (
                    <div className="pt-2 border-t border-gray-100">
                      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 flex items-center gap-1">
                        <Info className="h-3.5 w-3.5" /> Placement Notes
                      </p>
                      <p className="text-xs text-gray-700 mt-1 leading-relaxed">
                        {selectedAssignment.matchingReason}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Assigned Facility Card */}
              <Card className="bg-white border border-gray-200 shadow-xs">
                <CardHeader className="border-b border-gray-100 pb-4">
                  <CardTitle className="text-base font-bold text-gray-900 flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-[#194611]" />
                    Clinical Facility
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-5 space-y-3 text-sm">
                  {mentor.facility || data.mentee.facilityName ? (
                    <>
                      <div>
                        <p className="font-bold text-gray-900">
                          {mentor.facility?.name ||
                            data.mentee.facilityName ||
                            (mentor.facility?.id ? `Facility #${mentor.facility.id}` : "Assigned Facility")}
                        </p>
                        {mentor.facility?.type && (
                          <Badge
                            variant="outline"
                            className="mt-1.5 text-[11px] bg-gray-50 text-gray-700 border-gray-200 capitalize"
                          >
                            {mentor.facility.type.replace(/[_-]+/g, " ")}
                          </Badge>
                        )}
                      </div>

                      {facilityLocationParts.length > 0 && (
                        <div className="flex items-start gap-2 text-xs text-gray-600 pt-1">
                          <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0 mt-0.5" />
                          <span>{facilityLocationParts.join(" • ")}</span>
                        </div>
                      )}

                      {mentor.facility?.address && (
                        <p className="text-xs text-gray-600 pl-5">{mentor.facility.address}</p>
                      )}

                      {mentor.facility?.phone && (
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                          <Phone className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                          <span>{mentor.facility.phone}</span>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-gray-500">
                      Facility placement details were not included on this assignment.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
