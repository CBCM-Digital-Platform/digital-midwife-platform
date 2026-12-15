import { ProgressView } from "@/components/Progress/ProgressView";
import { getProgressPageData } from "@/services/progress.service";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Progress & Knowledge Tracking | Digital Midwife Mentoring Platform",
  description:
    "View knowledge-score snapshots, competency mastery breakdown by thematic area, and chronological progress trends.",
};

export default async function ProgressPage() {
  const initialData = await getProgressPageData();
  return <ProgressView initialData={initialData} />;
}
