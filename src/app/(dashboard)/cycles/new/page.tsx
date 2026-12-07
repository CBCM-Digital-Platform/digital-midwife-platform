import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import Link from "next/link";
import CreateCycleForm from "@/components/Cycle/CreateCycleForm";
import { getThematicAreas } from "@/services/thematic-areas.service";

export const dynamic = "force-dynamic";

export default async function NewCyclePage() {
    const session = await getServerSession(authOptions);
    const user = session?.user;
    const facilityId = user?.facility_id ?? user?.facilityId ?? null;
    const isFacilityAdmin = user?.role?.toLowerCase() === "facility_admin";
    if (isFacilityAdmin && facilityId === null) {
        return (
            <div className="p-6">
                <p className="mb-4 text-sm text-red-700">
                    Your account is not associated with a facility. Ask an administrator to assign your facility before creating a cycle.
                </p>
                <Link href="/cycles" className="text-sm font-medium text-[#0B5D3B] hover:underline">
                    Return to cycles
                </Link>
            </div>
        );
    }

    let thematicAreas: Awaited<ReturnType<typeof getThematicAreas>> = [];
    try {
        thematicAreas = await getThematicAreas();
    } catch (error) {
        console.error("Could not load cycle creation data:", error);
        return (
            <div className="p-6">
                <p role="alert" className="mb-4 text-sm text-red-700">
                    Thematic areas could not be loaded. Check your connection and try again.
                </p>
                <Link href="/cycles" className="text-sm font-medium text-[#0B5D3B] hover:underline">
                    Return to cycles
                </Link>
            </div>
        );
    }

    return (
        <CreateCycleForm
            thematicAreasList={thematicAreas}
            ownerFacilityId={isFacilityAdmin ? facilityId ?? undefined : undefined}
        />
    );
}
