import React from "react";
import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import {
  checkCertificateEligibility,
  getCertificates,
  type CertificateEligibilityResult,
} from "@/services/certificates.service";
import {
  getAssessmentTheoreticalResults,
  type AssessmentTheoreticalResults,
} from "@/services/mentor-assessments.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
import {
  CertificatesPageClient,
  type MenteeCourseCertificateStatus,
} from "@/components/Certificates/CertificatesPageClient";
import type { CertificateSelectOption } from "@/components/Certificates/IssueCertificateForm";

export const dynamic = "force-dynamic";

type RawRecord = Record<string, unknown>;

function asRecord(val: unknown): RawRecord {
  return val !== null && typeof val === "object" && !Array.isArray(val)
    ? (val as RawRecord)
    : {};
}

function asPositiveInt(val: unknown): number | null {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function extractList(raw: unknown): RawRecord[] {
  let payload: unknown = raw;
  for (let i = 0; i < 4; i++) {
    if (Array.isArray(payload)) {
      return payload.map(asRecord);
    }
    const rec = asRecord(payload);
    const list = rec.items ?? rec.assessments ?? rec.results ?? rec.thematic_areas;
    if (Array.isArray(list)) {
      return list.map(asRecord);
    }
    if (rec.data !== undefined && rec.data !== payload) {
      payload = rec.data;
      continue;
    }
    break;
  }
  return [];
}

export default async function CertificatesPage({
  searchParams,
}: {
  searchParams?: Promise<{ thematicAreaId?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect("/login");
  }

  const user = session.user as Record<string, unknown>;
  const role = String(user.role ?? "mentee");
  const normalizedRole = role.toLowerCase().replace(/[-_\s]/g, "");
  const isMentee = normalizedRole === "mentee";
  if (!isMentee) {
    redirect("/dashboard");
  }

  const menteeId = asPositiveInt(user.id);
  const resolvedParams = searchParams ? await searchParams : {};

  let loadError: string | null = null;
  const [certsRes, areasRes, assessmentsRes] = await Promise.allSettled([
    getCertificates({
      limit: 100,
      ...(menteeId ? { mentee_id: menteeId } : {}),
    }),
    getThematicAreas(),
    apiClient.get<unknown>(ENDPOINTS.ASSESSMENTS.BASE, { params: { limit: 100 } }),
  ]);

  const initialCertificates =
    certsRes.status === "fulfilled" ? certsRes.value.items : [];
  if (certsRes.status === "rejected") {
    loadError =
      certsRes.reason instanceof Error
        ? certsRes.reason.message
        : "Failed to load certificates.";
  }

  const thematicAreas: CertificateSelectOption[] =
    areasRes.status === "fulfilled"
      ? areasRes.value
          .map((a) => ({ id: Number(a.id), label: a.name }))
          .filter((a) => a.id > 0)
      : [];

  const areaNameById = new Map<number, string>(
    thematicAreas.map((a) => [a.id, a.label])
  );

  // Inspect the mentee's assessments on the backend to show live certificate eligibility status
  const rawAssessments =
    assessmentsRes.status === "fulfilled" ? extractList(assessmentsRes.value) : [];

  const seenAreaIds = new Set<number>();
  const assessmentEntries: Array<{
    assessmentId: number;
    thematicAreaId: number;
    thematicAreaName: string;
    cycleId: number | null;
    assessmentStatus: string;
  }> = [];

  for (const raw of rawAssessments) {
    const assessmentId = asPositiveInt(raw.id);
    const areaObj = asRecord(raw.thematic_area ?? raw.thematicArea);
    const areaId = asPositiveInt(
      raw.thematic_area_id ?? raw.thematicAreaId ?? areaObj.id
    );
    if (!assessmentId || !areaId || seenAreaIds.has(areaId)) continue;
    seenAreaIds.add(areaId);

    const cycleId = asPositiveInt(raw.cycle_id ?? raw.cycleId);
    const areaName =
      (typeof areaObj.name === "string" && areaObj.name.trim()) ||
      areaNameById.get(areaId) ||
      `Thematic Area #${areaId}`;
    assessmentEntries.push({
      assessmentId,
      thematicAreaId: areaId,
      thematicAreaName: areaName,
      cycleId,
      assessmentStatus: String(raw.status ?? "draft"),
    });
  }

  const courseStatuses: MenteeCourseCertificateStatus[] = await Promise.all(
    assessmentEntries.map(async (entry) => {
      const [astEligOutcome, certEligOutcome] = await Promise.allSettled([
        getAssessmentTheoreticalResults(entry.assessmentId),
        menteeId && entry.cycleId
          ? checkCertificateEligibility(menteeId, entry.cycleId, entry.thematicAreaId)
          : Promise.resolve(null),
      ]);

      const astElig: AssessmentTheoreticalResults | null =
        astEligOutcome.status === "fulfilled" ? astEligOutcome.value : null;
      const certElig: CertificateEligibilityResult | null =
        certEligOutcome.status === "fulfilled" ? certEligOutcome.value : null;

      return {
        thematicAreaId: entry.thematicAreaId,
        thematicAreaName: entry.thematicAreaName,
        assessmentId: entry.assessmentId,
        assessmentStatus: entry.assessmentStatus,
        eligibleForCertificate: Boolean(
          certElig?.eligible ?? astElig?.eligibleForCertificate
        ),
        eligibilityStatus: astElig?.eligibilityStatus ?? "pending",
        noActivePassingRule: Boolean(
          astElig?.noActivePassingRule || certElig?.noActivePassingRule
        ),
        reason: certElig?.reason ?? null,
        unmetRequirements: astElig?.unmetRequirements ?? [],
        postTestScore: astElig?.postTest.score ?? null,
        postTestMinimum: astElig?.postTest.minimumScore ?? null,
        postTestStatus: astElig?.postTest.status ?? "pending",
        practicalPercentage: astElig?.practicalPercentage ?? null,
        practicalMinimum: astElig?.practicalMinimum ?? null,
        practicalStatus: astElig?.practicalStatus ?? "pending",
      };
    })
  );

  return (
    <CertificatesPageClient
      initialCertificates={initialCertificates}
      courseStatuses={courseStatuses}
      thematicAreas={thematicAreas}
      initialThematicAreaId={resolvedParams.thematicAreaId}
      loadError={loadError}
    />
  );
}
