// An admin must see WHICH BRANCH a top-up credits before approving it.
//
// A vendor with several branches picks one, and the credit posts to that
// branch's payable (`branch:<id>:payable`). Approving without seeing it means
// releasing money into an account the admin did not choose and cannot verify —
// and the figure is not recoverable from the row afterwards without a ledger
// lookup.
//
// The server already returned `branchName` (walletTopup.service.list joins it
// through helpers/requesterNames.attachOwnerNames); it was simply not rendered
// on either surface. Dead data behind a money decision fails no test, which is
// why this one exists.
//
// Source guards rather than render harnesses: neither page mounts without
// react-query, next-intl and the router, and what regressed here is a missing
// JSX node — cheaper and more durable to read from the source.

import fs from "fs";
import path from "path";

import enAdmin from "@/i18n/messages/en/admin";
import urAdmin from "@/i18n/messages/ur/admin";
import arAdmin from "@/i18n/messages/ar/admin";

const read = (p: string) => fs.readFileSync(path.join(__dirname, "../..", p), "utf8");

const QUEUE = "app/[locale]/admin/topup-requests/page.tsx";
const MODAL = "components/shared/topup-decision-modal.tsx";

type Admin = { topup: { labelBranch?: string; labelRider?: string } };
const LOCALES: [string, Admin][] = [
  ["en", enAdmin as unknown as Admin],
  ["ur", urAdmin as unknown as Admin],
  ["ar", arAdmin as unknown as Admin],
];

describe("the admin can see which branch a top-up credits", () => {
  it("the decision modal renders branchName", () => {
    const src = read(MODAL);
    expect(src).toContain("request.branchName");
    expect(src).toContain("labelBranch");
  });

  it("the queue row renders branchName", () => {
    expect(read(QUEUE)).toContain("request.branchName");
  });

  it("both render it CONDITIONALLY — a rider has no branch", () => {
    // Guarding against an unconditional render, which would print an empty
    // Branch row on every rider request and read as "branch unknown".
    for (const file of [QUEUE, MODAL]) {
      expect(read(file)).toMatch(/request\.branchName\s*&&/);
    }
  });

  it("labelBranch exists in every locale", () => {
    // A missing key renders the raw path ("admin.topup.labelBranch") next to a
    // branch name, on the screen where money is released.
    for (const [locale, messages] of LOCALES) {
      expect([locale, messages.topup.labelBranch?.trim() || null]).not.toEqual([locale, null]);
      // …and it is not just a copy of the Rider label.
      expect(messages.topup.labelBranch).not.toEqual(messages.topup.labelRider);
    }
  });
});
