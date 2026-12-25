"use client";

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Info, AlertTriangle, ExternalLink, CheckCircle2 } from "lucide-react";
import { createAssignment, findMentorMatches } from "@/services/assignment-form.service";
import {
    MAX_MENTEES_PER_ASSIGNMENT,
    type AssignmentFormOptions,
} from "@/types/assignment-form";
import MenteePicker from "./MenteePicker";
import MentorPicker from "./MentorPicker";
import ThematicAreaInput from "./ThematicAreaInput";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { PageHeader } from "@/components/common/PageHeader";

interface AddAssignmentFormProps {
    options: AssignmentFormOptions;
}

type FormErrors = Partial<
    Record<"cycleId" | "thematicAreas" | "mentorIds" | "menteeIds" | "override", string>
>;

function borderFor(hasError: boolean) {
    return hasError ? "border-red-400" : "border-gray-200";
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
    return (
        <div>
            <label className="mb-1.5 block text-xs font-semibold text-gray-800">{label}</label>
            {children}
            {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
        </div>
    );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs">
            <h2 className="border-b border-gray-100 pb-2.5 text-sm font-bold text-[#194611]">{title}</h2>
            <div className="mt-4 space-y-4">{children}</div>
        </section>
    );
}

export default function AddAssignmentForm({ options }: AddAssignmentFormProps) {
    const router = useRouter();

    const [cycleId, setCycleId] = useState("");
    const [thematicAreas, setThematicAreas] = useState<string[]>([]);
    const [mentorIds, setMentorIds] = useState<string[]>([]);
    const [menteeIds, setMenteeIds] = useState<string[]>([]);
    const [overrideReason, setOverrideReason] = useState("");
    const [errors, setErrors] = useState<FormErrors>({});
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState("");
    const [matchScores, setMatchScores] = useState<
        Record<string, { score?: number | null; reason?: string }>
    >({});

    const selectedCycle = useMemo(
        () => options.cycles.find((c) => c.id === cycleId),
        [options.cycles, cycleId]
    );

    const selectedAreaName = thematicAreas[0] || "";
    const selectedThematicArea = useMemo(() => {
        if (!selectedAreaName) return undefined;
        const lower = selectedAreaName.trim().toLowerCase();
        return options.thematicAreaItems?.find(
            (a) => a.name.trim().toLowerCase() === lower || String(a.id) === selectedAreaName
        );
    }, [options.thematicAreaItems, selectedAreaName]);

    const matchesSelectedThematicArea = (
        areaId?: string | number,
        areaName?: string
    ): boolean => {
        if (!selectedAreaName) return false;
        if (selectedThematicArea?.id && areaId !== undefined && areaId !== null) {
            if (String(areaId) === String(selectedThematicArea.id)) return true;
        }
        if (areaName) {
            return areaName.trim().toLowerCase() === selectedAreaName.trim().toLowerCase();
        }
        return false;
    };

    const selectedFacilityId = useMemo(() => {
        const firstMentee = options.mentees.find((m) => menteeIds.includes(m.id));
        if (firstMentee?.facilityId !== undefined) return firstMentee.facilityId;
        const firstMentor = options.mentors.find((m) => mentorIds.includes(m.id));
        return firstMentor?.facilityId;
    }, [options.mentees, options.mentors, menteeIds, mentorIds]);

    const filteredMentors = useMemo(() => {
        if (!selectedAreaName) return [];
        const byArea = options.mentors.filter((m) =>
            matchesSelectedThematicArea(m.thematicAreaId, m.thematicArea)
        );
        const firstMenteeFac = options.mentees.find((m) => menteeIds.includes(m.id))?.facilityId;
        if (firstMenteeFac !== undefined) {
            return byArea.filter(
                (m) => m.facilityId === undefined || String(m.facilityId) === String(firstMenteeFac)
            );
        }
        return byArea;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [options.mentors, options.mentees, selectedAreaName, selectedThematicArea, menteeIds]);

    const filteredMentees = useMemo(() => {
        if (!selectedAreaName) return [];
        const byArea = options.mentees.filter((m) =>
            matchesSelectedThematicArea(m.thematicAreaId, m.thematicArea)
        );
        const firstMentorFac = options.mentors.find((m) => mentorIds.includes(m.id))?.facilityId;
        if (firstMentorFac !== undefined) {
            return byArea.filter(
                (m) => m.facilityId === undefined || String(m.facilityId) === String(firstMentorFac)
            );
        }
        return byArea;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [options.mentees, options.mentors, selectedAreaName, selectedThematicArea, mentorIds]);

    useEffect(() => {
        let active = true;
        if (!cycleId || !selectedThematicArea?.id || selectedFacilityId === undefined) {
            setMatchScores({});
            return;
        }
        findMentorMatches({
            cycleId,
            facilityId: selectedFacilityId,
            menteeId: menteeIds[0],
            thematicAreaId: selectedThematicArea.id,
        })
            .then((matches) => {
                if (!active) return;
                const map: Record<string, { score?: number | null; reason?: string }> = {};
                for (const m of matches) {
                    map[m.mentorId] = { score: m.compatibilityScore, reason: m.reason };
                }
                setMatchScores(map);
            })
            .catch(() => {
                if (active) setMatchScores({});
            });
        return () => {
            active = false;
        };
    }, [cycleId, selectedThematicArea?.id, selectedFacilityId, menteeIds]);

    const overloadedMentors = useMemo(() => {
        const incoming = Math.max(menteeIds.length, 1);
        return options.mentors.filter(
            (m) => mentorIds.includes(m.id) && m.currentLoad + incoming > m.maxLoad,
        );
    }, [options.mentors, mentorIds, menteeIds.length]);

    function toggleMentor(id: string) {
        setMentorIds((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
    }

    function toggleMentee(id: string) {
        setMenteeIds((ids) => {
            if (ids.includes(id)) return ids.filter((i) => i !== id);
            if (ids.length >= MAX_MENTEES_PER_ASSIGNMENT) return ids;
            return [...ids, id];
        });
    }

    function handleCycleChange(id: string) {
        setCycleId(id);
        setThematicAreas([]);
        setMentorIds([]);
        setMenteeIds([]);
        setErrors((prev) => ({
            ...prev,
            cycleId: undefined,
            thematicAreas: undefined,
        }));
    }

    function validate(): FormErrors {
        const next: FormErrors = {};
        if (!cycleId) next.cycleId = "Select a mentorship cycle.";
        if (thematicAreas.length === 0) {
            if (!selectedCycle) {
                next.thematicAreas = "Select a mentorship cycle first, then choose a thematic area.";
            } else if (!selectedCycle.thematicAreaNames || selectedCycle.thematicAreaNames.length === 0) {
                next.thematicAreas = "This cycle has no thematic areas linked. Please link thematic areas in Cycle Management first.";
            } else {
                next.thematicAreas = "Select a thematic area.";
            }
        }
        if (mentorIds.length === 0) next.mentorIds = "Select at least one mentor.";
        if (menteeIds.length === 0) next.menteeIds = "Select at least one mentee.";
        if (overloadedMentors.length > 0 && !overrideReason.trim()) {
            next.override = "Add a justification to exceed mentor capacity.";
        }
        return next;
    }

    async function handleSubmit(e: FormEvent) {
        e.preventDefault();
        const found = validate();
        setErrors(found);
        if (Object.keys(found).length > 0) return;

        setSubmitting(true);
        setSubmitError("");
        try {
            const selectedMentor = options.mentors.find((m) => mentorIds.includes(m.id));
            const selectedMentees = options.mentees.filter((me) => menteeIds.includes(me.id));
            if (!selectedMentor || selectedMentees.length !== menteeIds.length) {
                throw new Error("The selected mentor or mentee could not be resolved from the backend options.");
            }

            const created = await createAssignment({
                type: mentorIds.length > 1 ? "team" : "individual",
                cycleId,
                cycleName: selectedCycle?.name,
                facilityId: selectedMentees[0]?.facilityId || selectedMentor.facilityId,
                thematicAreas,
                mentorIds,
                menteeIds,
                startDate: selectedCycle?.startDate || "",
                endDate: selectedCycle?.endDate || "",
                notes: "",
                capacityOverrideReason: overloadedMentors.length > 0 ? overrideReason.trim() : undefined,
            });

            if (created.ids.length === 0) {
                throw new Error("The backend did not confirm creation of any assignments.");
            }
            router.push(`/assignments/${created.ids[0]}`);
            router.refresh();
        } catch (err: any) {
            console.error("Assignment creation error:", err);
            setSubmitError(err?.message || "The assignment couldn't be created on the backend database.");
        } finally {
            setSubmitting(false);
        }
    }

    const hasCycleThematicAreas = selectedCycle && (selectedCycle.thematicAreaNames?.length || 0) > 0;

    return (
        <form onSubmit={handleSubmit} noValidate className="mx-auto max-w-2xl space-y-5 pb-8">
            <PageHeader
                title="New Assignment"
                description="Pair mentors and mentees under a mentorship cycle and thematic area."
                className="pb-3"
                eyebrow={
                    <nav aria-label="Breadcrumb" className="text-xs text-gray-500">
                        <Link href="/assignments" className="hover:underline">
                            Assignments
                        </Link>{" "}
                        &gt; <span className="font-medium text-[#194611]">Add Assignment</span>
                    </nav>
                }
            />

            {/* 1. Cycle & Thematic Area */}
            <Section title="1. Cycle & Thematic Area">
                <Field label="Mentorship Cycle" error={errors.cycleId}>
                    <SearchableSelect
                        options={options.cycles.map((cycle) => ({
                            value: cycle.id,
                            label: cycle.name,
                        }))}
                        value={cycleId}
                        onChange={handleCycleChange}
                        placeholder="Select a cycle..."
                        searchPlaceholder="Search cycles..."
                        size="default"
                        error={errors.cycleId}
                    />

                    {selectedCycle && (
                        <div className="mt-2.5 space-y-2 rounded-lg border border-gray-100 bg-gray-50/80 p-3 text-xs">
                            <div className="flex items-center justify-between text-gray-600">
                                <span className="font-medium text-gray-700">{selectedCycle.name}</span>
                                {selectedCycle.startDate && selectedCycle.endDate && (
                                    <span className="text-[11px] text-gray-500">
                                        {selectedCycle.startDate} → {selectedCycle.endDate}
                                    </span>
                                )}
                            </div>

                            {hasCycleThematicAreas ? (
                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                    <span className="text-gray-500 text-[11px]">Thematic areas:</span>
                                    {selectedCycle.thematicAreaNames?.map((name) => (
                                        <span
                                            key={name}
                                            className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-[#194611] border border-emerald-200/60"
                                        >
                                            <CheckCircle2 className="size-3 text-[#194611]" />
                                            {name}
                                        </span>
                                    ))}
                                </div>
                            ) : (
                                <div className="mt-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                                    <div className="flex items-start gap-2">
                                        <AlertTriangle className="size-4 shrink-0 text-amber-600 mt-0.5" />
                                        <div className="space-y-1.5 flex-1">
                                            <p className="font-semibold text-amber-950">
                                                No Thematic Areas Linked to This Cycle
                                            </p>
                                            <p className="text-amber-800 leading-relaxed text-[11px]">
                                                Link at least one thematic area in Cycle Management before creating assignments.
                                            </p>
                                            <div className="pt-1">
                                                <Link
                                                    href={`/cycles/${selectedCycle.id}`}
                                                    target="_blank"
                                                    className="inline-flex items-center gap-1.5 rounded-md bg-[#194611] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#13360d] transition shadow-2xs"
                                                >
                                                    <span>Open Cycle Management</span>
                                                    <ExternalLink className="size-3" />
                                                </Link>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </Field>

                <Field label="Thematic Area" error={errors.thematicAreas}>
                    <ThematicAreaInput
                        value={thematicAreas}
                        onChange={(val) => {
                            setThematicAreas(val);
                            setMentorIds([]);
                            setMenteeIds([]);
                            if (errors.thematicAreas) {
                                setErrors((prev) => ({ ...prev, thematicAreas: undefined }));
                            }
                        }}
                        suggestions={selectedCycle?.thematicAreaNames || []}
                        thematicAreaItems={options.thematicAreaItems}
                        cycleThematicAreaNames={selectedCycle ? (selectedCycle.thematicAreaNames || []) : undefined}
                        disabled={!selectedCycle || !hasCycleThematicAreas}
                        placeholder={
                            !selectedCycle
                                ? "Select a mentorship cycle first..."
                                : !hasCycleThematicAreas
                                ? "No thematic areas linked to this cycle."
                                : "Select thematic area..."
                        }
                        invalid={!!errors.thematicAreas}
                    />
                </Field>
            </Section>

            {/* 2. Participants */}
            <Section title="2. Select Mentor & Mentees">
                <Field label="Mentor" error={errors.mentorIds}>
                    <MentorPicker
                        mentors={filteredMentors}
                        selectedIds={mentorIds}
                        onToggle={toggleMentor}
                        invalid={!!errors.mentorIds}
                        matchScores={matchScores}
                        emptyMessage={
                            !selectedAreaName
                                ? "Select a mentorship cycle and thematic area above to view matching mentors."
                                : `No mentors assigned to ${selectedAreaName} found.`
                        }
                    />
                </Field>

                {overloadedMentors.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                        <p className="flex items-start gap-2">
                            <Info className="mt-0.5 size-4 shrink-0" />
                            <span>
                                {overloadedMentors.map((m) => m.name).join(", ")} would exceed maximum capacity.
                                Select another mentor or add a justification below.
                            </span>
                        </p>
                        <textarea
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            rows={2}
                            placeholder="Justification for capacity override..."
                            className={`mt-2.5 w-full rounded-lg border bg-white p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#FDD028] ${borderFor(
                                !!errors.override,
                            )}`}
                        />
                        {errors.override && <p className="mt-1 text-xs text-red-600">{errors.override}</p>}
                    </div>
                )}

                <Field
                    label={`Mentees (up to ${MAX_MENTEES_PER_ASSIGNMENT})`}
                    error={errors.menteeIds}
                >
                    <MenteePicker
                        mentees={filteredMentees}
                        selectedIds={menteeIds}
                        onToggle={toggleMentee}
                        max={MAX_MENTEES_PER_ASSIGNMENT}
                        invalid={!!errors.menteeIds}
                        emptyMessage={
                            !selectedAreaName
                                ? "Select a mentorship cycle and thematic area above to view matching mentees."
                                : `No mentees assigned to ${selectedAreaName} found.`
                        }
                    />
                </Field>
            </Section>

            {submitError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
                    <p className="font-semibold">Unable to complete assignment</p>
                    <p className="mt-0.5 text-red-700">{submitError}</p>
                </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
                <Link
                    href="/assignments"
                    className="inline-flex h-9 items-center rounded-lg border border-gray-200 bg-white px-4 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                    Cancel
                </Link>
                <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex h-9 items-center rounded-lg bg-[#194611] px-5 text-xs font-semibold text-white hover:bg-[#13360d] disabled:opacity-60 cursor-pointer"
                >
                    {submitting ? "Creating..." : "Create Assignment"}
                </button>
            </div>
        </form>
    );
}
