// Cross-checks the till (what the shop says it sold) against the bank
// statement (what actually arrived). This is what turns self-reported numbers
// into evidence a lender can trust.

import { addDays, dateRange } from "./dates";
import { sum } from "./books";
import { naira } from "./format";
import { shortDate } from "./dates";
import type { BankLine, Dataset } from "./types";

export type CreditKind = "transfers" | "pos" | "cash" | "customer";

export function classifyCredit(b: BankLine): CreditKind {
  const d = b.description.toUpperCase();
  if (d.includes("CASH DEPOSIT")) return "cash";
  if (d.includes("POS")) return "pos";
  if (d.startsWith("TRF FROM")) return "customer";
  return "transfers";
}

export interface DayGap { date: string; till: number; bank: number; gap: number }
export interface CashPeriod { from: string; to: string; expected: number; deposited: number; gap: number; ratio: number; flagged: boolean }
export interface UnmatchedDebit { id: string; date: string; description: string; amount: number; hint: "possible_duplicate" | "not_in_books" }

export interface Issue {
  id: string;
  kind: "missing_transfer" | "cash_short" | "possible_duplicate" | "not_in_books" | "pos_short";
  date: string;
  amount: number;
  title: string;
  detail: string;
}

export interface Reconciliation {
  statementEnd: string;
  checkedRevenue: number; // sales that should show up in the bank (credit sales excluded)
  verifiedRevenue: number;
  coveragePct: number;
  transfer: { days: number; matchedDays: number; missing: DayGap[] };
  pos: { days: number; matchedDays: number; short: DayGap[]; feesPaid: number };
  cash: { takings: number; spentFromTill: number; deposited: number; expectedBanked: number; gap: number; periods: CashPeriod[] };
  unmatchedDebits: UnmatchedDebit[];
  issues: Issue[];
}

const near = (a: number, b: number, rel = 0.01, abs = 500) => Math.abs(a - b) <= Math.max(abs, Math.abs(b) * rel);

