// Books: profit and loss, cash position and simple trends, computed in code.
// Claude never does arithmetic in this app; it reads these results.

import { addDays, monthKey, weekStart } from "./dates";
import type { Dataset, Expense, ExpenseCategory, Sale } from "./types";

export const TILL_FLOAT = 20000;

export interface PnL {
  from: string;
  to: string;
  revenue: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  expensesByCategory: Partial<Record<ExpenseCategory, number>>;
  operatingExpenses: number; // excludes stock purchases (those are in cost of goods)
  netProfit: number;
  netMarginPct: number;
  salesCount: number;
  avgBasket: number;
  byMethod: Record<Sale["method"], number>;
}

const inRange = (d: string, from: string, to: string) => d >= from && d <= to;

export function saleCost(s: Sale): number {
  return s.lines.reduce((t, l) => t + l.qty * l.cost, 0);
}

export function pnl(ds: Dataset, from: string, to: string): PnL {
  const sales = ds.sales.filter((s) => inRange(s.date, from, to));
  const expenses = ds.expenses.filter((e) => inRange(e.date, from, to));
  const revenue = sum(sales.map((s) => s.total));
  const cogs = sum(sales.map(saleCost));
  const byCat: Partial<Record<ExpenseCategory, number>> = {};
  for (const e of expenses) byCat[e.category] = (byCat[e.category] ?? 0) + e.amount;
  const operatingExpenses = sum(expenses.filter((e) => e.category !== "Stock purchase").map((e) => e.amount));
  const grossProfit = revenue - cogs;
  const netProfit = grossProfit - operatingExpenses;
  const byMethod = { cash: 0, transfer: 0, pos: 0, credit: 0 };
  for (const s of sales) byMethod[s.method] += s.total;
  return {
    from, to, revenue, cogs, grossProfit,
    grossMarginPct: pct(grossProfit, revenue),
    expensesByCategory: byCat,
    operatingExpenses,
    netProfit,
    netMarginPct: pct(netProfit, revenue),
    salesCount: sales.length,
    avgBasket: sales.length ? Math.round(revenue / sales.length) : 0,
    byMethod,
  };
}

export interface MonthRow {
  month: string;
  revenue: number;
  grossProfit: number;
  operatingExpenses: number;
  netProfit: number;
  stockPurchases: number;
}

export function monthly(ds: Dataset): MonthRow[] {
  const months = [...new Set(ds.sales.map((s) => monthKey(s.date)))].sort();
  return months.map((m) => {
    const from = m + "-01";
    const to = m + "-31";
    const p = pnl(ds, from, to);
    return {
      month: m,
      revenue: p.revenue,
      grossProfit: p.grossProfit,
      operatingExpenses: p.operatingExpenses,
      netProfit: p.netProfit,
      stockPurchases: p.expensesByCategory["Stock purchase"] ?? 0,
    };
  });
}

/**
 * Cash and bank: the bank statement balance plus the till float, then
 * everything recorded in the books after the statement ends (sales paid
 * now, customer payments, expenses), until a newer statement replaces it.
 */
export function cashPosition(ds: Dataset) {
  const openingBank = ds.shop.openingCash - (ds.bank.length ? TILL_FLOAT : 0);
  const statementEnd = ds.bank.reduce((m, b) => (b.date > m ? b.date : m), "");
  const after = (d: string) => d > statementEnd;
  const since =
    sum(ds.sales.filter((s) => s.method !== "credit" && after(s.date)).map((s) => s.total)) +
    sum(ds.payments.filter((p) => after(p.date)).map((p) => p.amount)) -
    sum(ds.expenses.filter((e) => after(e.date)).map((e) => e.amount));
  const bank = openingBank + sum(ds.bank.map((b) => b.amount));
  const till = ds.bank.length ? TILL_FLOAT : 0;
  return { bank, till, sinceStatement: since, total: bank + till + since };
}

export interface WeekRow {
  week: string; // Monday
  revenue: number;
  moneyIn: number; // bank credits
  moneyOut: number; // bank debits (positive number)
}

export function weekly(ds: Dataset): WeekRow[] {
  const map = new Map<string, WeekRow>();
  const row = (w: string) => {
    if (!map.has(w)) map.set(w, { week: w, revenue: 0, moneyIn: 0, moneyOut: 0 });
    return map.get(w)!;
  };
  for (const s of ds.sales) row(weekStart(s.date)).revenue += s.total;
  for (const b of ds.bank) {
    const r = row(weekStart(b.date));
    if (b.amount > 0) r.moneyIn += b.amount;
    else r.moneyOut += -b.amount;
  }
  return [...map.values()].sort((a, b) => a.week.localeCompare(b.week));
}

/** Only complete weeks (Mon-Sun) inside the data window. */
export function completeWeeks(ds: Dataset): WeekRow[] {
  const first = ds.sales[0]?.date ?? ds.shop.asOf;
  return weekly(ds).filter((w) => w.week >= first && addDays(w.week, 6) <= ds.shop.asOf);
}

export function topProducts(ds: Dataset, from: string, to: string, limit = 5) {
  const agg = new Map<string, { revenue: number; profit: number; qty: number }>();
  for (const s of ds.sales) {
    if (!inRange(s.date, from, to)) continue;
    for (const l of s.lines) {
      const a = agg.get(l.productId) ?? { revenue: 0, profit: 0, qty: 0 };
      a.revenue += l.qty * l.price;
      a.profit += l.qty * (l.price - l.cost);
      a.qty += l.qty;
      agg.set(l.productId, a);
    }
  }
  const name = (id: string) => ds.products.find((p) => p.id === id)?.name ?? (id === "notebook" ? "Sales from notebook" : id);
  return [...agg.entries()]
    .map(([id, a]) => ({ productId: id, name: name(id), ...a, marginPct: pct(a.profit, a.revenue) }))
    .sort((a, b) => b.profit - a.profit)
    .slice(0, limit);
}

export function lowStock(ds: Dataset, threshold = 10) {
  return ds.products.filter((p) => p.stock <= threshold).map((p) => ({ id: p.id, name: p.name, stock: p.stock }));
}

export function expensesIn(ds: Dataset, from: string, to: string, category?: string): Expense[] {
  return ds.expenses.filter((e) => inRange(e.date, from, to) && (!category || e.category === category));
}

export function sum(xs: number[]): number {
  let t = 0;
  for (const x of xs) t += x;
  return t;
}

export function pct(part: number, whole: number): number {
  return whole ? Math.round((part / whole) * 1000) / 10 : 0;
}
