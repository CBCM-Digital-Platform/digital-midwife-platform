"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Layers,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { CertificateRecord } from "@/services/certificates.service";
import { CertificateCard } from "./CertificateCard";
import type { CertificateSelectOption } from "./IssueCertificateForm";

export interface MenteeCourseCertificateStatus {
  thematicAreaId: number;
  thematicAreaName: string;
  assessmentId: number;
  assessmentStatus: string;
  eligibleForCertificate: boolean;
  eligibilityStatus: string;
  noActivePassingRule: boolean;
  reason: string | null;
  unmetRequirements: string[];
  postTestScore: number | null;
  postTestMinimum: number | null;
  postTestStatus: string;
  practicalPercentage: number | null;
  practicalMinimum: number | null;
  practicalStatus: string;
}

interface CertificatesPageClientProps {
  initialCertificates: CertificateRecord[];
  courseStatuses: MenteeCourseCertificateStatus[];
  thematicAreas: CertificateSelectOption[];
  initialThematicAreaId?: string;
  loadError?: string | null;
}

export function CertificatesPageClient({
  initialCertificates,
  courseStatuses,
  thematicAreas,
  initialThematicAreaId,
  loadError = null,
}: CertificatesPageClientProps) {
  const [selectedAreaId, setSelectedAreaId] = useState<string>(
    initialThematicAreaId || "ALL"
  );
  const [statusFilter, setStatusFilter] = useState<"all" | "issued" | "revoked">("all");
  const [search, setSearch] = useState("");
  const [actionError, setActionError] = useState<string | null>(loadError);

  const areaNameMap = useMemo(
    () => new Map(thematicAreas.map((a) => [a.id, a.label])),
    [thematicAreas]
  );

  const issuedAreaIds = useMemo(
    () =>
      new Set(
        initialCertificates
          .filter((c) => c.status === "issued")
          .map((c) => c.thematic_area_id)
      ),
    [initialCertificates]
  );

  const filteredCertificates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialCertificates.filter((c) => {
      if (selectedAreaId !== "ALL" && String(c.thematic_area_id) !== selectedAreaId) {
        return false;
      }
      if (statusFilter !== "all" && c.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const areaName =
        c.thematicArea?.name ?? areaNameMap.get(c.thematic_area_id) ?? "";
      return (
        c.mentee_name_snapshot.toLowerCase().includes(q) ||
        areaName.toLowerCase().includes(q) ||
        (c.cycle?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [initialCertificates, selectedAreaId, statusFilter, search, areaNameMap]);

  const pendingCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courseStatuses.filter((cs) => {
      if (issuedAreaIds.has(cs.thematicAreaId)) return false;
      if (selectedAreaId !== "ALL" && String(cs.thematicAreaId) !== selectedAreaId) {
        return false;
      }
      if (statusFilter === "issued" || statusFilter === "revoked") return false;
      if (!q) return true;
      return cs.thematicAreaName.toLowerCase().includes(q);
    });
  }, [courseStatuses, issuedAreaIds, selectedAreaId, statusFilter, search]);

  const counts = useMemo(() => {
    const issued = initialCertificates.filter((c) => c.status === "issued").length;
    const revoked = initialCertificates.filter((c) => c.status === "revoked").length;
    const coveredAreas = new Set(
      initialCertificates
        .filter((c) => c.status === "issued")
        .map((c) => c.thematic_area_id)
    ).size;
    const inProgress = courseStatuses.filter(
      (cs) => !issuedAreaIds.has(cs.thematicAreaId)
    ).length;
    return {
      total: initialCertificates.length,
      issued,
      revoked,
      coveredAreas,
      inProgress,
    };
  }, [initialCertificates, courseStatuses, issuedAreaIds]);

  const groupedByThematicArea = useMemo(() => {
    const map = new Map<
      number,
      { areaId: number; areaName: string; items: CertificateRecord[] }
    >();
    for (const cert of filteredCertificates) {
      const aId = cert.thematic_area_id;
      const name =
        cert.thematicArea?.name ||
        areaNameMap.get(aId) ||
        `Thematic Area #${aId}`;
      const existing = map.get(aId);
      if (existing) {
        existing.items.push(cert);
      } else {
        map.set(aId, { areaId: aId, areaName: name, items: [cert] });
      }
    }
    return Array.from(map.values());
  }, [filteredCertificates, areaNameMap]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="My Certificates"
        description="View your course completion certificates and live eligibility status across your thematic areas."
      />

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center justify-between gap-2"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-red-600 hover:text-red-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>Earned Certificates</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#194611]">{counts.issued}</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <Layers className="h-4 w-4 text-blue-600" />
            <span>Courses Certified</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-gray-900">{counts.coveredAreas}</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <Clock className="h-4 w-4 text-amber-600" />
            <span>Courses In Progress</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-gray-900">{counts.inProgress}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedAreaId}
            onChange={(e) => setSelectedAreaId(e.target.value)}
            aria-label="Filter by thematic area"
            className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700"
          >
            <option value="ALL">All Thematic Areas</option>
            {thematicAreas.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.label}
              </option>
            ))}
          </select>

          {counts.revoked > 0 && (
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "all" | "issued" | "revoked")
              }
              aria-label="Filter by status"
              className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700"
            >
              <option value="all">All Statuses</option>
              <option value="issued">Issued</option>
              <option value="revoked">Revoked</option>
            </select>
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search course or cycle..."
            className="pl-8 h-9 text-xs bg-white border-gray-200"
          />
        </div>
      </div>

      {/* Issued Certificates Grouped by Thematic Area */}
      {groupedByThematicArea.length > 0 && (
        <div className="space-y-5">
          {groupedByThematicArea.map((group) => (
            <div key={group.areaId} className="space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
                  {group.areaName}
                </h2>
                <Badge variant="outline" className="text-[10px]">
                  {group.items.length}
                </Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {group.items.map((cert) => (
                  <CertificateCard
                    key={cert.id}
                    certificate={cert}
                    onError={(msg) => setActionError(msg)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Live Course Eligibility & Completion Status for Pending Courses */}
      {pendingCourses.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#194611]" />
            Course Certificate Status
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingCourses.map((cs) => {
              const isEligible = cs.eligibleForCertificate;
              const isNotEligible =
                !isEligible &&
                (cs.eligibilityStatus === "not_eligible" || cs.noActivePassingRule);
              return (
                <Card
                  key={cs.thematicAreaId}
                  className="border-gray-200 bg-white rounded-2xl shadow-2xs"
                >
                  <CardHeader className="px-5 py-3.5 border-b border-gray-100 flex flex-row items-center justify-between gap-2 space-y-0">
                    <CardTitle className="text-sm font-bold text-gray-900 truncate">
                      {cs.thematicAreaName}
                    </CardTitle>
                    <Badge
                      className={cn(
                        "text-[10px] font-semibold shrink-0",
                        isEligible
                          ? "bg-emerald-100 text-[#194611] border border-emerald-200"
                          : isNotEligible
                            ? "bg-rose-100 text-rose-800 border border-rose-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                      )}
                    >
                      {isEligible ? (
                        <>
                          <CheckCircle2 className="w-3 h-3 mr-1" />
                          Eligible
                        </>
                      ) : isNotEligible ? (
                        <>
                          <XCircle className="w-3 h-3 mr-1" />
                          {cs.noActivePassingRule ? "No Passing Rule" : "Not Eligible"}
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3 mr-1" />
                          In Progress
                        </>
                      )}
                    </Badge>
                  </CardHeader>
                  <CardContent className="p-4 space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-gray-100 bg-gray-50/70 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-gray-500">
                          Post-Test
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-gray-900">
                          {cs.postTestScore !== null
                            ? `${Math.round(cs.postTestScore)}%`
                            : "Pending"}
                        </p>
                        {cs.postTestMinimum !== null && (
                          <p className="text-[10px] text-gray-500">
                            Pass ≥ {cs.postTestMinimum}% · {cs.postTestStatus}
                          </p>
                        )}
                      </div>
                      <div className="rounded-lg border border-gray-100 bg-gray-50/70 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-gray-500">
                          Practical
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-gray-900">
                          {cs.practicalPercentage !== null
                            ? `${Math.round(cs.practicalPercentage)}%`
                            : "Pending"}
                        </p>
                        {cs.practicalMinimum !== null && (
                          <p className="text-[10px] text-gray-500">
                            Pass ≥ {cs.practicalMinimum}% · {cs.practicalStatus}
                          </p>
                        )}
                      </div>
                    </div>

                    {(cs.unmetRequirements.length > 0 || cs.reason) && (
                      <p className="text-[11px] text-gray-600 leading-relaxed">
                        {cs.unmetRequirements.length > 0
                          ? cs.unmetRequirements.join(" · ")
                          : cs.reason}
                      </p>
                    )}

                    <div className="pt-1 flex justify-end">
                      <Link
                        href="/learning/modules"
                        className="text-[11px] font-semibold text-[#194611] hover:underline"
                      >
                        Go to Course Materials →
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {groupedByThematicArea.length === 0 && pendingCourses.length === 0 && (
        <Card className="border-dashed border-gray-300 bg-white rounded-2xl">
          <CardContent className="py-14 text-center space-y-2">
            <Award className="w-10 h-10 text-gray-300 mx-auto" />
            <p className="text-sm font-semibold text-gray-800">
              {initialCertificates.length === 0 && courseStatuses.length === 0
                ? "No Certificates Earned Yet"
                : "No Certificates Match Your Filters"}
            </p>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              {initialCertificates.length === 0 && courseStatuses.length === 0
                ? "Complete your course modules, Post-Exam, and Practical Assessments. Once your mentor finalizes a passing assessment, your certificate will appear here automatically."
                : "Try selecting another thematic area or clearing the search filter."}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
