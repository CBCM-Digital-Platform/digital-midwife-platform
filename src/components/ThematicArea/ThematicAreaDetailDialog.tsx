"use client";

import React from "react";
import { ModalWrapper } from "@/components/common/ModalWrapper";
import { Button } from "@/components/ui/button";
import type { ThematicArea } from "@/types/thematic-area";
import {
  Layers,
  Award,
  BookOpen,
  Calendar,
} from "lucide-react";

interface ThematicAreaDetailDialogProps {
  thematicArea: ThematicArea | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditClick: (area: ThematicArea) => void;
}

export function ThematicAreaDetailDialog({
  thematicArea,
  open,
  onOpenChange,
  onEditClick,
}: ThematicAreaDetailDialogProps) {
  if (!thematicArea) return null;

  return (
    <ModalWrapper
      open={open}
      onOpenChange={onOpenChange}
      title={
        <div className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-[#194611]" />
          <span>Thematic Area Profile</span>
        </div>
      }
      description="Thematic area and curriculum overview"
      maxWidth="sm:max-w-[560px]"
    >
      <div className="space-y-4">
        {/* Header Card */}
        <div className="flex items-start justify-between gap-3 p-4 rounded-xl bg-gray-50/75 border border-gray-100">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-gray-900 leading-snug">
              {thematicArea.name}
            </h3>
          </div>
        </div>

        {/* Modules & Checklists Metric Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-lg border border-gray-100 bg-white">
            <div className="flex items-center gap-1.5 text-gray-500 font-medium">
              <BookOpen className="h-3.5 w-3.5 text-[#194611]" />
              Learning Modules
            </div>
            <div className="text-base font-bold text-gray-900 mt-1">
              {thematicArea.modulesCount ?? 0}{" "}
              {(thematicArea.modulesCount ?? 0) === 1 ? "Module" : "Modules"}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-gray-100 bg-white">
            <div className="flex items-center gap-1.5 text-gray-500 font-medium">
              <Award className="h-3.5 w-3.5 text-[#194611]" />
              Practical Checklists
            </div>
            <div className="text-base font-bold text-gray-900 mt-1">
              {thematicArea.competenciesCount ?? 0}{" "}
              {(thematicArea.competenciesCount ?? 0) === 1 ? "Checklist" : "Checklists"}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-gray-100 bg-white col-span-2 sm:col-span-1">
            <div className="flex items-center gap-1.5 text-gray-500 font-medium">
              <Calendar className="h-3.5 w-3.5 text-gray-400" />
              Thematic Area ID
            </div>
            <div className="text-xs font-semibold text-gray-900 mt-1 truncate">
              {thematicArea.createdAt
                ? new Date(thematicArea.createdAt).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "short",
                  })
                : `#${thematicArea.id}`}
            </div>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-9 text-xs"
          >
            Close
          </Button>
          <Button
            type="button"
            onClick={() => {
              onOpenChange(false);
              onEditClick(thematicArea);
            }}
            className="h-9 text-xs bg-[#194611] hover:bg-[#12330c] text-white"
          >
            Edit Details
          </Button>
        </div>
      </div>
    </ModalWrapper>
  );
}
