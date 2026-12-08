// Banks and mobile wallets a payout can be sent to, shown in the withdrawal
// bank picker. Proper names — never translated. Anything missing here is
// typed through the picker's "Other" option, so the list is a convenience, not
// a constraint (the backend accepts any bank name). Keep in step with the app
// copy in delivery-app-multi-tenant/lib/features/wallet/data/pk_banks.dart.
export const PK_BANKS = [
  "Al Baraka Bank",
  "Allied Bank (ABL)",
  "Askari Bank",
  "Bank Al Habib",
  "Bank Alfalah",
  "Bank Makramah (Summit Bank)",
  "Bank of Khyber",
  "Bank of Punjab",
  "BankIslami",
  "Dubai Islamic Bank",
  "Easypaisa (Telenor Microfinance Bank)",
  "Faysal Bank",
  "First Women Bank",
  "Habib Bank (HBL)",
  "Habib Metropolitan Bank",
  "HBL Microfinance Bank",
  "JazzCash (Mobilink Microfinance Bank)",
  "JS Bank",
  "Khushhali Microfinance Bank",
  "MCB Bank",
  "MCB Islamic Bank",
  "Meezan Bank",
  "National Bank of Pakistan (NBP)",
  "NayaPay",
  "SadaPay",
  "Samba Bank",
  "Silkbank",
  "Sindh Bank",
  "Soneri Bank",
  "Standard Chartered Bank",
  "U Microfinance Bank",
  "United Bank (UBL)",
  "Zarai Taraqiati Bank (ZTBL)",
] as const;

export function isListedBank(name: string | null | undefined): boolean {
  return !!name && (PK_BANKS as readonly string[]).includes(name);
}
