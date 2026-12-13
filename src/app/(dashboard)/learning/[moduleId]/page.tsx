import React from "react";
import { getServerSession } from "next-auth/next";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { LessonViewerClient } from "@/components/MenteeLearning/LessonViewerClient";

export const metadata = {
  title: "Clinical Lesson Viewer | CBCM Platform",
  description:
    "Interactive clinical LMS lesson viewer for midwives on procedural protocols and competency assessments.",
};

export default async function DashboardModuleLessonPage() {
  const session = await getServerSession(authOptions);
  const user = session?.user as { role?: string } | undefined;
  const rawRole = String(user?.role || "").toLowerCase().replace(/[-_\s]/g, "");
  if (rawRole.includes("facilityadmin") || rawRole === "facility") {
    redirect("/dashboard");
  }
  return <LessonViewerClient />;
}
