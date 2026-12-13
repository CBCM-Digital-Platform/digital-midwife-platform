import React from "react";
import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getModules } from "@/services/learning.service";
import { getThematicAreas } from "@/services/thematic-areas.service";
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
    getModules(),
    getThematicAreas().catch(() => []),
  ]);

  return (
    <LearningModulesListClient
      initialModules={modules}
      initialThematicAreas={thematicAreas}
      initialSelectedAreaId={areaIdParam}
      userRole={user?.role || "mentee"}
      currentUserId={user?.id || user?.userId}
      currentUserEmail={user?.email}
      currentUserName={user?.name}
      mentorThematicAreaId={user?.thematic_area_id || user?.thematicAreaId}
    />
  );
}
