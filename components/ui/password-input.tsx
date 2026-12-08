"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { Eye, EyeOff } from "@/lib/icons/icons";
import { cn } from "@/lib/tailwindUtils/utils";

/**
 * Password field with a show/hide ("peek") toggle.
 *
 * Drop-in replacement for `<Input type="password" />` — it forwards every prop
 * (including react-hook-form's `{...field}`: value / onChange / onBlur / name /
 * ref), so existing forms only need the tag swapped. Icon-only toggle to match
 * the form-builder field (components/form/fields/input.tsx) and avoid a
 * hardcoded label. RTL-safe via logical `pe-*` padding + `end-*` anchoring.
 */
export function PasswordInput({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type">) {
  const [show, setShow] = React.useState(false);

  return (
    <div className="relative">
      <Input
        type={show ? "text" : "password"}
        className={cn("pe-10", className)}
        {...props}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        // Keep it out of the tab order so it never interrupts email→password→submit.
        tabIndex={-1}
        className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground focus:outline-none"
      >
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
