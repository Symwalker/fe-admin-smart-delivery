"use client";

// Vendor Team — sub-user management (owner-only). Phase-6 #6, extended in §A.
// Lists sub-users (name, email, ROLE, BRANCHES, zones, shifts, status) with
// add/edit, suspend/activate and delete. Only the Main Account may manage the
// team — not an Area Manager, not a Manager; the vendor layout redirects every
// sub-user away and the backend 403s all four endpoints. The page also degrades
// gracefully on that 403. RTL-safe via logical props; email/phone stay dir="ltr".

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Users, Plus, Pencil, Trash2, PauseCircle, PlayCircle } from "lucide-react";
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
import {
  useVendorSubUsers,
  useUpdateVendorSubUser,
  useDeleteVendorSubUser,
  type VendorSubUser,
} from "@/hooks/use-vendor-team";
import { SubUserDialog } from "./components/sub-user-dialog";
import { TeamTabs } from "./components/team-tabs";

const STATUS_CLASSES: Record<VendorSubUser["status"], string> = {
  active: "bg-green-500/10 text-green-700 border-green-400/30 dark:text-green-400",
  suspended: "bg-yellow-500/10 text-yellow-700 border-yellow-400/30 dark:text-yellow-400",
};

export default function VendorTeamPage() {
  const t = useTranslations("vendor.team");

  const { data, isLoading, isError } = useVendorSubUsers();
  const updateMutation = useUpdateVendorSubUser();
  const deleteMutation = useDeleteVendorSubUser();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<VendorSubUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VendorSubUser | null>(null);

  const rows = data?.items ?? [];

  function openAdd() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(row: VendorSubUser) {
    setEditing(row);
    setDialogOpen(true);
  }

  function toggleStatus(row: VendorSubUser) {
    const next = row.status === "active" ? "suspended" : "active";
    updateMutation.mutate(
      { id: row.id, status: next },
      {
        onSuccess: () =>
          toast.success(next === "suspended" ? t("suspendSuccess") : t("activateSuccess")),
        onError: () => toast.error(t("saveError")),
      }
    );
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    deleteMutation.mutate(id, {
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
          <Users className="h-5 w-5 text-primary shrink-0" />
          <h1 className="text-xl font-bold text-foreground">{t("title")}</h1>
        </div>
        <Button
          onClick={openAdd}
          className="gap-2 rounded-[var(--radius-pill)] bg-primary text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" />
          {t("addMember")}
        </Button>
      </div>

      <p className="text-sm text-muted-foreground">{t("description")}</p>

      <TeamTabs active="members" />

      {/* Members table */}
      <div className="bg-card rounded-[var(--radius)] border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t("columns.name")}</TableHead>
                <TableHead className="text-start">{t("columns.email")}</TableHead>
                <TableHead className="text-start">{t("columns.role")}</TableHead>
                <TableHead className="text-start">{t("columns.branches")}</TableHead>
                <TableHead className="text-start">{t("columns.zones")}</TableHead>
                <TableHead className="text-start">{t("columns.shifts")}</TableHead>
                <TableHead className="text-start">{t("columns.status")}</TableHead>
                <TableHead className="text-end">{t("columns.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    {t("loading")}
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-destructive">
                    {t("error")}
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={row.id} className="hover:bg-muted/30">
                    <TableCell>
                      <p className="text-sm font-medium text-foreground">{row.fullName}</p>
                      {row.phone && (
                        <p className="text-xs text-muted-foreground" dir="ltr">
                          {row.phone}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <p className="text-sm text-muted-foreground" dir="ltr">
                        {row.email}
                      </p>
                    </TableCell>
                    {/* A row written before the role column existed reads as
                        `staff` — the column default — not as a blank cell. */}
                    <TableCell>
                      <Badge variant="outline" className="rounded-full px-2 py-0.5 text-[10px]">
                        {t(`roles.${row.role ?? "staff"}`)}
                      </Badge>
                    </TableCell>
                    {/* No branches does NOT mean "all branches" — it means this
                        member is still scoped the legacy way, by zone. */}
                    <TableCell>
                      <ChipList items={row.branchNames ?? []} emptyLabel={t("scopeByZone")} />
                    </TableCell>
                    <TableCell>
                      <ChipList items={row.zoneNames} emptyLabel={t("none")} />
                    </TableCell>
                    <TableCell>
                      <ChipList items={row.shiftNames} emptyLabel={t("none")} />
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] px-2 py-0.5 rounded-full",
                          STATUS_CLASSES[row.status]
                        )}
                      >
                        {t(`status.${row.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          onClick={() => openEdit(row)}
                          aria-label={t("actions.edit")}
                          title={t("actions.edit")}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          onClick={() => toggleStatus(row)}
                          disabled={updateMutation.isPending}
                          aria-label={
                            row.status === "active" ? t("actions.suspend") : t("actions.activate")
                          }
                          title={
                            row.status === "active" ? t("actions.suspend") : t("actions.activate")
                          }
                        >
                          {row.status === "active" ? (
                            <PauseCircle className="h-4 w-4" />
                          ) : (
                            <PlayCircle className="h-4 w-4" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => setDeleteTarget(row)}
                          aria-label={t("actions.delete")}
                          title={t("actions.delete")}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Add / edit dialog */}
      <SubUserDialog open={dialogOpen} onOpenChange={setDialogOpen} editing={editing} />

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

function ChipList({ items, emptyLabel }: { items: string[]; emptyLabel: string }) {
  if (!items || items.length === 0) {
    return <span className="text-xs text-muted-foreground">{emptyLabel}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((label) => (
        <Badge
          key={label}
          variant="secondary"
          className="text-[10px] px-1.5 py-0 rounded-[var(--radius)] font-normal"
        >
          {label}
        </Badge>
      ))}
    </div>
  );
}
