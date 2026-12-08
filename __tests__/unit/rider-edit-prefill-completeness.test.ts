// Rider Edit — every field the API returns must reach the form, and every field
// the operator clears must reach the API.
//
// These are two halves of ONE bug and fixing either alone makes things worse:
//
//   • The page prefilled `licensePlate` and `address` with a hard "" even though
//     GET /admin/riders/:id returns both. An operator opening Edit on a rider
//     that has them saw two empty boxes and reported data loss.
//
//   • The submit sent a field only `if (values.field)`. That truthy guard was
//     the ONLY thing stopping the blank prefill from actually overwriting the
//     stored values — and it simultaneously made clearing a field impossible:
//     the key was omitted, the backend kept the old value, and the success toast
//     claimed otherwise. Restore the prefill without replacing that guard and a
//     cosmetic bug becomes a real one, inverted.
//
// So both directions are pinned here.

import type { AdminRider, RiderKyc } from "@/hooks/use-foodgo";
import {
  buildRiderEditDefaults,
  buildRiderKycPatch,
  buildRiderProfilePatch,
  type RiderEditDirtyFields,
} from "@/lib/forms/rider-edit-prefill";

const rider: AdminRider = {
  id: "6b1f0e3a-6d1a-4c0f-9d2e-11aa22bb33cc",
  code: "R-0042",
  fullName: "Ali Raza",
  // Stored in the legacy +92 shape that exists all over foodgo_db.
  phone: "+923001234567",
  cnic: "12345-1234567-1",
  availabilityStatus: "available",
  vehicleType: "motorcycle",
  licensePlate: "ABC-123",
  address: "12 Ferozepur Road, Lahore",
  photoUrl: "/uploads/riders/ali.jpg",
  loginEmail: "923001234567@foodgo.app",
  userStatus: "active",
  hasLoginAccount: true,
};

const kyc: RiderKyc = {
  billPhotoUrl: "/uploads/bill.jpg",
  selfieUrl: "/uploads/selfie.jpg",
  cnicFrontUrl: "/uploads/cnic-f.jpg",
  cnicBackUrl: "/uploads/cnic-b.jpg",
  licenseUrl: "/uploads/licence.jpg",
  guarantors: [],
};

describe("buildRiderEditDefaults — nothing the API returns is thrown away", () => {
  it("binds licensePlate and address instead of blanking them", () => {
    const defaults = buildRiderEditDefaults(rider, kyc);
    expect(defaults.licensePlate).toBe("ABC-123");
    expect(defaults.address).toBe("12 Ferozepur Road, Lahore");
  });

  it("binds the login email and profile photo the form now owns", () => {
    const defaults = buildRiderEditDefaults(rider, kyc);
    expect(defaults.email).toBe("923001234567@foodgo.app");
    expect(defaults.photoUrl).toBe("/uploads/riders/ali.jpg");
  });

  it("shows the STORED login email — never one recomputed from the phone", () => {
    // The backend derives `<digits>@foodgo.app` only when Add Rider omitted an
    // email, and legacy rows derive it from +92… while newer rows derive it from
    // 03…. Recomputing here would display a login that does not exist.
    const defaults = buildRiderEditDefaults({ ...rider, loginEmail: "ali@courier.pk" }, kyc);
    expect(defaults.email).toBe("ali@courier.pk");
  });

  it("normalises phone and CNIC so the resolver does not reject the prefill", () => {
    const defaults = buildRiderEditDefaults(rider, kyc);
    expect(defaults.phone).toBe("03001234567");
    expect(defaults.cnic).toBe("1234512345671");
  });

  it("binds every KYC document slot, licence included", () => {
    const defaults = buildRiderEditDefaults(rider, kyc);
    expect(defaults.cnicFrontUrl).toBe("/uploads/cnic-f.jpg");
    expect(defaults.cnicBackUrl).toBe("/uploads/cnic-b.jpg");
    // The licence round-trips through rider.kycDocuments today. Dropping the tile
    // would orphan every stored {type:'license'} entry.
    expect(defaults.licenseUrl).toBe("/uploads/licence.jpg");
    expect(defaults.billPhotoUrl).toBe("/uploads/bill.jpg");
    expect(defaults.selfieUrl).toBe("/uploads/selfie.jpg");
  });

  it("survives a rider with no KYC at all rather than rendering nothing", () => {
    const defaults = buildRiderEditDefaults(rider, null);
    expect(defaults.fullName).toBe("Ali Raza");
    expect(defaults.licenseUrl).toBe("");
    expect(defaults.guarantors).toHaveLength(2);
  });
});

