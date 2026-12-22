import React from "react";
import { getFacilities } from "@/services/facilities.service";
import { PageHeader } from "@/components/common/PageHeader";
import { FacilitiesTableClient } from "@/components/Facility/FacilitiesTableClient";

export const metadata = {
  title: "Facility Management | Super Admin | CBCM Platform",
  description:
    "Manage accredited clinical healthcare facilities, preceptors, and operational hospital capacity.",
};

export default async function SuperAdminFacilitiesPage() {
  const facilities = await getFacilities();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Facility Management"
        description="Manage partner health facilities, classifications, and regional distribution."
      />

      <FacilitiesTableClient initialFacilities={facilities} />
    </div>
  );
}
