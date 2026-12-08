"use client";

// components/shared/multi-select.tsx
// Reusable multi-select built on Popover + Checkbox (shadcn primitives).
// Used by the vendor team dialog to pick zones and shifts. Direction-safe:
// chevron flips via rtl:rotate-180, layout uses logical gap/padding.

import { useMemo, useState } from "react";
import { ChevronsUpDown, Check } from "lucide-react";
import { cn } from "@/lib/tailwindUtils/utils";
import { Button } from "@/components/ui/button/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";

export type MultiSelectOption = {
  value: string;
  label: string;
};

type MultiSelectProps = {
  options: MultiSelectOption[];
  /** Selected option values. */
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  /** Text for the "N selected" summary; receives the count. */
  summary?: (count: number) => string;
  /** Shown inside the dropdown when there are no options. */
  emptyText: string;
  disabled?: boolean;
  ariaInvalid?: boolean;
  id?: string;
};

export function MultiSelect({
  options,
  value,
  onChange,
  placeholder,
  summary,
  emptyText,
  disabled,
  ariaInvalid,
  id,
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);

  const selectedSet = useMemo(() => new Set(value), [value]);
  const selectedLabels = useMemo(
    () => options.filter((o) => selectedSet.has(o.value)).map((o) => o.label),
    [options, selectedSet]
  );

  function toggle(optionValue: string) {
    if (selectedSet.has(optionValue)) {
      onChange(value.filter((v) => v !== optionValue));
    } else {
      onChange([...value, optionValue]);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={ariaInvalid}
          disabled={disabled}
          className={cn(
            "w-full justify-between bg-background font-normal h-auto min-h-9 py-1.5",
            value.length === 0 && "text-muted-foreground"
          )}
        >
          <span className="flex flex-wrap gap-1 text-start">
            {selectedLabels.length === 0 ? (
              <span>{placeholder}</span>
            ) : summary ? (
              <span className="text-foreground">{summary(selectedLabels.length)}</span>
            ) : (
              selectedLabels.map((label) => (
                <Badge
                  key={label}
                  variant="secondary"
                  className="text-[10px] px-1.5 py-0 rounded-[var(--radius)] font-normal"
                >
                  {label}
                </Badge>
              ))
            )}
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50 ms-2 rtl:rotate-180" />
        </Button>
      </PopoverTrigger>
      {/* Tailwind v4 CSS-variable syntax: the v3 form `w-[--radix-…]` emits no
          rule in v4, so the list silently fell back to the default w-72. */}
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        {options.length === 0 ? (
          <p className="px-3 py-4 text-xs text-muted-foreground text-center">{emptyText}</p>
        ) : (
          // The cap goes on the VIEWPORT: it is `size-full`, and a percentage
          // height against a max-height-only root resolves to auto — so capping
          // the root clipped long lists (many zones) with no way to scroll.
          <ScrollArea className="[&>[data-slot=scroll-area-viewport]]:max-h-60">
            <ul className="p-1">
              {options.map((option) => {
                const checked = selectedSet.has(option.value);
                return (
                  <li key={option.value}>
                    {/* A <label> around the Checkbox, not a <button>: Radix
                        Checkbox renders a <button>, and a button inside a button
                        is invalid HTML (React hydration error). Clicking anywhere
                        on the label toggles the checkbox. */}
                    <label
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2 rounded-[var(--radius)] px-2 py-2 text-sm text-start transition-colors",
                        "hover:bg-accent hover:text-accent-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                      )}
                    >
                      <Checkbox checked={checked} onCheckedChange={() => toggle(option.value)} />
                      <span className="flex-1 truncate">{option.label}</span>
                      {checked && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                    </label>
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}
