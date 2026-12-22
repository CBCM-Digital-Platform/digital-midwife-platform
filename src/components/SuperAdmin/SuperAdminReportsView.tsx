"use client";

import React, { useState, useMemo } from "react";
import {
  Building2,
  ShieldCheck,
  Layers,
  FileSpreadsheet,
  Download,
  RotateCcw,
  Search,
  MapPin,
  Filter,
  Activity,
  BarChart3,
  ChevronDown,
  Eye,
} from "lucide-react";
import type { Facility } from "@/types/facility";
import type { FacilityAdmin } from "@/types/facility-admin";
import type { ThematicArea } from "@/types/thematic-area";
import type { ActivityLogRecord, SuperAdminReportData } from "@/types/report";
import { getActivityLogById } from "@/services/super-admin-reports.service";
import { StatCard } from "@/components/common/StatCard";

interface SuperAdminReportsViewProps {
  facilities: Facility[];
  facilityAdmins: FacilityAdmin[];
  thematicAreas: ThematicArea[];
  reportData: SuperAdminReportData;
}

type ReportTab = "facilities" | "thematic" | "regional" | "activity";
export function SuperAdminReportsView({
  facilities: initialFacilities,
  facilityAdmins,
  thematicAreas: initialThematicAreas,
  reportData,
}: SuperAdminReportsViewProps) {
  const [activeTab, setActiveTab] = useState<ReportTab>("facilities");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRegion, setSelectedRegion] = useState("ALL");
  const [selectedType, setSelectedType] = useState("ALL");
  const [selectedLog, setSelectedLog] = useState<ActivityLogRecord | null>(null);
  const [isLogLoading, setIsLogLoading] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);
  const thematicAreas = initialThematicAreas;

  // Map of facilityId -> facility name
  const facilityNameById = useMemo(() => {
    const map = new Map<string, string>();
    initialFacilities.forEach((f) => {
      if (f.id && f.name) map.set(String(f.id), f.name);
    });
    return map;
  }, [initialFacilities]);

  // Map of facilityId -> facilityAdmin
  const adminByFacility = useMemo(() => {
    const map = new Map<string, FacilityAdmin>();
    facilityAdmins.forEach((admin) => {
      if (admin.facilityId !== undefined && admin.facilityId !== null) {
        map.set(String(admin.facilityId), admin);
      }
    });
    return map;
  }, [facilityAdmins]);

  // Unique filter lists
  const regionsList = useMemo(() => {
    const set = new Set<string>();
    initialFacilities.forEach((f) => {
      if (f.region && f.region.trim()) set.add(f.region.trim());
    });
    return Array.from(set).sort();
  }, [initialFacilities]);

  const facilityTypesList = useMemo(() => {
    const set = new Set<string>();
    initialFacilities.forEach((f) => {
      if (f.type && f.type.trim()) set.add(f.type.trim());
    });
    return Array.from(set).sort();
  }, [initialFacilities]);

  // Build report rows from facility records without generating audit metrics.
  const facilityAuditRecords = useMemo(() => {
    return initialFacilities.map((facility) => {
      const admin = adminByFacility.get(String(facility.id));

      return {
        id: facility.id,
        code: facility.code || "",
        name: facility.name,
        type: facility.type || "",
        region: facility.region || "",
        adminName: admin ? admin.name : facility.contactPerson || "",
        adminEmail: admin ? admin.email : facility.contactEmail || "",
      };
    });
  }, [initialFacilities, adminByFacility]);

  // Filtered Facility Records
  const filteredFacilities = useMemo(() => {
    return facilityAuditRecords.filter((record) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = record.name.toLowerCase().includes(q);
        const matchesCode = record.code.toLowerCase().includes(q);
        const matchesAdmin = record.adminName.toLowerCase().includes(q);
        const matchesRegion = record.region.toLowerCase().includes(q);
        if (!matchesName && !matchesCode && !matchesAdmin && !matchesRegion) {
          return false;
        }
      }

      if (selectedRegion !== "ALL" && record.region !== selectedRegion) {
        return false;
      }

      if (selectedType !== "ALL" && record.type !== selectedType) {
        return false;
      }

      return true;
    });
  }, [facilityAuditRecords, searchQuery, selectedRegion, selectedType]);

  // Overall metrics come from the analytics APIs.
  const { dashboard, activitySummary, learningProgress, activityLogs, activityLogTotal, refreshedAt } = reportData;

  // Reset all filters
  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedRegion("ALL");
    setSelectedType("ALL");
  };

  const handleViewActivityLog = async (id: number) => {
    setLogError(null);
    setIsLogLoading(true);
    try {
      setSelectedLog(await getActivityLogById(id));
    } catch (error) {
      setLogError(error instanceof Error ? error.message : "Unable to load activity log details.");
    } finally {
      setIsLogLoading(false);
    }
  };

  // Export CSV for Facilities Audit
  const handleExportCsv = () => {
    const headers = [
      "Facility Code",
      "Facility Name",
      "Type",
      "Region",
      "Appointed Administrator",
    ];
    const rows = filteredFacilities.map((f) => [
      f.code,
      `"${f.name}"`,
      `"${f.type}"`,
      `"${f.region}"`,
      `"${f.adminName}"`,
    ]);
    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "national-facilities-report.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export Thematic Area Summary CSV
  const handleExportThematicCsv = () => {
    const headers = ["Thematic Area Name", "Modules Count", "Competencies Count"];
    const rows = thematicAreas.map((t) => [
      `"${t.name}"`,
      t.modulesCount ?? "",
      t.competenciesCount ?? "",
    ]);
    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `thematic-areas-competency-report.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* 1. SUPER ADMIN REPORTS HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            System & Facility Reports
          </h1>
          <p className="text-sm text-gray-500 mt-1 max-w-2xl">
            System analytics, facility records, learning progress, and activity logs.
          </p>
        </div>

        {/* Report exports */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="text-xs text-gray-500 bg-white border border-gray-200 px-3 py-1.5 rounded-lg font-medium">
            Refreshed: <span className="font-semibold text-gray-900">{refreshedAt}</span>
          </span>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#194611] hover:bg-[#12330c] text-white text-xs font-semibold transition cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Audit CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportThematicCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FDD028] hover:bg-yellow-400 text-gray-900 text-xs font-semibold transition cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Export Thematic Areas</span>
          </button>
        </div>
      </div>

      {/* 2. SUPER ADMIN COMPACT REPORT KPIS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Facilities"
          value={dashboard.facilities.total}
          subtext={`${dashboard.cycles.active} active cycles · ${facilityAdmins.length} admins`}
          icon={Building2}
          iconBgColor="bg-green-50"
          iconColor="text-[#194611]"
        />

        <StatCard
          title="Mentors & Mentees"
          value={dashboard.mentors.total + dashboard.mentees.total}
          subtext={`${dashboard.mentors.total} mentors · ${dashboard.mentees.total} mentees`}
          icon={ShieldCheck}
          iconBgColor="bg-blue-50"
          iconColor="text-blue-600"
        />

        <StatCard
          title="Assessments"
          value={dashboard.assessments.finalized}
          subtext={`${dashboard.assessments.finalized} finalized of ${dashboard.assessments.total}`}
          icon={Layers}
          iconBgColor="bg-amber-50"
          iconColor="text-amber-600"
        />

        <StatCard
          title="Activity Events"
          value={activitySummary.total_events}
          subtext={`${activitySummary.success} successful · ${activitySummary.failure} failed`}
          icon={Activity}
          iconBgColor="bg-emerald-50"
          iconColor="text-emerald-600"
        />
      </div>

      {/* 3. REPORT VIEWS TAB NAVIGATION */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("facilities")}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg border-b-2 transition cursor-pointer flex items-center gap-2 ${
              activeTab === "facilities"
                ? "border-[#194611] text-[#194611] bg-emerald-50/50"
                : "border-transparent text-gray-500 hover:text-gray-900 hover:bg-gray-50"
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Facilities</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("thematic")}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg border-b-2 transition cursor-pointer flex items-center gap-2 ${
              activeTab === "thematic"
                ? "border-[#194611] text-[#194611] bg-emerald-50/50"
                : "border-transparent text-gray-500 hover:text-gray-900 hover:bg-gray-50"
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Thematic Areas</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("activity")}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg border-b-2 transition cursor-pointer flex items-center gap-2 ${
              activeTab === "activity"
                ? "border-[#194611] text-[#194611] bg-emerald-50/50"
                : "border-transparent text-gray-500 hover:text-gray-900 hover:bg-gray-50"
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>Activity Logs</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("regional")}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg border-b-2 transition cursor-pointer flex items-center gap-2 ${
              activeTab === "regional"
                ? "border-[#194611] text-[#194611] bg-emerald-50/50"
                : "border-transparent text-gray-500 hover:text-gray-900 hover:bg-gray-50"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Regional & Network Distribution</span>
          </button>
        </div>

      </div>

      {/* 4. TAB CONTENT: 1. FACILITY COMPLIANCE & AUDIT MATRIX */}
      {activeTab === "facilities" && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {/* Search */}
              <div className="relative w-full sm:flex-1 sm:max-w-md">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by facility name, code, administrator, or region..."
                  className="w-full pl-10 pr-4 py-2 bg-gray-50/70 border border-gray-200 rounded-lg text-xs placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#194611]/20 focus:border-[#194611]"
                />
              </div>

              {/* Reset Filters */}
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-800 transition cursor-pointer self-end sm:self-center"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Filters</span>
              </button>
            </div>

            {/* Filter Dropdowns */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
              <span className="text-xs font-semibold text-gray-500 flex items-center gap-1 mr-1">
                <Filter className="h-3.5 w-3.5" />
                Filter by:
              </span>

              {/* Region Filter */}
              <div className="relative">
                <select
                  value={selectedRegion}
                  onChange={(e) => setSelectedRegion(e.target.value)}
                  className="appearance-none pl-3 pr-8 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Regions ({regionsList.length})</option>
                  {regionsList.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
              </div>

              {/* Facility Type Filter */}
              <div className="relative">
                <select
                  value={selectedType}
                  onChange={(e) => setSelectedType(e.target.value)}
                  className="appearance-none pl-3 pr-8 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-100 focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All Facility Types ({facilityTypesList.length})</option>
                  {facilityTypesList.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
              </div>

            </div>
          </div>

          {/* Table Container */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-gray-50/70 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-gray-700">
                Displaying {filteredFacilities.length} of {facilityAuditRecords.length} Facilities
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50/50 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                    <th className="px-4 py-3">Facility</th>
                    <th className="px-4 py-3">Region</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Administrator</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredFacilities.length > 0 ? (
                    filteredFacilities.map((fac) => (
                      <tr key={fac.id} className="hover:bg-gray-50/80 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="p-2 rounded-lg bg-emerald-50 text-[#194611] shrink-0">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <p className="font-bold text-gray-900 leading-snug">{fac.name}</p>
                          </div>
                        </td>

                        <td className="px-4 py-3 font-semibold text-gray-800">
                          {fac.region || "—"}
                        </td>

                        <td className="px-4 py-3 text-gray-600">
                          {fac.type || "—"}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex flex-col">
                            <span className="font-semibold text-gray-900">{fac.adminName || "Unassigned"}</span>
                            <span className="text-[11px] text-gray-400 truncate max-w-[180px]">{fac.adminEmail || "—"}</span>
                          </div>
                        </td>

                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="px-6 py-12 text-center text-gray-400">
                        No facilities match the active filter criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 5. TAB CONTENT: THEMATIC AREAS */}
      {activeTab === "thematic" && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  Thematic Areas
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Curriculum modules and competencies linked to each thematic area.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportThematicCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#194611] border border-emerald-200 text-xs font-semibold transition cursor-pointer self-start sm:self-center"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Thematic Areas</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-5">
              {thematicAreas.map((area) => (
                  <div
                    key={area.id}
                    className="p-4 rounded-xl border border-gray-200 bg-gray-50/40 hover:bg-white hover:border-[#194611]/30 hover:shadow-sm transition-all"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="p-1.5 rounded-md bg-purple-100 text-purple-800">
                        <Layers className="w-4 h-4" />
                      </span>
                    </div>

                    <h4 className="font-bold text-gray-900 text-sm mt-3 leading-snug">
                      {area.name}
                    </h4>
                    <p className="text-[11px] text-gray-500 mt-1 line-clamp-2">
                      {area.description || "No description provided."}
                    </p>

                    <div className="mt-4 pt-3 border-t border-gray-200/60 grid grid-cols-2 gap-2 text-center text-xs">
                      <div>
                        <span className="text-[10px] text-gray-400 block font-medium">Modules</span>
                        <span className="font-bold text-gray-800">{area.modulesCount ?? "—"}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-gray-400 block font-medium">Competencies</span>
                        <span className="font-bold text-gray-800">{area.competenciesCount ?? "—"}</span>
                      </div>
                    </div>
                  </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "activity" && (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50/70 px-4 py-3 text-xs">
            <span className="font-semibold text-gray-700">Recent system activity</span>
            <span className="text-gray-500">Showing {activityLogs.length} of {activityLogTotal}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Facility</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {activityLogs.length > 0 ? activityLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-semibold text-gray-800">{log.action}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {log.entity_type}{log.entity_id ? ` #${log.entity_id}` : ""}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{log.actor_id ?? "—"}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {log.facility_id !== undefined && log.facility_id !== null
                        ? facilityNameById.get(String(log.facility_id)) || "Assigned Facility"
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleViewActivityLog(log.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2.5 py-1.5 font-medium text-gray-700 hover:bg-gray-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </button>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-gray-400">
                      No activity logs were returned by the API.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 6. TAB CONTENT: 3. REGIONAL & NETWORK DISTRIBUTION */}
      {activeTab === "regional" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Regional Distribution Breakdown */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#194611]" />
                  Geographic Province / Regional Rollout
                </h3>
                <span className="text-xs text-gray-400 font-medium">
                  {regionsList.length} Reporting Regions
                </span>
              </div>

              <div className="space-y-3">
                {regionsList.map((region) => {
                  const facilitiesInRegion = initialFacilities.filter((f) => f.region === region).length;
                  const pct = initialFacilities.length
                    ? Math.round((facilitiesInRegion / initialFacilities.length) * 100)
                    : 0;

                  return (
                    <div key={region} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-gray-800">{region}</span>
                        <span className="text-gray-500 font-medium">
                          {facilitiesInRegion} Facilities ({pct}%)
                        </span>
                      </div>
                      <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-[#194611] h-2 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Facility Level & Tier Breakdown */}
            <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#194611]" />
                  Healthcare Operational Tier Breakdown
                </h3>
                <span className="text-xs text-gray-400 font-medium">
                  {facilityTypesList.length} Facility Tiers
                </span>
              </div>

              <div className="space-y-3">
                {facilityTypesList.map((type) => {
                  const count = initialFacilities.filter((f) => f.type === type).length;
                  const pct = initialFacilities.length
                    ? Math.round((count / initialFacilities.length) * 100)
                    : 0;

                  return (
                    <div key={type} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-gray-800">{type}</span>
                        <span className="text-gray-500 font-medium">
                          {count} Facilities ({pct}%)
                        </span>
                      </div>
                      <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-[#FDD028] h-2 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {(selectedLog || isLogLoading || logError) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="activity-log-dialog-title"
            className="w-full max-w-xl rounded-xl border border-gray-200 bg-white p-6 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 id="activity-log-dialog-title" className="text-lg font-semibold text-gray-900">
                Activity Log Details
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSelectedLog(null);
                  setLogError(null);
                }}
                className="rounded-md px-2 py-1 text-sm text-gray-500 hover:bg-gray-100"
              >
                Close
              </button>
            </div>
            {isLogLoading ? (
              <p className="text-sm text-gray-500">Loading activity details...</p>
            ) : logError ? (
              <p role="alert" className="text-sm text-red-700">{logError}</p>
            ) : selectedLog ? (
              <dl className="space-y-3 text-sm">
                <div><dt className="font-medium text-gray-500">Action</dt><dd>{selectedLog.action}</dd></div>
                <div><dt className="font-medium text-gray-500">Entity</dt><dd>{selectedLog.entity_type} {selectedLog.entity_id ?? ""}</dd></div>
                <div>
                  <dt className="font-medium text-gray-500">Actor / Facility</dt>
                  <dd>
                    {selectedLog.actor_id ?? "—"} /{" "}
                    {selectedLog.facility_id !== undefined && selectedLog.facility_id !== null
                      ? facilityNameById.get(String(selectedLog.facility_id)) || "Assigned Facility"
                      : "—"}
                  </dd>
                </div>
                <div><dt className="font-medium text-gray-500">Created</dt><dd>{new Date(selectedLog.created_at).toLocaleString()}</dd></div>
                <div>
                  <dt className="font-medium text-gray-500">Details</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 font-mono text-xs">
                    {selectedLog.details || "No details recorded."}
                  </dd>
                </div>
              </dl>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
