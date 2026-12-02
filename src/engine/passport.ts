// The Financial Passport: a lender-ready summary of the shop's evidence.
// Every figure is computed here. Claude only writes the explanation, and it
// may only refer to the facts listed in `facts`.

import { addDays, monthKey } from "./dates";
import { cashPosition, completeWeeks, monthly, pnl, sum } from "./books";
import { receivablesSummary } from "./debtors";
import { baseline, loanRepayment } from "./forecast";
import { reconcile } from "./reconcile";
import { naira } from "./format";
import type { Dataset } from "./types";

export interface ScorePart {
  key: "verification" | "consistency" | "profitability" | "buffer" | "debtors" | "growth";
  label: string;
  weight: number;
  score: number; // 0-100
  evidence: string;
}

export interface Fact { key: string; label: string; value: string }

export interface PassportData {
  version: 1;
  shop: { name: string; owner: string; area: string; kind: string; openedYear: number };
  period: { from: string; to: string; months: number };
  issuedOn: string;
  score: number;
  band: "A" | "B" | "C" | "D" | "E";
  parts: ScorePart[];
  metrics: {
    avgMonthlyRevenue: number;
    avgMonthlyNetProfit: number;
    grossMarginPct: number;
    verifiedPct: number;
    verifiedRevenue: number;
    cashNow: number;
    bufferWeeks: number;
    receivables: number;
    receivablesOver30Pct: number;
    trendPctPerMonth: number;
    weeklyRevenueCv: number;
    openIssues: number;
  };
  capacity: { monthlyRepayment: number; suggestedLoan: number; termMonths: number; monthlyRatePct: number };
  monthlyRevenue: { month: string; revenue: number; netProfit: number }[];
  facts: Fact[];
}

const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x)));

