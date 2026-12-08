// Payout bank account — one IBAN rule for the vendor withdrawal form and the
// Add-Vendor saved account (mirrors backend helpers/payoutAccount.js). The saved
// account pre-fills the withdrawal form ("Prefetch"), so the two must agree.
import { createWithdrawalSchema, payoutIbanSchema } from "@/validations/withdrawal";
import { addVendorSchema } from "@/validations/adminValidation";

describe("payoutIbanSchema (6–34 letters or digits)", () => {
  it("accepts a 6-character account number and a spaced IBAN, canonicalised", () => {
    expect(payoutIbanSchema.parse("12 34 56")).toBe("123456");
    expect(payoutIbanSchema.parse("pk36 scbl 0000 0011 2345 6702")).toBe(
      "PK36SCBL0000001123456702"
    );
  });

  it("refuses 5 characters, 35 characters and punctuation", () => {
    expect(payoutIbanSchema.safeParse("12345").success).toBe(false);
    expect(payoutIbanSchema.safeParse("A".repeat(35)).success).toBe(false);
    expect(payoutIbanSchema.safeParse("1234-5678").success).toBe(false);
  });

  it("is the rule the withdrawal form applies", () => {
    const base = { amount: "100", bankName: "HBL", accountTitle: "Ali" };
    expect(createWithdrawalSchema.safeParse({ ...base, iban: "123456" }).success).toBe(true);
    expect(createWithdrawalSchema.safeParse({ ...base, iban: "12345" }).success).toBe(false);
  });
});

describe("addVendorSchema — saved payout account", () => {
  const base = {
    name: "Ali Foods",
    ownerName: "Ali Khan",
    phone: "03001234567",
    email: "ali@example.com",
    address: "Shop 1, Main Boulevard",
    password: "secret123",
  };

  it("is optional: a vendor with no account entered is valid", () => {
    const r = addVendorSchema.safeParse({
      ...base,
      payoutBankName: "",
      payoutAccountTitle: "",
      payoutIban: "",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.payoutIban).toBeUndefined();
      expect(r.data.payoutBankName).toBeUndefined();
    }
  });

  it("is all-or-nothing: a bank with no IBAN is refused on the missing field", () => {
    const r = addVendorSchema.safeParse({ ...base, payoutBankName: "Meezan Bank" });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join("."));
      expect(paths).toEqual(expect.arrayContaining(["payoutAccountTitle", "payoutIban"]));
    }
  });

  it("canonicalises a complete account", () => {
    const r = addVendorSchema.safeParse({
      ...base,
      payoutBankName: "Meezan Bank",
      payoutAccountTitle: "Ali Foods",
      payoutIban: "pk36 mezn 0000 0011 2345 6702",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.payoutIban).toBe("PK36MEZN0000001123456702");
  });
});
