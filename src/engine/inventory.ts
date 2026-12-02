// Stock: value on hand, how fast each product sells, and what to reorder.

import { addDays } from "./dates";
import type { Dataset, Product } from "./types";

export interface StockRow extends Product {
  soldLast30: number;
  perDay: number;
  daysCover: number | null; // null = no recent sales
  status: "out" | "low" | "ok" | "slow";
  suggestedOrder: number;
  costValue: number;
  retailValue: number;
  marginPct: number;
}

export function stockRows(ds: Dataset, coverDays = 14): StockRow[] {
  const from = addDays(ds.shop.asOf, -29);
  const sold = new Map<string, number>();
  for (const s of ds.sales) {
    if (s.date < from) continue;
    for (const l of s.lines) sold.set(l.productId, (sold.get(l.productId) ?? 0) + l.qty);
  }
  return ds.products.filter((p) => !p.archived).map((p) => {
    const soldLast30 = sold.get(p.id) ?? 0;
    const perDay = soldLast30 / 30;
    const daysCover = perDay > 0 ? Math.round((p.stock / perDay) * 10) / 10 : null;
    const reorder = p.reorderLevel ?? 5;
    const status: StockRow["status"] = p.stock <= 0 ? "out" : p.stock <= reorder || (daysCover !== null && daysCover < 5) ? "low" : soldLast30 === 0 ? "slow" : "ok";
    const target = Math.ceil(perDay * coverDays);
    return {
      ...p, soldLast30, perDay: Math.round(perDay * 10) / 10, daysCover, status,
      suggestedOrder: status === "low" || status === "out" ? Math.max(target - p.stock, reorder * 2 - p.stock, 1) : 0,
      costValue: p.stock * p.cost, retailValue: p.stock * p.price,
      marginPct: p.price ? Math.round(((p.price - p.cost) / p.price) * 1000) / 10 : 0,
    };
  });
}

export function stockSummary(ds: Dataset) {
  const rows = stockRows(ds);
  return {
    products: rows.length,
    units: rows.reduce((t, r) => t + r.stock, 0),
    costValue: rows.reduce((t, r) => t + r.costValue, 0),
    retailValue: rows.reduce((t, r) => t + r.retailValue, 0),
    low: rows.filter((r) => r.status === "low" || r.status === "out"),
    slow: rows.filter((r) => r.status === "slow"),
  };
}
