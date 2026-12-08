"use client";

import { AlertTriangle, ShieldAlert } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button/button";

interface AssignErrorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  riderName?: string | null;
  errorMessage?: string | null;
}

export function AssignErrorDialog({
  open,
  onOpenChange,
  riderName,
  errorMessage,
}: AssignErrorDialogProps) {
  const message = errorMessage || "Unable to assign order to rider.";
  const isCodLimit = message.toLowerCase().includes("cod limit");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-6">
        <DialogHeader className="flex flex-col items-center text-center space-y-3">
          <div className="size-12 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="size-6" />
          </div>
          <div>
            <DialogTitle className="flex justify-center text-lg font-bold text-foreground">
              {isCodLimit ? "COD Limit Reached" : "Assignment Blocked"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              {riderName
                ? `Order assignment for ${riderName} was rejected.`
                : "The selected rider cannot receive this order."}
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="my-2 space-y-3">
          <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/40 p-4 flex flex-col items-center text-center space-y-2">
            <ShieldAlert className="size-5 text-red-600 dark:text-red-400 shrink-0" />
            <p className="text-xs font-bold uppercase tracking-wider text-red-800 dark:text-red-300 text-center">
              {isCodLimit ? "Cash Float Ceiling Exceeded" : "System Guard Warning"}
            </p>
            <p className="text-sm font-semibold text-red-950 dark:text-red-100 leading-snug text-center">
              {message}
            </p>
          </div>

          {isCodLimit && (
            <p className="text-xs text-muted-foreground text-center px-2">
              The rider must submit pending cash settlements to clear their balance before taking
              new orders.
            </p>
          )}
        </div>

        <DialogFooter className="sm:justify-center">
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="w-full sm:w-auto min-w-32 bg-primary text-primary-foreground hover:bg-primary/90 rounded-full font-semibold"
          >
            Got It
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
