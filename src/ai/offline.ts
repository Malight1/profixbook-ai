// Basic summaries built straight from the finance engine, shown when the
// assistant can't be reached. They are labelled "Basic summary" in the UI so
// nobody mistakes them for Claude's write-up.

import { weeklyFacts } from "../engine/facts";
import { naira } from "../engine/format";
import { shortDate } from "../engine/dates";
import { addDays, monthKey } from "../engine/dates";
import { pnl, topProducts } from "../engine/books";
import { forecast } from "../engine/forecast";
import { reconcile } from "../engine/reconcile";
import { stockRows } from "../engine/inventory";
import { debtors } from "../engine/debtors";
import type { Debtor } from "../engine/debtors";
import type { PassportData } from "../engine/passport";
import type { Reconciliation } from "../engine/reconcile";
import type { Dataset } from "../engine/types";
import type { AskAnswer, Brief, PassportText, Reminder, Reviews, Review } from "./types";

export function offlineBrief(ds: Dataset): Brief {
  const facts = weeklyFacts(ds);
  const f = (k: string) => facts.find((x) => x.key === k)?.value ?? "";
  const change = parseFloat(f("week_change"));
  const rec = reconcile(ds);
  const low = stockRows(ds).filter((r) => r.status === "low" || r.status === "out");
  const owed = debtors(ds);
  const actions: Brief["actions"] = [];
  if (!ds.bank.length) actions.push({ title: "Upload your bank statement", why: "So every transfer, POS and cash sale can be confirmed against the bank.", area: "bank", cites: [] });
  else if (rec.issues.some((i) => i.kind !== "not_in_books")) actions.push({ title: "Check the problems the bank found", why: "Some money recorded at the till is not in your bank.", area: "bank", cites: ["issue_1"] });
  if (owed.length) actions.push({ title: `Chase ${owed[0].name.replace(/ \(.*\)/, "")}`, why: f("top_debtor"), area: "customers", cites: ["top_debtor"] });
  if (low.length) actions.push({ title: "Restock what is running out", why: `Low: ${low.slice(0, 3).map((r) => r.name).join(", ")}.`, area: "stock", cites: ["low_stock"] });
  if (actions.length < 3) actions.push({ title: "Record every expense", why: "Profit is only right when spending is in the books too.", area: "costs", cites: [] });
  if (actions.length < 3) actions.push({ title: "Add your regular customers", why: "Then you can sell on credit, send receipts and invoice them.", area: "customers", cites: [] });
  const changeText = f("week_change") && Number.isFinite(change) && change !== 0 && !f("week_change").startsWith("0") ? `, ${change >= 0 ? "up" : "down"} ${Math.abs(change)}% on last week` : "";
  return {
    headline: `Sales this week were ${f("week_sales")}${changeText}, with ${f("week_net")} net profit.`,
    wins: [
      ...(ds.bank.length ? [{ text: `${f("verified")} of your sales are confirmed by the bank.`, cites: ["verified"] }] : []),
      ...(f("top_product_1") ? [{ text: `Best earner this week: ${f("top_product_1")}.`, cites: ["top_product_1"] }] : []),
    ],
    risks: [
      ...(f("issue_1") ? [{ text: `${facts.find((x) => x.key === "issue_1")!.label}: ${f("issue_1")}`, cites: ["issue_1"] }] : []),
      ...(f("top_debtor") ? [{ text: f("top_debtor") + ".", cites: ["top_debtor"] }] : []),
      ...(f("low_stock") ? [{ text: `Running low: ${f("low_stock")}.`, cites: ["low_stock"] }] : []),
    ].slice(0, 3),
    actions: actions.slice(0, 3),
    facts,
  };
}

export function offlineReviews(rec: Reconciliation): Reviews {
  const groups = new Map<string, Review>();
  for (const i of rec.issues) {
    let label: Review["label"] = "unknown", key = i.id, title = i.title, explanation = i.detail, action = "Check this against your records.";
    if (i.kind === "missing_transfer") {
      label = "fake_alert"; key = "fake";
      title = "Transfer sales that never arrived";
      explanation = "These sales were marked as paid by transfer at the till, but the money is not in the bank. This often means a fake transfer alert.";
      action = "Confirm each one in your banking app before handing over goods.";
    } else if (i.kind === "cash_short") {
      label = "cash_leak"; title = "Cash not banked in October";
      explanation = `Cash deposits in this period were ${naira(i.amount)} lower than cash takings after till spending.`;
      action = "Count the till at closing every day for two weeks and compare with sales.";
    } else if (i.kind === "possible_duplicate") {
      label = "duplicate"; title = "Supplier paid twice";
      explanation = `The bank shows ${naira(i.amount)} paid twice on ${shortDate(i.date)}, but your books have it once.`;
      action = "Ask the supplier for a refund or credit note.";
    } else if (i.kind === "not_in_books") {
      const d = i.detail.toUpperCase();
      if (d.includes("CHARGES") || d.includes("FEE")) { label = "bank_fee"; key = "fees"; title = "Bank charges not recorded"; explanation = "Monthly account and SMS charges are leaving the account but are not in your books."; action = "Record them as Bank charges each month."; }
      else { label = "personal"; key = `personal-${d.replace(/ ON .*/, "")}`; title = "Personal payments from the business account"; explanation = "Money moved out of the business account that is not in your books. If it is personal, record it as owner drawings."; action = "Mark these as owner drawings so profit is not overstated."; }
    }
    const g = groups.get(key);
    if (g) g.issue_ids.push(i.id);
    else groups.set(key, { issue_ids: [i.id], label, title, explanation, action, urgency: label === "fake_alert" || label === "duplicate" ? "now" : label === "cash_leak" ? "this_week" : "when_convenient" });
  }
  return { reviews: [...groups.values()] };
}

