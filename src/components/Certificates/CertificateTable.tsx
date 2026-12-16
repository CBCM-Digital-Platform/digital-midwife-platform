"use client";

import React, { useState } from "react";
import { Award, CheckCircle2, Download, Loader2, Trash2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  openCertificatePdf,
  type CertificateRecord,
} from "@/services/certificates.service";

interface CertificateTableProps {
  certificates: CertificateRecord[];
  canRevoke?: boolean;
  revokingId?: number | null;
  hideThematicAreaColumn?: boolean;
  onRevoke?: (certificate: CertificateRecord) => void;
  onError?: (message: string) => void;
}

function formatDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function CertificateTable({
  certificates,
  canRevoke = false,
  revokingId = null,
  hideThematicAreaColumn = false,
  onRevoke,
  onError,
}: CertificateTableProps) {
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<number | null>(null);

  const handleOpenPdf = async (cert: CertificateRecord) => {
    setOpeningId(cert.id);
    try {
      await openCertificatePdf(cert);
    } catch (err) {
      onError?.(
        err instanceof Error ? err.message : "Unable to open certificate PDF."
      );
    } finally {
      setOpeningId(null);
    }
  };

  if (certificates.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-gray-500">
        No certificates have been issued yet.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="bg-[#EEF0E6] text-[11px] font-semibold uppercase tracking-wide text-gray-600">
          <tr>
            <th className="px-4 py-3">Mentee</th>
            {!hideThematicAreaColumn && <th className="px-4 py-3">Thematic Area</th>}
            <th className="px-4 py-3">Cycle</th>
            <th className="px-4 py-3">Issued Date</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 bg-white">
          {certificates.map((cert) => {
            const isRevoked = cert.status === "revoked";
            return (
              <tr key={cert.id} className="hover:bg-gray-50/70">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-[#194611] border border-emerald-200 shrink-0">
                      <Award className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 truncate">
                        {cert.mentee_name_snapshot}
                      </p>
                      <p className="text-[10px] text-gray-400 font-mono">
                        Cert #{cert.id} · v{cert.version}
                      </p>
                    </div>
                  </div>
                </td>

                {!hideThematicAreaColumn && (
                  <td className="px-4 py-3 text-gray-700 font-medium">
                    {cert.thematicArea?.name || `Thematic Area #${cert.thematic_area_id}`}
                  </td>
                )}

                <td className="px-4 py-3 text-gray-600">
                  {cert.cycle?.name || `Cycle #${cert.cycle_id}`}
                </td>

                <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                  {formatDate(cert.issued_at)}
                </td>

                <td className="px-4 py-3 whitespace-nowrap">
                  <Badge
                    className={cn(
                      "text-[10px] font-semibold",
                      isRevoked
                        ? "bg-rose-100 text-rose-800 border border-rose-200"
                        : "bg-emerald-100 text-[#194611] border border-emerald-200"
                    )}
                  >
                    {isRevoked ? (
                      <>
                        <XCircle className="w-3 h-3 mr-1" />
                        Revoked
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3 mr-1" />
                        Issued
                      </>
                    )}
                  </Badge>
                </td>

                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    {cert.pdf_url && !isRevoked && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={openingId === cert.id}
                        onClick={() => void handleOpenPdf(cert)}
                        className="h-7 px-2.5 text-[11px] border-emerald-200 text-[#194611] hover:bg-emerald-50 cursor-pointer"
                      >
                        {openingId === cert.id ? (
                          <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                        ) : (
                          <Download className="w-3 h-3 mr-1" />
                        )}
                        PDF
                      </Button>
                    )}

                    {canRevoke && !isRevoked && onRevoke && (
                      confirmRevokeId === cert.id ? (
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            disabled={revokingId === cert.id}
                            onClick={() => {
                              setConfirmRevokeId(null);
                              onRevoke(cert);
                            }}
                            className="h-7 px-2 text-[11px] bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                          >
                            {revokingId === cert.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              "Confirm"
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setConfirmRevokeId(null)}
                            className="h-7 px-2 text-[11px] text-gray-500 cursor-pointer"
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmRevokeId(cert.id)}
                          className="h-7 w-7 p-0 text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Revoke certificate"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
