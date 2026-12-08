import fs from "fs";
import path from "path";
import { createAdminOrderSchema } from "@/validations/order";
import { createVendorOrderSchema } from "@/validations/vendor";

const BASE = {
  branchId: "11111111-1111-4111-8111-111111111111",
  customerName: "Ali",
  customerPhone: "03001234567",
  customerAddress: "House 1, Street 2",
};

describe.each([
  ["admin", createAdminOrderSchema],
  ["vendor", createVendorOrderSchema],
])("%s order total by payment type", (_name, schema) => {
  it.each([[0], ["0"], [""], [undefined]])("COD refuses a total of %p", (orderTotal) => {
    const result = schema.safeParse({ ...BASE, paymentType: "cod", orderTotal });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["orderTotal"]);
    expect(result.error?.issues[0].message).toBe("Order total must be greater than 0");
  });

  it("defaults to COD, so no payment type still needs a total", () => {
    expect(schema.safeParse({ ...BASE, orderTotal: 0 }).success).toBe(false);
  });

  it("COD accepts a real total", () => {
    expect(schema.parse({ ...BASE, paymentType: "cod", orderTotal: "500" }).orderTotal).toBe(500);
  });

  it.each([[0], [""], [undefined]])("online accepts %p and sends 0", (orderTotal) => {
    expect(schema.parse({ ...BASE, paymentType: "online", orderTotal }).orderTotal).toBe(0);
  });

  it("the COD error shows alongside other field errors", () => {
    const result = schema.safeParse({
      ...BASE,
      customerName: "",
      paymentType: "cod",
      orderTotal: 0,
    });
    const paths = result.error?.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["customerName", "orderTotal"]));
  });

  it.each([["hybrid"], ["wallet"]])("refuses the removed payment type %s", (paymentType) => {
    expect(schema.safeParse({ ...BASE, paymentType, orderTotal: 500 }).success).toBe(false);
  });
});

describe.each([["admin"], ["vendor"]])("%s create-order page", (portal) => {
  const page = fs.readFileSync(
    path.join(process.cwd(), `app/[locale]/${portal}/orders/new/page.tsx`),
    "utf8"
  );

  it("offers only COD and online", () => {
    expect(page.match(/<SelectItem value="(cod|online|hybrid|wallet)"/g)).toEqual([
      '<SelectItem value="cod"',
      '<SelectItem value="online"',
    ]);
  });

  it("disables the total for online", () => {
    expect(page).toContain('disabled={selectedPayment === "online"}');
  });
});
