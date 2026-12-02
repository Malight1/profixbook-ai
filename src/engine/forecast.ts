// 13-week cash forecast and what-if scenarios. Pure arithmetic on the
// shop's own recent history, so every number can be traced and re-run.

import { addDays } from "./dates";
import { cashPosition, completeWeeks, pnl, sum } from "./books";
import { reconcile } from "./reconcile";
import { naira } from "./format";
import type { Dataset } from "./types";

export interface Scenario {
  salesChangePct?: number; // e.g. 10 for +10% sales
  priceChangePct?: number; // raises revenue and margin, not cost
  newMonthlyCost?: number; // e.g. a new staff salary
  newMonthlyCostLabel?: string;
  oneOffSpend?: number; // e.g. a freezer, paid in week 1
  oneOffLabel?: string;
  loanAmount?: number; // received in week 1
  loanMonthlyRatePct?: number; // flat monthly interest, e.g. 4
  loanMonths?: number;
  stockUpForSeason?: number; // extra stock bought in week 1, sold back over the following weeks at normal margin
}

export interface ForecastWeek {
  week: number;
  start: string;
  moneyIn: number;
  moneyOut: number;
  net: number;
  closing: number;
  notes: string[];
}

export interface Forecast {
  opening: number;
  weeks: ForecastWeek[];
  lowestBalance: number;
  lowestWeek: number;
  endBalance: number;
  goesNegative: boolean;
  firstNegativeWeek: number | null;
  baseline: { weeklyRevenue: number; weeklyCogs: number; weeklyFixed: number; weeklyOther: number; grossMarginPct: number };
  loan?: { monthlyRepayment: number; totalRepay: number; totalInterest: number; stillOwedAtEnd: number };
  assumptions: string[];
}

export function loanRepayment(amount: number, monthlyRatePct: number, months: number) {
  // Flat-rate microfinance style: interest on the original amount each month.
  const interest = Math.round(amount * (monthlyRatePct / 100) * months);
  const totalRepay = amount + interest;
  return { monthlyRepayment: Math.round(totalRepay / months), totalRepay, totalInterest: interest };
}

export function baseline(ds: Dataset) {
  const weeks = completeWeeks(ds).slice(-8);
  const from = weeks[0]?.week ?? ds.shop.asOf;
  const to = weeks.length ? addDays(weeks[weeks.length - 1].week, 6) : ds.shop.asOf;
  const p = pnl(ds, from, to);
  const n = Math.max(1, weeks.length);
  // Fixed costs: average monthly operating costs over the full history
  // (rent is quarterly, so a short window would miss it).
  const first = ds.sales[0]?.date ?? ds.shop.asOf;
  const all = pnl(ds, first, ds.shop.asOf);
  const totalWeeks = Math.max(1, (Date.parse(ds.shop.asOf) - Date.parse(first)) / (7 * 86400000));
  // Bank payments that are not in the books (owner transfers, fees) still
  // leave the account, so the forecast counts them. Duplicates are one-offs.
  const other = sum(reconcile(ds).unmatchedDebits.filter((u) => u.hint === "not_in_books").map((u) => u.amount));
  return {
    weeklyRevenue: Math.round(p.revenue / n),
    weeklyCogs: Math.round(p.cogs / n),
    weeklyFixed: Math.round(all.operatingExpenses / totalWeeks),
    weeklyOther: Math.round(other / totalWeeks),
    grossMarginPct: p.grossMarginPct,
    trendPctPerMonth: trend(completeWeeks(ds).slice(-16).map((w) => w.revenue)),
  };
}

function trend(xs: number[]): number {
  if (xs.length < 4) return 0;
  const half = Math.floor(xs.length / 2);
  const a = sum(xs.slice(0, half)) / half;
  const b = sum(xs.slice(-half)) / half;
  // change between the two halves, expressed per month (~4.3 weeks apart per half-window)
  const weeksApart = half;
  return a ? Math.round((((b - a) / a) * (4.33 / weeksApart)) * 1000) / 10 : 0;
}

