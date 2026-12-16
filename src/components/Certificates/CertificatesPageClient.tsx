"use client";

import React, { useMemo, useState } from "react";
import { Award, CheckCircle2, Layers, Plus, Search, ShieldCheck, X, XCircle } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  revokeCertificate,
  type CertificateRecord,
} from "@/services/certificates.service";
import { CertificateCard } from "./CertificateCard";
import { CertificateTable } from "./CertificateTable";
import { IssueCertificateForm, type CertificateSelectOption } from "./IssueCertificateForm";

interface CertificatesPageClientProps {
  initialCertificates: CertificateRecord[];
  role: string;
  mentees: CertificateSelectOption[];
  cycles: CertificateSelectOption[];
  thematicAreas: CertificateSelectOption[];
  initialThematicAreaId?: string;
  initialMenteeId?: string;
  loadError?: string | null;
}

export function CertificatesPageClient({
  initialCertificates,
  role,
  mentees,
  cycles,
  thematicAreas,
  initialThematicAreaId,
  initialMenteeId,
  loadError = null,
}: CertificatesPageClientProps) {
  const normalizedRole = role.toLowerCase().replace(/[-_\s]/g, "");
  const isMentee = normalizedRole === "mentee";
  const isAdminScope = normalizedRole.includes("admin");

  const [certificates, setCertificates] =
    useState<CertificateRecord[]>(initialCertificates);
  const [selectedAreaId, setSelectedAreaId] = useState<string>(
    initialThematicAreaId || "ALL"
  );
  const [statusFilter, setStatusFilter] = useState<"all" | "issued" | "revoked">("all");
  const [search, setSearch] = useState("");
  const [showIssueModal, setShowIssueModal] = useState(
    Boolean(initialMenteeId && !isMentee)
  );
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(loadError);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const areaNameMap = useMemo(
    () => new Map(thematicAreas.map((a) => [a.id, a.label])),
    [thematicAreas]
  );

  const filteredCertificates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return certificates.filter((c) => {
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
  }, [certificates, selectedAreaId, statusFilter, search, areaNameMap]);

  const counts = useMemo(() => {
    const issued = certificates.filter((c) => c.status === "issued").length;
    const revoked = certificates.filter((c) => c.status === "revoked").length;
    const coveredAreas = new Set(
      certificates.filter((c) => c.status === "issued").map((c) => c.thematic_area_id)
    ).size;
    return { total: certificates.length, issued, revoked, coveredAreas };
  }, [certificates]);

  const groupedByThematicArea = useMemo(() => {
    const map = new Map<number, { areaId: number; areaName: string; items: CertificateRecord[] }>();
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

  const handleRevoke = async (cert: CertificateRecord) => {
    setRevokingId(cert.id);
    setActionError(null);
    try {
      await revokeCertificate(cert.id);
      setCertificates((prev) =>
        prev.map((c) => (c.id === cert.id ? { ...c, status: "revoked" } : c))
      );
      setToastMsg(`Certificate #${cert.id} revoked.`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to revoke certificate."
      );
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageHeader
          title="Certificates"
          description={
            isMentee
              ? "View and download your earned competency certificates across each thematic area."
              : "Check certificate eligibility, issue thematic-area completion certificates, and manage issued credentials."
          }
        />

        {!isMentee && (
          <Button
            type="button"
            onClick={() => setShowIssueModal((v) => !v)}
            className="bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold h-10 px-4 rounded-xl cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            {showIssueModal ? "Close Issue Panel" : "Check Eligibility & Issue"}
          </Button>
        )}
      </div>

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

      {toastMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-[#194611] flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {toastMsg}
          </span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <Award className="h-4 w-4 text-[#194611]" />
            <span>Total Certificates</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-gray-900">{counts.total}</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>Active Issued</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#194611]">{counts.issued}</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <Layers className="h-4 w-4 text-blue-600" />
            <span>Thematic Areas</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-gray-900">{counts.coveredAreas}</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-2xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500">
            <XCircle className="h-4 w-4 text-rose-500" />
            <span>Revoked</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-rose-700">{counts.revoked}</p>
        </div>
      </div>

      {/* Issue & Eligibility Panel */}
      {showIssueModal && !isMentee && (
        <Card className="border-emerald-200 bg-white rounded-2xl shadow-xs">
          <CardHeader className="px-5 py-4 border-b border-gray-100">
            <CardTitle className="text-base font-bold text-[#194611]">
              Verify Eligibility &amp; Issue Certificate
            </CardTitle>
            <CardDescription className="text-xs text-gray-600">
              Select a mentee, cycle, and thematic area to check passing rule eligibility and issue a PDF certificate.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5">
            <IssueCertificateForm
              mentees={mentees}
              cycles={cycles}
              thematicAreas={thematicAreas}
              initialThematicAreaId={
                initialThematicAreaId ? Number(initialThematicAreaId) : undefined
              }
              fixedThematicAreaId={undefined}
              initialMenteeId={initialMenteeId ? Number(initialMenteeId) : undefined}
              onIssued={(created) => {
                setCertificates((prev) => [
                  created,
                  ...prev.filter((c) => c.id !== created.id),
                ]);
                setToastMsg(
                  `Issued certificate #${created.id} for ${created.mentee_name_snapshot}.`
                );
              }}
            />
          </CardContent>
        </Card>
      )}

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
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search mentee, course, cycle..."
            className="pl-8 h-9 text-xs bg-white border-gray-200"
          />
        </div>
      </div>

      {/* Thematic-Area Grouped Certificates */}
      {groupedByThematicArea.length === 0 ? (
        <Card className="border-dashed border-gray-300 bg-white rounded-2xl">
          <CardContent className="py-14 text-center space-y-2">
            <Award className="w-10 h-10 text-gray-300 mx-auto" />
            <p className="text-sm font-semibold text-gray-800">
              {certificates.length === 0
                ? isMentee
                  ? "No Certificates Earned Yet"
                  : "No Certificates Issued Yet"
                : "No Certificates Match Your Filters"}
            </p>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              {certificates.length === 0
                ? isMentee
                  ? "Complete your course Post-Exams and Practical Assessments to become eligible for your thematic-area certificates."
                  : "Once mentees pass both Post-Test and Practical requirements, check eligibility and issue certificates above or inside each Thematic Area."
                : "Try selecting another thematic area or clearing the search filter."}
            </p>
          </CardContent>
        </Card>
      ) : isMentee ? (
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
      ) : (
        <div className="space-y-5">
          {groupedByThematicArea.map((group) => (
            <Card
              key={group.areaId}
              className="border-gray-200 bg-white rounded-2xl shadow-2xs overflow-hidden"
            >
              <CardHeader className="px-5 py-3.5 border-b border-gray-100 bg-gray-50/60 flex flex-row items-center justify-between gap-2 space-y-0">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#194611]" />
                  <CardTitle className="text-sm font-bold text-gray-900">
                    {group.areaName}
                  </CardTitle>
                </div>
                <Badge
                  variant="outline"
                  className={cn("bg-white text-[10px] font-semibold")}
                >
                  {group.items.length} certificate{group.items.length === 1 ? "" : "s"}
                </Badge>
              </CardHeader>
              <CertificateTable
                certificates={group.items}
                hideThematicAreaColumn
                canRevoke={isAdminScope}
                revokingId={revokingId}
                onRevoke={(cert) => void handleRevoke(cert)}
                onError={(msg) => setActionError(msg)}
              />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
