// Who owes the shop, and how old the debt is. Payments clear the oldest
// credit sales first (first in, first out).

import { daysBetween } from "./dates";
import type { Dataset } from "./types";

export interface Debtor {
  customerId: string;
  name: string;
  phone: string;
  balance: number;
  oldestUnpaid: string | null;
  daysOverdue: number; // age of the oldest unpaid sale
  buckets: { d0_30: number; d31_60: number; d61_90: number; d90p: number };
  lastPayment: string | null;
  lastPaymentAmount: number;
  totalCredit: number;
  totalPaid: number;
  risk: "low" | "watch" | "high";
}

export function debtors(ds: Dataset): Debtor[] {
  const today = ds.shop.asOf;
  return ds.customers
    .map((c) => {
      const credits = ds.sales.filter((s) => s.method === "credit" && s.customerId === c.id).sort((a, b) => a.date.localeCompare(b.date));
      const pays = ds.payments.filter((p) => p.customerId === c.id).sort((a, b) => a.date.localeCompare(b.date));
      let paidPool = pays.reduce((t, p) => t + p.amount, 0);
      const totalPaid = paidPool;
      const open: { date: string; left: number }[] = [];
      for (const s of credits) {
        const used = Math.min(paidPool, s.total);
        paidPool -= used;
        if (s.total - used > 0) open.push({ date: s.date, left: s.total - used });
      }
      const buckets = { d0_30: 0, d31_60: 0, d61_90: 0, d90p: 0 };
      for (const o of open) {
        const age = daysBetween(o.date, today);
        if (age <= 30) buckets.d0_30 += o.left;
        else if (age <= 60) buckets.d31_60 += o.left;
        else if (age <= 90) buckets.d61_90 += o.left;
        else buckets.d90p += o.left;
      }
      const balance = open.reduce((t, o) => t + o.left, 0);
      const oldest = open[0]?.date ?? null;
      const daysOverdue = oldest ? daysBetween(oldest, today) : 0;
      const last = pays[pays.length - 1];
      const risk: Debtor["risk"] = daysOverdue > 60 ? "high" : daysOverdue > 30 ? "watch" : "low";
      return {
        customerId: c.id, name: c.name, phone: c.phone, balance,
        oldestUnpaid: oldest, daysOverdue, buckets,
        lastPayment: last?.date ?? null, lastPaymentAmount: last?.amount ?? 0,
        totalCredit: credits.reduce((t, s) => t + s.total, 0), totalPaid, risk,
      };
    })
    .filter((d) => d.balance > 0)
    .sort((a, b) => b.balance - a.balance);
}

export function receivablesSummary(ds: Dataset) {
  const list = debtors(ds);
  const total = list.reduce((t, d) => t + d.balance, 0);
  const over30 = list.reduce((t, d) => t + d.buckets.d31_60 + d.buckets.d61_90 + d.buckets.d90p, 0);
  return { total, over30, over30Pct: total ? Math.round((over30 / total) * 1000) / 10 : 0, count: list.length };
}