export function forecast(ds: Dataset, sc: Scenario = {}, weeksAhead = 13): Forecast {
  const b = baseline(ds);
  const opening = cashPosition(ds).total;
  const salesMult = 1 + (sc.salesChangePct ?? 0) / 100;
  const priceMult = 1 + (sc.priceChangePct ?? 0) / 100;
  const growthPerWeek = Math.max(-0.02, Math.min(0.02, b.trendPctPerMonth / 100 / 4.33));
  const loan = sc.loanAmount ? loanRepayment(sc.loanAmount, sc.loanMonthlyRatePct ?? 4, sc.loanMonths ?? 6) : undefined;
  const stockUp = sc.stockUpForSeason ?? 0;
  const stockSellWeeks = 6;
  const weeks: ForecastWeek[] = [];
  let bal = opening;
  const start = addDays(ds.shop.asOf, 1);
  for (let w = 1; w <= weeksAhead; w++) {
    const notes: string[] = [];
    const g = Math.pow(1 + growthPerWeek, w);
    const units = b.weeklyRevenue * salesMult * g; // revenue at today's prices
    let moneyIn = units * priceMult;
    let moneyOut = b.weeklyCogs * salesMult * g + b.weeklyFixed + b.weeklyOther;
    if (w === 1 && sc.oneOffSpend) { moneyOut += sc.oneOffSpend; notes.push(`${sc.oneOffLabel ?? "One-off spend"}`); }
    if (sc.newMonthlyCost) moneyOut += (sc.newMonthlyCost * 12) / 52;
    if (loan) {
      if (w === 1) { moneyIn += sc.loanAmount!; notes.push("Loan received"); }
      // one repayment at the end of each month: weeks 5, 9, 13, ...
      const repayWeeks = Array.from({ length: sc.loanMonths ?? 6 }, (_, k) => Math.ceil(4.33 * (k + 1)));
      if (repayWeeks.includes(w)) {
        moneyOut += loan.monthlyRepayment;
        notes.push("Loan repayment");
      }
    }
    if (stockUp) {
      if (w === 1) { moneyOut += stockUp; notes.push("Extra stock bought"); }
      if (w >= 2 && w < 2 + stockSellWeeks) {
        const margin = b.grossMarginPct / 100;
        moneyIn += (stockUp / (1 - margin)) / stockSellWeeks;
      }
    }
    const net = Math.round(moneyIn - moneyOut);
    bal += net;
    weeks.push({ week: w, start: addDays(start, (w - 1) * 7), moneyIn: Math.round(moneyIn), moneyOut: Math.round(moneyOut), net, closing: Math.round(bal), notes });
  }
  const repaid = weeks.filter((w) => w.notes.includes("Loan repayment")).length * (loan?.monthlyRepayment ?? 0);
  const lowest = weeks.reduce((m, w) => (w.closing < m.closing ? w : m), weeks[0]);
  const neg = weeks.find((w) => w.closing < 0);
  const assumptions = [
    `Sales follow the last 8 full weeks (about ${naira(b.weeklyRevenue)} a week)${growthPerWeek ? `, with the recent trend of ${b.trendPctPerMonth}% a month` : ""}.`,
    `Stock is bought back at the recent cost ratio (gross margin ${b.grossMarginPct}%).`,
    `Running costs average ${naira(b.weeklyFixed)} a week, including rent and salaries spread evenly.`,
    `Payments from the bank account that are not in your books (such as personal transfers) average ${naira(b.weeklyOther)} a week and are counted.`,
    "Money owed by customers is not counted until it is paid.",
  ];
  return {
    opening, weeks,
    lowestBalance: lowest.closing, lowestWeek: lowest.week,
    endBalance: weeks[weeks.length - 1].closing,
    goesNegative: !!neg, firstNegativeWeek: neg?.week ?? null,
    baseline: { weeklyRevenue: b.weeklyRevenue, weeklyCogs: b.weeklyCogs, weeklyFixed: b.weeklyFixed, weeklyOther: b.weeklyOther, grossMarginPct: b.grossMarginPct },
    loan: loan ? { ...loan, stillOwedAtEnd: Math.max(0, loan.totalRepay - repaid) } : undefined,
    assumptions,
  };
}
