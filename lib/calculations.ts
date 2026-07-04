import type { Transaction } from "./supabase";

export function calcOffsetBalance(transactions: Transaction[], initialOffset = 0): number {
  return transactions.reduce((sum, t) => {
    if (t.type === "income") return sum + t.amount;
    if (t.type === "expense") return sum - t.amount;
    return sum;
  }, initialOffset);
}

export function calcEffectiveLoan(loanAmount: number, offsetBalance: number): number {
  return Math.max(0, loanAmount - offsetBalance);
}

export function calcMonthlySaving(offsetBalance: number, annualRatePct: number): number {
  return (offsetBalance * annualRatePct) / 100 / 12;
}

export function calcAnnualSaving(offsetBalance: number, annualRatePct: number): number {
  return (offsetBalance * annualRatePct) / 100;
}

// ---- Mortgage amortisation --------------------------------------------------
// Models the loan as a running "amount owed" that:
//   * accrues interest daily on (owed - offset), but only CHARGES (capitalises)
//     it into the balance on the 1st of each month — matching how a real
//     mortgage statement works: the balance sits flat all month, then jumps
//     on the 1st, rather than visibly creeping up every single day, and
//   * is reduced by repayments (expenses in categories linked to this loan).
// Everything is DERIVED from the starting balance + as-of date + transactions,
// so nothing is mutated/stored — the current balance is recomputed on demand.

const DAY_MS = 86400000;

/** Whole-day index (UTC) for a 'YYYY-MM-DD' (or longer ISO) date string. */
function dayNum(iso: string): number {
  return Math.floor(new Date(iso.slice(0, 10) + "T00:00:00Z").getTime() / DAY_MS);
}

/** True if the given day-index falls on the 1st of its calendar month (UTC). */
function isFirstOfMonth(day: number): boolean {
  return new Date(day * DAY_MS).getUTCDate() === 1;
}

export type LoanState = {
  owed: number;            // current balance owing (principal + capitalised interest)
  offset: number;          // current offset balance
  effective: number;       // owed - offset (the interest-bearing portion)
  interestAccrued: number; // total interest charged since the as-of date
  repaid: number;          // total repayments applied since the as-of date
  monthlyInterest: number; // interest currently accruing per month on the effective balance
};

export function calcLoanState(opts: {
  startingBalance: number;
  asOf: string; // 'YYYY-MM-DD' — the balance is "current" as of this date
  annualRatePct: number;
  transactions: Transaction[];
  initialOffset: number;
  linkedCatIds: Set<string>;
  now?: Date;
}): LoanState {
  const { startingBalance, asOf, annualRatePct, transactions, initialOffset, linkedCatIds } = opts;
  const now = opts.now ?? new Date();
  const startDay = dayNum(asOf);
  const endDay = dayNum(now.toISOString().slice(0, 10));
  const rate = annualRatePct > 0 ? annualRatePct : 0;
  const dailyRate = rate / 100 / 365;

  // Offset available on `day` = initial + all income/expense strictly before that day.
  // Repayments (expenses in a linked category) are a real withdrawal from the
  // offset, so they count here too — the money physically moves out to pay the loan.
  const offsetBefore = (day: number): number => {
    let s = initialOffset;
    for (const t of transactions) {
      if (dayNum(t.date) < day) {
        if (t.type === "income") s += t.amount;
        else if (t.type === "expense") s -= t.amount;
      }
    }
    return s;
  };
  // Repayments dated exactly `day` = expenses in a linked category.
  const repaymentsOn = (day: number): number => {
    let s = 0;
    for (const t of transactions) {
      if (t.type === "expense" && t.category_id && linkedCatIds.has(t.category_id) && dayNum(t.date) === day) {
        s += t.amount;
      }
    }
    return s;
  };

  let owed = startingBalance;
  let pendingInterest = 0; // accrued daily, not yet charged to the balance
  let interestAccrued = 0; // total interest actually charged (capitalised) so far
  let repaid = 0;

  for (let day = startDay; day < endDay; day++) {
    const interestBearing = Math.max(0, owed - offsetBefore(day));
    pendingInterest += interestBearing * dailyRate;

    const rep = repaymentsOn(day);
    if (rep > 0) { owed -= rep; repaid += rep; if (owed < 0) owed = 0; }

    // Charge the month's accrued interest to the balance on the 1st.
    if (isFirstOfMonth(day + 1)) {
      owed += pendingInterest;
      interestAccrued += pendingInterest;
      pendingInterest = 0;
    }
  }
  // A repayment dated today still pays down the balance immediately.
  const repToday = repaymentsOn(endDay);
  if (repToday > 0) { owed -= repToday; repaid += repToday; if (owed < 0) owed = 0; }

  const offset = calcOffsetBalance(transactions, initialOffset);
  const effective = Math.max(0, owed - offset);
  const monthlyInterest = (effective * rate) / 100 / 12;
  return { owed, offset, effective, interestAccrued, repaid, monthlyInterest };
}

// Mortgage account meta (name + interest rate) stored in localStorage
export type AccountMeta = { name: string; interestRate: string; initialOffset: number; principalAsOf?: string };
const META_KEY = "offset_account_meta";
function readMeta(): Record<string, AccountMeta> {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(META_KEY) ?? "{}"); } catch { return {}; }
}
export function getAccountMeta(id: string): AccountMeta {
  const stored = readMeta()[id];
  return stored
    ? { name: stored.name ?? "", interestRate: stored.interestRate ?? "", initialOffset: stored.initialOffset ?? 0, principalAsOf: stored.principalAsOf }
    : { name: "", interestRate: "", initialOffset: 0 };
}
/** Returns the loan's accrual start date, seeding it to today on first use. */
export function ensurePrincipalAsOf(accountId: string): string {
  const meta = getAccountMeta(accountId);
  if (meta.principalAsOf) return meta.principalAsOf;
  const today = new Date().toISOString().slice(0, 10);
  setAccountMeta(accountId, { ...meta, principalAsOf: today });
  return today;
}
export function setAccountMeta(id: string, meta: AccountMeta) {
  const all = readMeta(); all[id] = meta;
  localStorage.setItem(META_KEY, JSON.stringify(all));
}
export function removeAccountMeta(id: string) {
  const all = readMeta(); delete all[id];
  localStorage.setItem(META_KEY, JSON.stringify(all));
}

// Baseline stored in localStorage per account
export type Baseline = { date: string; netValue: number };
const BL_KEY = "offset_baseline";
function readBaselines(): Record<string, Baseline> {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(BL_KEY) ?? "{}"); } catch { return {}; }
}
export function getBaseline(accountId: string): Baseline | null {
  return readBaselines()[accountId] ?? null;
}
export function setBaseline(accountId: string, bl: Baseline) {
  const all = readBaselines(); all[accountId] = bl;
  localStorage.setItem(BL_KEY, JSON.stringify(all));
}
