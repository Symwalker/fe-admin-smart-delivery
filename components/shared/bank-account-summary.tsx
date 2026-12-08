import type { WithdrawalRequest } from "@/hooks/use-foodgo";

// Payout account of a withdrawal request, shared by the vendor's own history and
// the admin payout queue so both read the account the same way.

/** Bank · title on one line, IBAN below. Rows filed before the bank fields fall back to the note. */
export function BankAccountSummary({ request }: { request: WithdrawalRequest }) {
  if (!request.bankName && !request.iban) {
    return <p className="text-xs text-muted-foreground truncate">{request.note ?? "—"}</p>;
  }
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-foreground truncate">
        {[request.bankName, request.accountTitle].filter(Boolean).join(" · ")}
      </p>
      {request.iban && (
        <p className="text-[11px] font-mono text-muted-foreground" dir="ltr">
          {request.iban}
        </p>
      )}
    </div>
  );
}