export function reconcile(ds: Dataset): Reconciliation {
  // Only check days the bank statement covers; newer sales wait for the next statement.
  const statementEnd = ds.bank.reduce((m, b) => (b.date > m ? b.date : m), "");
  const lastDay = statementEnd && statementEnd < ds.shop.asOf ? statementEnd : ds.shop.asOf;
  const days = dateRange(ds.sales[0]?.date ?? lastDay, lastDay);
  const tillBy = (method: "cash" | "transfer" | "pos") => {
    const m = new Map<string, number>();
    for (const s of ds.sales) if (s.method === method) m.set(s.date, (m.get(s.date) ?? 0) + s.total);
    return m;
  };
  const bankBy = (kind: CreditKind) => {
    const m = new Map<string, number>();
    for (const b of ds.bank) if (b.amount > 0 && classifyCredit(b) === kind) m.set(b.date, (m.get(b.date) ?? 0) + b.amount);
    return m;
  };

  // 1. Transfers: same-day match
  const tillTrf = tillBy("transfer");
  const bankTrf = bankBy("transfers");
  const missing: DayGap[] = [];
  let trfDays = 0, trfMatched = 0, trfVerified = 0;
  for (const d of days) {
    const till = tillTrf.get(d) ?? 0;
    if (!till) continue;
    trfDays++;
    const bank = bankTrf.get(d) ?? 0;
    if (near(bank, till, 0.005, 300)) { trfMatched++; trfVerified += till; }
    else {
      trfVerified += Math.min(bank, till);
      if (till > bank) missing.push({ date: d, till, bank, gap: till - bank });
    }
  }

  // 2. POS: settles 1 to 3 days later, less the provider fee
  const tillPos = tillBy("pos");
  const bankPos = bankBy("pos");
  const usedPos = new Set<string>();
  const short: DayGap[] = [];
  let posDays = 0, posMatched = 0, posVerified = 0, feesPaid = 0;
  for (const d of days) {
    const till = tillPos.get(d) ?? 0;
    if (!till) continue;
    posDays++;
    let found = false;
    for (let k = 1; k <= 3 && !found; k++) {
      const sd = addDays(d, k);
      const bank = bankPos.get(sd);
      if (bank !== undefined && !usedPos.has(sd) && near(bank, till * 0.995, 0.01, 300)) {
        usedPos.add(sd); found = true; posMatched++; posVerified += till; feesPaid += till - bank;
      }
    }
    if (!found && d < addDays(lastDay, -2)) short.push({ date: d, till, bank: 0, gap: till });
    if (!found && d >= addDays(lastDay, -2)) posDays--; // not due yet
  }

  // 3. Cash: takings minus till spending should be banked at each deposit
  const cashSales = tillBy("cash");
  const cashPay = new Map<string, number>();
  for (const p of ds.payments) if (p.method === "cash") cashPay.set(p.date, (cashPay.get(p.date) ?? 0) + p.amount);
  const cashSpend = new Map<string, number>();
  for (const e of ds.expenses) if (e.paidFrom === "cash") cashSpend.set(e.date, (cashSpend.get(e.date) ?? 0) + e.amount);
  const deposits = bankBy("cash");
  const periods: CashPeriod[] = [];
  let periodStart = days[0], expected = 0;
  for (const d of days) {
    expected += (cashSales.get(d) ?? 0) + (cashPay.get(d) ?? 0) - (cashSpend.get(d) ?? 0);
    const dep = deposits.get(d);
    if (dep !== undefined) {
      const gap = expected - dep;
      periods.push({ from: periodStart, to: d, expected, deposited: dep, gap, ratio: expected ? dep / expected : 1, flagged: false });
      expected = 0;
      periodStart = addDays(d, 1);
    }
  }
  // The till float rolls between periods, so judge gaps over a rolling pair of periods.
  for (const p of periods) p.flagged = p.expected > 0 && p.ratio < 0.85;
  const takings = sum([...cashSales.values()]) + sum([...cashPay.values()]);
  const spentFromTill = sum([...cashSpend.values()]);
  const deposited = sum([...deposits.values()]);
  // Only judge cash up to the last deposit: takings since then are still in the till.
  const cashGap = sum(periods.map((p) => p.gap));
  const cashSalesTotal = sum([...cashSales.entries()].filter(([d]) => d <= lastDay).map(([, v]) => v));
  const cashVerified = Math.max(0, Math.min(cashSalesTotal, cashSalesTotal - Math.max(0, cashGap)));

  // 4. Bank debits that are not in the books
  const bankExpenses = ds.expenses.filter((e) => e.paidFrom === "bank").map((e) => ({ ...e, used: false }));
  const unmatchedDebits: UnmatchedDebit[] = [];
  const matchedKey = new Map<string, number>();
  for (const b of ds.bank.filter((x) => x.amount < 0)) {
    const amt = -b.amount;
    const hit = bankExpenses.find((e) => !e.used && e.amount === amt && Math.abs(Date.parse(e.date) - Date.parse(b.date)) <= 3 * 86400000);
    const key = `${b.date}|${b.description}|${amt}`;
    if (hit) { hit.used = true; matchedKey.set(key, (matchedKey.get(key) ?? 0) + 1); continue; }
    unmatchedDebits.push({ id: b.id, date: b.date, description: b.description, amount: amt, hint: matchedKey.has(key) ? "possible_duplicate" : "not_in_books" });
  }

  const inWindow = (m: Map<string, number>) => sum([...m.entries()].filter(([d]) => d <= lastDay).map(([, v]) => v));
  const checkedRevenue = inWindow(tillTrf) + inWindow(tillPos) + cashSalesTotal;
  // With no statement uploaded, nothing is confirmed yet.
  const verifiedRevenue = ds.bank.length ? trfVerified + posVerified + cashVerified : 0;

  // Issues list, largest first, for the UI and for Claude to explain
  const issues: Issue[] = [];
  for (const m of missing) issues.push({
    id: `trf-${m.date}`, kind: "missing_transfer", date: m.date, amount: m.gap,
    title: "Transfer sale never reached the bank",
    detail: `Till shows transfers of ${naira(m.till)} on ${shortDate(m.date)} but only ${naira(m.bank)} arrived.`,
  });
  const flagged = periods.filter((p) => p.flagged);
  if (flagged.length) {
    const gap = sum(flagged.map((p) => p.gap));
    issues.push({
      id: `cash-${flagged[0].from}`, kind: "cash_short", date: flagged[0].from, amount: gap,
      title: "Cash takings not banked",
      detail: `Between ${shortDate(flagged[0].from)} and ${shortDate(flagged[flagged.length - 1].to)}, ${flagged.length} cash deposits were short by ${naira(gap)} in total.`,
    });
  }
  for (const u of unmatchedDebits) issues.push({
    id: `dr-${u.id}`, kind: u.hint, date: u.date, amount: u.amount,
    title: u.hint === "possible_duplicate" ? "Possible duplicate payment" : "Bank payment not in your books",
    detail: `${u.description} on ${shortDate(u.date)}`,
  });
  for (const s of short) issues.push({
    id: `pos-${s.date}`, kind: "pos_short", date: s.date, amount: s.gap,
    title: "POS sales not settled", detail: `POS takings of ${naira(s.till)} on ${shortDate(s.date)} have no matching settlement.`,
  });
  issues.sort((a, b) => b.amount - a.amount);

  return {
    statementEnd: lastDay,
    checkedRevenue,
    verifiedRevenue,
    coveragePct: checkedRevenue ? Math.round((verifiedRevenue / checkedRevenue) * 1000) / 10 : 0,
    transfer: { days: trfDays, matchedDays: trfMatched, missing },
    pos: { days: posDays, matchedDays: posMatched, short, feesPaid },
    cash: { takings, spentFromTill, deposited, expectedBanked: sum(periods.map((p) => p.expected)), gap: cashGap, periods },
    unmatchedDebits,
    issues,
  };
}
