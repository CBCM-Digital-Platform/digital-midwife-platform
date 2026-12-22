"use client";

import React, { useState, useMemo, useEffect } from "react";
import { ColumnDef } from "@tanstack/react-table";
import {
  Layers,
  Plus,
  Eye,
  Edit2,
  CheckCircle2,
  AlertCircle,
  X,
  BookOpen,
  Award,
  Trash2,
} from "lucide-react";
import { DataTable } from "@/components/common/DataTable";
import { StatCard } from "@/components/common/StatCard";
import { ActionMenu, ActionMenuItem } from "@/components/common/ActionMenu";
import { PageHeader } from "@/components/common/PageHeader";
import { ThematicAreaFormDialog } from "@/components/ThematicArea/ThematicAreaFormDialog";
import { ThematicAreaDetailDialog } from "@/components/ThematicArea/ThematicAreaDetailDialog";
import {
  deleteThematicArea,
  getStoredAreas,
} from "@/services/thematic-areas.service";
import type { ThematicArea } from "@/types/thematic-area";
import { cn } from "@/lib/utils";

interface ThematicAreasTableClientProps {
  initialThematicAreas: ThematicArea[];
}

export function ThematicAreasTableClient({
  initialThematicAreas,
}: ThematicAreasTableClientProps) {
  const [areas, setAreas] = useState<ThematicArea[]>(initialThematicAreas);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedAreaForEdit, setSelectedAreaForEdit] = useState<ThematicArea | null>(null);
  const [selectedAreaForDetail, setSelectedAreaForDetail] = useState<ThematicArea | null>(null);
  const [toastMessage, setToastMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Merge only locally created custom mock areas if present (never overwrite live backend counts)
  useEffect(() => {
    const stored = getStoredAreas();
    if (stored && stored.length > 0) {
      setAreas((prev) => {
        const prevIds = new Set(prev.map((a) => a.id));
        const localCustomItems = stored.filter(
          (a) => a.id.startsWith("ta-") && !prevIds.has(a.id)
        );
        if (localCustomItems.length > 0) {
          return [...localCustomItems, ...prev];
        }
        return prev;
      });
    }
  }, []);

  // Auto-dismiss toast notification after 4 seconds
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => {
      setToastMessage(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const handleCreated = (newArea: ThematicArea) => {
    setAreas((prev) => [newArea, ...prev]);
    setToastMessage({
      type: "success",
      text: `Thematic area "${newArea.name}" was successfully registered.`,
    });
  };

  const handleUpdated = (updatedArea: ThematicArea) => {
    setAreas((prev) =>
      prev.map((a) => (a.id === updatedArea.id ? updatedArea : a))
    );
    setToastMessage({
      type: "success",
      text: `Thematic area "${updatedArea.name}" was successfully updated.`,
    });
  };

  const handleDelete = async (area: ThematicArea) => {
    if (!confirm(`Are you sure you want to delete thematic area "${area.name}"?`)) {
      return;
    }
    try {
      await deleteThematicArea(area.id);
      setAreas((prev) => prev.filter((a) => a.id !== area.id));
      setToastMessage({
        type: "success",
        text: `Thematic area "${area.name}" was successfully removed.`,
      });
    } catch (err: any) {
      setToastMessage({
        type: "error",
        text: err?.message || "Failed to delete thematic area.",
      });
    }
  };

  const filteredData = areas;

  // Table Column Definitions
  const columns = useMemo<ColumnDef<ThematicArea>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Thematic Area Name",
        cell: ({ row }) => {
          const area = row.original;
          return (
            <div className="flex items-center gap-2.5 max-w-[320px]">
              <div className="h-8 w-8 rounded-lg bg-emerald-50 border border-emerald-200 text-[#194611] flex items-center justify-center shrink-0 font-bold text-xs">
                <Layers className="h-4 w-4" />
              </div>
              <span className="font-semibold text-gray-900 truncate text-xs" title={area.name}>
                {area.name}
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: "modulesCount",
        header: "Modules",
        cell: ({ row }) => {
          const count = row.original.modulesCount ?? 0;
          return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 whitespace-nowrap">
              <BookOpen className="h-3.5 w-3.5 text-gray-400" />
              {count}
            </span>
          );
        },
      },
      {
        accessorKey: "competenciesCount",
        header: "Checklists",
        cell: ({ row }) => {
          const count = row.original.competenciesCount ?? 0;
          return (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 whitespace-nowrap">
              <Award className="h-3.5 w-3.5 text-gray-400" />
              {count}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => {
          const area = row.original;
          const actionItems: ActionMenuItem[] = [
            {
              label: "View Area Details",
              icon: <Eye className="h-3.5 w-3.5" />,
              onClick: () => setSelectedAreaForDetail(area),
            },
            {
              label: "Edit Thematic Area",
              icon: <Edit2 className="h-3.5 w-3.5" />,
              onClick: () => setSelectedAreaForEdit(area),
            },
            {
              label: "Delete Thematic Area",
              icon: <Trash2 className="h-3.5 w-3.5 text-red-600" />,
              variant: "destructive",
              onClick: () => handleDelete(area),
            },
          ];

          return <ActionMenu items={actionItems} />;
        },
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title="Clinical Thematic Areas"
        description="Manage thematic areas, modules, and competency checklists."
      />

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Thematic Areas"
          value={areas.length}
          subtext="Total thematic areas"
          icon={Layers}
          iconColor="text-[#194611]"
          iconBgColor="bg-green-50"
        />
        <StatCard
          title="Learning Modules"
          value={areas.reduce((sum, a) => sum + (a.modulesCount ?? 0), 0)}
          subtext="Across thematic areas"
          icon={BookOpen}
          iconColor="text-blue-600"
          iconBgColor="bg-blue-50"
        />
        <StatCard
          title="Checklists"
          value={areas.reduce((sum, a) => sum + (a.competenciesCount ?? 0), 0)}
          subtext="Competency checklists"
          icon={Award}
          iconColor="text-amber-600"
          iconBgColor="bg-amber-50"
        />
        <StatCard
          title="Active Thematic Areas"
          value={areas.filter((a) => (a.modulesCount ?? 0) > 0).length}
          subtext="With learning modules"
          icon={CheckCircle2}
          iconColor="text-emerald-600"
          iconBgColor="bg-emerald-50"
        />
      </div>

      {/* Toast Feedback Notification Banner */}
      {toastMessage && (
        <div
          className={cn(
            "p-3.5 rounded-xl border flex items-center justify-between text-xs font-medium shadow-xs transition-all animate-in fade-in slide-in-from-top-1",
            toastMessage.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          )}
        >
          <div className="flex items-center gap-2">
            {toastMessage.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-gray-400 hover:text-gray-700 transition cursor-pointer"
            aria-label="Dismiss toast"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main TanStack Data Table */}
      <DataTable
        columns={columns}
        data={filteredData}
        onRowClick={(area) => setSelectedAreaForDetail(area)}
        searchPlaceholder="Search thematic areas by name..."
        emptyMessage="No thematic areas found matching your filter criteria."
        actions={
          <button
            type="button"
            onClick={() => setIsAddOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold rounded-lg shadow-xs transition cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>New Thematic Area</span>
          </button>
        }
      />

      {/* Add Thematic Area Dialog */}
      <ThematicAreaFormDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        existingAreas={areas}
        onSuccess={handleCreated}
      />

      {/* Edit Thematic Area Dialog */}
      {selectedAreaForEdit && (
        <ThematicAreaFormDialog
          open={!!selectedAreaForEdit}
          onOpenChange={(open) => !open && setSelectedAreaForEdit(null)}
          thematicArea={selectedAreaForEdit}
          existingAreas={areas}
          onSuccess={handleUpdated}
        />
      )}

      {/* Detail / View Profile Dialog */}
      <ThematicAreaDetailDialog
        thematicArea={selectedAreaForDetail}
        open={!!selectedAreaForDetail}
        onOpenChange={(open) => !open && setSelectedAreaForDetail(null)}
        onEditClick={(area) => setSelectedAreaForEdit(area)}
      />
    </div>
  );
}
