"use client";

// Vendor Shifts config (owner-only). Phase-6 #6.
// Lists shifts (name, start, end, duration, status) with add/edit and delete.
// Times are stored as minutes-from-midnight; rendered as HH:MM. Overnight shifts
// (end <= start) show a moon marker. RTL-safe; time/duration columns stay LTR.

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Clock, Plus, Pencil, Trash2, Moon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alertDialog/alert-dialog";
import { cn } from "@/lib/tailwindUtils/utils";
import { useVendorShifts, useDeleteVendorShift, type VendorShift } from "@/hooks/use-vendor-team";
import { ShiftDialog } from "../components/shift-dialog";
import { TeamTabs } from "../components/team-tabs";
import {
  minutesToHHMM,
  isOvernight,
  shiftDurationMinutes,
  formatDuration,
} from "../components/shift-time";

export default function VendorShiftsPage() {
  const t = useTranslations("vendor.shifts");

  const { data, isLoading, isError } = useVendorShifts();
  const deleteMutation = useDeleteVendorShift();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<VendorShift | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VendorShift | null>(null);

  const rows = data?.items ?? [];

  function openAdd() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(row: VendorShift) {
    setEditing(row);
    setDialogOpen(true);
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    deleteMutation.mutate(deleteTarget.id, {
      onSuccess: () => {
        toast.success(t("deleteSuccess"));
        setDeleteTarget(null);
      },
      onError: () => toast.error(t("deleteError")),
    });
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-primary shrink-0" />
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        </div>
        <Button
          onClick={openAdd}
          className="gap-2 rounded-[var(--radius-pill)] bg-primary text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" />
          {t("addShift")}
        </Button>
      </div>

      <p className="text-sm text-muted-foreground">{t("description")}</p>

      <TeamTabs active="shifts" />

      {/* Shifts table */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.name")}</TableHead>
                <TableHead className="text-start">{t("columns.start")}</TableHead>
                <TableHead className="text-start">{t("columns.end")}</TableHead>
                <TableHead className="text-start">{t("columns.duration")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-end">{t("columns.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {t("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-destructive">
                    {t("error")}
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => {
                  const overnight = isOvernight(row.startMinute, row.endMinute);
                  const duration = shiftDurationMinutes(row.startMinute, row.endMinute);
                  return (
                    <TableRow key={row.id} className="hover:bg-muted/30">
                      <TableCell>
                        <p className="text-sm font-medium text-foreground">{row.name}</p>
                      </TableCell>
                      <TableCell>
                        <span className="text-sm tabular-nums text-muted-foreground" dir="ltr">
                          {minutesToHHMM(row.startMinute)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1">
                          <span className="text-sm tabular-nums text-muted-foreground" dir="ltr">
                            {minutesToHHMM(row.endMinute)}
                          </span>
                          {overnight && (
                            <Moon
                              className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0"
                              aria-label={t("overnightHint")}
                            />
                          )}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="text-sm tabular-nums text-muted-foreground" dir="ltr">
                          {formatDuration(duration)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] px-2 py-0.5 rounded-full",
                            row.isActive
                              ? "bg-green-500/10 text-green-700 border-green-400/30 dark:text-green-400"
                              : "bg-muted text-muted-foreground border-border"
                          )}
                        >
                          {row.isActive ? t("status.active") : t("status.inactive")}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            onClick={() => openEdit(row)}
                            aria-label={t("editShift")}
                            title={t("editShift")}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => setDeleteTarget(row)}
                            aria-label={t("deleteConfirm.confirm")}
                            title={t("deleteConfirm.confirm")}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Add / edit dialog */}
      <ShiftDialog open={dialogOpen} onOpenChange={setDialogOpen} editing={editing} />

      {/* Delete confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteConfirm.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteConfirm.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("deleteConfirm.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleteMutation.isPending}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {t("deleteConfirm.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
