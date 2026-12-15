import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";

export default async function NewMyAssessmentRedirectPage() {
  const session = await getServerSession(authOptions);
  const normalizedRole = String((session?.user as { role?: string } | undefined)?.role ?? "")
    .toLowerCase()
    .replace(/[-_\s]/g, "");
  if (normalizedRole.includes("mentee")) {
    redirect("/dashboard");
  }
  redirect("/my-assessments");
}
