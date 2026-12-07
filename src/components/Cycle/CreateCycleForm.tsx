"use client";

import { useState, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
    AlertCircle,
    ArrowLeft,
    Calendar,
    Clock,
    Info,
    Sparkles,
    Loader2,
} from "lucide-react";
import type { ThematicArea } from "@/types/thematic-area";
import { getThematicAreas } from "@/services/thematic-areas.service";
import { createCycle } from "@/services/cycle-data.service";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
    Card,
    CardHeader,
    CardTitle,
    CardDescription,
    CardContent,
    CardFooter,
} from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
    cycleSchema,
    type CycleFormValues,
} from "./cycleSchema";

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
                <label className="text-xs font-bold text-gray-800 block">
                    {label}
                    {required && <span className="text-red-500"> *</span>}
                </label>
                {hint && <span className="text-[11px] text-gray-400">{hint}</span>}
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
    const [dynamicAreas, setDynamicAreas] = useState<ThematicArea[]>(() => {
        if (thematicAreasList && thematicAreasList.length > 0) {
            return thematicAreasList;
        }
        return [];
    });

    useEffect(() => {
        if (!thematicAreasList || thematicAreasList.length === 0) {
            getThematicAreas().then((list) => {
                if (list && list.length > 0) {
                    setDynamicAreas(list);
                }
            }).catch(() => {});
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
            code: "",
            description: "",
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

    const autoGenerateCode = () => {
        const year = startDate ? new Date(startDate).getUTCFullYear() : new Date().getFullYear();
        const suffix = Math.floor(100 + Math.random() * 900);
        setValue("code", `CYC-${year}-${suffix}`, { shouldValidate: true, shouldDirty: true });
    };

    const onSubmit = async (values: CycleFormValues) => {
        setServerError(null);
        try {
            const res = await createCycle({
                ...values,
                ownerFacilityId,
            });
            const cycleId = res.id;

            router.push(`/cycles/${cycleId}`);
            router.refresh();
        } catch (err) {
            setServerError(
                err instanceof Error ? err.message : "Couldn't create the cycle. Please try again."
            );
        }
    };

    return (
        <div className="max-w-4xl mx-auto space-y-8 pb-16">
            {/* Top Breadcrumb & Header matching platform wizards */}
            <div>
                <div className="flex items-center gap-2 text-xs text-gray-500 mb-2">
                    <Link href="/dashboard" className="hover:text-gray-900 transition">
                        Dashboard
                    </Link>
                    <span>/</span>
                    <Link href="/cycles" className="hover:text-gray-900 transition">
                        Mentorship Cycles
                    </Link>
                    <span>/</span>
                    <span className="font-semibold text-[#194611]">Create Cycle</span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-[#194611] border border-emerald-200">
                                <Sparkles className="w-3.5 h-3.5 text-[#194611]" />
                                Cohort Scheduler
                            </span>
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#194611]">
                            Create New Mentorship Cycle
                        </h1>
                        <p className="text-xs sm:text-sm text-gray-600 mt-1 max-w-2xl">
                            Configure the cohort title, clinical schedule window, and accredited thematic focus area.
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
                        Cancel &amp; Return
                    </Link>
                </div>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
                {/* Cycle Information */}
                <Card className="border-gray-200/90 shadow-2xs bg-white">
                    <CardHeader className="pb-4 border-b border-gray-100">
                        <div className="flex items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-lg font-bold text-[#194611] flex items-center gap-2">
                                    <Info className="h-4 w-4" />
                                    Cycle Information
                                </CardTitle>
                                <CardDescription className="text-xs text-gray-500 mt-0.5">
                                    Specify the cycle name and optional reference code or summary.
                                </CardDescription>
                            </div>
                            <Badge variant="outline" className="border-emerald-200 text-[#194611] bg-emerald-50">
                                Required
                            </Badge>
                        </div>
                    </CardHeader>

                    <CardContent className="pt-6 space-y-5">
                        <Field label="Cycle Name / Title" required error={errors.name?.message}>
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

                        <Field label="Cycle Code" hint="Optional reference identifier" error={errors.code?.message}>
                            <div className="flex gap-2.5">
                                <Input
                                    {...register("code")}
                                    placeholder="Enter code or auto-generate"
                                    className="h-10 text-sm bg-white border-gray-200 focus-visible:ring-[#194611]"
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={autoGenerateCode}
                                    className="h-10 shrink-0 border-gray-200 text-xs font-semibold text-[#194611] hover:bg-emerald-50 cursor-pointer"
                                >
                                    <Sparkles className="h-3.5 w-3.5 mr-1.5 text-[#FDD028]" />
                                    Auto-generate
                                </Button>
                            </div>
                        </Field>

                        <Field label="Description" hint="Optional" error={errors.description?.message}>
                            <Textarea
                                {...register("description")}
                                rows={3}
                                placeholder="Brief overview of this cycle's clinical focus..."
                                className="text-sm bg-white border-gray-200 focus-visible:ring-[#194611] resize-none"
                            />
                        </Field>
                    </CardContent>
                </Card>

                {/* Duration & Thematic Area */}
                <Card className="border-gray-200/90 shadow-2xs bg-white">
                    <CardHeader className="pb-4 border-b border-gray-100">
                        <CardTitle className="text-lg font-bold text-[#194611] flex items-center gap-2">
                            <Calendar className="h-4 w-4" />
                            Schedule &amp; Clinical Scope
                        </CardTitle>
                        <CardDescription className="text-xs text-gray-500 mt-0.5">
                            Set the start and end dates and choose the clinical thematic area covered.
                        </CardDescription>
                    </CardHeader>

                    <CardContent className="pt-6 space-y-5">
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
                            <Field label="End Date" required error={errors.endDate?.message}>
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

                        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
                            <div className="w-8 h-8 rounded-lg bg-[#194611]/10 text-[#194611] flex items-center justify-center shrink-0">
                                <Clock className="h-4 w-4" />
                            </div>
                            <div>
                                <p className="text-[10px] font-bold tracking-wider text-[#194611] uppercase">
                                    Expected Duration
                                </p>
                                <p className="text-sm font-bold text-gray-900">
                                    {weeks !== null ? `${weeks} ${weeks === 1 ? "week" : "weeks"}` : "Select start & end dates"}
                                </p>
                            </div>
                        </div>

                        <Field label="Thematic Area" required error={errors.thematicAreas?.message}>
                            <SearchableSelect
                                options={dynamicAreas.map((area) => ({
                                    value: String(area.id),
                                    label: area.name,
                                    description: area.code ? `Code: ${area.code}` : undefined,
                                }))}
                                value={thematicAreas[0] || ""}
                                onChange={(val) =>
                                    setValue("thematicAreas", val ? [val] : [], {
                                        shouldValidate: true,
                                        shouldDirty: true,
                                    })
                                }
                                placeholder="Select a clinical thematic area..."
                                searchPlaceholder="Search thematic areas..."
                                emptyMessage="No thematic areas found."
                                error={errors.thematicAreas?.message}
                            />
                        </Field>

                        {serverError && (
                            <div className="p-3.5 rounded-xl border border-red-200 bg-red-50 text-xs text-red-700 flex items-start gap-2.5 font-medium">
                                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                                <span>{serverError}</span>
                            </div>
                        )}
                    </CardContent>

                    <CardFooter className="py-4 px-6 bg-gray-50/70 border-t border-gray-100 flex items-center justify-between gap-3">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => router.push("/cycles")}
                            className="border-gray-200 text-gray-700 hover:bg-gray-100 h-10 px-4 text-xs font-semibold cursor-pointer"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={isSubmitting}
                            className="bg-[#194611] hover:bg-[#13360d] text-white shadow-2xs font-semibold px-6 h-10 text-xs cursor-pointer"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                    <span>Creating Cycle...</span>
                                </>
                            ) : (
                                <>
                                    <Sparkles className="h-4 w-4 mr-2 text-[#FDD028]" />
                                    <span>Create Cycle</span>
                                </>
                            )}
                        </Button>
                    </CardFooter>
                </Card>
            </form>
        </div>
    );
}