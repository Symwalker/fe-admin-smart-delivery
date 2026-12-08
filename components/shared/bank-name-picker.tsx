"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronsUpDown, PencilLine } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { cn } from "@/lib/tailwindUtils/utils";
import { PK_BANKS, isListedBank } from "@/lib/banks/pk-banks";

interface BankNamePickerProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
}

/**
 * Searchable bank list with an "Other" escape hatch. Picking Other swaps the
 * dropdown for a free-text input, so a bank missing from PK_BANKS never blocks
 * a payout request.
 */
export function BankNamePicker({ id, value, onChange, onBlur, invalid }: BankNamePickerProps) {
  const t = useTranslations("vendor.withdrawals.bankPicker");
  const [open, setOpen] = useState(false);
  // A saved value that is not on the list can only have come from Other.
  const [custom, setCustom] = useState(() => !!value && !isListedBank(value));

  if (custom) {
    return (
      <div className="space-y-1">
        <Input
          id={id}
          autoFocus
          value={value}
          maxLength={120}
          placeholder={t("otherPlaceholder")}
          aria-invalid={invalid}
          className="text-sm"
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
        <button
          type="button"
          className="text-xs font-medium text-primary hover:underline"
          onClick={() => {
            setCustom(false);
            onChange("");
            setOpen(true);
          }}
        >
          {t("backToList")}
        </button>
      </div>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onBlur?.();
      }}
    >
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-start text-sm shadow-xs outline-none",
            "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
            "aria-invalid:border-destructive aria-invalid:ring-destructive/20",
            !value && "text-muted-foreground"
          )}
        >
          <span className="truncate">{value || t("placeholder")}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <Command>
          <CommandInput placeholder={t("search")} />
          <CommandList className="max-h-64">
            <CommandEmpty>{t("empty")}</CommandEmpty>
            {PK_BANKS.map((bank) => (
              <CommandItem
                key={bank}
                value={bank}
                onSelect={() => {
                  onChange(bank);
                  setOpen(false);
                }}
              >
                <Check className={cn("h-4 w-4", value === bank ? "opacity-100" : "opacity-0")} />
                {bank}
              </CommandItem>
            ))}
            <CommandSeparator />
            {/* forceMount keeps Other visible whatever the search says — it is
                exactly the option for a bank the search could not find. */}
            <CommandItem
              forceMount
              value="__other__"
              onSelect={() => {
                setOpen(false);
                setCustom(true);
                onChange("");
              }}
              className="text-primary"
            >
              <PencilLine className="h-4 w-4" />
              {t("other")}
            </CommandItem>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
