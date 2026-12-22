"use client";

import React, { useState, useEffect } from "react";
import { ModalWrapper } from "@/components/common/ModalWrapper";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  createThematicArea,
  updateThematicArea,
} from "@/services/thematic-areas.service";
import type { ThematicArea } from "@/types/thematic-area";
import { Layers, Loader2, AlertCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { validateName } from "@/lib/validators";

const STOP_WORDS = new Set(["and", "or", "of", "the", "for", "in", "with", "to", "on", "at", "by", "a", "an"]);

function generateAreaCodeFromTitle(
  rawTitle: string,
  existingAreas: ThematicArea[],
  excludeId?: string
): string {
  const words = rawTitle
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return "";

  const meaningful = words.filter((w) => !STOP_WORDS.has(w.toLowerCase()));
  const sourceWords = meaningful.length > 0 ? meaningful : words;

  let base = "";
  if (sourceWords.length >= 2) {
    base = sourceWords.map((w) => w[0]).join("").slice(0, 8);
  } else {
    base = sourceWords[0].slice(0, 6);
  }

  if (base.length < 2) {
    base = sourceWords.join("").slice(0, 6);
  }
  base = base.replace(/[^A-Z0-9\-_]/g, "").slice(0, 12);
  if (base.length < 2) return "";

  const usedCodes = new Set(
    existingAreas
      .filter((a) => a.id !== excludeId)
      .map((a) => a.code.trim().toUpperCase())
  );

  if (!usedCodes.has(base)) return base;

  for (let suffix = 2; suffix < 100; suffix++) {
    const candidate = `${base.slice(0, 15 - String(suffix).length - 1)}-${suffix}`;
    if (!usedCodes.has(candidate)) return candidate;
  }
  return base;
}

interface ThematicAreaFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  thematicArea?: ThematicArea | null;
  existingAreas?: ThematicArea[];
  onSuccess: (area: ThematicArea) => void;
}

export function ThematicAreaFormDialog({
  open,
  onOpenChange,
  thematicArea,
  existingAreas = [],
  onSuccess,
}: ThematicAreaFormDialogProps) {
  const isEditing = Boolean(thematicArea);

  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (thematicArea) {
      setName(thematicArea.name || "");
    } else {
      setName("");
    }
    setNameError(null);
    setError(null);
  }, [thematicArea, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const nameRes = validateName(trimmedName, "Thematic area title", 3, true);
    setNameError(nameRes.error || null);

    if (!nameRes.valid) {
      setError(nameRes.error || "Please fix highlighted validation errors.");
      return;
    }

    // Check duplicate name
    const duplicateName = existingAreas.find(
      (a) =>
        a.id !== thematicArea?.id &&
        a.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicateName) {
      setNameError(`A thematic area with title "${trimmedName}" already exists.`);
      setError(`A thematic area with title "${trimmedName}" already exists.`);
      return;
    }

    const generatedCode =
      (isEditing && thematicArea?.code?.trim()) ||
      generateAreaCodeFromTitle(trimmedName, existingAreas, thematicArea?.id) ||
      `TA-${Date.now().toString().slice(-6)}`;

    setIsSubmitting(true);
    setError(null);

    try {
      let result: ThematicArea;
      if (isEditing && thematicArea) {
        result = await updateThematicArea(thematicArea.id, {
          code: generatedCode,
          name: trimmedName,
        });
      } else {
        result = await createThematicArea({
          code: generatedCode,
          name: trimmedName,
        });
      }

      onSuccess(result);
      onOpenChange(false);
    } catch (err: any) {
      setError(err?.message || "Failed to save thematic area. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalWrapper
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="sm:max-w-[480px]"
      title={
        <div className="flex items-center gap-2 text-[#194611]">
          <Layers className="h-5 w-5" />
          <span>{isEditing ? "Edit Thematic Area" : "Add Clinical Thematic Area"}</span>
        </div>
      }
      description={
        isEditing
          ? "Update the title for this thematic area."
          : "Define a thematic area to organize mentorship modules and competency evaluations."
      }
    >
      <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <div className="flex-1">
              <p className="font-semibold">Validation Error</p>
              <p className="mt-0.5 text-red-700">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-red-500 hover:text-red-800 transition cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Thematic Area Title */}
        <div className="space-y-1.5">
          <Label htmlFor="area-name" className="text-xs font-semibold text-gray-700">
            Thematic Area Title <span className="text-red-500">*</span>
          </Label>
          <Input
            id="area-name"
            value={name}
            onChange={(e) => {
              const nextName = e.target.value;
              setName(nextName);
              if (nameError) setNameError(null);
            }}
            required
            autoComplete="off"
            placeholder="e.g. Emergency Obstetric & Newborn Care"
            className={cn("h-9 text-sm", nameError && "border-red-500 focus-visible:ring-red-500")}
          />
          {nameError && (
            <p className="text-[11px] text-red-600 font-medium flex items-center gap-1 mt-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
              <span>{nameError}</span>
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-gray-100">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
            className="h-9 text-xs"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={isSubmitting}
            className="h-9 text-xs bg-[#194611] hover:bg-[#12330c] text-white font-medium"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Saving Thematic Area...
              </>
            ) : isEditing ? (
              "Update Thematic Area"
            ) : (
              "Add Thematic Area"
            )}
          </Button>
        </div>
      </form>
    </ModalWrapper>
  );
}