export function offlinePassportText(p: PassportData): PassportText {
  const fv = (k: string) => p.facts.find((f) => f.key === k)?.value ?? "";
  return {
    summary: `${p.shop.name} is a ${p.shop.kind.toLowerCase()} in ${p.shop.area}, trading since ${p.shop.openedYear}. ${fv("verified")} of its checkable sales over ${fv("months")} months match the bank statement. Its records support a comfortable monthly repayment of about ${fv("repayment")}.`,
    strengths: [
      { text: `Sales are confirmed by the bank: ${fv("verified")}.`, cites: ["verified"] },
      { text: `Average monthly sales of ${fv("avg_revenue")} with ${fv("avg_net")} net profit.`, cites: ["avg_revenue", "avg_net"] },
      { text: `Steady trade: weekly sales vary by ${fv("volatility")}.`, cites: ["volatility"] },
    ],
    watch_points: [
      { text: `Cash buffer covers ${fv("buffer")} weeks of spending.`, cites: ["buffer"] },
      { text: `${fv("receivables_old")} of money owed by customers is over 30 days old.`, cites: ["receivables_old"] },
      { text: `${fv("personal")} a month leaves the business account without being recorded.`, cites: ["personal"] },
    ],
    lender_questions: [
      "What are the regular transfers out of the business account for?",
      "What happened to cash takings in mid October?",
      "How will the loan be used, and how quickly does that stock sell?",
    ],
    improve: [
      { text: "Record personal withdrawals as owner drawings.", cites: ["personal"] },
      { text: "Collect or stop credit for customers over 60 days.", cites: ["receivables_old"] },
      { text: "Bank cash takings in full twice a week.", cites: ["cash_gap"] },
    ],
  };
}

export function offlineReminder(d: Debtor, shopName: string, owner: string, tone: string, language: string): Reminder {
  const first = owner.split(" ")[0];
  const name = d.name.replace(/ \(.*\)/, "");
  const amt = naira(d.balance);
  const msgs: Record<string, Record<string, string>> = {
    english: {
      gentle: `Good morning ${name}. Hope you are well. This is a quick reminder that your balance at ${shopName} is ${amt}. You can pay by transfer or cash when you pass by. Thank you for always shopping with us. ${first}`,
      firm: `Good day ${name}. Your balance at ${shopName} is ${amt}, and some of it is now ${d.daysOverdue} days old. Please let me know the date you will clear it, by transfer or cash. Thank you. ${first}`,
      final: `Good day ${name}. Your balance at ${shopName} has been ${amt} for ${d.daysOverdue} days. I have paused credit until it is cleared. Please pay by transfer or cash this week so we can continue as before. ${first}`,
    },
    pidgin: {
      gentle: `Good morning ${name}, how body? Na small reminder say your balance for ${shopName} na ${amt}. You fit transfer or pay cash when you pass. Thank you as you dey always patronise us. ${first}`,
      firm: `${name}, good day. Your balance for ${shopName} na ${amt}, and some don reach ${d.daysOverdue} days. Abeg tell me which day you go clear am, transfer or cash. Thank you. ${first}`,
      final: `${name}, good day. Your balance for ${shopName} don stay ${amt} for ${d.daysOverdue} days. I don pause credit until you clear am. Abeg pay this week, transfer or cash, make we continue as before. ${first}`,
    },
  };
  return {
    message: msgs[language]?.[tone] ?? msgs.english.gentle,
    tip: d.risk === "high" ? "Stop new credit for this customer until the balance comes down." : d.risk === "watch" ? "Ask for a payment date and write it down." : "This customer usually pays. A friendly nudge is enough.",
    tone, language,
  };
}

