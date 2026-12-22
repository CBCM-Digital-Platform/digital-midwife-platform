"use client";

import React, { useRef, useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  CheckCircle2,
  Edit2,
  Eye,
  Loader2,
  MoreVertical,
  XCircle,
} from "lucide-react";
import { ClinicalUser } from "@/types/user";

interface UserActionMenuProps {
  user: ClinicalUser;
  isOpen: boolean;
  isUpdating: boolean;
  onToggle: () => void;
  onClose: () => void;
  onOpenDetail: (user: ClinicalUser) => void;
  onEditUser?: (user: ClinicalUser) => void;
  onUpdateStatus: (user: ClinicalUser, newStatus: string) => void;
  onConfirmStatusAction: (user: ClinicalUser, targetStatus: "inactive" | "suspended") => void;
}

interface MenuCoords {
  top: number;
  right: number;
  openUpward: boolean;
}

export function UserActionMenu({
  user,
  isOpen,
  isUpdating,
  onToggle,
  onClose,
  onOpenDetail,
  onEditUser,
  onUpdateStatus,
  onConfirmStatusAction,
}: UserActionMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedMenuHeight = 200;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedMenuHeight && rect.top > estimatedMenuHeight;

    setCoords({
      top: openUpward ? Math.max(8, rect.top - 4) : Math.min(window.innerHeight - 8, rect.bottom + 4),
      right: Math.max(8, window.innerWidth - rect.right),
      openUpward,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    const handleScrollOrResize = () => onClose();

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen, onClose, updatePosition]);

  const menuPortal =
    isOpen && coords && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            role="menu"
            data-prevent-row-click="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: coords.top,
              right: coords.right,
              transform: coords.openUpward ? "translateY(-100%)" : undefined,
              zIndex: 9999,
            }}
            className="w-44 rounded-xl bg-white shadow-xl border border-gray-200 py-1 divide-y divide-gray-100 animate-in fade-in zoom-in-95 duration-100"
          >
            <div className="py-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  onOpenDetail(user);
                }}
                className="w-full text-left px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-2 transition cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5 text-gray-500" />
                <span>View Profile</span>
              </button>
              {onEditUser && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onClose();
                    onEditUser(user);
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-2 transition cursor-pointer"
                >
                  <Edit2 className="h-3.5 w-3.5 text-gray-500" />
                  <span>Edit Profile</span>
                </button>
              )}
            </div>

            <div className="py-1">
              <div className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Change Status
              </div>
              <button
                type="button"
                role="menuitem"
                disabled={user.status === "active"}
                onClick={() => onUpdateStatus(user, "active")}
                className={`w-full text-left px-3.5 py-1.5 text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                  user.status === "active"
                    ? "text-emerald-700 bg-emerald-50 font-semibold"
                    : "text-gray-700 hover:bg-emerald-50 hover:text-emerald-700"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>Set Active</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={user.status === "inactive"}
                onClick={() => {
                  onClose();
                  onConfirmStatusAction(user, "inactive");
                }}
                className={`w-full text-left px-3.5 py-1.5 text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                  user.status === "inactive"
                    ? "text-gray-700 bg-gray-100 font-semibold"
                    : "text-gray-700 hover:bg-gray-100"
                }`}
              >
                <XCircle className="h-3.5 w-3.5 text-gray-500" />
                <span>Set Inactive</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={(user.status as string) === "suspended"}
                onClick={() => {
                  onClose();
                  onConfirmStatusAction(user, "suspended");
                }}
                className={`w-full text-left px-3.5 py-1.5 text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                  (user.status as string) === "suspended"
                    ? "text-red-700 bg-red-50 font-semibold"
                    : "text-gray-700 hover:bg-red-50 hover:text-red-700"
                }`}
              >
                <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                <span>Set Suspended</span>
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div
      className="relative inline-block text-left"
      data-prevent-row-click="true"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        disabled={isUpdating}
        className={`p-1.5 rounded-lg border transition cursor-pointer ${
          isOpen
            ? "bg-gray-100 border-gray-300 text-gray-800"
            : "border-transparent hover:bg-gray-100 text-gray-400 hover:text-gray-700"
        }`}
        aria-label="Row options"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        title="Actions"
      >
        {isUpdating ? (
          <Loader2 className="h-4 w-4 animate-spin text-[#194611]" />
        ) : (
          <MoreVertical className="h-4 w-4" />
        )}
      </button>

      {menuPortal}
    </div>
  );
}
