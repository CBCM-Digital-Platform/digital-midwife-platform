import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { MyMentorView } from "@/components/MyMentor/MyMentorView";
import { getMyMentorData } from "@/services/my-mentor.service";

export const metadata = {
  title: "My Mentor | Digital Midwife Mentoring Platform",
  description:
    "View your assigned clinical mentor profile, mentorship cycle details, and upcoming supervision sessions.",
};

export default async function MyMentorPage() {
  const session = await getServerSession(authOptions);
  const rawRole = String((session?.user as { role?: string } | undefined)?.role || "")
    .toLowerCase()
    .replace(/[-_\s]/g, "");

  if (rawRole.includes("admin")) {
    redirect("/mentors");
  }
  if (rawRole === "mentor") {
    redirect("/my-mentees");
  }

  const initialData = await getMyMentorData();
  return <MyMentorView initialData={initialData} />;
}
