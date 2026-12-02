// Reports: breakdowns of sales and money for any date range.

import { dateRange, monthKey } from "./dates";
import { saleCost, sum } from "./books";
import type { Dataset, PayMethod, User } from "./types";

const within = (d: string, from: string, to: string) => d >= from && d <= to;

export function salesByDay(ds: Dataset, from: string, to: string) {
  const m = new Map<string, number>();
  for (const s of ds.sales) if (within(s.date, from, to)) m.set(s.date, (m.get(s.date) ?? 0) + s.total);
  return dateRange(from, to).map((d) => ({ date: d, total: m.get(d) ?? 0 }));
}

export function salesByProduct(ds: Dataset, from: string, to: string) {
  const agg = new Map<string, { name: string; qty: number; revenue: number; profit: number }>();
  for (const s of ds.sales) {
    if (!within(s.date, from, to)) continue;
    for (const l of s.lines) {
      const name = l.name ?? ds.products.find((p) => p.id === l.productId)?.name ?? "Other items";
      const a = agg.get(l.productId + name) ?? { name, qty: 0, revenue: 0, profit: 0 };
      a.qty += l.qty; a.revenue += l.qty * l.price; a.profit += l.qty * (l.price - l.cost);
      agg.set(l.productId + name, a);
    }
  }
  return [...agg.values()].sort((a, b) => b.revenue - a.revenue);
}

export function salesByBranch(ds: Dataset, from: string, to: string) {
  return ds.shop.branches.map((b) => {
    const list = ds.sales.filter((s) => within(s.date, from, to) && (s.branchId ?? "b1") === b.id);
    const revenue = sum(list.map((s) => s.total));
    return { id: b.id, name: b.name, count: list.length, revenue, profit: revenue - sum(list.map(saleCost)), avgBasket: list.length ? Math.round(revenue / list.length) : 0 };
  });
}

export function salesByUser(ds: Dataset, users: User[], from: string, to: string) {
  const m = new Map<string, { count: number; revenue: number }>();
  for (const s of ds.sales) {
    if (!within(s.date, from, to)) continue;
    const k = s.userId ?? "unknown";
    const a = m.get(k) ?? { count: 0, revenue: 0 };
    a.count++; a.revenue += s.total; m.set(k, a);
  }
  return [...m.entries()].map(([id, a]) => ({ id, name: users.find((u) => u.id === id)?.name ?? "Before the app", ...a })).sort((a, b) => b.revenue - a.revenue);
}

export function salesByMethod(ds: Dataset, from: string, to: string) {
  const out: Record<PayMethod, number> = { cash: 0, transfer: 0, pos: 0, credit: 0 };
  for (const s of ds.sales) if (within(s.date, from, to)) out[s.method] += s.total;
  return out;
}

/** Output VAT, assuming shelf prices include VAT (common for Nigerian retail). */
export function vatReport(ds: Dataset, from: string, to: string) {
  const months = new Map<string, number>();
  for (const s of ds.sales) if (within(s.date, from, to)) months.set(monthKey(s.date), (months.get(monthKey(s.date)) ?? 0) + s.total);
  const rate = ds.shop.vatRate;
  return [...months.entries()].sort().map(([month, gross]) => {
    const vat = Math.round((gross * rate) / (100 + rate));
    return { month, gross, net: gross - vat, vat };
  });
}

export function cashFlowByMonth(ds: Dataset) {
  const m = new Map<string, { moneyIn: number; moneyOut: number }>();
  for (const b of ds.bank) {
    const k = monthKey(b.date);
    const a = m.get(k) ?? { moneyIn: 0, moneyOut: 0 };
    if (b.amount > 0) a.moneyIn += b.amount; else a.moneyOut -= b.amount;
    m.set(k, a);
  }
  return [...m.entries()].sort().map(([month, a]) => ({ month, ...a, net: a.moneyIn - a.moneyOut }));
}
