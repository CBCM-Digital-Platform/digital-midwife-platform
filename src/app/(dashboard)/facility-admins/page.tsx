import React from "react";
import { getFacilityAdmins } from "@/services/facility-admins.service";
import { getFacilities } from "@/services/facilities.service";
import { PageHeader } from "@/components/common/PageHeader";
import { FacilityAdminsTableClient } from "@/components/FacilityAdmin/FacilityAdminsTableClient";

export const metadata = {
  title: "Facility Admin Management | Super Admin | CBCM Platform",
  description:
    "Manage accredited healthcare facility administrators, facility assignments, and mentorship operations.",
};

export default async function SuperAdminFacilityAdminsPage() {
  const [admins, facilities] = await Promise.all([
    getFacilityAdmins(),
    getFacilities(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Facility Admin Management"
        description="Oversee facility administrators, facility assignments, and account statuses."
      />

      <FacilityAdminsTableClient
        initialAdmins={admins}
        facilities={facilities}
      />
    </div>
  );
}
