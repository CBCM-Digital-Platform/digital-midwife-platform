import React from "react";
import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";
import { getCertificates } from "@/services/certificates.service";
import { getMyMentees } from "@/services/my-mentees.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
import { CertificatesPageClient } from "@/components/Certificates/CertificatesPageClient";
import type { CertificateSelectOption } from "@/components/Certificates/IssueCertificateForm";

export const dynamic = "force-dynamic";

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

export default async function CertificatesPage({
  searchParams,
}: {
  searchParams?: Promise<{ thematicAreaId?: string; menteeId?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect("/login");
  }

  const user = session.user as Record<string, unknown>;
  const role = String(user.role ?? "mentee");
  const normalizedRole = role.toLowerCase().replace(/[-_\s]/g, "");
  const isMentee = normalizedRole === "mentee";
  const isMentor = normalizedRole.includes("mentor");

  const resolvedParams = searchParams ? await searchParams : {};

  let loadError: string | null = null;
  const [certsRes, areasRes, cyclesRes, menteesRes] = await Promise.allSettled([
    getCertificates({ limit: 100 }),
    getThematicAreas(),
    isMentee
      ? Promise.resolve(null)
      : apiClient.get<unknown>(ENDPOINTS.CYCLES.BASE, { params: { limit: 100 } }),
    isMentee
      ? Promise.resolve([])
      : isMentor
        ? getMyMentees(user.id ? String(user.id) : undefined)
        : apiClient.get<unknown>("/api/v1/users?role=mentee&limit=100"),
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

  const cycles: CertificateSelectOption[] =
    cyclesRes.status === "fulfilled" && cyclesRes.value
      ? extractList(cyclesRes.value)
          .map((c) => ({
            id: Number(c.id),
            label: String(c.name ?? c.title ?? `Cycle #${c.id}`),
          }))
          .filter((c) => c.id > 0)
      : [];

  let mentees: CertificateSelectOption[] = [];
  if (menteesRes.status === "fulfilled") {
    if (Array.isArray(menteesRes.value)) {
      mentees = menteesRes.value
        .map((m) => ({ id: Number(m.id), label: m.name }))
        .filter((m) => m.id > 0);
    } else if (menteesRes.value) {
      mentees = extractList(menteesRes.value)
        .map((u) => ({
          id: Number(u.id),
          label: String(u.full_name ?? u.name ?? u.email ?? `Mentee #${u.id}`),
        }))
        .filter((u) => u.id > 0);
    }
  }

  return (
    <CertificatesPageClient
      initialCertificates={initialCertificates}
      role={role}
      mentees={mentees}
      cycles={cycles}
      thematicAreas={thematicAreas}
      initialThematicAreaId={resolvedParams.thematicAreaId}
      initialMenteeId={resolvedParams.menteeId}
      loadError={loadError}
    />
  );
}
