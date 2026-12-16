"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Download,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  checkCertificateEligibility,
  issueCertificate,
  openCertificatePdf,
  type CertificateEligibilityResult,
  type CertificateRecord,
} from "@/services/certificates.service";

export interface CertificateSelectOption {
  id: number;
  label: string;
}

interface IssueCertificateFormProps {
  mentees: CertificateSelectOption[];
  cycles: CertificateSelectOption[];
  thematicAreas: CertificateSelectOption[];
  fixedThematicAreaId?: number;
  initialThematicAreaId?: number;
  initialMenteeId?: number;
  initialCycleId?: number;
  onIssued?: (certificate: CertificateRecord) => void;
}

export function IssueCertificateForm({
  mentees,
  cycles,
  thematicAreas,
  fixedThematicAreaId,
  initialThematicAreaId,
  initialMenteeId,
  initialCycleId,
  onIssued,
}: IssueCertificateFormProps) {
  const [menteeId, setMenteeId] = useState<string>(
    initialMenteeId ? String(initialMenteeId) : mentees[0] ? String(mentees[0].id) : ""
  );
  const [cycleId, setCycleId] = useState<string>(
    initialCycleId ? String(initialCycleId) : cycles[0] ? String(cycles[0].id) : ""
  );
  const [areaId, setAreaId] = useState<string>(
    fixedThematicAreaId
      ? String(fixedThematicAreaId)
      : initialThematicAreaId
        ? String(initialThematicAreaId)
        : thematicAreas[0]
          ? String(thematicAreas[0].id)
          : ""
  );

  const [eligibility, setEligibility] =
    useState<CertificateEligibilityResult | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isIssuing, setIsIssuing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!menteeId && mentees.length > 0) setMenteeId(String(mentees[0].id));
  }, [mentees, menteeId]);

  useEffect(() => {
    if (!cycleId && cycles.length > 0) setCycleId(String(cycles[0].id));
  }, [cycles, cycleId]);

  useEffect(() => {
    if (fixedThematicAreaId) {
      setAreaId(String(fixedThematicAreaId));
    } else if (!areaId && thematicAreas.length > 0) {
      setAreaId(String(thematicAreas[0].id));
    }
  }, [fixedThematicAreaId, thematicAreas, areaId]);

  const effectiveAreaId = fixedThematicAreaId ? String(fixedThematicAreaId) : areaId;

  const handleCheckEligibility = async (
    targetMenteeId = menteeId,
    targetCycleId = cycleId,
    targetAreaId = effectiveAreaId
  ) => {
    const mId = Number(targetMenteeId);
    const cId = Number(targetCycleId);
    const aId = Number(targetAreaId);
    if (!mId || !cId || !aId) {
      setEligibility(null);
      return;
    }

    setIsChecking(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await checkCertificateEligibility(mId, cId, aId);
      setEligibility(res);
    } catch (err) {
      setEligibility(null);
      setError(
        err instanceof Error ? err.message : "Unable to check certificate eligibility."
      );
    } finally {
      setIsChecking(false);
    }
  };

  useEffect(() => {
    if (menteeId && cycleId && effectiveAreaId) {
      void handleCheckEligibility(menteeId, cycleId, effectiveAreaId);
    } else {
      setEligibility(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menteeId, cycleId, effectiveAreaId]);

  const handleIssue = async () => {
    const mId = Number(menteeId);
    const cId = Number(cycleId);
    const aId = Number(effectiveAreaId);
    if (!mId || !cId || !aId) {
      setError("Please select a Mentee, Cycle, and Thematic Area.");
      return;
    }

    setIsIssuing(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const created = await issueCertificate({
        mentee_id: mId,
        cycle_id: cId,
        thematic_area_id: aId,
      });
      setSuccessMsg(
        `Certificate #${created.id} issued for ${created.mentee_name_snapshot}.`
      );
      setEligibility({
        eligible: false,
        reason: "A certificate has already been issued.",
        assessment: null,
        existingCertificate: created,
      });
      onIssued?.(created);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to issue certificate."
      );
    } finally {
      setIsIssuing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div
        className={cn(
          "grid grid-cols-1 gap-3",
          fixedThematicAreaId ? "sm:grid-cols-2" : "sm:grid-cols-3"
        )}
      >
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
            Mentee
          </label>
          <select
            value={menteeId}
            onChange={(e) => setMenteeId(e.target.value)}
            className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-800"
          >
            {mentees.length === 0 ? (
              <option value="">No mentees found</option>
            ) : (
              mentees.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.label}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
            Mentorship Cycle
          </label>
          <select
            value={cycleId}
            onChange={(e) => setCycleId(e.target.value)}
            className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-800"
          >
            {cycles.length === 0 ? (
              <option value="">No cycles found</option>
            ) : (
              cycles.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.label}
                </option>
              ))
            )}
          </select>
        </div>

        {!fixedThematicAreaId && (
          <div className="space-y-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
              Thematic Area
            </label>
            <select
              value={areaId}
              onChange={(e) => setAreaId(e.target.value)}
              className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-800"
            >
              {thematicAreas.length === 0 ? (
                <option value="">No thematic areas found</option>
              ) : (
                thematicAreas.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.label}
                  </option>
                ))
              )}
            </select>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-[#194611] font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {isChecking ? (
        <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 flex items-center gap-2 text-xs text-gray-600">
          <Loader2 className="w-4 h-4 animate-spin text-[#194611]" />
          <span>Checking certificate eligibility against active passing rules...</span>
        </div>
      ) : eligibility ? (
        <div
          className={cn(
            "rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3",
            eligibility.existingCertificate
              ? "border-emerald-200 bg-emerald-50/40"
              : eligibility.eligible
                ? "border-emerald-300 bg-emerald-50/70"
                : "border-amber-200 bg-amber-50/60"
          )}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {eligibility.existingCertificate ? (
                <Badge className="bg-emerald-100 text-[#194611] border border-emerald-200 text-[10px]">
                  <Award className="w-3 h-3 mr-1" />
                  Already Issued
                </Badge>
              ) : eligibility.eligible ? (
                <Badge className="bg-emerald-100 text-[#194611] border border-emerald-200 text-[10px]">
                  <ShieldCheck className="w-3 h-3 mr-1" />
                  Eligible
                </Badge>
              ) : (
                <Badge className="bg-amber-100 text-amber-900 border border-amber-200 text-[10px]">
                  <XCircle className="w-3 h-3 mr-1" />
                  Not Eligible Yet
                </Badge>
              )}
              <span className="text-xs font-semibold text-gray-800">
                {eligibility.existingCertificate
                  ? `Certificate #${eligibility.existingCertificate.id} is already active`
                  : eligibility.eligible
                    ? "Post-Test and Practical requirements satisfied"
                    : eligibility.reason || "Requirements not yet met"}
              </span>
            </div>
            {eligibility.reason && eligibility.existingCertificate && (
              <p className="text-[11px] text-gray-600">{eligibility.reason}</p>
            )}
          </div>

          <div className="shrink-0 flex items-center gap-2">
            {eligibility.existingCertificate?.pdf_url ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  eligibility.existingCertificate &&
                  void openCertificatePdf(eligibility.existingCertificate)
                }
                className="h-8 px-3 text-xs border-emerald-200 text-[#194611] hover:bg-emerald-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 mr-1" />
                Download PDF
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={!eligibility.eligible || isIssuing}
                onClick={() => void handleIssue()}
                className="h-8 px-4 text-xs bg-[#194611] hover:bg-[#12330c] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {isIssuing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    Issuing...
                  </>
                ) : (
                  <>
                    <Award className="w-3.5 h-3.5 mr-1.5" />
                    Issue Certificate
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
