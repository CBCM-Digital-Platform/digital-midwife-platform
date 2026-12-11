import React from "react";
import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getThematicAreas } from "@/services/thematic-areas.service";
import { CreateModuleWizardClient } from "@/components/LearningModules/CreateModuleWizardClient";

export const metadata = {
  title: "Create Learning Module | Super Admin | CBCM Platform",
  description:
    "Super Admin Curriculum Wizard to establish standardized clinical modules, define competency frameworks, and upload training resources.",
};

export default async function CreateLearningModulePage({
  searchParams,
}: {
  searchParams?: Promise<{ thematicAreaId?: string }>;
}) {
  const session = await getServerSession(authOptions);
  const user = session?.user as { role?: string } | undefined;
  const rawRole = String(user?.role || "mentee").toLowerCase().replace(/[-_\s]/g, "");

  // Route guard: Only Super Admin can create learning modules. Facility Admin is blocked.
  if (rawRole.includes("facilityadmin") || user?.role === "facility_admin") {
    redirect("/dashboard");
  }
  if (!rawRole.includes("superadmin") && rawRole !== "admin") {
    redirect("/dashboard");
  }

  const resolvedParams = searchParams ? await searchParams : undefined;
  const thematicAreas = await getThematicAreas();

  return (
    <CreateModuleWizardClient
      thematicAreas={thematicAreas}
      initialThematicAreaId={resolvedParams?.thematicAreaId ? String(resolvedParams.thematicAreaId) : ""}
    />
  );
}
