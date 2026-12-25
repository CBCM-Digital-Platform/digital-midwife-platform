"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ActionMenuItem {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: "default" | "destructive";
  disabled?: boolean;
}

export interface ActionMenuProps {
  items: ActionMenuItem[];
  align?: "left" | "right";
  className?: string;
  triggerAriaLabel?: string;
}

interface MenuCoords {
  top: number;
  left?: number;
  right?: number;
  openUpward: boolean;
}

export function ActionMenu({
  items,
  align = "right",
  className,
  triggerAriaLabel = "Row actions",
}: ActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedMenuHeight = Math.min(320, items.length * 36 + 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedMenuHeight && rect.top > estimatedMenuHeight;

    setCoords({
      top: openUpward ? Math.max(8, rect.top - 4) : Math.min(window.innerHeight - 8, rect.bottom + 4),
      left: align === "left" ? Math.max(8, rect.left) : undefined,
      right: align === "right" ? Math.max(8, window.innerWidth - rect.right) : undefined,
      openUpward,
    });
  }, [align, items.length]);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    function handleClickOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    function handleScrollOrResize() {
      setIsOpen(false);
    }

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
  }, [isOpen, updatePosition]);

  const menuContent =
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
              left: coords.left,
              right: coords.right,
              transform: coords.openUpward ? "translateY(-100%)" : undefined,
              zIndex: 9999,
            }}
            className="min-w-[172px] rounded-lg border border-gray-200 dark:border-[#2e3a35] bg-white dark:bg-[#222b27] p-1 shadow-xl ring-1 ring-black/5 dark:ring-black/25 animate-in fade-in-0 zoom-in-95"
          >
            {items.map((item, index) => (
              <button
                key={index}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                  item.onClick();
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition cursor-pointer text-left",
                  item.variant === "destructive"
                    ? "text-red-600 hover:bg-red-50"
                    : "text-gray-700 hover:bg-gray-50 hover:text-gray-900",
                  item.disabled && "opacity-50 cursor-not-allowed pointer-events-none"
                )}
              >
                {item.icon && <span className="h-4 w-4 shrink-0">{item.icon}</span>}
                <span>{item.label}</span>
              </button>
            ))}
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
          setIsOpen((prev) => !prev);
        }}
        aria-label={triggerAriaLabel}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        className={cn(
          "flex items-center justify-center h-8 w-8 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition cursor-pointer",
          isOpen && "bg-gray-100 text-gray-900",
          className
        )}
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {menuContent}
    </div>
  );
}
