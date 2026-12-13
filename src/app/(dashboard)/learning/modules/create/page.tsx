import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";

export default async function LearningModulesCreateRedirect() {
  const session = await getServerSession(authOptions);
  const user = session?.user as { role?: string } | undefined;
  const rawRole = String(user?.role || "").toLowerCase().replace(/[-_\s]/g, "");
  if (rawRole.includes("facilityadmin") || rawRole === "facility") {
    redirect("/dashboard");
  }
  redirect("/admin/modules/create");
}
