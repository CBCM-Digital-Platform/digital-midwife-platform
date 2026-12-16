"use client";

import React, { useState } from "react";
import { Award, Calendar, CheckCircle2, Download, Loader2, ShieldAlert, Trash2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  openCertificatePdf,
  type CertificateRecord,
} from "@/services/certificates.service";

interface CertificateCardProps {
  certificate: CertificateRecord;
  canRevoke?: boolean;
  isRevoking?: boolean;
  onRevoke?: (certificate: CertificateRecord) => void;
  onError?: (message: string) => void;
}

function formatIssuedDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function CertificateCard({
  certificate,
  canRevoke = false,
  isRevoking = false,
  onRevoke,
  onError,
}: CertificateCardProps) {
  const [isOpeningPdf, setIsOpeningPdf] = useState(false);
  const [confirmingRevoke, setConfirmingRevoke] = useState(false);
  const isRevoked = certificate.status === "revoked";

  const handleDownload = async () => {
    setIsOpeningPdf(true);
    try {
      await openCertificatePdf(certificate);
    } catch (err) {
      onError?.(
        err instanceof Error ? err.message : "Unable to open certificate PDF."
      );
    } finally {
      setIsOpeningPdf(false);
    }
  };

  return (
    <Card
      className={cn(
        "rounded-2xl border bg-white shadow-2xs overflow-hidden transition-all",
        isRevoked ? "border-rose-200 bg-rose-50/20 opacity-85" : "border-emerald-200/80"
      )}
    >
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border",
                isRevoked
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-emerald-50 text-[#194611] border-emerald-200"
              )}
            >
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-gray-900 truncate">
                {certificate.mentee_name_snapshot}
              </p>
              <p className="text-xs text-gray-600 truncate">
                {certificate.thematicArea?.name ||
                  `Thematic Area #${certificate.thematic_area_id}`}
                {certificate.cycle?.name ? ` · ${certificate.cycle.name}` : ""}
              </p>
            </div>
          </div>

          <Badge
            className={cn(
              "text-[10px] font-semibold shrink-0",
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
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-[11px] text-gray-500">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {formatIssuedDate(certificate.issued_at)}
            </span>
            <span className="font-mono">
              #{certificate.id} · v{certificate.version}
            </span>
            {certificate.issuedBy?.full_name && (
              <span>Issued by {certificate.issuedBy.full_name}</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {certificate.pdf_url && !isRevoked && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isOpeningPdf}
                onClick={() => void handleDownload()}
                className="h-7 px-2.5 text-[11px] border-emerald-200 text-[#194611] hover:bg-emerald-50 cursor-pointer"
              >
                {isOpeningPdf ? (
                  <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                ) : (
                  <Download className="w-3 h-3 mr-1" />
                )}
                Certificate PDF
              </Button>
            )}

            {canRevoke && !isRevoked && onRevoke && (
              confirmingRevoke ? (
                <div className="inline-flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    disabled={isRevoking}
                    onClick={() => {
                      setConfirmingRevoke(false);
                      onRevoke(certificate);
                    }}
                    className="h-7 px-2 text-[11px] bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                  >
                    {isRevoking ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      "Confirm"
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmingRevoke(false)}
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
                  onClick={() => setConfirmingRevoke(true)}
                  className="h-7 px-2 text-[11px] text-gray-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  title="Revoke certificate"
                >
                  <Trash2 className="w-3 h-3 mr-1" />
                  Revoke
                </Button>
              )
            )}
          </div>
        </div>

        {isRevoked && (
          <p className="text-[11px] text-rose-700 flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            This certificate has been revoked and is no longer valid.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
