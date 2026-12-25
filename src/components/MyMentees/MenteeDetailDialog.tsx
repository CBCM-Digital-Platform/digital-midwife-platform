"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  MessageSquare,
  Phone,
  XCircle,
} from "lucide-react";
import type { MyMentee } from "@/types/my-mentee";
import type { MentorAssessment } from "@/types/mentor-assessment";
import {
  AssessmentStatusBadge,
  CompetencyBadge,
  MenteeAvatar,
  formatSessionDate,
} from "./MenteeParts";
import { getUserById } from "@/services/users.service";
import { cn } from "@/lib/utils";

interface MenteeDetailDialogProps {
  mentee: MyMentee | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenAssessment?: (assessment: MentorAssessment, mentee: MyMentee) => void;
}

export function MenteeDetailDialog({
  mentee,
  open,
  onOpenChange,
  onOpenAssessment,
}: MenteeDetailDialogProps) {
  const [freshEmail, setFreshEmail] = useState<string | undefined>(mentee?.email);
  const [freshPhone, setFreshPhone] = useState<string | undefined>(mentee?.phone);
  const [freshTitle, setFreshTitle] = useState<string | undefined>(mentee?.title);

  useEffect(() => {
    if (!open || !mentee?.id) return;
    setFreshEmail(mentee.email);
    setFreshPhone(mentee.phone);
    setFreshTitle(mentee.title);

    let active = true;
    getUserById(String(mentee.id), mentee.facilityId)
      .then((user) => {
        if (!active || !user) return;
        if (user.email) setFreshEmail(user.email);
        if (user.phone && user.phone.toLowerCase() !== "not specified") {
          setFreshPhone(user.phone);
        }
        if (
          user.highestQualification &&
          user.highestQualification.toLowerCase() !== "not specified"
        ) {
          setFreshTitle(user.highestQualification);
        }
      })
      .catch(() => {
        // Mentors may rely on cohort data when /users/{id} is restricted
      });

    return () => {
      active = false;
    };
  }, [open, mentee]);

  if (!mentee) return null;

  const assigned = mentee.assignedAssessment ?? null;
  const messagingHref = `/messaging?userId=${String(mentee.id).replace(/\D/g, "") || mentee.id}&name=${encodeURIComponent(mentee.name)}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-lg sm:max-w-lg bg-white p-0 rounded-2xl shadow-xl overflow-hidden gap-0">
        <DialogHeader className="px-6 pt-5 pb-4 border-b border-gray-100 bg-gray-50/70">
          <div className="flex items-start gap-3.5 pr-6">
            <MenteeAvatar
              name={mentee.name}
              avatarUrl={mentee.avatarUrl}
              className="h-12 w-12 shrink-0 ring-2 ring-emerald-500/15"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <DialogTitle className="text-base font-bold text-gray-900 truncate">
                  {mentee.name}
                </DialogTitle>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                    mentee.active
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-gray-100 text-gray-600 border-gray-200"
                  )}
                >
                  {mentee.active ? (
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <XCircle className="h-3 w-3 text-gray-500" />
                  )}
                  {mentee.active ? "Active" : "Inactive"}
                </span>
              </div>
              <DialogDescription className="text-xs text-gray-500 mt-0.5">
                {freshTitle || mentee.title || "Resident Midwife"}
              </DialogDescription>
              <div className="mt-2">
                <CompetencyBadge level={mentee.level} />
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="px-6 py-4 space-y-4 text-xs">
          {/* Facility & Contact Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-gray-100 bg-gray-50/70 p-3 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-[#194611]" />
                Facility
              </p>
              <p className="font-semibold text-gray-900 truncate">{mentee.facility}</p>
            </div>

            <div className="rounded-lg border border-gray-100 bg-gray-50/70 p-3 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#194611]" />
                Last Session
              </p>
              <p className="font-semibold text-gray-900 flex items-center gap-2">
                <span>{formatSessionDate(mentee.lastSession)}</span>
                {mentee.overdue && (
                  <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-semibold">
                    Follow-up due
                  </span>
                )}
              </p>
            </div>

            {freshEmail && (
              <div className="rounded-lg border border-gray-100 bg-gray-50/70 p-3 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-[#194611]" />
                  Email
                </p>
                <p className="font-medium text-gray-900 truncate">{freshEmail}</p>
              </div>
            )}

            {freshPhone && (
              <div className="rounded-lg border border-gray-100 bg-gray-50/70 p-3 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-[#194611]" />
                  Phone Contact
                </p>
                <p className="font-medium text-gray-900">{freshPhone}</p>
              </div>
            )}
          </div>

          {/* Assigned Assessment Summary */}
          <div className="rounded-xl border border-gray-200 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-[#194611]" />
                Active Assessment
              </p>
              {assigned && <AssessmentStatusBadge assessment={assigned} />}
            </div>

            {assigned ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-gray-900 truncate">
                    {assigned.type}
                  </p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {assigned.scorePct !== null && assigned.scorePct !== undefined
                      ? `Score: ${Math.round(assigned.scorePct)}%`
                      : assigned.dueDate || assigned.date
                        ? `Due ${formatSessionDate(assigned.dueDate || assigned.date)}`
                        : "In progress"}
                  </p>
                </div>
                {onOpenAssessment && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenAssessment(assigned, mentee);
                    }}
                    className="h-8 text-xs font-semibold border-[#194611]/30 text-[#194611] hover:bg-emerald-50 cursor-pointer"
                  >
                    View Assessment
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-xs text-gray-500">
                No active assessment linked yet.
              </p>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-gray-50/70 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link
              href={messagingHref}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#194611] hover:bg-[#13360d] px-3.5 py-2 text-xs font-semibold text-white transition"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Message
            </Link>
            <Link
              href={`/sessions`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 px-3.5 py-2 text-xs font-semibold text-gray-700 transition"
            >
              <Calendar className="h-3.5 w-3.5 text-[#194611]" />
              Sessions
            </Link>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-8 text-xs cursor-pointer"
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
