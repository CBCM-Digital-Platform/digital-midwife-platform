"use client";

import React, { useState, useEffect } from "react";
import { ModalWrapper } from "@/components/common/ModalWrapper";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { createFacility, updateFacility } from "@/services/facilities.service";
import type { Facility } from "@/types/facility";
import { Building2, Check, Loader2, AlertCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { validateName } from "@/lib/validators";

const FACILITY_TYPES = [
  "Health Center",
  "Primary Hospital",
  "General Hospital",
  "Referral Hospital",
  "Specialized Hospital",
  "Hospital",
  "Clinic",
];

const FACILITY_LEVELS = ["Primary", "Secondary", "Tertiary"];

const ETHIOPIA_REGIONS = [
  "Addis Ababa",
  "Afar",
  "Amhara",
  "Benishangul-Gumuz",
  "Central Ethiopia",
  "Dire Dawa",
  "Gambela",
  "Harari",
  "Oromia",
  "Sidama",
  "Somali",
  "South Ethiopia",
  "South West Ethiopia",
  "Tigray",
];

function formatOptionDisplay(value?: string | null): string {
  if (!value) return "";
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

interface FacilityFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  facility?: Facility | null;
  existingFacilities?: Facility[];
  onSuccess: (facility: Facility) => void;
}

export function FacilityFormDialog({
  open,
  onOpenChange,
  facility,
  existingFacilities = [],
  onSuccess,
}: FacilityFormDialogProps) {
  const isEditing = Boolean(facility);

  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [type, setType] = useState("");
  const [typeError, setTypeError] = useState<string | null>(null);
  const [level, setLevel] = useState("");
  const [region, setRegion] = useState("");
  const [zone, setZone] = useState("");
  const [woreda, setWoreda] = useState("");
  const [kebele, setKebele] = useState("");
  const [streetAddress, setStreetAddress] = useState("");
  const [contactInfo, setContactInfo] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (facility) {
      setName(facility.name || "");
      setType(formatOptionDisplay(facility.type));
      setLevel(formatOptionDisplay(facility.level));
      setRegion(facility.region || "");
      setZone(facility.zone || "");
      setWoreda(facility.woreda || "");
      setKebele(facility.kebele || "");
      setStreetAddress(facility.streetAddress || facility.address || "");
      setContactInfo(facility.contactInfo || "");
    } else {
      setName("");
      setType("");
      setLevel("");
      setRegion("");
      setZone("");
      setWoreda("");
      setKebele("");
      setStreetAddress("");
      setContactInfo("");
    }
    setNameError(null);
    setTypeError(null);
    setError(null);
  }, [facility, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const nameRes = validateName(name, "Facility Name", 2);
    setNameError(nameRes.error || null);

    const typeErr = !type.trim() ? "Please select a facility type." : null;
    setTypeError(typeErr);

    if (!nameRes.valid || typeErr) {
      setError(nameRes.error || typeErr || "Please resolve the highlighted validation errors.");
      return;
    }

    const trimmedName = name.trim();
    const duplicate = existingFacilities.find(
      (f) =>
        f.id !== facility?.id &&
        f.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );

    if (duplicate) {
      setNameError(`A facility named "${trimmedName}" already exists.`);
      setError(`A facility named "${trimmedName}" already exists. Please enter a unique name.`);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const payload = {
        name: trimmedName,
        type: type.trim(),
        level: level.trim() || undefined,
        region: region.trim() || undefined,
        zone: zone.trim() || undefined,
        woreda: woreda.trim() || undefined,
        kebele: kebele.trim() || undefined,
        streetAddress: streetAddress.trim() || undefined,
        contactInfo: contactInfo.trim() || undefined,
      };

      const result =
        isEditing && facility
          ? await updateFacility(facility.id, payload)
          : await createFacility(payload);

      onSuccess(result);
      onOpenChange(false);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to save facility. Please check your network."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const typeOptions =
    type && !FACILITY_TYPES.includes(type) ? [type, ...FACILITY_TYPES] : FACILITY_TYPES;
  const levelOptions =
    level && !FACILITY_LEVELS.includes(level) ? [level, ...FACILITY_LEVELS] : FACILITY_LEVELS;
  const regionOptions =
    region && !ETHIOPIA_REGIONS.includes(region) ? [region, ...ETHIOPIA_REGIONS] : ETHIOPIA_REGIONS;

  return (
    <ModalWrapper
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="sm:max-w-[580px]"
      title={
        <div className="flex items-center gap-2 text-[#194611]">
          <Building2 className="h-5 w-5" />
          <span>{isEditing ? "Edit Clinical Facility" : "Add New Clinical Facility"}</span>
        </div>
      }
      description={
        isEditing
          ? "Update the facility profile, location, and contact details."
          : "Register a healthcare facility matching the clinical mentorship directory."
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <div className="flex-1">
              <p className="font-semibold">Unable to save facility</p>
              <p className="mt-0.5 text-red-700">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-red-500 hover:text-red-800 transition cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Facility Details */}
        <div className="space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-gray-500">
            Facility Details
          </div>

          <div>
            <Label className="block text-xs font-semibold text-gray-700 mb-1">
              Facility Name <span className="text-red-500">*</span>
            </Label>
            <Input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(null);
              }}
              placeholder="e.g. Central Health Center"
              required
              className={cn(nameError && "border-red-500 focus-visible:ring-red-500")}
            />
            {nameError && (
              <p className="text-[11px] text-red-600 font-medium flex items-center gap-1 mt-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
                <span>{nameError}</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="block text-xs font-semibold text-gray-700 mb-1">
                Facility Type <span className="text-red-500">*</span>
              </Label>
              <SearchableSelect
                options={typeOptions}
                value={type}
                onChange={(val) => {
                  setType(val);
                  if (typeError) setTypeError(null);
                }}
                placeholder="Select facility type"
                searchPlaceholder="Search type..."
                size="sm"
                error={typeError || undefined}
              />
              {typeError && (
                <p className="text-[11px] text-red-600 font-medium flex items-center gap-1 mt-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
                  <span>{typeError}</span>
                </p>
              )}
            </div>

            <div>
              <Label className="block text-xs font-semibold text-gray-700 mb-1">
                Care Level
              </Label>
              <SearchableSelect
                options={levelOptions}
                value={level}
                onChange={setLevel}
                placeholder="Select level (e.g. Primary)"
                searchPlaceholder="Search level..."
                size="sm"
              />
            </div>
          </div>
        </div>

        {/* Location */}
        <div className="space-y-3 pt-3 border-t border-gray-100">
          <div className="text-xs font-bold uppercase tracking-wider text-gray-500">
            Location
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="block text-xs font-semibold text-gray-700 mb-1">
                Region
              </Label>
              <SearchableSelect
                options={regionOptions}
                value={region}
                onChange={setRegion}
                placeholder="Select region"
                searchPlaceholder="Search region..."
                size="sm"
              />
            </div>
            <div>
              <Label className="block text-xs font-semibold text-gray-700 mb-1">
                Zone / Sub-city
              </Label>
              <Input
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                placeholder="e.g. West Shewa"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="block text-xs font-semibold text-gray-700 mb-1">
                Woreda
              </Label>
              <Input
                value={woreda}
                onChange={(e) => setWoreda(e.target.value)}
                placeholder="e.g. Ambo"
              />
            </div>
            <div>
              <Label className="block text-xs font-semibold text-gray-700 mb-1">
                Kebele
              </Label>
              <Input
                value={kebele}
                onChange={(e) => setKebele(e.target.value)}
                placeholder="e.g. 01"
              />
            </div>
            <div>
              <Label className="block text-xs font-semibold text-gray-700 mb-1">
                Street Address
              </Label>
              <Input
                value={streetAddress}
                onChange={(e) => setStreetAddress(e.target.value)}
                placeholder="e.g. Main Road"
              />
            </div>
          </div>
        </div>

        {/* Contact Info */}
        <div className="space-y-3 pt-3 border-t border-gray-100">
          <div className="text-xs font-bold uppercase tracking-wider text-gray-500">
            Contact Information
          </div>
          <div>
            <Label className="block text-xs font-semibold text-gray-700 mb-1">
              Contact Info
            </Label>
            <Input
              value={contactInfo}
              onChange={(e) => setContactInfo(e.target.value)}
              placeholder="Phone, email, or facility contact information"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 bg-[#194611] hover:bg-[#194611]/90 text-white text-xs font-semibold rounded-lg shadow-sm flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>{isEditing ? "Update Facility" : "Add Facility"}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </ModalWrapper>
  );
}
