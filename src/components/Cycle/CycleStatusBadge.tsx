import type { CycleStatus } from "@/types/cycle";

const STYLES: Record<CycleStatus, string> = {
    ACTIVE: "bg-emerald-50 text-[#194611] border-emerald-200",
    PLANNING: "bg-amber-50 text-amber-800 border-amber-200",
    DRAFT: "bg-blue-50 text-blue-700 border-blue-200",
    COMPLETED: "bg-gray-100 text-gray-700 border-gray-200",
    CANCELLED: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function CycleStatusBadge({ status }: { status: CycleStatus }) {
    return (
        <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${STYLES[status]}`}
        >
            {status}
        </span>
    );
}