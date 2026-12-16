"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Award, CheckCircle2, Loader2, Plus, ShieldCheck, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import {
  checkCertificateEligibility,
  getCertificates,
  revokeCertificate,
  type CertificateEligibilityResult,
  type CertificateRecord,
} from "@/services/certificates.service";
import { getMyMentees } from "@/services/my-mentees.service";
import { CertificateCard } from "./CertificateCard";
import { CertificateTable } from "./CertificateTable";
import { IssueCertificateForm, type CertificateSelectOption } from "./IssueCertificateForm";

interface ThematicAreaCertificatesSectionProps {
  thematicAreaId: number;
  thematicAreaName: string;
  isMentee: boolean;
  isSuperAdmin: boolean;
  isMentor: boolean;
  menteeId?: number | null;
  cycleId?: number | null;
}

function extractList(raw: unknown): Array<Record<string, unknown>> {
  let payload = raw;
  for (let i = 0; i < 4; i++) {
    if (Array.isArray(payload)) {
      return payload.filter(
        (x): x is Record<string, unknown> => x !== null && typeof x === "object"
      );
    }
    if (payload && typeof payload === "object") {
      const rec = payload as Record<string, unknown>;
      const list = rec.items ?? rec.cycles ?? rec.users ?? rec.results;
      if (Array.isArray(list)) {
        return list.filter(
          (x): x is Record<string, unknown> => x !== null && typeof x === "object"
        );
      }
      if (rec.data !== undefined && rec.data !== payload) {
        payload = rec.data;
        continue;
      }
    }
    break;
  }
  return [];
}

