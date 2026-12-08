"use client";

// A Select with a search box — for lists long enough that scrolling a plain
// dropdown is the slow part (a vendor's area rate card, the zone list).
//
// Same Popover + Command pattern as the area picker on admin/orders/new, made
// reusable and on semantic tokens (components/shared/searchable-select.tsx
// hard-codes bg-white/gray, which breaks tenant branding and dark mode).
//
// Filtering is done HERE on each option's `label` (+ optional `keywords`),
// with cmdk's own filter switched off: cmdk matches against the item value,
// which is an id (uuid), so typing "a" would match every hex id.

import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/tailwindUtils/utils";

export interface SearchComboboxOption {
  value: string;
  /** Shown on the trigger and matched by the search box. */
  label: string;
  /** Extra text the search also matches (not shown). */
  keywords?: string[];
  /** Optional richer row content; defaults to `label`. */
  render?: ReactNode;
}

interface SearchComboboxProps {
  value: string;
  onChange: (value: string) => void;
  options: SearchComboboxOption[];
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  contentClassName?: string;
}

export function SearchCombobox({
  value,
  onChange,
  options,
  placeholder,
  searchPlaceholder,
  emptyText,
  ariaLabel,
  disabled,
  className,
  contentClassName,
}: SearchComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = options.find((o) => o.value === value);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      [o.label, ...(o.keywords ?? [])].join(" ").toLowerCase().includes(q)
    );
  }, [options, query]);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          disabled={disabled}
          className={cn(
            "h-9 w-full justify-between gap-2 bg-background px-3 text-xs font-normal",
            !selected && "text-muted-foreground",
            className
          )}
        >
          <span className="truncate">{selected?.label ?? placeholder}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className={cn("w-[var(--radix-popover-trigger-width)] min-w-56 p-0", contentClassName)}
        align="start"
      >
        <Command shouldFilter={false}>
          <CommandInput placeholder={searchPlaceholder} value={query} onValueChange={setQuery} />
          <CommandList className="max-h-64">
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {shown.map((o) => (
                <CommandItem
                  key={o.value}
                  value={o.value}
                  onSelect={() => {
                    onChange(o.value);
                    setOpen(false);
                    setQuery("");
                  }}
                  className="cursor-pointer text-xs"
                >
                  <Check
                    className={cn(
                      "h-3.5 w-3.5 shrink-0",
                      o.value === value ? "opacity-100" : "opacity-0"
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">{o.render ?? o.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
