"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Layers, Plus, CheckCircle2, Trash2, Loader2, AlertCircle } from "lucide-react";
import type { CycleThematicArea } from "@/types/cycle";
import type { ThematicArea } from "@/types/thematic-area";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/services/endpoints";

interface Props {
    cycleId: string;
    cycleName: string;
    assignedAreas: CycleThematicArea[];
    allAvailableAreas: ThematicArea[];
}

export default function CycleThematicAreasManager({
    cycleId,
    assignedAreas: initialAssigned,
    allAvailableAreas,
}: Props) {
    const router = useRouter();
    const [assigned, setAssigned] = useState<CycleThematicArea[]>(initialAssigned);
    const [selectedAreaId, setSelectedAreaId] = useState<string>("");
    const [loading, setLoading] = useState(false);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

    const assignedIds = new Set(assigned.map((a) => Number(a.id)));
    const unassignedOptions = allAvailableAreas.filter((a) => !assignedIds.has(Number(a.id)));

    const handleAssignArea = async () => {
        if (!selectedAreaId) return;
        setLoading(true);
        setFeedback(null);
        const numericId = Number(selectedAreaId);

        try {
            let success = false;
            let lastError: any = null;

            // Strategy 1: POST with snake_case single ID { thematic_area_id: numericId }
            try {
                await apiClient(ENDPOINTS.CYCLES.THEMATIC_AREAS(cycleId), {
                    method: "POST",
                    body: { thematic_area_id: numericId },
                });
                success = true;
            } catch (err1) {
                lastError = err1;
            }

            // Strategy 2: POST with snake_case array { thematic_area_ids: [numericId] }
            if (!success) {
                try {
                    await apiClient(ENDPOINTS.CYCLES.THEMATIC_AREAS(cycleId), {
                        method: "POST",
                        body: { thematic_area_ids: [numericId] },
                    });
                    success = true;
                } catch (err2) {
                    lastError = err2;
                }
            }

            // Strategy 3: POST with camelCase single ID { thematicAreaId: numericId }
            if (!success) {
                try {
                    await apiClient(ENDPOINTS.CYCLES.THEMATIC_AREAS(cycleId), {
                        method: "POST",
                        body: { thematicAreaId: numericId },
                    });
                    success = true;
                } catch (err3) {
                    lastError = err3;
                }
            }

            // Strategy 4: PATCH cycle directly with updated thematic_area_ids array
            if (!success) {
                try {
                    const currentIds = Array.from(assignedIds);
                    await apiClient.patch(ENDPOINTS.CYCLES.DETAIL(cycleId), {
                        thematic_area_ids: [...currentIds, numericId],
                    });
                    success = true;
                } catch (err4) {
                    lastError = err4;
                }
            }

            if (!success && lastError) {
                throw lastError;
            }

            const matched = allAvailableAreas.find((a) => Number(a.id) === numericId);
            const newArea: CycleThematicArea = {
                id: numericId,
                name: matched?.name || "Clinical Thematic Area",
                code: matched?.code || "",
            };

            setAssigned((prev) => [...prev, newArea]);
            setSelectedAreaId("");
            setFeedback({
                type: "success",
                message: `Successfully linked "${newArea.name}" to this cycle.`,
            });
            router.refresh();
        } catch (err: any) {
            setFeedback({
                type: "error",
                message: err?.message || "Failed to link thematic area to cycle. Please check server permissions.",
            });
        } finally {
            setLoading(false);
        }
    };

    const handleRemoveArea = async (areaId: number, areaName: string) => {
        setDeletingId(areaId);
        setFeedback(null);
        try {
            await apiClient(ENDPOINTS.CYCLES.THEMATIC_AREA_DETAIL(cycleId, areaId), {
                method: "DELETE",
            });

            setAssigned((prev) => prev.filter((a) => a.id !== areaId));
            setFeedback({
                type: "success",
                message: `Removed "${areaName}" from this cycle.`,
            });
            router.refresh();
        } catch (err: any) {
            setFeedback({
                type: "error",
                message: err?.message || "Failed to remove thematic area from cycle.",
            });
        } finally {
            setDeletingId(null);
        }
    };

    const resolveAreaDisplayName = (area: CycleThematicArea) => {
        if (area.name && !/^thematic\s*area\s*#?\d+$/i.test(area.name)) {
            return area.name;
        }
        const matched = allAvailableAreas.find((a) => Number(a.id) === Number(area.id));
        return matched?.name || "Clinical Thematic Area";
    };

    return (
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[#194611]" />
                    <h2 className="text-sm font-bold text-[#194611]">
                        Thematic Areas ({assigned.length})
                    </h2>
                </div>
            </div>

            {feedback && (
                <div
                    className={`flex items-start gap-2 rounded-lg p-3 text-xs ${
                        feedback.type === "success"
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : "bg-red-50 text-red-800 border border-red-200"
                    }`}
                >
                    {feedback.type === "success" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                    ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                    )}
                    <span>{feedback.message}</span>
                </div>
            )}

            {/* List of currently assigned thematic areas */}
            {assigned.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                    {assigned.map((area) => {
                        const displayName = resolveAreaDisplayName(area);
                        return (
                            <span
                                key={area.id}
                                className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900 border border-emerald-200/80"
                            >
                                <CheckCircle2 className="h-3.5 w-3.5 text-[#194611]" />
                                <span>{displayName}</span>
                                <button
                                    type="button"
                                    disabled={deletingId === area.id}
                                    onClick={() => handleRemoveArea(area.id, displayName)}
                                    title={`Remove ${displayName} from cycle`}
                                    className="ml-0.5 text-gray-400 hover:text-red-600 cursor-pointer transition disabled:opacity-50"
                                >
                                    {deletingId === area.id ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                        <Trash2 className="h-3 w-3" />
                                    )}
                                </button>
                            </span>
                        );
                    })}
                </div>
            ) : (
                <p className="text-xs text-gray-500 italic">
                    No thematic areas linked yet. Link one below to enable assignments.
                </p>
            )}

            {/* Form to link a new thematic area to this cycle */}
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100">
                <select
                    value={selectedAreaId}
                    onChange={(e) => setSelectedAreaId(e.target.value)}
                    disabled={loading || unassignedOptions.length === 0}
                    className="h-9 min-w-64 rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#FDD028] disabled:bg-gray-100"
                >
                    <option value="">
                        {unassignedOptions.length === 0
                            ? "All available thematic areas are linked"
                            : "Select thematic area to link to cycle..."}
                    </option>
                    {unassignedOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                            {opt.name}
                        </option>
                    ))}
                </select>

                <button
                    type="button"
                    disabled={!selectedAreaId || loading}
                    onClick={handleAssignArea}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#194611] px-4 text-xs font-semibold text-white hover:bg-[#194611]/90 disabled:opacity-50 cursor-pointer transition"
                >
                    {loading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                        <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>Link to Cycle</span>
                </button>
            </div>
        </section>
    );
}