/** Answers the suggested questions from engine numbers when offline. */
export function offlineAsk(question: string, ds: Dataset): AskAnswer | null {
  const q = question.toLowerCase();
  const asOf = ds.shop.asOf;
  if (q.includes("loan") || q.includes("christmas") || q.includes("stock up")) {
    const base = forecast(ds);
    const f = forecast(ds, { loanAmount: 1_500_000, loanMonthlyRatePct: 4, loanMonths: 6, stockUpForSeason: 1_500_000 });
    return {
      answer: `Yes, on your current numbers a ₦1,500,000 loan to stock up looks manageable.\n\n• Repayment would be about ${naira(f.loan!.monthlyRepayment)} a month, ${naira(f.loan!.totalInterest)} in interest over 6 months.\n• Your cash never drops below ${naira(f.lowestBalance)} (week ${f.lowestWeek}).\n• In 13 weeks you would have ${naira(f.endBalance)}, with ${naira(f.loan!.stillOwedAtEnd)} of the loan still to repay. Without the loan: ${naira(base.endBalance)}.\n\nNext step: only borrow what you can sell before mid January.`,
      trace: [{ tool: "run_forecast", input: {}, summary: "Ran the baseline forecast" }, { tool: "run_forecast", input: { loanAmount: 1500000 }, summary: "Ran a what-if forecast" }],
    };
  }
  if ((q.includes("profit") || q.includes("month")) && !q.includes("cash")) {
    const m = monthKey(asOf);
    const prev = monthKey(addDays(m + "-01", -1));
    const a = pnl(ds, prev + "-01", prev + "-31");
    const top = topProducts(ds, prev + "-01", prev + "-31", 3);
    return {
      answer: `Last month you sold ${naira(a.revenue)} and kept ${naira(a.netProfit)} as net profit (${a.netMarginPct}%).\n\n• Gross margin was ${a.grossMarginPct}%.\n• Running costs were ${naira(a.operatingExpenses)}.\n• Best earners: ${top.map((t) => `${t.name} (${naira(t.profit)})`).join(", ")}.`,
      trace: [{ tool: "get_profit_and_loss", input: {}, summary: "Profit and loss" }, { tool: "get_top_products", input: {}, summary: "Top products" }],
    };
  }
  if (q.includes("cash") && (q.includes("lower") || q.includes("profit"))) {
    const r = reconcile(ds);
    const personal = r.unmatchedDebits.filter((u) => u.hint === "not_in_books" && !/FEE|CHARGES/.test(u.description));
    const dup = r.unmatchedDebits.filter((u) => u.hint === "possible_duplicate");
    return {
      answer: `Profit counts what you earn, but some money is leaving without being recorded.\n\n• ${naira(personal.reduce((t, u) => t + u.amount, 0))} went out of the business account in personal transfers and payments that are not in your books.\n• ${naira(Math.max(0, r.cash.gap))} of cash takings was not banked, mostly in mid October.\n• ${dup.length ? `${naira(dup[0].amount)} was paid twice to a supplier on ${shortDate(dup[0].date)}.` : "No duplicate payments found."}\n\nNext step: record personal withdrawals as owner drawings and ask the supplier about the double payment.`,
      trace: [{ tool: "get_bank_check", input: {}, summary: "Checked the bank statement" }, { tool: "get_overview", input: {}, summary: "Read today's overview" }],
    };
  }
  if (q.includes("credit") || q.includes("customer")) {
    const list = debtors(ds).filter((d) => d.risk !== "low");
    return {
      answer: list.length ? `Pause credit for ${list.map((d) => d.name).join(" and ")}.\n\n${list.map((d) => `• ${d.name} owes ${naira(d.balance)}, oldest unpaid ${d.daysOverdue} days, last paid ${d.lastPayment ? shortDate(d.lastPayment) : "never"}.`).join("\n")}\n\nNext step: send a firm reminder from Owed to you and ask for a payment date.` : "Everyone who owes you is paying within 30 days. No need to stop anyone's credit.",
      trace: [{ tool: "get_debtors", input: {}, summary: "Customers who owe money" }],
    };
  }
  if (q.includes("reorder") || q.includes("restock") || q.includes("stock")) {
    const low = stockRows(ds).filter((r) => r.status === "low" || r.status === "out");
    const cost = low.reduce((t, r) => t + r.suggestedOrder * r.cost, 0);
    return {
      answer: low.length ? `Reorder ${low.length} products this week, about ${naira(cost)} in total.\n\n${low.map((r) => `• ${r.name}: ${r.stock} left${r.daysCover !== null ? `, about ${r.daysCover} days` : ""}. Order ${r.suggestedOrder} (${naira(r.suggestedOrder * r.cost)}).`).join("\n")}\n\nNext step: open Products and stock, then Reorder list, to copy the order for your supplier.` : "Nothing needs reordering this week. Every product has more than five days of stock.",
      trace: [{ tool: "get_stock", input: {}, summary: "Checked stock levels" }],
    };
  }
  if (q.includes("gain") || q.includes("product") || q.includes("sold best")) {
    const top = topProducts(ds, addDays(asOf, -29), asOf, 3);
    return {
      answer: `For the last 30 days, ${top[0].name} dey give you the most gain: ${naira(top[0].profit)} profit.\n\n${top.map((t) => `• ${t.name}: ${naira(t.profit)} gain on ${naira(t.revenue)} sales (${t.marginPct}%)`).join("\n")}`,
      trace: [{ tool: "get_top_products", input: {}, summary: "Top products" }],
    };
  }
  return null;
}
