import { createAdminOrderSchema } from "@/validations/order";
import { createVendorOrderSchema } from "@/validations/vendor";

// ─── customerArea travels through BOTH order-create schemas ───────────────────
// The area-rate-card contract adds an optional `customerArea` to order creation
// (admin + vendor web + Flutter vendor). Zod object schemas STRIP unknown keys,
// so unless the field is declared, the form can set it and the POST body will
// silently not contain it — the server then never area-prices the order. These
// tests lock the key into the parsed output.

const ADMIN_BASE = {
  branchId: "3f8a2b1c-5d6e-4f70-8a91-b2c3d4e5f607",
  customerName: "Test Customer",
  customerPhone: "03001234567",
  customerAddress: "House 12, Street 4",
  orderTotal: 500,
};

const VENDOR_BASE = {
  branchId: "3f8a2b1c-5d6e-4f70-8a91-b2c3d4e5f607",
  customerName: "Test Customer",
  customerPhone: "03001234567",
  customerAddress: "House 12, Street 4",
  orderTotal: 500,
};

describe("admin create-order schema — customerArea", () => {
  it("carries customerArea through parse when provided", () => {
    const parsed = createAdminOrderSchema.parse({
      ...ADMIN_BASE,
      customerArea: "Gulshan block 5",
    });
    expect(parsed.customerArea).toBe("Gulshan block 5");
  });

  it("stays optional — omitting it still validates and stays absent", () => {
    const parsed = createAdminOrderSchema.parse(ADMIN_BASE);
    expect(parsed.customerArea).toBeUndefined();
  });

  it("rejects a customerArea longer than the 160-char column", () => {
    const result = createAdminOrderSchema.safeParse({
      ...ADMIN_BASE,
      customerArea: "x".repeat(161),
    });
    expect(result.success).toBe(false);
  });
});

describe("vendor create-order schema — customerArea", () => {
  it("carries customerArea through parse when provided", () => {
    const parsed = createVendorOrderSchema.parse({
      ...VENDOR_BASE,
      customerArea: "Gulistane johor block 7",
    });
    expect(parsed.customerArea).toBe("Gulistane johor block 7");
  });

  it("stays optional — omitting it still validates and stays absent", () => {
    const parsed = createVendorOrderSchema.parse(VENDOR_BASE);
    expect(parsed.customerArea).toBeUndefined();
  });
});
