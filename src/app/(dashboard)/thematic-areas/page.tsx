import React from "react";
import { getThematicAreas } from "@/services/thematic-areas.service";
import { ThematicAreasTableClient } from "@/components/ThematicArea/ThematicAreasTableClient";

export const metadata = {
  title: "Thematic Areas | Super Admin | CBCM Platform",
  description:
    "Manage thematic areas, learning modules, and competency checklists.",
};

export default async function SuperAdminThematicAreasPage() {
  const thematicAreas = await getThematicAreas();

  return <ThematicAreasTableClient initialThematicAreas={thematicAreas} />;
}
