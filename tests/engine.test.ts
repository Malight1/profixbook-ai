import { describe, expect, it } from "vitest";
import { buildSampleDataset, sampleDataset } from "../src/engine/seed";
import { cashPosition, monthly, pnl, sum } from "../src/engine/books";
import { reconcile, classifyCredit } from "../src/engine/reconcile";
import { debtors, receivablesSummary } from "../src/engine/debtors";
import { forecast, loanRepayment } from "../src/engine/forecast";
import { buildPassport, canonical, fingerprint } from "../src/engine/passport";
import { buildDataset, forBranch, newShop, sanitizeBase, sanitizeChanges } from "../src/engine/workspace";
import { stockRows, stockSummary } from "../src/engine/inventory";
import { invoiceState, invoiceTotals, nextInvoiceNumber } from "../src/engine/invoices";
import { salesByBranch, salesByDay, vatReport } from "../src/engine/reports";
import { parseCsv, readStatement, toCsv } from "../src/engine/csv";
import { runTool, toolDefinitions } from "../src/engine/tools";
import { weeklyFacts } from "../src/engine/facts";
import { naira, nairaShort } from "../src/engine/format";
import { addDays, weekStart, daysBetween } from "../src/engine/dates";

const ds = sampleDataset();

describe("sample data", () => {
  it("is deterministic", () => {
    const again = buildSampleDataset();
    expect(again.sales.length).toBe(ds.sales.length);
    expect(sum(again.sales.map((s) => s.total))).toBe(sum(ds.sales.map((s) => s.total)));
    expect(again.bank).toEqual(ds.bank);
  });
  it("covers six months up to the as-of date", () => {
    expect(ds.sales[0].date).toBe("2026-06-03");
    expect(ds.sales[ds.sales.length - 1].date).toBe(ds.shop.asOf);
  });
  it("sale totals equal their lines", () => {
    for (const s of ds.sales.slice(0, 500)) expect(s.total).toBe(sum(s.lines.map((l) => l.qty * l.price)));
  });
});

describe("dates", () => {
  it("adds days across months", () => expect(addDays("2026-11-30", 1)).toBe("2026-12-01"));
  it("finds Monday", () => expect(weekStart("2026-11-29")).toBe("2026-11-23"));
  it("counts days", () => expect(daysBetween("2026-11-01", "2026-11-30")).toBe(29));
});

describe("books", () => {
  it("net profit = gross profit - running costs", () => {
    const p = pnl(ds, "2026-07-01", "2026-07-31");
    expect(p.netProfit).toBe(p.grossProfit - p.operatingExpenses);
    expect(p.grossProfit).toBe(p.revenue - p.cogs);
  });
  it("monthly rows add up to the whole period", () => {
    const total = sum(monthly(ds).map((m) => m.revenue));
    expect(total).toBe(pnl(ds, "2026-01-01", "2026-12-31").revenue);
  });
  it("payment methods add up to revenue", () => {
    const p = pnl(ds, "2026-06-01", "2026-11-30");
    expect(sum(Object.values(p.byMethod))).toBe(p.revenue);
  });
  it("cash position comes from the bank statement", () => {
    const c = cashPosition(ds);
    expect(c.total).toBe(ds.shop.openingCash + sum(ds.bank.map((b) => b.amount)));
  });
});

