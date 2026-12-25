import { ReactNode } from "react";
import { ProtectedDashboardLayout } from "@/components/Layout/ProtectedDashboardLayout";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <ProtectedDashboardLayout>{children}</ProtectedDashboardLayout>;
}
