"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, Edit2, Eye, EyeOff, Loader2, X } from "lucide-react";
import { ClinicalUser } from "@/types/user";
import { highestQualificationsList } from "@/schemas/user-schema";
import { getThematicAreas } from "@/services/thematic-areas.service";
import { updateUser } from "@/services/users.service";
import type { ThematicArea } from "@/types/thematic-area";
import {
  validateEmail,
  validateName,
  validatePassword,
  validatePhone,
} from "@/lib/validators";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/ui/searchable-select";

interface EditUserDialogProps {
  user: ClinicalUser | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUserUpdated: (updated: ClinicalUser) => void;
}

export function EditUserDialog({
  user,
  open,
  onOpenChange,
  onUserUpdated,
}: EditUserDialogProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [highestQualification, setHighestQualification] = useState("");
  const [thematicAreaName, setThematicAreaName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [thematicAreas, setThematicAreas] = useState<ThematicArea[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    getThematicAreas()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setThematicAreas(list);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!open || !user) return;
    const parts = (user.name || "").trim().split(/\s+/).filter(Boolean);
    setFirstName(parts[0] || "");
    setLastName(parts.slice(1).join(" ") || "");
    setPhone(
      user.phone && user.phone !== "Not specified" ? user.phone : ""
    );
    setEmail(user.email || "");
    setHighestQualification(
      user.highestQualification && user.highestQualification !== "Not specified"
        ? user.highestQualification
        : ""
    );

    const matchedById =
      user.thematicAreaId !== undefined
        ? thematicAreas.find((t) => String(t.id) === String(user.thematicAreaId))
        : undefined;
    setThematicAreaName(
      matchedById?.name ||
        (user.thematicArea && !/^\d+$/.test(user.thematicArea)
          ? user.thematicArea
          : "")
    );
    setPassword("");
    setShowPassword(false);
    setSubmitError(null);
  }, [open, user, thematicAreas]);

  const qualificationOptions = useMemo(() => {
    const list = Array.from(highestQualificationsList) as string[];
    if (highestQualification && !list.includes(highestQualification)) {
      return [highestQualification, ...list];
    }
    return list;
  }, [highestQualification]);

  const thematicOptions = useMemo(
    () =>
      Array.from(
        new Set(thematicAreas.map((t) => t.name?.trim()).filter(Boolean))
      ) as string[],
    [thematicAreas]
  );

  if (!user) return null;

  const isMentor = user.role === "mentor";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const firstRes = validateName(firstName, "First name", 2);
    const lastRes = validateName(lastName, "Last name", 2);
    const emailRes = validateEmail(email, true);
    const phoneRes = validatePhone(phone, false);
    const trimmedPassword = password.trim();
    const passRes = trimmedPassword
      ? validatePassword(trimmedPassword, { minLength: 8 })
      : { valid: true };

    if (!firstRes.valid || !lastRes.valid || !emailRes.valid || !phoneRes.valid || !passRes.valid) {
      setSubmitError(
        firstRes.error ||
          lastRes.error ||
          emailRes.error ||
          phoneRes.error ||
          passRes.error ||
          "Please fix highlighted validation errors."
      );
      return;
    }

    const matchedArea = thematicAreas.find(
      (ta) => ta.name.trim().toLowerCase() === thematicAreaName.trim().toLowerCase()
    );

    try {
      setIsSubmitting(true);
      const updated = await updateUser(String(user.id), {
        fullName: `${firstName.trim()} ${lastName.trim()}`.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        highestQualification: highestQualification.trim(),
        thematicAreaId: matchedArea ? Number(matchedArea.id) : null,
        ...(trimmedPassword ? { password: trimmedPassword } : {}),
      });

      onUserUpdated(updated);
      onOpenChange(false);
    } catch (err: any) {
      const rawMsg = String(err?.message || "").trim();
      const lowerMsg = rawMsg.toLowerCase();
      const isEmailConflict =
        err?.status === 409 ||
        (lowerMsg.includes("email") &&
          (lowerMsg.includes("already exists") ||
            lowerMsg.includes("already registered") ||
            lowerMsg.includes("taken") ||
            lowerMsg.includes("duplicate")));

      setSubmitError(
        isEmailConflict
          ? "An account with this email already exists. Please use a different email address."
          : rawMsg || "Failed to update user details. Please check inputs and try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-[560px] max-h-[90dvh] overflow-y-auto p-0 bg-white border border-gray-100 shadow-2xl rounded-2xl">
        <DialogHeader className="p-4 sm:p-6 bg-gray-50/80 border-b border-gray-100 sticky top-0 z-10 backdrop-blur-xs">
          <div className="flex items-center gap-2 text-[#194611] mb-1">
            <Edit2 className="h-5 w-5" />
            <DialogTitle className="text-xl font-bold text-gray-900">
              Edit {isMentor ? "Mentor" : "Mentee"} Profile
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-gray-500">
            Update contact details, clinical qualification, and thematic area for{" "}
            <span className="font-semibold text-gray-700">{user.name}</span>.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
          {submitError && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
              <div className="flex-1 font-medium">{submitError}</div>
              <button
                type="button"
                onClick={() => setSubmitError(null)}
                className="text-red-500 hover:text-red-800 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="edit-user-first-name" className="text-xs font-semibold text-gray-700">
                First Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="edit-user-first-name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-user-last-name" className="text-xs font-semibold text-gray-700">
                Last Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="edit-user-last-name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-user-email" className="text-xs font-semibold text-gray-700">
                Email Address <span className="text-red-500">*</span>
              </Label>
              <Input
                id="edit-user-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-user-phone" className="text-xs font-semibold text-gray-700">
                Phone Number
              </Label>
              <Input
                id="edit-user-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +251911234567"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-gray-700">
              Highest Qualification
            </Label>
            <SearchableSelect
              options={qualificationOptions}
              value={highestQualification}
              onChange={(val) => setHighestQualification(val)}
              placeholder="Select highest qualification..."
              searchPlaceholder="Search qualification..."
              size="sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-gray-700">
              Thematic Area
            </Label>
            <SearchableSelect
              options={thematicOptions}
              value={thematicAreaName}
              onChange={(val) => setThematicAreaName(val)}
              placeholder="Select thematic area..."
              searchPlaceholder="Search thematic area..."
              size="sm"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="edit-user-password" className="text-xs font-semibold text-gray-700">
                Reset Password (Optional)
              </Label>
              <span className="text-[11px] text-gray-500">Leave blank to keep current</span>
            </div>
            <div className="relative">
              <Input
                id="edit-user-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter new password (min 8 characters)..."
                autoComplete="new-password"
                className="pr-9"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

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
              className="h-9 text-xs bg-[#194611] hover:bg-[#12330c] text-white font-semibold"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Saving Changes...
                </>
              ) : (
                "Save Changes"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
