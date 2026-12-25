"use client";

import React, { useState, useRef, useEffect, useMemo, useId, useCallback } from "react";
import { createPortal } from "react-dom";
import { Search, ChevronDown, Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SearchableSelectOption {
  value: string;
  label: string;
  description?: string;
}

export interface SearchableSelectProps {
  id?: string;
  name?: string;
  options: readonly (SearchableSelectOption | string)[] | (SearchableSelectOption | string)[];
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  error?: boolean | string;
  clearable?: boolean;
  className?: string;
  containerClassName?: string;
  dropdownClassName?: string;
  size?: "sm" | "default" | "lg";
  "aria-label"?: string;
}

export function SearchableSelect({
  id,
  name,
  options,
  value,
  onChange,
  placeholder = "Select an option...",
  searchPlaceholder = "Search options...",
  emptyMessage = "No options found",
  disabled = false,
  error = false,
  clearable = false,
  className,
  containerClassName,
  dropdownClassName,
  size = "default",
  "aria-label": ariaLabel,
}: SearchableSelectProps) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [usePortal, setUsePortal] = useState(false);
  const [portalCoords, setPortalCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listboxRef = useRef<HTMLUListElement>(null);

  // Normalize options into { value, label, description? } and deduplicate by value
  const normalizedOptions = useMemo<SearchableSelectOption[]>(() => {
    const seen = new Set<string>();
    const result: SearchableSelectOption[] = [];
    for (const opt of options) {
      const item = typeof opt === "string" ? { value: opt, label: opt } : opt;
      if (!seen.has(item.value)) {
        seen.add(item.value);
        result.push(item);
      }
    }
    return result;
  }, [options]);

  // Current selected option object
  const selectedOption = useMemo(() => {
    return normalizedOptions.find((opt) => opt.value === value) || null;
  }, [normalizedOptions, value]);

  // Filtered options based on search query
  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return normalizedOptions;
    return normalizedOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q))
    );
  }, [normalizedOptions, searchQuery]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const shouldOpenUpward = spaceBelow < 260 && rect.top > 260;
    const inDialog = Boolean(triggerRef.current.closest('[data-slot="dialog-content"]'));

    setOpenUpward(shouldOpenUpward);
    setUsePortal(!inDialog);
    setPortalCoords({
      top: shouldOpenUpward ? rect.top - 4 : rect.bottom + 4,
      left: rect.left,
      width: rect.width,
      openUpward: shouldOpenUpward,
    });
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as Node;
      if (
        containerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
      setSearchQuery("");
      setHighlightedIndex(-1);
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("touchstart", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [isOpen]);

  // Measure dropdown coordinates, flip direction, and focus search input on open
  useEffect(() => {
    if (isOpen) {
      updatePosition();

      // Find initial highlighted index (selected item or first item)
      const selectedIdx = normalizedOptions.findIndex((opt) => opt.value === value);
      setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);

      // Focus search input on next frame
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });

      const handleReposition = (event: Event) => {
        if (
          event.type === "scroll" &&
          dropdownRef.current &&
          event.target instanceof Node &&
          dropdownRef.current.contains(event.target)
        ) {
          return;
        }
        updatePosition();
      };

      window.addEventListener("scroll", handleReposition, true);
      window.addEventListener("resize", handleReposition);
      return () => {
        window.removeEventListener("scroll", handleReposition, true);
        window.removeEventListener("resize", handleReposition);
      };
    } else {
      setSearchQuery("");
      setHighlightedIndex(-1);
      setPortalCoords(null);
    }
  }, [isOpen, normalizedOptions, value, updatePosition]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (isOpen && highlightedIndex >= 0 && listboxRef.current) {
      const activeEl = listboxRef.current.children[highlightedIndex] as HTMLElement;
      if (activeEl && typeof activeEl.scrollIntoView === "function") {
        activeEl.scrollIntoView({ block: "nearest" });
      }
    }
  }, [highlightedIndex, isOpen]);

  const handleSelect = (val: string) => {
    onChange(val);
    setIsOpen(false);
    setSearchQuery("");
    setHighlightedIndex(-1);
    triggerRef.current?.focus();
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("");
    setSearchQuery("");
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    switch (e.key) {
      case "Escape":
        e.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
        break;
      case "ArrowDown":
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev < filteredOptions.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredOptions.length - 1
        );
        break;
      case "Enter":
        e.preventDefault();
        if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
          handleSelect(filteredOptions[highlightedIndex].value);
        }
        break;
      case "Tab":
        setIsOpen(false);
        break;
      default:
        break;
    }
  };

  const isInvalid = Boolean(error);

  // Size configurations
  const sizeClasses = {
    sm: "h-8 px-2.5 text-xs",
    default: "h-9 px-3 text-sm",
    lg: "h-10 px-3.5 text-sm",
  }[size];

  return (
    <div
      ref={containerRef}
      className={cn("relative w-full text-left", containerClassName)}
      onKeyDown={handleKeyDown}
    >
      {/* Hidden input for form submission integration */}
      {name && (
        <input
          type="hidden"
          name={name}
          value={value || ""}
          disabled={disabled}
        />
      )}

      {/* Dropdown Trigger */}
      <button
        ref={triggerRef}
        id={selectId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel || placeholder}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        className={cn(
          "w-full flex items-center justify-between rounded-lg border bg-white text-left transition-colors duration-150 outline-none select-none",
          "focus-visible:ring-2 focus-visible:ring-[#194611]/30 focus-visible:border-[#194611]",
          sizeClasses,
          isInvalid
            ? "border-red-400 focus-visible:border-red-500 focus-visible:ring-red-200"
            : isOpen
            ? "border-[#194611] ring-2 ring-[#194611]/20"
            : "border-gray-300 hover:border-gray-400",
          disabled && "opacity-50 cursor-not-allowed bg-gray-50",
          className
        )}
      >
        <span
          className={cn(
            "flex-1 min-w-0 truncate block pr-2",
            selectedOption ? "text-gray-900 font-normal" : "text-gray-400"
          )}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>

        <div className="flex items-center gap-1 shrink-0 text-gray-400">
          {clearable && selectedOption && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              onClick={handleClear}
              aria-label="Clear selection"
              className="p-0.5 rounded hover:bg-gray-100 hover:text-gray-600 transition cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown
            className={cn(
              "h-4 w-4 transition-transform duration-200",
              isOpen && "transform rotate-180 text-gray-600"
            )}
          />
        </div>
      </button>

      {/* Dropdown Menu */}
      {isOpen && (() => {
        const dropdownElement = (
          <div
            ref={dropdownRef}
            onKeyDown={handleKeyDown}
            style={
              usePortal && portalCoords
                ? {
                    position: "fixed",
                    top: portalCoords.top,
                    left: portalCoords.left,
                    width: portalCoords.width,
                    transform: portalCoords.openUpward ? "translateY(-100%)" : undefined,
                    zIndex: 9999,
                  }
                : undefined
            }
            className={cn(
              "rounded-lg border border-gray-200 dark:border-[#2e3a35] bg-white dark:bg-[#222b27] shadow-xl animate-in fade-in-0 zoom-in-95 duration-100",
              !usePortal &&
                cn(
                  "absolute z-50 left-0 right-0",
                  openUpward ? "bottom-full mb-1 origin-bottom" : "top-full mt-1 origin-top"
                ),
              usePortal && (portalCoords?.openUpward ? "origin-bottom" : "origin-top"),
              dropdownClassName
            )}
          >
            {/* Search Box Header */}
            <div className="p-2 border-b border-gray-100 dark:border-[#2e3a35] bg-gray-50/70 dark:bg-[#1d2421] rounded-t-lg">
              <div className="relative flex items-center">
                <Search className="absolute left-2.5 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setHighlightedIndex(0);
                  }}
                  placeholder={searchPlaceholder}
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-[#171d1b] border border-gray-200 dark:border-[#2e3a35] rounded-md outline-none text-gray-800 dark:text-slate-100 placeholder:text-gray-400 focus:border-[#194611] focus:ring-1 focus:ring-[#194611]"
                  onClick={(e) => e.stopPropagation()}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSearchQuery("");
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-2 text-gray-400 hover:text-gray-600 p-0.5 rounded"
                    aria-label="Clear search"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Options List */}
            <ul
              ref={listboxRef}
              role="listbox"
              tabIndex={-1}
              className="max-h-56 overflow-y-auto p-1 text-xs divide-y-0"
              aria-label={placeholder}
            >
              {filteredOptions.length === 0 ? (
                <li className="py-4 px-3 text-center text-xs text-gray-500">
                  {searchQuery ? `No options matching "${searchQuery}"` : emptyMessage}
                </li>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIndex;

                  return (
                    <li
                      key={`${opt.value}-${idx}`}
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(opt.value)}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      className={cn(
                        "flex items-center justify-between px-2.5 py-2 rounded-md cursor-pointer transition-colors duration-100",
                        isSelected
                          ? "bg-green-50 dark:bg-emerald-500/20 text-[#194611] dark:text-[#6ee7b7] font-medium"
                          : isHighlighted
                          ? "bg-gray-100 dark:bg-[#2c3833] text-gray-900 dark:text-white"
                          : "text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-[#29342f]"
                      )}
                    >
                      <div className="flex flex-col pr-2">
                        <span className="truncate">{opt.label}</span>
                        {opt.description && (
                          <span className="text-[10px] text-gray-400 mt-0.5 line-clamp-1">
                            {opt.description}
                          </span>
                        )}
                      </div>
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 text-[#194611] dark:text-[#6ee7b7] shrink-0" />
                      )}
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        );

        if (usePortal && portalCoords && typeof document !== "undefined") {
          return createPortal(dropdownElement, document.body);
        }
        return dropdownElement;
      })()}
    </div>
  );
}
