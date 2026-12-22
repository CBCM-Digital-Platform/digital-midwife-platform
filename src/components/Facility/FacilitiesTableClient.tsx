"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ColumnDef } from "@tanstack/react-table";
import {
  Building2,
  Plus,
  Edit2,
  MapPin,
  Trash2,
  CheckCircle2,
  Layers,
  AlertCircle,
  X,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { deleteFacility } from "@/services/facilities.service";
import { DataTable } from "@/components/common/DataTable";
import { StatCard } from "@/components/common/StatCard";
import { ActionMenu, ActionMenuItem } from "@/components/common/ActionMenu";
import { FacilityFormDialog } from "@/components/Facility/FacilityFormDialog";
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
import type { Facility } from "@/types/facility";
import { cn } from "@/lib/utils";

interface FacilitiesTableClientProps {
  initialFacilities: Facility[];
}

export function FacilitiesTableClient({
  initialFacilities,
}: FacilitiesTableClientProps) {
  const router = useRouter();
  const { isSuperAdmin } = useAuth();
  const [facilities, setFacilities] = useState<Facility[]>(initialFacilities);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedFacilityForEdit, setSelectedFacilityForEdit] = useState<Facility | null>(null);
  const [facilityToDelete, setFacilityToDelete] = useState<Facility | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [toastMessage, setToastMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Auto-dismiss toast notification after 4 seconds
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => {
      setToastMessage(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const handleCreated = (newFacility: Facility) => {
    setFacilities((prev) => [newFacility, ...prev]);
    setToastMessage({
      type: "success",
      text: `Facility "${newFacility.name}" was successfully registered.`,
    });
  };

  const handleUpdated = (updatedFacility: Facility) => {
    setFacilities((prev) =>
      prev.map((f) => (f.id === updatedFacility.id ? updatedFacility : f))
    );
    setToastMessage({
      type: "success",
      text: `Facility "${updatedFacility.name}" was successfully updated.`,
    });
  };

  const handleConfirmDelete = async () => {
    if (!facilityToDelete) return;
    setIsDeleting(true);
    try {
      await deleteFacility(facilityToDelete.id);
      setFacilities((prev) => prev.filter((f) => f.id !== facilityToDelete.id));
      setToastMessage({
        type: "success",
        text: `Facility "${facilityToDelete.name}" was permanently deleted.`,
      });
      setFacilityToDelete(null);
      router.refresh();
    } catch (err: unknown) {
      setToastMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Unable to delete facility. Remove linked users, cycles, or assignments first.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const typeOptions = useMemo(() => {
    const types = new Set<string>();
    facilities.forEach((f) => {
      if (f.type) types.add(f.type);
    });
    return Array.from(types).sort();
  }, [facilities]);

  // Filter by facility type if selected
  const filteredData = useMemo(() => {
    if (typeFilter === "all") return facilities;
    return facilities.filter((f) => f.type === typeFilter);
  }, [facilities, typeFilter]);

  const formatLabel = (val?: string) =>
    val ? val.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "";

  // Column definitions for TanStack Table
  const columns = useMemo<ColumnDef<Facility>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Facility",
        cell: ({ row }) => {
          const f = row.original;
          return (
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-green-50 border border-green-200 text-[#194611] flex items-center justify-center shrink-0">
                <Building2 className="h-4 w-4" />
              </div>
              <span className="font-semibold text-gray-900 line-clamp-1">{f.name}</span>
            </div>
          );
        },
      },
      {
        accessorKey: "type",
        header: "Type",
        cell: ({ row }) => (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700">
            {formatLabel(row.original.type) || "Health Center"}
          </span>
        ),
      },
      {
        accessorKey: "level",
        header: "Level",
        cell: ({ row }) => {
          const level = row.original.level;
          return level ? (
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-[#194611]">
              {formatLabel(level)}
            </span>
          ) : (
            <span className="text-xs text-gray-400">—</span>
          );
        },
      },
      {
        accessorKey: "region",
        header: "Region",
        cell: ({ row }) => {
          const region = row.original.region;
          return region ? (
            <div className="flex items-center gap-1.5 text-xs text-gray-600">
              <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
              <span>{region}</span>
            </div>
          ) : (
            <span className="text-xs text-gray-400">—</span>
          );
        },
      },
      {
        accessorKey: "activeMentorsCount",
        header: "Mentors",
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-gray-800">
            {row.original.activeMentorsCount ?? 0}
          </span>
        ),
      },
      {
        accessorKey: "activeMenteesCount",
        header: "Mentees",
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-gray-800">
            {row.original.activeMenteesCount ?? 0}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => {
          const facility = row.original;
          const menuItems: ActionMenuItem[] = [
            {
              label: "Edit Facility",
              icon: <Edit2 className="h-3.5 w-3.5" />,
              onClick: () => setSelectedFacilityForEdit(facility),
            },
            ...(isSuperAdmin
              ? [
                  {
                    label: "Delete Facility",
                    icon: <Trash2 className="h-3.5 w-3.5 text-red-500" />,
                    variant: "destructive" as const,
                    onClick: () => setFacilityToDelete(facility),
                  },
                ]
              : []),
          ];

          return <ActionMenu items={menuItems} align="right" />;
        },
      },
    ],
    [isSuperAdmin]
  );

  return (
    <div className="space-y-6">
      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Facilities"
          value={facilities.length}
          subtext="Registered health centers"
          icon={Building2}
          iconColor="text-[#194611]"
          iconBgColor="bg-green-50"
        />
        <StatCard
          title="Active Facilities"
          value={facilities.filter((f) => f.status !== "inactive").length}
          subtext="Operational sites"
          icon={CheckCircle2}
          iconColor="text-emerald-600"
          iconBgColor="bg-emerald-50"
        />
        <StatCard
          title="Regions Covered"
          value={new Set(facilities.map((f) => f.region?.trim()).filter(Boolean)).size}
          subtext="Distinct regions"
          icon={MapPin}
          iconColor="text-blue-600"
          iconBgColor="bg-blue-50"
        />
        <StatCard
          title="Facility Types"
          value={typeOptions.length}
          subtext="Facility classifications"
          icon={Layers}
          iconColor="text-amber-600"
          iconBgColor="bg-amber-50"
        />
      </div>

      <DataTable
        columns={columns}
        data={filteredData}
        onRowClick={(facility) => setSelectedFacilityForEdit(facility)}
        searchPlaceholder="Search facilities by name, location, or contact..."
        emptyMessage="No clinical facilities found matching your search."
        filters={
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-9 px-3 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none cursor-pointer"
          >
            <option value="all">All Types</option>
            {typeOptions.map((t) => (
              <option key={t} value={t}>
                {formatLabel(t)}
              </option>
            ))}
          </select>
        }
        actions={
          <button
            type="button"
            onClick={() => setIsAddOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#194611] hover:bg-[#194611]/90 text-white rounded-lg text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Facility</span>
          </button>
        }
      />

      {/* Add Facility Dialog */}
      <FacilityFormDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        existingFacilities={facilities}
        onSuccess={handleCreated}
      />

      {/* Edit Facility Dialog */}
      {selectedFacilityForEdit && (
        <FacilityFormDialog
          open={Boolean(selectedFacilityForEdit)}
          onOpenChange={(open) => {
            if (!open) setSelectedFacilityForEdit(null);
          }}
          facility={selectedFacilityForEdit}
          existingFacilities={facilities}
          onSuccess={handleUpdated}
        />
      )}

      {/* Delete Facility Confirmation Dialog */}
      <AlertDialog
        open={Boolean(facilityToDelete)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setFacilityToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Facility</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to permanently delete{" "}
              <span className="font-semibold text-gray-900">
                {facilityToDelete?.name}
              </span>
              ? Facilities referenced by users, mentorship cycles, or assignments cannot be deleted until those links are removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDelete();
              }}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {isDeleting ? "Deleting..." : "Delete Facility"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl text-white shadow-2xl border transition-all animate-in fade-in slide-in-from-bottom-4 duration-300",
            toastMessage.type === "success"
              ? "bg-[#194611] border-emerald-800"
              : "bg-red-800 border-red-900"
          )}
        >
          {toastMessage.type === "success" ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="h-5 w-5 text-red-300 shrink-0" />
          )}
          <div className="text-sm">
            <p className="font-semibold text-white">
              {toastMessage.type === "success" ? "Success" : "Error"}
            </p>
            <p className="text-xs text-emerald-100">{toastMessage.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-2 text-white/80 hover:text-white transition cursor-pointer"
            aria-label="Close notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
