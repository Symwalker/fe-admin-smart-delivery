"use client";

// components/settlement/export-menu.tsx
//
// "Download ▾" → PDF / Excel / CSV. Presentation only: the owner decides WHAT
// rows go out (the history view hands over its already-filtered list) and this
// just reports which format was picked. `pending` locks the trigger while a
// lazy export chunk is loading so a double-click can't fire two downloads.

import { useTranslations } from "next-intl";
import { Download, FileSpreadsheet, FileText, FileType, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EXPORT_FORMATS, type ExportFormat } from "@/lib/export/export-table";

const FORMAT_ICON: Record<ExportFormat, typeof FileText> = {
  pdf: FileText,
  xlsx: FileSpreadsheet,
  csv: FileType,
};

interface ExportMenuProps {
  onExport: (format: ExportFormat) => void;
  disabled?: boolean;
  pending?: boolean;
  className?: string;
}

export function ExportMenu({ onExport, disabled, pending, className }: ExportMenuProps) {
  const t = useTranslations("admin.settlements.history.export");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || pending}
          aria-label={t("button")}
          className={className}
        >
          {pending ? (
            <Loader2 className="h-3.5 w-3.5 me-1 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5 me-1" />
          )}
          {t("button")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {EXPORT_FORMATS.map((format) => {
          const Icon = FORMAT_ICON[format];
          return (
            <DropdownMenuItem key={format} onSelect={() => onExport(format)}>
              <Icon className="h-4 w-4 me-2 text-muted-foreground" />
              {t(`format.${format}`)}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
