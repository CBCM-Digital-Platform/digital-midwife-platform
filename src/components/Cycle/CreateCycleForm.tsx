"use client";

import { useState, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import type { ThematicArea } from "@/types/thematic-area";
import { getThematicAreas } from "@/services/thematic-areas.service";
import { createCycle } from "@/services/cycle-data.service";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { cycleSchema, type CycleFormValues } from "./cycleSchema";

function Field({
    label,
    required,
    hint,
    error,
    children,
}: {
    label: string;
    required?: boolean;
    hint?: string;
    error?: string;
    children: ReactNode;
}) {
    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-gray-800 block">
                    {label}
                    {required && <span className="text-red-500"> *</span>}
                </label>
                {hint && <span className="text-[11px] text-gray-500 font-medium">{hint}</span>}
            </div>
            {children}
            {error && (
                <p className="text-red-500 text-xs flex items-center gap-1 mt-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {error}
                </p>
            )}
        </div>
    );
}

export default function CreateCycleForm({
    thematicAreasList,
    ownerFacilityId,
}: {
    thematicAreasList?: ThematicArea[];
    ownerFacilityId?: string | number;
}) {
    const router = useRouter();
    const [serverError, setServerError] = useState<string | null>(null);
    const [dynamicAreas, setDynamicAreas] = useState<ThematicArea[]>(() =>
        thematicAreasList && thematicAreasList.length > 0 ? thematicAreasList : []
    );

    useEffect(() => {
        if (!thematicAreasList || thematicAreasList.length === 0) {
            getThematicAreas()
                .then((list) => {
                    if (list && list.length > 0) {
                        setDynamicAreas(list);
                    }
                })
                .catch(() => {});
        }
    }, [thematicAreasList]);

    const {
        register,
        handleSubmit,
        watch,
        setValue,
        formState: { errors, isSubmitting },
    } = useForm<CycleFormValues>({
        resolver: zodResolver(cycleSchema),
        defaultValues: {
            name: "",
            startDate: "",
            endDate: "",
            thematicAreas: [],
        },
    });

    const startDate = watch("startDate");
    const endDate = watch("endDate");
    const thematicAreas = watch("thematicAreas");

    const weeks =
        startDate && endDate && endDate > startDate
            ? Math.ceil(
                  (new Date(endDate).getTime() - new Date(startDate).getTime()) /
                      (7 * 24 * 60 * 60 * 1000)
              )
            : null;

    const onSubmit = async (values: CycleFormValues) => {
        setServerError(null);
        try {
            const res = await createCycle({
                ...values,
                ownerFacilityId,
            });
            router.push(`/cycles/${res.id}`);
            router.refresh();
        } catch (err) {
            setServerError(
                err instanceof Error ? err.message : "Couldn't create the cycle. Please try again."
            );
        }
    };

    return (
        <div className="max-w-2xl mx-auto space-y-5 pb-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-gray-900">
                        Create Mentorship Cycle
                    </h1>
                    <p className="text-xs text-gray-500 mt-1">
                        Set the cycle name, schedule dates, and thematic area.
                    </p>
                </div>

                <Link
                    href="/cycles"
                    className={cn(
                        buttonVariants({ variant: "outline", size: "sm" }),
                        "border-gray-200 text-gray-600 hover:text-gray-900 h-9 text-xs shrink-0"
                    )}
                >
                    <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                    Back to Cycles
                </Link>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} noValidate>
                <Card className="border-gray-200 shadow-2xs bg-white overflow-hidden">
                    <CardContent className="p-5 sm:p-6 space-y-4">
                        <Field label="Cycle Name" required error={errors.name?.message}>
                            <Input
                                {...register("name")}
                                placeholder="e.g., 2026 H1 Adolescent & Maternal Health"
                                className={cn(
                                    "h-10 text-sm bg-white",
                                    errors.name
                                        ? "border-red-500 focus-visible:ring-red-500"
                                        : "border-gray-200 focus-visible:ring-[#194611]"
                                )}
                            />
                        </Field>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Start Date" required error={errors.startDate?.message}>
                                <Input
                                    type="date"
                                    {...register("startDate")}
                                    className={cn(
                                        "h-10 text-sm bg-white",
                                        errors.startDate
                                            ? "border-red-500 focus-visible:ring-red-500"
                                            : "border-gray-200 focus-visible:ring-[#194611]"
                                    )}
                                />
                            </Field>
                            <Field
                                label="End Date"
                                required
                                hint={weeks !== null ? `${weeks} ${weeks === 1 ? "week" : "weeks"}` : undefined}
                                error={errors.endDate?.message}
                            >
                                <Input
                                    type="date"
                                    {...register("endDate")}
                                    className={cn(
                                        "h-10 text-sm bg-white",
                                        errors.endDate
                                            ? "border-red-500 focus-visible:ring-red-500"
                                            : "border-gray-200 focus-visible:ring-[#194611]"
                                    )}
                                />
                            </Field>
                        </div>

                        <Field label="Thematic Area" required error={errors.thematicAreas?.message}>
                            <SearchableSelect
                                options={dynamicAreas.map((area) => ({
                                    value: String(area.id),
                                    label: area.name,
                                }))}
                                value={thematicAreas[0] || ""}
                                onChange={(val) =>
                                    setValue("thematicAreas", val ? [val] : [], {
                                        shouldValidate: true,
                                        shouldDirty: true,
                                    })
                                }
                                placeholder="Select a thematic area..."
                                searchPlaceholder="Search thematic areas..."
                                emptyMessage="No thematic areas found."
                                error={errors.thematicAreas?.message}
                            />
                        </Field>

                        {serverError && (
                            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 flex items-start gap-2 font-medium">
                                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                                <span>{serverError}</span>
                            </div>
                        )}
                    </CardContent>

                    <CardFooter className="py-3.5 px-5 sm:px-6 bg-gray-50/70 border-t border-gray-100 flex items-center justify-end gap-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => router.push("/cycles")}
                            className="border-gray-200 text-gray-700 hover:bg-gray-100 h-9 px-4 text-xs font-semibold cursor-pointer"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={isSubmitting}
                            className="bg-[#194611] hover:bg-[#13360d] text-white font-semibold px-5 h-9 text-xs cursor-pointer"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                                    <span>Creating...</span>
                                </>
                            ) : (
                                "Create Cycle"
                            )}
                        </Button>
                    </CardFooter>
                </Card>
            </form>
        </div>
    );
}
