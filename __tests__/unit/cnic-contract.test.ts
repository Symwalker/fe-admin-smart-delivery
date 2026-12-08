import {
  CNIC_REGEX,
  toCnic,
  cnic,
  cnicOptional,
  cnicEditable,
} from "@/validations/field-contracts";

describe("cnic field contract", () => {
  it("normalises the written form to 13 bare digits", () => {
    expect(toCnic("35202-1234567-1")).toBe("3520212345671");
    expect(toCnic(" 35202 1234567 1 ")).toBe("3520212345671");
    expect(toCnic(null)).toBe("");
  });

  it("accepts both written forms and rejects a wrong length", () => {
    expect(cnic().safeParse("3520212345671").success).toBe(true);
    expect(cnic().safeParse("35202-1234567-1").success).toBe(true);
    expect(cnic().safeParse("352021234567").success).toBe(false); // 12 digits
    expect(cnic().safeParse("").success).toBe(false);
  });

  it("optional variant lets a blank field through but not a bad one", () => {
    expect(cnicOptional().safeParse(undefined).success).toBe(true);
    expect(cnicOptional().safeParse("").success).toBe(true);
    expect(cnicOptional().safeParse("123").success).toBe(false);
  });

  it("edit variant keeps a legacy row saveable without loosening the rule", () => {
    const legacy = "352021234"; // 9 digits — what a STRING(50) column happily stored
    const schema = cnicEditable(legacy);
    expect(schema.safeParse(legacy).success).toBe(true); // untouched → still saveable
    expect(schema.safeParse("35202123").success).toBe(false); // edited → strict again
    expect(schema.safeParse("35202-1234567-1").success).toBe(true); // corrected → fine
  });

  it("edit variant tolerates the prefilled (normalised) legacy value", () => {
    // The edit page prefills through toCnic(), so a dashed legacy value arrives
    // at the field already stripped. Both shapes must be accepted, or the
    // prefill itself would make the form unsaveable.
    const stored = "35202-12345-1"; // 11 digits — legacy, violates the rule
    const schema = cnicEditable(stored);
    expect(schema.safeParse(stored).success).toBe(true);
    expect(schema.safeParse(toCnic(stored)).success).toBe(true);
    expect(schema.safeParse("35202123456").success).toBe(false); // different, still 11
  });

  it("CNIC_REGEX is the stored shape, not the input shape", () => {
    expect(CNIC_REGEX.test("3520212345671")).toBe(true);
    expect(CNIC_REGEX.test("35202-1234567-1")).toBe(false);
  });
});