describe("buildRiderProfilePatch — untouched vs deliberately emptied", () => {
  const values = buildRiderEditDefaults(rider, kyc);

  it("sends nothing when nothing was touched", () => {
    expect(buildRiderProfilePatch(values, {}, { loginIdentityKnown: true })).toEqual({});
  });

  it("sends an EMPTY licence plate when the operator clears it", () => {
    const cleared = { ...values, licensePlate: "" };
    const dirty: RiderEditDirtyFields = { licensePlate: true };
    const patch = buildRiderProfilePatch(cleared, dirty, { loginIdentityKnown: true });
    // The old `if (values.licensePlate)` guard omitted the key here, the backend
    // kept "ABC-123", and the UI said it had saved.
    expect(patch).toHaveProperty("licensePlate", "");
  });

  it("sends an EMPTY address when the operator clears it", () => {
    const patch = buildRiderProfilePatch(
      { ...values, address: "" },
      { address: true },
      { loginIdentityKnown: true }
    );
    expect(patch).toHaveProperty("address", "");
  });

  it("sends null when the profile photo is removed, so it can actually be removed", () => {
    const patch = buildRiderProfilePatch(
      { ...values, photoUrl: "" },
      { photoUrl: true },
      { loginIdentityKnown: true }
    );
    expect(patch).toHaveProperty("photoUrl", null);
  });

  it("never touches a field the operator did not edit", () => {
    const patch = buildRiderProfilePatch(
      { ...values, fullName: "Ali R." },
      { fullName: true },
      { loginIdentityKnown: true }
    );
    expect(patch).toEqual({ fullName: "Ali R." });
    expect(patch).not.toHaveProperty("address");
    expect(patch).not.toHaveProperty("licensePlate");
  });

  it("stores the canonical 13 bare digits however the CNIC was typed", () => {
    const patch = buildRiderProfilePatch(
      { ...values, cnic: "35202-9876543-2" },
      { cnic: true },
      { loginIdentityKnown: true }
    );
    expect(patch.cnic).toBe("3520298765432");
  });

  it("withholds the login email when the API is not serving login identity", () => {
    // Sending `email` to a backend without the User-aware handler lands in
    // row.update() on a Rider, which has no such column: Sequelize drops it and
    // returns 200. Withheld rather than gambled.
    const patch = buildRiderProfilePatch(
      { ...values, email: "new@foodgo.app" },
      { email: true },
      { loginIdentityKnown: false }
    );
    expect(patch).not.toHaveProperty("email");
  });

  it("sends the login email once the API serves it", () => {
    const patch = buildRiderProfilePatch(
      { ...values, email: "  new@foodgo.app  " },
      { email: true },
      { loginIdentityKnown: true }
    );
    expect(patch.email).toBe("new@foodgo.app");
  });

  it("refuses to CLEAR a login email — that would strand the rider at login", () => {
    const patch = buildRiderProfilePatch(
      { ...values, email: "" },
      { email: true },
      { loginIdentityKnown: true }
    );
    expect(patch).not.toHaveProperty("email");
  });
});

