import { ReactNode } from "react";
import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { DashboardShell } from "@/components/Layout/DashboardShell";
import type { UserRole } from "@/types/navigation";

interface ProtectedDashboardLayoutProps {
  children: ReactNode;
  fallbackRole?: UserRole;
}

export async function ProtectedDashboardLayout({
  children,
  fallbackRole = "mentee",
}: ProtectedDashboardLayoutProps) {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/login");
  }

  if ((session as any)?.error === "RefreshAccessTokenError") {
    redirect("/login?error=SessionExpired");
  }

  if ((session?.user as any)?.must_change_password) {
    redirect("/set-password");
  }

  const role: UserRole =
    (session?.user as { role?: UserRole } | undefined)?.role || fallbackRole;

  return <DashboardShell role={role}>{children}</DashboardShell>;
}
