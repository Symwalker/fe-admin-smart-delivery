// Shared rule for "Load more" lists built on useInfiniteQuery over our
// `{ count, items }` list endpoints. `count` is the server's FULL match total,
// so the client knows whether another page exists without a probe request.

export type Paged<T> = { count: number; items: T[] };

/** Next page number, or undefined once every row the server counted is loaded. */
export function nextPageOf<T>(lastPage: Paged<T>, allPages: Paged<T>[]): number | undefined {
  // No numeric count = a server that predates paging (it ignores ?page= and
  // returns the same rows every time). Stop, or "Load more" would loop forever.
  if (typeof lastPage.count !== "number") return undefined;
  const loaded = allPages.reduce((n, p) => n + p.items.length, 0);
  // An empty page also stops — rows deleted mid-scroll must not loop forever.
  if (lastPage.items.length === 0 || loaded >= lastPage.count) return undefined;
  return allPages.length + 1;
}

/**
 * Flatten loaded pages into one list. A live list shifts while you scroll (a new
 * message moves a thread to the top), so a row can land on two pages — `keyOf`
 * drops the repeat.
 */
export function flattenPages<T>(pages: Paged<T>[] | undefined, keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const page of pages ?? []) {
    for (const item of page.items) {
      const key = keyOf(item);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}
