"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { BriefcaseBusiness, Building2, Mail, Phone, Save, User } from "lucide-react";
import { useSession } from "next-auth/react";
import type { AdminProfile } from "@/types/settings";
import { updateProfile } from "@/services/settings-data.service";
import { profileSchema, type ProfileFormValues } from "./settingsSchema";
import { Field, inputClass } from "./FormField";

interface Props {
    profile: AdminProfile;
    onSaved: (profile: AdminProfile) => void;
}

function SectionLabel({ children }: { children: string }) {
    return (
        <p className="border-b border-gray-200 pb-2 text-xs font-semibold tracking-wide text-gray-500">
            {children}
        </p>
    );
}

export default function PersonalInfoForm({ profile, onSaved }: Props) {
    const { update: updateSession } = useSession();
    const [saved, setSaved] = useState(false);
    const [serverError, setServerError] = useState<string | null>(null);

    const {
        register,
        handleSubmit,
        reset,
        formState: { errors, isDirty, isSubmitting },
    } = useForm<ProfileFormValues>({
        resolver: zodResolver(profileSchema),
        defaultValues: {
            fullName: profile.fullName,
            phone: profile.phone,
        },
    });

    const onSubmit = async (values: ProfileFormValues) => {
        setServerError(null);
        try {
            const updated = await updateProfile({
                fullName: values.fullName,
                phone: values.phone,
            });
            onSaved(updated);
            reset(values); // new baseline, so the form is "clean" again
            setSaved(true);
            if (updateSession) {
                await updateSession({ name: updated.fullName }).catch(() => {});
            }
        } catch (err) {
            setSaved(false);
            setServerError(
                err instanceof Error ? err.message : "Couldn't save your changes. Please try again."
            );
        }
    };

    return (
        <form
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
        >
            <h2 className="mb-6 flex items-center gap-2 text-lg font-semibold text-gray-900">
                <User className="h-5 w-5 text-[#0B5D3B]" />
                Personal & Facility Information
            </h2>

            <div className="space-y-4">
                <SectionLabel>PERSONAL DETAILS</SectionLabel>
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Full Name" htmlFor="fullName" error={errors.fullName?.message}>
                        <input id="fullName" {...register("fullName")} className={inputClass} />
                    </Field>
                    <Field label="Position / Role" htmlFor="position">
                        <div className="relative">
                            <BriefcaseBusiness className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                            <input
                                id="position"
                                value={profile.position}
                                readOnly
                                aria-readonly="true"
                                className={`${inputClass} bg-gray-50 pl-9 pr-20 text-gray-600`}
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded bg-gray-200 px-1.5 py-0.5 text-[9px] font-semibold leading-tight text-gray-500">
                                READ ONLY
                            </span>
                        </div>
                    </Field>
                    <Field label="Email Address" htmlFor="email">
                        <div className="relative">
                            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                            <input
                                id="email"
                                type="email"
                                value={profile.email}
                                readOnly
                                aria-readonly="true"
                                className={`${inputClass} bg-gray-50 pl-9 pr-20 text-gray-600`}
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded bg-gray-200 px-1.5 py-0.5 text-[9px] font-semibold leading-tight text-gray-500">
                                READ ONLY
                            </span>
                        </div>
                    </Field>
                    <Field label="Phone Number" htmlFor="phone" error={errors.phone?.message}>
                        <div className="relative">
                            <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                            <input
                                id="phone"
                                type="tel"
                                {...register("phone")}
                                className={`${inputClass} pl-9`}
                            />
                        </div>
                    </Field>
                </div>

                <div className="pt-2">
                    <SectionLabel>ASSIGNED FACILITY</SectionLabel>
                </div>
                <Field label="Facility" htmlFor="facilityName">
                    <div className="relative">
                        <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                        <input
                            id="facilityName"
                            value={profile.facilityName}
                            readOnly
                            aria-readonly="true"
                            className={`${inputClass} bg-gray-50 pl-9 pr-20 text-gray-600`}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded bg-gray-200 px-1.5 py-0.5 text-[9px] font-semibold leading-tight text-gray-500">
                            READ ONLY
                        </span>
                    </div>
                </Field>
            </div>

            {serverError && (
                <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {serverError}
                </p>
            )}

            <div className="mt-6 flex items-center justify-end gap-4">
                {saved && !isDirty && <p className="text-sm font-medium text-green-700">Changes saved.</p>}
                <button
                    type="submit"
                    disabled={!isDirty || isSubmitting}
                    className="flex items-center gap-2 rounded-lg bg-[#0B5D3B] px-5 py-2 text-sm font-medium text-white hover:bg-[#094d31] disabled:cursor-not-allowed disabled:opacity-50"
                >
                    <Save className="h-4 w-4" />
                    {isSubmitting ? "Saving..." : "Save Changes"}
                </button>
            </div>
        </form>
    );
}