export function ThematicAreaCertificatesSection({
  thematicAreaId,
  thematicAreaName,
  isMentee,
  isSuperAdmin,
  isMentor,
  menteeId,
  cycleId,
}: ThematicAreaCertificatesSectionProps) {
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [eligibility, setEligibility] = useState<CertificateEligibilityResult | null>(null);
  const [cycles, setCycles] = useState<CertificateSelectOption[]>([]);
  const [mentees, setMentees] = useState<CertificateSelectOption[]>([]);
  const [showIssuePanel, setShowIssuePanel] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSectionData = useCallback(async () => {
    if (!thematicAreaId || thematicAreaId <= 0) {
      setCertificates([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const [certRes, eligRes] = await Promise.allSettled([
        getCertificates({
          thematic_area_id: thematicAreaId,
          ...(isMentee && menteeId ? { mentee_id: menteeId } : {}),
        }),
        isMentee && menteeId && cycleId
          ? checkCertificateEligibility(menteeId, cycleId, thematicAreaId)
          : Promise.resolve(null),
      ]);

      if (certRes.status === "fulfilled") {
        setCertificates(certRes.value.items);
      } else {
        setError(
          certRes.reason instanceof Error
            ? certRes.reason.message
            : "Unable to load certificates for this course."
        );
      }

      if (eligRes.status === "fulfilled") {
        setEligibility(eligRes.value);
      }
    } finally {
      setIsLoading(false);
    }
  }, [thematicAreaId, isMentee, menteeId, cycleId]);

  useEffect(() => {
    void loadSectionData();
  }, [loadSectionData]);

  // Lazy-load cycle & mentee dropdowns when staff opens the Issue Certificate form
  useEffect(() => {
    if (!showIssuePanel || isMentee) return;
    let mounted = true;
    (async () => {
      const [cyclesRes, menteesRes] = await Promise.allSettled([
        apiClient.get<unknown>(ENDPOINTS.CYCLES.BASE, { params: { limit: 100 } }),
        isMentor
          ? getMyMentees()
          : apiClient.get<unknown>("/api/v1/users?role=mentee&limit=100"),
      ]);
      if (!mounted) return;

      if (cyclesRes.status === "fulfilled") {
        const list = extractList(cyclesRes.value)
          .map((c) => ({
            id: Number(c.id),
            label: String(c.name ?? c.title ?? `Cycle #${c.id}`),
          }))
          .filter((c) => c.id > 0);
        setCycles(list);
      }

      if (menteesRes.status === "fulfilled") {
        if (Array.isArray(menteesRes.value)) {
          setMentees(
            menteesRes.value
              .map((m) => ({ id: Number(m.id), label: m.name }))
              .filter((m) => m.id > 0)
          );
        } else {
          const list = extractList(menteesRes.value)
            .map((u) => ({
              id: Number(u.id),
              label: String(u.full_name ?? u.name ?? u.email ?? `Mentee #${u.id}`),
            }))
            .filter((u) => u.id > 0);
          setMentees(list);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [showIssuePanel, isMentee, isMentor]);

  const handleRevoke = async (cert: CertificateRecord) => {
    setRevokingId(cert.id);
    setError(null);
    try {
      await revokeCertificate(cert.id);
      setCertificates((prev) =>
        prev.map((c) => (c.id === cert.id ? { ...c, status: "revoked" } : c))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to revoke certificate."
      );
    } finally {
      setRevokingId(null);
    }
  };

  const issuedCert = certificates.find((c) => c.status === "issued") ?? null;

  return (
    <div className="space-y-3 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
            <Award className="w-4 h-4 text-[#194611]" />
            Course Certificate{!isMentee ? `s (${certificates.length})` : ""}
          </h2>
          {isSuperAdmin && (
            <Badge
              variant="outline"
              className="text-[10px] font-semibold bg-emerald-50 text-[#194611] border-emerald-200"
            >
              Course-Wide
            </Badge>
          )}
        </div>

        {!isMentee && (
          <Button
            type="button"
            size="sm"
            variant={showIssuePanel ? "outline" : "default"}
            onClick={() => setShowIssuePanel((v) => !v)}
            className={
              showIssuePanel
                ? "h-8 text-xs border-gray-300 text-gray-700 cursor-pointer"
                : "h-8 text-xs bg-[#194611] hover:bg-[#13360d] text-white cursor-pointer"
            }
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            {showIssuePanel ? "Close Issue Panel" : "Check Eligibility & Issue"}
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
          {error}
        </div>
      )}

      {showIssuePanel && !isMentee && (
        <Card className="border-emerald-200 bg-white rounded-2xl shadow-2xs">
          <CardHeader className="px-5 py-3.5 border-b border-gray-100">
            <CardTitle className="text-sm font-bold text-[#194611]">
              Issue Certificate for {thematicAreaName}
            </CardTitle>
            <CardDescription className="text-xs">
              Verify certificate eligibility against the active passing rule and generate the PDF certificate.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5">
            <IssueCertificateForm
              mentees={mentees}
              cycles={cycles}
              thematicAreas={[{ id: thematicAreaId, label: thematicAreaName }]}
              fixedThematicAreaId={thematicAreaId}
              initialCycleId={cycleId ?? undefined}
              onIssued={(created) => {
                setCertificates((prev) => [
                  created,
                  ...prev.filter((c) => c.id !== created.id),
                ]);
              }}
            />
          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <Card className="border-gray-200 bg-white rounded-2xl shadow-2xs">
          <CardContent className="p-5 flex items-center gap-2 text-xs text-gray-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#194611]" />
            Loading certificates for {thematicAreaName}...
          </CardContent>
        </Card>
      ) : isMentee ? (
        issuedCert ? (
          <CertificateCard
            certificate={issuedCert}
            onError={(msg) => setError(msg)}
          />
        ) : (
          <Card className="border-gray-200 bg-white rounded-2xl shadow-2xs">
            <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {eligibility?.eligible ? (
                    <Badge className="bg-emerald-100 text-[#194611] border border-emerald-200 text-[10px]">
                      <CheckCircle2 className="w-3 h-3 mr-1" />
                      Eligible for Certificate
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-gray-50 text-gray-700 text-[10px]">
                      {eligibility ? (
                        <XCircle className="w-3 h-3 mr-1 text-amber-600" />
                      ) : (
                        <ShieldCheck className="w-3 h-3 mr-1 text-gray-400" />
                      )}
                      Not Issued Yet
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-gray-600">
                  {eligibility?.eligible
                    ? "You have met all Post-Exam and Practical requirements for this course certificate. Your administrator or mentor can now issue it."
                    : eligibility?.reason ||
                      "Complete the Post-Exam and all Practical Assessments in this thematic area to earn your certificate."}
                </p>
              </div>
            </CardContent>
          </Card>
        )
      ) : (
        <Card className="border-gray-200 bg-white rounded-2xl shadow-2xs overflow-hidden">
          <CertificateTable
            certificates={certificates}
            hideThematicAreaColumn
            canRevoke={isSuperAdmin}
            revokingId={revokingId}
            onRevoke={(cert) => void handleRevoke(cert)}
            onError={(msg) => setError(msg)}
          />
        </Card>
      )}
    </div>
  );
}
