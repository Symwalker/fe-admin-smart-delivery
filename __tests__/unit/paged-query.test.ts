// The "Load more" rule shared by Order Chats, both New-chat pickers and the
// vendor Orders page. `count` is the server's FULL total, so the client knows
// whether another page exists — nothing silently stops at the first page.

import { flattenPages, nextPageOf } from "@/lib/query/paged";

const page = (ids: string[], count: number) => ({ count, items: ids.map((id) => ({ id })) });

describe("nextPageOf", () => {
  it("asks for page 2 while fewer rows are loaded than the server counted", () => {
    const p1 = page(["a", "b"], 5);
    expect(nextPageOf(p1, [p1])).toBe(2);
  });

  it("stops once every counted row is loaded", () => {
    const p1 = page(["a", "b"], 3);
    const p2 = page(["c"], 3);
    expect(nextPageOf(p2, [p1, p2])).toBeUndefined();
  });

  it("stops on an empty page even if the count says more (rows deleted mid-scroll)", () => {
    const p1 = page(["a"], 10);
    const p2 = page([], 10);
    expect(nextPageOf(p2, [p1, p2])).toBeUndefined();
  });

  it("stops when the server sends no count (an un-paged backend would loop forever)", () => {
    const p1 = { count: undefined as unknown as number, items: [{ id: "a" }] };
    expect(nextPageOf(p1, [p1])).toBeUndefined();
  });
});

describe("flattenPages", () => {
  it("joins pages in order and drops a row that shifted onto two pages", () => {
    const pages = [page(["a", "b"], 4), page(["b", "c"], 4)];
    expect(flattenPages(pages, (x) => x.id).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("is empty before anything loads", () => {
    expect(flattenPages<{ id: string }>(undefined, (x) => x.id)).toEqual([]);
  });
});
