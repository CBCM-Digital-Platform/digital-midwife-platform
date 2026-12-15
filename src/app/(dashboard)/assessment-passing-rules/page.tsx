import React from "react";
import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getNavLinksByRole } from "@/config/navigation";
import { getEnrichedAssessmentPassingRules } from "@/services/assessment-passing-rules.service";
import { PassingRulesTableClient } from "@/components/PassingRules/PassingRulesTableClient";

export const metadata = {
  title: "Assessment Passing Rules | CBCM Platform",
  description:
    "System administrator configuration of minimum theory exam, practical clinical OSCE, and criteria score thresholds.",
};

export default async function AssessmentPassingRulesPage() {
  const session = await getServerSession(authOptions);
  const role = (session?.user as { role?: string } | undefined)?.role;
  const canAccessPage = getNavLinksByRole(role).some((item) => item.href === "/assessment-passing-rules");
  if (!canAccessPage) redirect("/dashboard");

  const { rules, cycles, thematicAreas } = await getEnrichedAssessmentPassingRules();

  return (
    <PassingRulesTableClient
      initialRules={rules}
      cycles={cycles}
      thematicAreas={thematicAreas}
    />
  );
}