export function buildPassport(ds: Dataset, opts: { termMonths?: number; monthlyRatePct?: number } = {}): PassportData {
  const termMonths = opts.termMonths ?? 6;
  const monthlyRatePct = opts.monthlyRatePct ?? 4;
  const rec = reconcile(ds);
  const months = monthly(ds).filter((m) => isFullMonth(ds, m.month));
  const avgRev = Math.round(sum(months.map((m) => m.revenue)) / Math.max(1, months.length));
  const avgNet = Math.round(sum(months.map((m) => m.netProfit)) / Math.max(1, months.length));
  const first = ds.sales[0]?.date ?? ds.shop.asOf;
  const all = pnl(ds, first, ds.shop.asOf);
  const b = baseline(ds);
  const weeks = completeWeeks(ds).slice(-16).map((w) => w.revenue);
  const mean = sum(weeks) / Math.max(1, weeks.length);
  const sd = Math.sqrt(sum(weeks.map((x) => (x - mean) ** 2)) / Math.max(1, weeks.length));
  const cv = mean ? sd / mean : 1;
  const cash = cashPosition(ds).total;
  const weeklyOut = b.weeklyCogs + b.weeklyFixed + b.weeklyOther;
  const bufferWeeks = Math.round((cash / Math.max(1, weeklyOut)) * 10) / 10;
  const recv = receivablesSummary(ds);
  // Personal transfers out of the business account reduce what is left to repay a loan.
  const personalMonthly = Math.round((b.weeklyOther * 52) / 12);
  const free = Math.max(0, avgNet - personalMonthly);
  const verifiedShare = rec.coveragePct / 100;
  const monthlyRepayment = Math.round((free * 0.4 * verifiedShare) / 1000) * 1000;
  const suggestedLoan = Math.round(((monthlyRepayment * termMonths) / (1 + (monthlyRatePct / 100) * termMonths)) / 10000) * 10000;
  const check = loanRepayment(suggestedLoan, monthlyRatePct, termMonths);

  const parts: ScorePart[] = [
    { key: "verification", label: "Sales confirmed by bank", weight: 30, score: clamp((rec.coveragePct - 70) * (100 / 28)),
      evidence: `${rec.coveragePct}% of checkable sales matched to the bank statement` },
    { key: "consistency", label: "Steady sales", weight: 20, score: clamp(100 - cv * 400),
      evidence: `Weekly sales vary by ${Math.round(cv * 100)}% around the average` },
    { key: "profitability", label: "Profit", weight: 15, score: clamp((all.netMarginPct / 10) * 100),
      evidence: `Net margin ${all.netMarginPct}%, gross margin ${all.grossMarginPct}%` },
    { key: "buffer", label: "Cash buffer", weight: 15, score: clamp((bufferWeeks / 4) * 100),
      evidence: `Cash covers ${bufferWeeks} weeks of all spending` },
    { key: "debtors", label: "Customer credit", weight: 10, score: clamp(100 - recv.over30Pct),
      evidence: `${recv.over30Pct}% of money owed is more than 30 days old` },
    { key: "growth", label: "Growth", weight: 10, score: clamp(50 + b.trendPctPerMonth * 10),
      evidence: `Sales trend ${b.trendPctPerMonth >= 0 ? "+" : ""}${b.trendPctPerMonth}% a month` },
  ];
  const score = Math.round(sum(parts.map((p) => p.score * p.weight)) / 100);
  const band = score >= 80 ? "A" : score >= 68 ? "B" : score >= 55 ? "C" : score >= 40 ? "D" : "E";

  const metrics = {
    avgMonthlyRevenue: avgRev,
    avgMonthlyNetProfit: avgNet,
    grossMarginPct: all.grossMarginPct,
    verifiedPct: rec.coveragePct,
    verifiedRevenue: rec.verifiedRevenue,
    cashNow: cash,
    bufferWeeks,
    receivables: recv.total,
    receivablesOver30Pct: recv.over30Pct,
    trendPctPerMonth: b.trendPctPerMonth,
    weeklyRevenueCv: Math.round(cv * 1000) / 10,
    openIssues: rec.issues.length,
  };

  const facts: Fact[] = [
    { key: "months", label: "Months of till records", value: String(months.length) },
    { key: "avg_revenue", label: "Average monthly sales", value: naira(avgRev) },
    { key: "avg_net", label: "Average monthly net profit", value: naira(avgNet) },
    { key: "gross_margin", label: "Gross margin", value: `${all.grossMarginPct}%` },
    { key: "verified", label: "Sales matched to bank", value: `${rec.coveragePct}%` },
    { key: "cash_now", label: "Cash and bank today", value: naira(cash) },
    { key: "buffer", label: "Weeks of spending covered by cash", value: String(bufferWeeks) },
    { key: "trend", label: "Sales trend per month", value: `${b.trendPctPerMonth}%` },
    { key: "volatility", label: "Weekly sales variation", value: `${Math.round(cv * 100)}%` },
    { key: "receivables", label: "Owed by customers", value: naira(recv.total) },
    { key: "receivables_old", label: "Share of debt over 30 days", value: `${recv.over30Pct}%` },
    { key: "personal", label: "Monthly payments from business account not in books", value: naira(personalMonthly) },
    { key: "cash_gap", label: "Cash takings not banked", value: naira(Math.max(0, rec.cash.gap)) },
    { key: "missing_transfers", label: "Transfer sales that never arrived", value: naira(sum(rec.transfer.missing.map((m) => m.gap))) },
    { key: "repayment", label: "Comfortable monthly repayment", value: naira(monthlyRepayment) },
    { key: "suggested_loan", label: `Loan this supports over ${termMonths} months at ${monthlyRatePct}% a month`, value: naira(suggestedLoan) },
    { key: "loan_total", label: "Total to repay on that loan", value: naira(check.totalRepay) },
    { key: "score", label: "Evidence score", value: `${score} (${band})` },
  ];

  return {
    version: 1,
    shop: { name: ds.shop.name, owner: ds.shop.owner, area: ds.shop.area, kind: ds.shop.kind, openedYear: ds.shop.openedYear },
    period: { from: first, to: ds.shop.asOf, months: months.length },
    issuedOn: ds.shop.asOf,
    score, band, parts, metrics,
    capacity: { monthlyRepayment, suggestedLoan, termMonths, monthlyRatePct },
    monthlyRevenue: months.map((m) => ({ month: m.month, revenue: m.revenue, netProfit: m.netProfit })),
    facts,
  };
}

function isFullMonth(ds: Dataset, month: string): boolean {
  const first = ds.sales[0]?.date ?? "";
  const lastDay = addDays(monthKey(addDays(month + "-01", 32)) + "-01", -1);
  return first <= month + "-01" && lastDay <= ds.shop.asOf;
}

/** Stable JSON: object keys sorted, so the same passport always hashes the same. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export async function fingerprint(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonical(value));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