describe("bank check finds the planted problems", () => {
  const r = reconcile(ds);
  it("flags both fake transfer alerts", () => {
    expect(r.transfer.missing.map((m) => [m.date, m.gap])).toEqual([["2026-11-07", 18000], ["2026-11-19", 20500]]);
  });
  it("finds the October cash shortfall", () => {
    const flagged = r.cash.periods.filter((p) => p.flagged);
    expect(flagged.length).toBeGreaterThan(0);
    expect(flagged.every((p) => p.to >= "2026-10-12" && p.from <= "2026-10-25")).toBe(true);
    expect(r.cash.gap).toBeGreaterThan(300000);
  });
  it("spots the duplicated supplier payment", () => {
    const dup = r.unmatchedDebits.filter((u) => u.hint === "possible_duplicate");
    expect(dup).toHaveLength(1);
    expect(dup[0]).toMatchObject({ date: "2026-09-18", amount: 612400 });
  });
  it("lists personal transfers and bank fees as not in books", () => {
    const desc = r.unmatchedDebits.filter((u) => u.hint === "not_in_books").map((u) => u.description);
    expect(desc.filter((d) => d.includes("CHIDI")).length).toBe(6);
    expect(desc.some((d) => d.includes("DSTV"))).toBe(true);
    expect(desc.some((d) => d.includes("MAINTENANCE"))).toBe(true);
  });
  it("matches every POS settlement", () => expect(r.pos.short).toHaveLength(0));
  it("confirms most sales but not all", () => {
    expect(r.coveragePct).toBeGreaterThan(95);
    expect(r.coveragePct).toBeLessThan(100);
  });
  it("classifies bank credits", () => {
    expect(classifyCredit({ id: "x", date: "2026-01-01", description: "CASH DEPOSIT", amount: 1 })).toBe("cash");
    expect(classifyCredit({ id: "x", date: "2026-01-01", description: "POS SETTLEMENT", amount: 1 })).toBe("pos");
    expect(classifyCredit({ id: "x", date: "2026-01-01", description: "TRF FROM MAMA TOBI", amount: 1 })).toBe("customer");
  });
  it("orders issues largest first", () => {
    for (let i = 1; i < r.issues.length; i++) expect(r.issues[i - 1].amount).toBeGreaterThanOrEqual(r.issues[i].amount);
  });
});

describe("debtors", () => {
  const list = debtors(ds);
  it("puts the customer who stopped paying at the top as high risk", () => {
    expect(list[0].name).toContain("Hassan");
    expect(list[0].risk).toBe("high");
  });
  it("buckets add up to the balance", () => {
    for (const d of list) expect(d.buckets.d0_30 + d.buckets.d31_60 + d.buckets.d61_90 + d.buckets.d90p).toBe(d.balance);
  });
  it("balance = credit sold - paid", () => {
    for (const d of list) expect(d.balance).toBe(d.totalCredit - d.totalPaid);
  });
  it("summary total matches", () => expect(receivablesSummary(ds).total).toBe(sum(list.map((d) => d.balance))));
});

describe("forecast", () => {
  const base = forecast(ds);
  it("runs 13 weeks from today's cash", () => {
    expect(base.weeks).toHaveLength(13);
    expect(base.opening).toBe(cashPosition(ds).total);
    expect(base.weeks[0].closing).toBe(base.opening + base.weeks[0].net);
  });
  it("a new monthly cost lowers the end balance by about that cost over 13 weeks", () => {
    const hire = forecast(ds, { newMonthlyCost: 70000 });
    const diff = base.endBalance - hire.endBalance;
    expect(Math.abs(diff - (70000 * 12 / 52) * 13)).toBeLessThan(13);
  });
  it("a one-off spend drops week 1", () => {
    const f = forecast(ds, { oneOffSpend: 500000 });
    expect(base.weeks[0].closing - f.weeks[0].closing).toBe(500000);
  });
  it("loan repayments use flat monthly interest", () => {
    expect(loanRepayment(1_000_000, 4, 6)).toEqual({ monthlyRepayment: 206667, totalRepay: 1_240_000, totalInterest: 240_000 });
  });
  it("a loan adds cash in week 1 and repayments later", () => {
    const f = forecast(ds, { loanAmount: 1_000_000, loanMonthlyRatePct: 4, loanMonths: 6 });
    expect(f.weeks[0].closing - base.weeks[0].closing).toBe(1_000_000);
    expect(f.weeks.filter((w) => w.notes.includes("Loan repayment")).length).toBe(3);
  });
});

