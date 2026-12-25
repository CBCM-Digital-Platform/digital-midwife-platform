"use client";

import React, { useState, useEffect } from "react";
import { ModalWrapper } from "@/components/common/ModalWrapper";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  createAssessmentPassingRule,
  updateAssessmentPassingRule,
  type AssessmentPassingRule,
  type EnrichedPassingRule,
} from "@/services/assessment-passing-rules.service";
import { SlidersHorizontal, Loader2, AlertCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface PassingRuleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rule?: EnrichedPassingRule | null;
  cycles: Array<{ id: number; name: string }>;
  thematicAreas: Array<{ id: number; name: string; code: string }>;
  onSuccess: (savedRule: AssessmentPassingRule) => void;
}

export function PassingRuleFormDialog({
  open,
  onOpenChange,
  rule,
  cycles,
  thematicAreas,
  onSuccess,
}: PassingRuleFormDialogProps) {
  const isEditing = Boolean(rule);

  const [cycleId, setCycleId] = useState<string>("");
  const [cycleError, setCycleError] = useState<string | null>(null);

  const [thematicAreaId, setThematicAreaId] = useState<string>("");
  const [thematicAreaError, setThematicAreaError] = useState<string | null>(null);

  const [postTestThreshold, setPostTestThreshold] = useState<string>("75");
  const [postTestError, setPostTestError] = useState<string | null>(null);

  const [practicalThreshold, setPracticalThreshold] = useState<string>("3");
  const [practicalError, setPracticalError] = useState<string | null>(null);

  const [isActive, setIsActive] = useState<boolean>(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (rule) {
      setCycleId(rule.cycle_id ? String(rule.cycle_id) : "");
      setThematicAreaId(rule.thematic_area_id ? String(rule.thematic_area_id) : "");
      setPostTestThreshold(String(rule.post_test_threshold ?? rule.theory_min_score ?? ""));
      setPracticalThreshold(String(rule.practical_threshold ?? rule.practical_min_score ?? ""));
      setIsActive(rule.is_active !== undefined ? rule.is_active : true);
    } else {
      setCycleId("");
      setThematicAreaId("");
      setPostTestThreshold("");
      setPracticalThreshold("");
      setIsActive(true);
    }
    setCycleError(null);
    setThematicAreaError(null);
    setPostTestError(null);
    setPracticalError(null);
    setServerError(null);
  }, [open, rule]);

  const validateScore = (val: string, name: string): { valid: boolean; num: number; error?: string } => {
    const num = Number(val);
    if (val.trim() === "" || Number.isNaN(num)) {
      return { valid: false, num: 0, error: `${name} is required and must be a number.` };
    }
    if (num < 0 || num > 100) {
      return { valid: false, num, error: `${name} must be between 0 and 100.` };
    }
    return { valid: true, num };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    let hasError = false;

    const numCycleId = Number(cycleId);
    if (!cycleId || Number.isNaN(numCycleId) || numCycleId <= 0) {
      setCycleError("Please select a mentorship cycle.");
      hasError = true;
    } else {
      setCycleError(null);
    }

    const numThematicId = Number(thematicAreaId);
    if (!thematicAreaId || Number.isNaN(numThematicId) || numThematicId <= 0) {
      setThematicAreaError("Please select a thematic area.");
      hasError = true;
    } else {
      setThematicAreaError(null);
    }

    const postTestRes = validateScore(postTestThreshold, "Post-test theory threshold score");
    if (!postTestRes.valid) {
      setPostTestError(postTestRes.error || null);
      hasError = true;
    } else {
      setPostTestError(null);
    }

    const numPractical = Number(practicalThreshold);
    let practicalValidNum = 0;
    if (
      practicalThreshold.trim() === "" ||
      Number.isNaN(numPractical) ||
      !Number.isInteger(numPractical) ||
      numPractical < 0 ||
      numPractical > 100
    ) {
      setPracticalError("Practical assessment threshold must be a whole percentage between 0 and 100.");
      hasError = true;
    } else {
      setPracticalError(null);
      practicalValidNum = numPractical;
    }

    if (hasError) return;

    setIsSubmitting(true);

    try {
      let saved: AssessmentPassingRule;
      if (isEditing && rule) {
        saved = await updateAssessmentPassingRule(rule.id, {
          cycle_id: numCycleId,
          thematic_area_id: numThematicId,
          pre_test_threshold: 0,
          post_test_threshold: postTestRes.num,
          practical_threshold: practicalValidNum,
          is_active: isActive,
        });
      } else {
        saved = await createAssessmentPassingRule({
          cycle_id: numCycleId,
          thematic_area_id: numThematicId,
          pre_test_threshold: 0,
          post_test_threshold: postTestRes.num,
          practical_threshold: practicalValidNum,
          is_active: isActive,
        });
      }

      onSuccess(saved);
      onOpenChange(false);
    } catch (err: any) {
      setServerError(err?.message || "Failed to save assessment passing rule to backend.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalWrapper
      open={open}
      onOpenChange={onOpenChange}
      maxWidth="sm:max-w-[460px]"
      title={
        <div className="flex items-center gap-2 text-[#194611] text-base font-bold">
          <SlidersHorizontal className="h-4 w-4 shrink-0" />
          <span>{isEditing ? "Edit Passing Rule" : "New Passing Rule"}</span>
        </div>
      }
      description="Set minimum passing percentages for theory and practical assessments."
    >
      <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
        {serverError && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <span className="flex-1">{serverError}</span>
            <button
              type="button"
              onClick={() => setServerError(null)}
              className="text-red-500 hover:text-red-800 transition cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Mentorship Cycle */}
        <div className="space-y-1.5">
          <Label htmlFor="rule-cycle" className="block text-xs font-semibold text-gray-700">
            Mentorship Cycle <span className="text-red-500">*</span>
          </Label>
          <select
            id="rule-cycle"
            value={cycleId}
            onChange={(e) => {
              setCycleId(e.target.value);
              if (cycleError) setCycleError(null);
            }}
            required
            className={cn(
              "w-full h-9 rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]/30 focus:border-[#194611] cursor-pointer",
              cycleError && "border-red-500 focus:ring-red-500"
            )}
          >
            <option value="">Select mentorship cycle...</option>
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {cycleError && (
            <p className="text-[11px] text-red-600 font-medium">{cycleError}</p>
          )}
        </div>

        {/* Thematic Area */}
        <div className="space-y-1.5">
          <Label htmlFor="rule-thematic-area" className="block text-xs font-semibold text-gray-700">
            Thematic Area <span className="text-red-500">*</span>
          </Label>
          <select
            id="rule-thematic-area"
            value={thematicAreaId}
            onChange={(e) => {
              setThematicAreaId(e.target.value);
              if (thematicAreaError) setThematicAreaError(null);
            }}
            required
            className={cn(
              "w-full h-9 rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#194611]/30 focus:border-[#194611] cursor-pointer",
              thematicAreaError && "border-red-500 focus:ring-red-500"
            )}
          >
            <option value="">Select thematic area...</option>
            {thematicAreas.map((ta) => (
              <option key={ta.id} value={ta.id}>
                {ta.name}
              </option>
            ))}
          </select>
          {thematicAreaError && (
            <p className="text-[11px] text-red-600 font-medium">{thematicAreaError}</p>
          )}
        </div>

        {/* Thresholds */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="rule-posttest" className="block text-xs font-semibold text-gray-700">
              Post-Test Theory (%) <span className="text-red-500">*</span>
            </Label>
            <Input
              id="rule-posttest"
              type="number"
              min="0"
              max="100"
              step="1"
              placeholder="e.g., 75"
              value={postTestThreshold}
              onChange={(e) => {
                setPostTestThreshold(e.target.value);
                if (postTestError) setPostTestError(null);
              }}
              required
              className={cn(
                "h-9 text-xs bg-white",
                postTestError && "border-red-500 focus-visible:ring-red-500"
              )}
            />
            {postTestError && (
              <p className="text-[11px] text-red-600 font-medium">{postTestError}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rule-practical" className="block text-xs font-semibold text-gray-700">
              Practical Assessment (%) <span className="text-red-500">*</span>
            </Label>
            <Input
              id="rule-practical"
              type="number"
              min="0"
              max="100"
              step="1"
              placeholder="e.g., 75"
              value={practicalThreshold}
              onChange={(e) => {
                setPracticalThreshold(e.target.value);
                if (practicalError) setPracticalError(null);
              }}
              required
              className={cn(
                "h-9 text-xs bg-white",
                practicalError && "border-red-500 focus-visible:ring-red-500"
              )}
            />
            {practicalError && (
              <p className="text-[11px] text-red-600 font-medium">{practicalError}</p>
            )}
          </div>
        </div>

        {/* Active Toggle */}
        <label
          htmlFor="rule-active"
          className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50/70 px-3.5 py-2.5 cursor-pointer"
        >
          <span className="text-xs font-semibold text-gray-800">
            Active Rule
          </span>
          <input
            id="rule-active"
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-[#194611] focus:ring-[#194611] cursor-pointer"
          />
        </label>

        {/* Footer Actions */}
        <div className="pt-2 flex items-center justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
            className="h-9 px-4 text-xs"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={isSubmitting}
            className="h-9 px-4 text-xs bg-[#194611] hover:bg-[#12330c] text-white font-semibold"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Saving...
              </>
            ) : isEditing ? (
              "Update Rule"
            ) : (
              "Save Rule"
            )}
          </Button>
        </div>
      </form>
    </ModalWrapper>
  );
}
