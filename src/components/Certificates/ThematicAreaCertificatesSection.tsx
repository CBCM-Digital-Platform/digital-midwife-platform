"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Award, CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import {
  checkCertificateEligibility,
  getCertificates,
  type CertificateEligibilityResult,
  type CertificateRecord,
} from "@/services/certificates.service";
import {
  getAssessmentTheoreticalResults,
  type AssessmentTheoreticalResults,
} from "@/services/mentor-assessments.service";
import { CertificateCard } from "./CertificateCard";

interface ThematicAreaCertificatesSectionProps {
  thematicAreaId: number;
  thematicAreaName: string;
  menteeId?: number | null;
  cycleId?: number | null;
}

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RawRecord)
    : {};
}

function asPositiveInt(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function extractList(raw: unknown): RawRecord[] {
  let payload: unknown = raw;
  for (let i = 0; i < 4; i++) {
    if (Array.isArray(payload)) return payload.map(asRecord);
    const rec = asRecord(payload);
    const list = rec.items ?? rec.assessments ?? rec.results;
    if (Array.isArray(list)) return list.map(asRecord);
    if (rec.data !== undefined && rec.data !== payload) {
      payload = rec.data;
      continue;
    }
    break;
  }
  return [];
}

export function ThematicAreaCertificatesSection({
  thematicAreaId,
  thematicAreaName,
  menteeId,
  cycleId,
}: ThematicAreaCertificatesSectionProps) {
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [eligibility, setEligibility] = useState<CertificateEligibilityResult | null>(null);
  const [assessmentEligibility, setAssessmentEligibility] =
    useState<AssessmentTheoreticalResults | null>(null);
  const [isLoading, setIsLoading] = useState(true);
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
      const [certRes, eligRes, assessmentsRes] = await Promise.allSettled([
        getCertificates({
          thematic_area_id: thematicAreaId,
          ...(menteeId ? { mentee_id: menteeId } : {}),
        }),
        menteeId && cycleId
          ? checkCertificateEligibility(menteeId, cycleId, thematicAreaId)
          : Promise.resolve(null),
        apiClient.get<unknown>(ENDPOINTS.ASSESSMENTS.BASE, {
          params: { thematic_area_id: thematicAreaId, limit: 20 },
        }),
      ]);

      if (certRes.status === "fulfilled") {
        setCertificates(certRes.value.items);
      } else {
        setError(
          certRes.reason instanceof Error
            ? certRes.reason.message
            : "Unable to load certificate status for this course."
        );
      }

      if (eligRes.status === "fulfilled") {
        setEligibility(eligRes.value);
      }

      if (assessmentsRes.status === "fulfilled") {
        const list = extractList(assessmentsRes.value);
        const areaAst = list.find((a) => {
          const areaObj = asRecord(a.thematic_area ?? a.thematicArea);
          const aId = asPositiveInt(a.thematic_area_id ?? a.thematicAreaId ?? areaObj.id);
          return aId === thematicAreaId;
        });
        const astId = areaAst ? asPositiveInt(areaAst.id) : null;
        if (astId) {
          const astElig = await getAssessmentTheoreticalResults(astId).catch(() => null);
          setAssessmentEligibility(astElig);
        } else {
          setAssessmentEligibility(null);
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, [thematicAreaId, menteeId, cycleId]);

  useEffect(() => {
    void loadSectionData();
  }, [loadSectionData]);

  const issuedCert = certificates.find((c) => c.status === "issued") ?? null;
  const isEligible = Boolean(
    eligibility?.eligible ?? assessmentEligibility?.eligibleForCertificate
  );
  const isNotEligible =
    !isEligible &&
    (assessmentEligibility?.eligibilityStatus === "not_eligible" ||
      Boolean(assessmentEligibility?.noActivePassingRule) ||
      Boolean(eligibility?.noActivePassingRule));

  return (
    <div className="space-y-3 pt-1">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
          <Award className="w-4 h-4 text-[#194611]" />
          Course Certificate
        </h2>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
          {error}
        </div>
      )}

      {isLoading ? (
        <Card className="border-gray-200 bg-white rounded-2xl shadow-2xs">
          <CardContent className="p-5 flex items-center gap-2 text-xs text-gray-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#194611]" />
            Loading certificate status for {thematicAreaName}...
          </CardContent>
        </Card>
      ) : issuedCert ? (
        <CertificateCard
          certificate={issuedCert}
          onError={(msg) => setError(msg)}
        />
      ) : (
        <Card className="border-gray-200 bg-white rounded-2xl shadow-2xs">
          <CardContent className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {isEligible ? (
                <Badge className="bg-emerald-100 text-[#194611] border border-emerald-200 text-[10px]">
                  <CheckCircle2 className="w-3 h-3 mr-1" />
                  Eligible for Certificate
                </Badge>
              ) : isNotEligible ? (
                <Badge className="bg-rose-100 text-rose-800 border border-rose-200 text-[10px]">
                  <XCircle className="w-3 h-3 mr-1" />
                  {assessmentEligibility?.noActivePassingRule || eligibility?.noActivePassingRule
                    ? "No Passing Rule Configured"
                    : "Not Eligible Yet"}
                </Badge>
              ) : (
                <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                  <Clock className="w-3 h-3 mr-1" />
                  Pending Completion
                </Badge>
              )}

              {assessmentEligibility && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-600">
                  <span>
                    Post-Test:{" "}
                    <strong>
                      {assessmentEligibility.postTest.score !== null
                        ? `${Math.round(assessmentEligibility.postTest.score)}%`
                        : "Pending"}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Practical:{" "}
                    <strong>
                      {assessmentEligibility.practicalPercentage !== null &&
                      assessmentEligibility.practicalPercentage !== undefined
                        ? `${Math.round(assessmentEligibility.practicalPercentage)}%`
                        : "Pending"}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <p className="text-xs text-gray-600">
              {isEligible
                ? "You have met all Post-Exam and Practical requirements for this course. Your certificate is issued automatically once your assessment is finalized."
                : assessmentEligibility?.unmetRequirements &&
                    assessmentEligibility.unmetRequirements.length > 0
                  ? assessmentEligibility.unmetRequirements.join(" · ")
                  : eligibility?.reason ||
                    "Complete the Post-Exam and all Practical Assessments in this course to earn your certificate."}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
