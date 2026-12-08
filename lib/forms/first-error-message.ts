import type { FieldErrors, FieldValues } from "react-hook-form";

/**
 * Find the first human-readable message anywhere in a react-hook-form error tree.
 *
 * Why depth-first rather than a shallow `Object.values(errors)` scan: when a
 * NESTED field fails (e.g. `pricingPackage.mode`), the top-level entry is a
 * plain container object carrying no `message` of its own. A shallow scan finds
 * nothing, falls through to a generic "check the highlighted fields" toast — and
 * if the offending field sits in a collapsed/conditional section, nothing is
 * highlighted either. The submit is then indistinguishable from a dead button.
 *
 * Returns the message prefixed by its field path (`pricingPackage › mode: …`) so
 * the blocker is actionable even when the field isn't on screen.
 */
export function firstErrorMessage<T extends FieldValues>(
  errors: FieldErrors<T>
): string | undefined {
  function walk(node: unknown, path: string[]): string | undefined {
    if (!node || typeof node !== "object") return undefined;
    const message = (node as { message?: unknown }).message;
    if (typeof message === "string" && message) {
      return path.length ? `${path.join(" › ")}: ${message}` : message;
    }
    for (const [key, child] of Object.entries(node)) {
      // `ref` holds a DOM node — recursing into it is pointless and can be cyclic.
      if (key === "ref") continue;
      const found = walk(child, [...path, key]);
      if (found) return found;
    }
    return undefined;
  }
  return walk(errors, []);
}