describe("passport", () => {
  const p = buildPassport(ds);
  it("score is the weighted parts and inside 0-100", () => {
    const weighted = Math.round(sum(p.parts.map((x) => x.score * x.weight)) / 100);
    expect(p.score).toBe(weighted);
    expect(sum(p.parts.map((x) => x.weight))).toBe(100);
    for (const part of p.parts) { expect(part.score).toBeGreaterThanOrEqual(0); expect(part.score).toBeLessThanOrEqual(100); }
  });
  it("suggested loan is affordable at the stated repayment", () => {
    const r = loanRepayment(p.capacity.suggestedLoan, p.capacity.monthlyRatePct, p.capacity.termMonths);
    expect(r.monthlyRepayment).toBeLessThanOrEqual(p.capacity.monthlyRepayment + 2000);
  });
  it("uses full months only", () => expect(p.monthlyRevenue.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]));
  it("fingerprint is stable and changes on any edit", async () => {
    const a = await fingerprint(p);
    const b = await fingerprint(JSON.parse(JSON.stringify(p)));
    expect(a).toBe(b);
    const edited = { ...p, metrics: { ...p.metrics, avgMonthlyRevenue: p.metrics.avgMonthlyRevenue + 1 } };
    expect(await fingerprint(edited)).not.toBe(a);
  });
  it("canonical JSON ignores key order", () => expect(canonical({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(canonical({ a: [2, { c: 2, d: 1 }], b: 1 })));
});

describe("workspace", () => {
  it("adds owner changes on top of the sample", () => {
    const sale = { id: "N1", date: "2026-12-01", lines: [{ productId: "p03", qty: 2, price: 950, cost: 780 }], total: 1900, method: "cash" as const };
    const w = buildDataset({ kind: "sample" }, { sales: [sale], stockDelta: { p03: -2 } });
    expect(w.sales.length).toBe(ds.sales.length + 1);
    expect(w.shop.asOf).toBe("2026-12-01");
    expect(w.products.find((p) => p.id === "p03")!.stock).toBe(ds.products.find((p) => p.id === "p03")!.stock - 2);
  });
  it("restocks, edits products and adds customers", () => {
    const edited = { ...ds.products[0], price: 12000 };
    const w = buildDataset({ kind: "sample" }, { products: [edited, { id: "x1", name: "New item", category: "Other", price: 100, cost: 60, stock: 5 }], stockDelta: { x1: 10 }, customers: [{ id: "cz", name: "Zainab", phone: "080" }] });
    expect(w.products.find((p) => p.id === ds.products[0].id)!.price).toBe(12000);
    expect(w.products.find((p) => p.id === "x1")!.stock).toBe(15);
    expect(w.customers.some((c) => c.name === "Zainab")).toBe(true);
  });
  it("starts a new business empty and every engine function copes", () => {
    const shop = newShop({ name: "Bola Fabrics", owner: "Bola Ade" });
    const w = buildDataset({ kind: "own", shop }, {}, "2026-12-02");
    expect(w.sales).toHaveLength(0);
    expect(w.shop.asOf).toBe("2026-12-02");
    expect(() => { reconcile(w); debtors(w); forecast(w); buildPassport(w); weeklyFacts(w); stockRows(w); }).not.toThrow();
    for (const t of toolDefinitions) expect(runTool(w, t.name, t.name.includes("profit") || t.name.includes("sales") || t.name.includes("expenses") || t.name.includes("top") ? { from: "2026-12-01", to: "2026-12-02" } : {}).error, t.name).toBeFalsy();
  });
  it("filters by branch", () => {
    const b2 = forBranch(ds, "b2");
    expect(b2.sales.length).toBeGreaterThan(0);
    expect(b2.sales.length).toBeLessThan(ds.sales.length);
    expect(b2.sales.every((s) => s.branchId === "b2")).toBe(true);
  });
  it("drops malformed input from the browser", () => {
    const c = sanitizeChanges({ sales: [{ date: "nope", total: 5 }, { date: "2026-12-01", total: 100, lines: [] }], expenses: "x", stockDelta: { p01: "a", p02: 3 } });
    expect(c.sales).toHaveLength(1);
    expect(c.expenses).toHaveLength(0);
    expect(c.stockDelta).toEqual({ p02: 3 });
  });
  it("only accepts a sensible business from the browser", () => {
    expect(sanitizeBase({ kind: "own", shop: { name: "" } })).toEqual({ kind: "sample" });
    const b = sanitizeBase({ kind: "own", shop: { name: "Bola Fabrics", owner: "Bola", openingCash: 50000 } });
    expect(b.kind).toBe("own");
  });
});

describe("inventory", () => {
  const rows = stockRows(ds);
  it("flags the two low items and suggests orders", () => {
    const low = rows.filter((r) => r.status === "low" || r.status === "out").map((r) => r.id);
    expect(low).toEqual(expect.arrayContaining(["p03", "p13"]));
    for (const r of rows.filter((x) => x.status === "low")) expect(r.suggestedOrder).toBeGreaterThan(0);
  });
  it("values stock at cost and retail", () => {
    const s = stockSummary(ds);
    expect(s.costValue).toBe(sum(ds.products.map((p) => p.stock * p.cost)));
    expect(s.retailValue).toBeGreaterThan(s.costValue);
  });
});

describe("invoices", () => {
  const inv = { id: "i1", number: "INV-1001", customerId: "c1", date: "2026-11-01", dueDate: "2026-11-15", lines: [{ description: "Rice", qty: 2, price: 11500 }], notes: "", vat: true };
  it("adds VAT", () => expect(invoiceTotals(inv, 7.5)).toEqual({ subtotal: 23000, vat: 1725, total: 24725 }));
  it("tracks payments and overdue", () => {
    const w = buildDataset({ kind: "sample" }, { invoices: [inv], payments: [{ id: "x", date: "2026-11-10", customerId: "c1", amount: 10000, method: "transfer", invoiceId: "i1" }] });
    const st = invoiceState(w, inv);
    expect(st.paid).toBe(10000);
    expect(st.status).toBe("overdue");
    expect(nextInvoiceNumber(w)).toBe("INV-1002");
  });
});

describe("reports", () => {
  it("branch totals add up to all sales", () => {
    const b = salesByBranch(ds, "2026-06-01", "2026-11-30");
    expect(sum(b.map((x) => x.revenue))).toBe(sum(ds.sales.map((s) => s.total)));
  });
  it("VAT is the inclusive share", () => {
    const v = vatReport(ds, "2026-11-01", "2026-11-30")[0];
    expect(v.net + v.vat).toBe(v.gross);
    expect(Math.abs(v.vat - (v.gross * 7.5) / 107.5)).toBeLessThan(1);
  });
  it("daily series covers every day", () => expect(salesByDay(ds, "2026-11-01", "2026-11-30")).toHaveLength(30));
});

describe("bank statement import", () => {
  it("reads a single amount column", () => {
    const r = readStatement('Trans Date,Narration,Amount\n02/12/2026,"POS SETTLEMENT",15400\n03-Dec-2026,TRF TO OBI,-5000\nbad,x,1');
    expect(r.lines.map((l) => [l.date, l.amount])).toEqual([["2026-12-02", 15400], ["2026-12-03", -5000]]);
    expect(r.skipped).toBe(1);
  });
  it("reads separate debit and credit columns with commas", () => {
    const r = readStatement('Date,Description,Debit,Credit\n2026-12-01,CASH DEPOSIT,,"120,000.00"\n2026-12-01,SMS ALERT,40.00,');
    expect(r.lines.map((l) => l.amount)).toEqual([120000, -40]);
  });
  it("refuses a file with no date column", () => expect(() => readStatement("a,b\n1,2")).toThrow());
  it("round-trips CSV quoting", () => expect(parseCsv(toCsv([["a,b", 'say "hi"'], ["1", "2"]]))).toEqual([["a,b", 'say "hi"'], ["1", "2"]]));
});

describe("agent tools", () => {
  it("every defined tool runs without error", () => {
    const inputs: Record<string, unknown> = {
      get_profit_and_loss: { from: "2026-11-01", to: "2026-11-30" },
      get_top_products: { from: "2026-11-01", to: "2026-11-30" },
      get_expenses: { from: "2026-11-01", to: "2026-11-30" },
      get_sales: { from: "2026-11-01", to: "2026-11-30", method: "transfer" },
      run_forecast: { loanAmount: 1500000 },
    };
    for (const t of toolDefinitions) {
      const run = runTool(ds, t.name, inputs[t.name] ?? {});
      expect(run.error, t.name).toBeFalsy();
    }
  });
  it("rejects bad input instead of guessing", () => {
    expect(runTool(ds, "get_profit_and_loss", { from: "last month" }).error).toBe(true);
    expect(runTool(ds, "delete_everything", {}).error).toBe(true);
  });
  it("weekly facts have unique keys", () => {
    const keys = weeklyFacts(ds).map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("format", () => {
  it("formats naira", () => { expect(naira(1234567)).toBe("₦1,234,567"); expect(naira(-500)).toBe("-₦500"); });
  it("short form", () => { expect(nairaShort(184500)).toBe("₦185k"); expect(nairaShort(4200000)).toBe("₦4.2m"); });
});
