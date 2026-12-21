"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Ban, GraduationCap, Loader2, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { deleteAssignment, unassignAssignment } from "@/services/assignments.service";
import type { Person } from "@/types/assignment";
import Avatar from "./Avatar";

interface AssignmentMenteeItem extends Person {
  facility?: string;
  assignmentId?: string;
  backendStatus?: string;
}

interface AssignmentActionsClientProps {
  fallbackAssignmentId: string;
  mentees: AssignmentMenteeItem[];
}

export default function AssignmentActionsClient({
  fallbackAssignmentId,
  mentees,
}: AssignmentActionsClientProps) {
  const router = useRouter();
  const [items, setItems] = useState<AssignmentMenteeItem[]>(mentees);
  const [target, setTarget] = useState<{
    assignmentId: string;
    menteeName: string;
    mode: "delete" | "unassign";
  } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requiresUnassign, setRequiresUnassign] = useState(false);

  const handleConfirm = async (overrideMode?: "delete" | "unassign") => {
    if (!target) return;
    const mode = overrideMode ?? target.mode;
    setIsProcessing(true);
    setErrorMsg(null);
    try {
      if (mode === "delete") {
        await deleteAssignment(target.assignmentId);
        const remaining = items.filter(
          (m) => (m.assignmentId || fallbackAssignmentId) !== target.assignmentId
        );
        setTarget(null);
        setRequiresUnassign(false);
        if (remaining.length === 0) {
          router.push("/assignments");
          router.refresh();
          return;
        }
        setItems(remaining);
        router.refresh();
      } else {
        await unassignAssignment(target.assignmentId);
        setItems((prev) =>
          prev.map((m) =>
            (m.assignmentId || fallbackAssignmentId) === target.assignmentId
              ? { ...m, backendStatus: "cancelled" }
              : m
          )
        );
        setTarget(null);
        setRequiresUnassign(false);
        router.refresh();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Action failed.";
      setErrorMsg(msg);
      const httpStatus = (err as { status?: number })?.status;
      if (
        mode === "delete" &&
        (httpStatus === 409 ||
          msg.toLowerCase().includes("encounter") ||
          msg.toLowerCase().includes("unassign"))
      ) {
        setRequiresUnassign(true);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <>
      <div className="mt-5 space-y-3">
        {items.map((mentee) => {
          const aid = mentee.assignmentId || fallbackAssignmentId;
          const isCancelled =
            mentee.backendStatus === "cancelled" || mentee.backendStatus === "unassigned";
          return (
            <div
              key={`${mentee.id}-${aid}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50/60 p-3.5 transition hover:bg-gray-50"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  person={mentee}
                  className="size-11 text-xs shrink-0 ring-2 ring-emerald-500/10"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-gray-900 truncate">
                    {mentee.name}
                  </p>
                  <p className="text-xs text-gray-500 truncate mt-0.5">
                    {mentee.subtitle || "Resident Midwife"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                    isCancelled
                      ? "bg-gray-100 text-gray-600 border-gray-200"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  }`}
                >
                  <GraduationCap className="size-3" />
                  {isCancelled ? "Unassigned" : "In Training"}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setRequiresUnassign(false);
                    setTarget({
                      assignmentId: aid,
                      menteeName: mentee.name,
                      mode: "delete",
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 transition cursor-pointer"
                  title={`Delete assignment #${aid}`}
                >
                  <Trash2 className="size-3" />
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <AlertDialog
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open && !isProcessing) {
            setTarget(null);
            setErrorMsg(null);
            setRequiresUnassign(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {target?.mode === "unassign" || requiresUnassign
                ? "Unassign Mentor–Mentee Pair"
                : "Delete Assignment"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {requiresUnassign ? (
                <>
                  This assignment for{" "}
                  <span className="font-semibold text-gray-900">{target?.menteeName}</span>{" "}
                  has recorded clinical encounters and cannot be permanently deleted. You can unassign (cancel) it instead.
                </>
              ) : (
                <>
                  Are you sure you want to permanently delete the assignment for{" "}
                  <span className="font-semibold text-gray-900">{target?.menteeName}</span>?
                  Only assignments with no recorded clinical encounters can be deleted.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              <AlertTriangle className="size-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isProcessing}>Cancel</AlertDialogCancel>
            {requiresUnassign ? (
              <AlertDialogAction
                disabled={isProcessing}
                onClick={(e) => {
                  e.preventDefault();
                  void handleConfirm("unassign");
                }}
                className="bg-amber-600 hover:bg-amber-700 text-white"
              >
                {isProcessing ? (
                  <Loader2 className="size-3.5 animate-spin mr-1.5" />
                ) : (
                  <Ban className="size-3.5 mr-1.5" />
                )}
                Unassign Pair
              </AlertDialogAction>
            ) : (
              <AlertDialogAction
                disabled={isProcessing}
                onClick={(e) => {
                  e.preventDefault();
                  void handleConfirm("delete");
                }}
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {isProcessing ? "Deleting..." : "Delete Assignment"}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
