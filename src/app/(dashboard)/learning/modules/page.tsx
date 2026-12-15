import React from "react";
import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getModules } from "@/services/learning.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
import {
  getMenteeCourseFlowContext,
  type MenteeCourseFlowContext,
} from "@/services/mentee-module-flow.service";
import { LearningModulesListClient } from "@/components/LearningModules/LearningModulesListClient";

export const metadata = {
  title: "Learning Materials | CBCM Platform",
  description:
    "Browse clinical learning materials organized by thematic area, including theoretical exams, manuals, training modules, and practical assessments.",
};

export default async function LearningModulesPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getServerSession(authOptions);
  const user = session?.user as {
    role?: string;
    id?: string | number;
    userId?: string | number;
    email?: string;
    name?: string;
    thematic_area_id?: string | number;
    thematicAreaId?: string | number;
  } | undefined;
  const rawRole = String(user?.role || "mentee").toLowerCase().replace(/[-_\s]/g, "");

  // Route guard: Facility Admin cannot access Learning Materials
  if (rawRole.includes("facilityadmin") || rawRole === "facility" || user?.role === "facility_admin") {
    redirect("/dashboard");
  }

  const params = searchParams ? await searchParams : {};
  const areaIdParam = Array.isArray(params.areaId) ? params.areaId[0] : params.areaId;

  const [modules, thematicAreas] = await Promise.all([
    getModules().catch(() => []),
    getThematicAreas().catch(() => []),
  ]);

  const isMentee =
    rawRole === "mentee" ||
    (!rawRole.includes("admin") && rawRole !== "mentor");

  const initialCourseFlows: Record<string, MenteeCourseFlowContext> = {};
  if (isMentee && modules.length > 0) {
    const grouped = new Map<string, { areaId: number; moduleIds: Array<string | number> }>();
    for (const mod of modules) {
      const areaIdNum = Number(mod.thematicAreaId);
      const key =
        Number.isFinite(areaIdNum) && areaIdNum > 0
          ? `id:${areaIdNum}`
          : `name:${(mod.thematicAreaName || "Clinical Midwifery").trim().toLowerCase()}`;
      const existing = grouped.get(key) ?? {
        areaId: Number.isFinite(areaIdNum) && areaIdNum > 0 ? areaIdNum : 0,
        moduleIds: [],
      };
      existing.moduleIds.push(mod.id);
      grouped.set(key, existing);
    }

    const flowOutcomes = await Promise.allSettled(
      Array.from(grouped.entries()).map(async ([key, entry]) => {
        const ctx = await getMenteeCourseFlowContext(entry.areaId, entry.moduleIds);
        return [key, ctx] as const;
      })
    );
    for (const outcome of flowOutcomes) {
      if (outcome.status === "fulfilled") {
        initialCourseFlows[outcome.value[0]] = outcome.value[1];
      }
    }
  }

  return (
    <LearningModulesListClient
      initialModules={modules}
      initialThematicAreas={thematicAreas}
      initialCourseFlows={initialCourseFlows}
      initialSelectedAreaId={areaIdParam}
      userRole={user?.role || "mentee"}
      currentUserId={user?.id || user?.userId}
      currentUserEmail={user?.email}
      currentUserName={user?.name}
      mentorThematicAreaId={user?.thematic_area_id || user?.thematicAreaId}
    />
  );
}
