// useCreateVendor must FORWARD every field the Add-Vendor form collects.
//
// WHY THIS FILE EXISTS: the mutation builds the POST body as an explicit
// allowlist rather than spreading its argument. That is deliberate — the route
// is additionalProperties:false, so an unexpected key 400s the whole create —
// but it means a field can be added to the form and the zod schema and then
// dropped on the floor, with no error anywhere. The vendor is created, the
// request succeeds, and the value is simply gone.
//
// It has happened repeatedly: address, cityId, area and block were all lost
// this way, and then indoljMerchantId was too — an admin typed the merchant id
// on create, got a success toast, and the vendor came back unmapped. They had
// to open Edit and type it again.
//
// So this test reads the SOURCE of the mutation and asserts that every field in
// its typed payload also appears in the body it posts. It is a source-parsing
// guard, like tests/unit/routes/publicEdgeGuard, because the failure is a
// missing line rather than wrong behaviour — nothing runtime can observe it.

import fs from "fs";
import path from "path";

const SRC = fs.readFileSync(path.join(__dirname, "..", "..", "hooks", "use-foodgo.ts"), "utf8");

/** The `mutationFn: async (payload: { … }) => { … axios.post(…, { … }) }` block. */
function createVendorBlock(): string {
  const start = SRC.indexOf("export function useCreateVendor()");
  expect(start).toBeGreaterThan(-1);
  const end = SRC.indexOf("export function ", start + 10);
  return SRC.slice(start, end === -1 ? undefined : end);
}

const block = createVendorBlock();

/** Keys declared on the payload type: `name: string;` / `cnic?: string;` */
function declaredPayloadKeys(src: string): string[] {
  const typeStart = src.indexOf("mutationFn: async (payload: {");
  const bodyStart = src.indexOf('axiosInstance.post<AdminVendor>("/api/v1/admin/vendors/full", {');
  const typeSrc = src.slice(typeStart, bodyStart);
  // Top-level keys only — skip the nested `branch` object's own fields, which
  // are two levels deep and travel as one key.
  return [...typeSrc.matchAll(/^ {6}(\w+)\??:/gm)].map((m) => m[1]);
}

/** Keys actually sent: `name: payload.name,` */
function forwardedKeys(src: string): string[] {
  const bodyStart = src.indexOf('axiosInstance.post<AdminVendor>("/api/v1/admin/vendors/full", {');
  const bodySrc = src.slice(bodyStart);
  return [...bodySrc.matchAll(/^ {8}(\w+):/gm)].map((m) => m[1]);
}

describe("useCreateVendor — the Add-Vendor form's fields reach the server", () => {
  it("⭐ every declared payload field is forwarded in the POST body", () => {
    const declared = declaredPayloadKeys(block);
    const forwarded = new Set(forwardedKeys(block));

    expect(declared.length).toBeGreaterThan(5); // the parse found something real
    const dropped = declared.filter((k) => !forwarded.has(k));
    expect(dropped).toEqual([]);
  });

  it("⭐ forwards indoljMerchantId — the field that was silently dropped", () => {
    // Named explicitly, not just covered by the sweep above: this is the
    // regression an admin actually hit, and a named test says so when it breaks.
    expect(block).toMatch(/indoljMerchantId: payload\.indoljMerchantId/);
  });

  it("omits a blank merchant id rather than posting an empty string", () => {
    // The route is additionalProperties:false with minLength:1, so "" would 400
    // the create for every ordinary vendor who is not on Indolj.
    expect(block).toMatch(/indoljMerchantId: payload\.indoljMerchantId \|\| undefined/);
  });

  it("posts to /vendors/full, not /vendors", () => {
    // Plain POST /vendors inserts a Vendor with no User, so the vendor cannot
    // log in — and it does not accept the merchant id at all.
    expect(block).toContain('"/api/v1/admin/vendors/full"');
  });
});
