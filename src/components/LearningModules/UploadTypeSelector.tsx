"use client";

import React from "react";
import {
  ExternalLink,
  FileText,
  Headphones,
  Presentation,
  Video,
} from "lucide-react";
import type { UploadResourceChoice } from "@/services/resources.service";
import { cn } from "@/lib/utils";

interface UploadTypeOptionConfig {
  id: UploadResourceChoice;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconText: string;
}

const UPLOAD_TYPE_OPTIONS: Record<UploadResourceChoice, UploadTypeOptionConfig> = {
  pdf: {
    id: "pdf",
    label: "PDF Document",
    hint: ".pdf files",
    icon: FileText,
    iconBg: "bg-red-50",
    iconText: "text-red-700",
  },
  presentation: {
    id: "presentation",
    label: "Presentation",
    hint: ".ppt, .pptx, .odp",
    icon: Presentation,
    iconBg: "bg-amber-50",
    iconText: "text-amber-700",
  },
  video: {
    id: "video",
    label: "Video File",
    hint: ".mp4, .webm, .mov",
    icon: Video,
    iconBg: "bg-purple-50",
    iconText: "text-purple-700",
  },
  audio: {
    id: "audio",
    label: "Audio",
    hint: ".mp3, .wav, .m4a",
    icon: Headphones,
    iconBg: "bg-sky-50",
    iconText: "text-sky-700",
  },
  link: {
    id: "link",
    label: "Video Link",
    hint: "YouTube / URL",
    icon: ExternalLink,
    iconBg: "bg-emerald-50",
    iconText: "text-emerald-700",
  },
};

export interface UploadTypeSelectorProps {
  value: UploadResourceChoice;
  onChange: (choice: UploadResourceChoice) => void;
  allowedChoices: UploadResourceChoice[];
  label?: string;
  required?: boolean;
  compact?: boolean;
}

export function UploadTypeSelector({
  value,
  onChange,
  allowedChoices,
  label = "Type",
  required = true,
  compact = false,
}: UploadTypeSelectorProps) {
  const options = allowedChoices.map((id) => UPLOAD_TYPE_OPTIONS[id]);

  return (
    <div className="space-y-2">
      <label className="text-xs font-bold text-gray-800 block">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      <div
        className={cn(
          "grid gap-2",
          options.length <= 2
            ? "grid-cols-1 sm:grid-cols-2"
            : options.length === 5
            ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
            : "grid-cols-2 sm:grid-cols-4"
        )}
      >
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              className={cn(
                "rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-2.5",
                compact ? "p-2.5" : "p-3",
                active
                  ? "border-[#194611] bg-emerald-50/70 shadow-2xs"
                  : "border-gray-200 bg-white hover:border-gray-300"
              )}
            >
              <div
                className={cn(
                  "rounded-lg flex items-center justify-center shrink-0",
                  compact ? "w-7 h-7" : "w-8 h-8",
                  opt.iconBg,
                  opt.iconText
                )}
              >
                <Icon className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-gray-900 leading-tight truncate">
                  {opt.label}
                </div>
                <div className="text-[10px] text-gray-500 mt-0.5 truncate">
                  {opt.hint}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