describe("buildRiderKycPatch — a removed document is a real edit", () => {
  const values = buildRiderEditDefaults(rider, kyc);

  it("sends nothing when no document was touched", () => {
    expect(buildRiderKycPatch(values, {})).toEqual({});
  });

  it("sends an explicit empty string when a document is removed", () => {
    // The backend reads `url !== undefined` and clears the slot on "". Omitting
    // the key left the old scan on file — a compliance problem, not a UI one.
    const patch = buildRiderKycPatch({ ...values, licenseUrl: "" }, { licenseUrl: true });
    expect(patch).toHaveProperty("licenseUrl", "");
  });

  it("keeps guarantors all-or-nothing", () => {
    const half = {
      ...values,
      guarantors: [
        {
          name: "A",
          contact: "03001112222",
          address: "x",
          cnicFrontUrl: "/a.jpg",
          cnicBackUrl: "/b.jpg",
        },
        { name: "B", contact: "", address: "", cnicFrontUrl: "", cnicBackUrl: "" },
      ],
    };
    const dirty: RiderEditDirtyFields = { guarantors: [{ name: true }, { name: true }] };
    // A half-filled pair is a 400 on the backend, not a partial save.
    expect(buildRiderKycPatch(half, dirty)).not.toHaveProperty("guarantors");
  });

  it("sends both guarantors once both are complete AND touched", () => {
    const complete = {
      ...values,
      guarantors: [0, 1].map((i) => ({
        name: `G${i}`,
        contact: "03001112222",
        address: "x",
        cnicFrontUrl: "/a.jpg",
        cnicBackUrl: "/b.jpg",
      })),
    };
    const dirty: RiderEditDirtyFields = { guarantors: [{ name: true }, {}] };
    expect(buildRiderKycPatch(complete, dirty).guarantors).toHaveLength(2);
  });
});

// Zones are COMPULSORY and editable from this page (the only place an existing
// rider's zones can change). Same two halves as above: the stored zones must
// reach the form, and a PATCH must carry zoneIds only when the operator changed
// the selection — re-sending an unchanged list on every name edit would turn
// any edit of a rider whose zone was since retired into a 400 invalid_zone.
describe("rider zones — prefill and patch", () => {
  const Z1 = "11111111-1111-4111-8111-111111111111";
  const Z2 = "22222222-2222-4222-8222-222222222222";

  it("binds the rider's stored zones", () => {
    expect(buildRiderEditDefaults({ ...rider, zoneIds: [Z1, Z2] }, kyc).zoneIds).toEqual([Z1, Z2]);
  });

  it("a legacy rider without zones (key absent or null) prefills [] — which the schema then refuses", () => {
    expect(buildRiderEditDefaults(rider, kyc).zoneIds).toEqual([]);
    expect(
      buildRiderEditDefaults({ ...rider, zoneIds: null as unknown as string[] }, kyc).zoneIds
    ).toEqual([]);
  });

  const values = buildRiderEditDefaults({ ...rider, zoneIds: [Z1] }, kyc);
  const opts = { loginIdentityKnown: true };

  it("⭐ untouched zones are NOT sent with an unrelated edit", () => {
    const patch = buildRiderProfilePatch(
      { ...values, fullName: "Ali R." },
      { fullName: true },
      opts
    );
    expect(patch).toEqual({ fullName: "Ali R." });
  });

  it("⭐ a per-index dirty array with any true entry sends the FULL selection", () => {
    const next = { ...values, zoneIds: [Z1, Z2] };
    const dirty = { zoneIds: [false, true] } as unknown as RiderEditDirtyFields;
    expect(buildRiderProfilePatch(next, dirty, opts)).toEqual({ zoneIds: [Z1, Z2] });
  });

  it("an all-false dirty array (ticked off and back on) sends nothing", () => {
    const dirty = { zoneIds: [false] } as unknown as RiderEditDirtyFields;
    expect(buildRiderProfilePatch(values, dirty, opts)).toEqual({});
  });

  it("a boolean dirty flag is honoured too (react-hook-form may report the array as a whole)", () => {
    const dirty = { zoneIds: true } as unknown as RiderEditDirtyFields;
    expect(buildRiderProfilePatch({ ...values, zoneIds: [Z2] }, dirty, opts)).toEqual({
      zoneIds: [Z2],
    });
  });
});
