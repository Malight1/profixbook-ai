// Fact sheets handed to Claude for the one-shot write-ups. Each fact has a
// key so the write-up can cite it and the app can check the citation exists.

import { addDays, monthKey, shortDate } from "./dates";
import { cashPosition, lowStock, pnl, topProducts } from "./books";
import { debtors, receivablesSummary } from "./debtors";
import { forecast } from "./forecast";
import { naira } from "./format";
import { reconcile } from "./reconcile";
import type { Fact } from "./passport";
import type { Dataset } from "./types";

export function weeklyFacts(ds: Dataset): Fact[] {
  const to = ds.shop.asOf;
  const from = addDays(to, -6);
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -6);
  const w = pnl(ds, from, to);
  const pw = pnl(ds, prevFrom, prevTo);
  const m = monthKey(to);
  const mtd = pnl(ds, m + "-01", to);
  const rec = reconcile(ds);
  const recv = receivablesSummary(ds);
  const top = topProducts(ds, from, to, 3);
  const f = forecast(ds);
  const low = lowStock(ds);
  const worstDebtor = debtors(ds)[0];
  const change = pw.revenue ? Math.round(((w.revenue - pw.revenue) / pw.revenue) * 1000) / 10 : 0;
  const facts: Fact[] = [
    { key: "week", label: "Week covered", value: `${shortDate(from)} to ${shortDate(to)}` },
    { key: "week_sales", label: "Sales this week", value: naira(w.revenue) },
    { key: "week_change", label: "Change in sales on previous week", value: `${change}%` },
    { key: "week_gross", label: "Gross profit this week", value: naira(w.grossProfit) },
    { key: "week_net", label: "Net profit this week", value: naira(w.netProfit) },
    { key: "basket", label: "Average sale this week", value: naira(w.avgBasket) },
    { key: "mtd_net", label: "Net profit this month so far", value: naira(mtd.netProfit) },
    { key: "cash", label: "Cash and bank today", value: naira(cashPosition(ds).total) },
    { key: "forecast_low", label: "Lowest cash in next 13 weeks", value: `${naira(f.lowestBalance)} in week ${f.lowestWeek}` },
    { key: "forecast_end", label: "Cash in 13 weeks if nothing changes", value: naira(f.endBalance) },
    { key: "verified", label: "Sales confirmed by bank", value: `${rec.coveragePct}%` },
    { key: "owed", label: "Owed by customers", value: `${naira(recv.total)} across ${recv.count} customers, ${recv.over30Pct}% over 30 days` },
  ];
  if (worstDebtor) facts.push({ key: "top_debtor", label: "Largest debt", value: `${worstDebtor.name} owes ${naira(worstDebtor.balance)}, oldest ${worstDebtor.daysOverdue} days, last paid ${worstDebtor.lastPayment ? shortDate(worstDebtor.lastPayment) : "never"}` });
  top.forEach((t, i) => facts.push({ key: `top_product_${i + 1}`, label: `Top product ${i + 1} by profit this week`, value: `${t.name}: ${naira(t.profit)} profit on ${naira(t.revenue)} sales` }));
  if (low.length) facts.push({ key: "low_stock", label: "Low stock", value: low.map((l) => `${l.name} (${l.stock} left)`).join(", ") });
  rec.issues.slice(0, 4).forEach((iss, i) => facts.push({ key: `issue_${i + 1}`, label: iss.title, value: `${naira(iss.amount)}. ${iss.detail}` }));
  return facts;
}

export function factsText(facts: Fact[]): string {
  return facts.map((f) => `[${f.key}] ${f.label}: ${f.value}`).join("\n");
}
