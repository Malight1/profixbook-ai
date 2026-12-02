// The tools Claude can call. Each one runs the finance engine on the shop's
// own data and returns plain JSON. Claude never sees raw rows it did not ask
// for and never computes totals itself.

import { z } from "zod";
import { addDays, monthKey } from "./dates";
import { cashPosition, expensesIn, lowStock, monthly, pnl, sum, topProducts } from "./books";
import { debtors, receivablesSummary } from "./debtors";
import { forecast } from "./forecast";
import { buildPassport } from "./passport";
import { reconcile } from "./reconcile";
import { stockRows, stockSummary } from "./inventory";
import { invoiceState } from "./invoices";
import type { Dataset } from "./types";

const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const schemas = {
  get_overview: z.object({}),
  get_profit_and_loss: z.object({ from: DateStr, to: DateStr }),
  get_monthly_summary: z.object({}),
  get_top_products: z.object({ from: DateStr, to: DateStr, limit: z.number().int().min(1).max(14).optional() }),
  get_expenses: z.object({ from: DateStr, to: DateStr, category: z.string().optional() }),
  get_sales: z.object({ from: DateStr, to: DateStr, method: z.enum(["cash", "transfer", "pos", "credit"]).optional() }),
  get_debtors: z.object({}),
  get_bank_check: z.object({}),
  run_forecast: z.object({
    salesChangePct: z.number().min(-90).max(300).optional(),
    priceChangePct: z.number().min(-50).max(100).optional(),
    newMonthlyCost: z.number().min(0).max(1e9).optional(),
    newMonthlyCostLabel: z.string().max(60).optional(),
    oneOffSpend: z.number().min(0).max(1e9).optional(),
    oneOffLabel: z.string().max(60).optional(),
    loanAmount: z.number().min(0).max(1e10).optional(),
    loanMonthlyRatePct: z.number().min(0).max(30).optional(),
    loanMonths: z.number().int().min(1).max(36).optional(),
    stockUpForSeason: z.number().min(0).max(1e10).optional(),
  }),
  get_passport: z.object({}),
  get_stock: z.object({}),
  get_invoices: z.object({}),
};

export type ToolName = keyof typeof schemas;

const dateProp = (d: string) => ({ type: "string", description: d });

/** JSON-schema tool definitions sent to Claude. */
export const toolDefinitions = [
  { name: "get_overview", description: "Snapshot of the shop today: cash and bank, this month and last month profit, money owed by customers, how much of sales the bank confirms, top problems found, low stock. Start here for broad questions.", input_schema: { type: "object", properties: {} } },
  { name: "get_profit_and_loss", description: "Sales, cost of goods, gross profit, running costs by category and net profit between two dates (inclusive). Also sales by payment method.", input_schema: { type: "object", properties: { from: dateProp("Start date yyyy-mm-dd"), to: dateProp("End date yyyy-mm-dd") }, required: ["from", "to"] } },
  { name: "get_monthly_summary", description: "One row per month: sales, gross profit, running costs, net profit, stock bought.", input_schema: { type: "object", properties: {} } },
  { name: "get_top_products", description: "Best products by profit between two dates, with revenue, units and margin.", input_schema: { type: "object", properties: { from: dateProp("Start date"), to: dateProp("End date"), limit: { type: "integer", description: "How many, 1-14" } }, required: ["from", "to"] } },
  { name: "get_expenses", description: "Spending between two dates: totals by category and the largest individual payments. Optional category filter (Stock purchase, Rent, Salaries, Power and fuel, Transport, Bank charges, Market levy, Repairs, Other).", input_schema: { type: "object", properties: { from: dateProp("Start date"), to: dateProp("End date"), category: { type: "string" } }, required: ["from", "to"] } },
  { name: "get_sales", description: "Sales between two dates: count, total, and totals per day (up to 62 days). Optional payment method filter.", input_schema: { type: "object", properties: { from: dateProp("Start date"), to: dateProp("End date"), method: { type: "string", enum: ["cash", "transfer", "pos", "credit"] } }, required: ["from", "to"] } },
  { name: "get_debtors", description: "Customers who owe money: balance, age of oldest unpaid sale, last payment, risk level.", input_schema: { type: "object", properties: {} } },
  { name: "get_bank_check", description: "Result of matching till sales and books against the bank statement: share of sales confirmed, transfer sales that never arrived, cash not banked, bank payments missing from the books, possible duplicates.", input_schema: { type: "object", properties: {} } },
  {
    name: "run_forecast",
    description: "13-week cash forecast from the shop's own recent numbers. With no inputs it is the baseline. Add inputs to test a decision: a loan (flat monthly interest, microfinance style), new monthly cost such as a salary, a one-off purchase, extra seasonal stock, or a change in sales or prices. Returns weekly closing balances, the lowest point and loan repayments.",
    input_schema: {
      type: "object",
      properties: {
        salesChangePct: { type: "number", description: "Change in number of sales, percent" },
        priceChangePct: { type: "number", description: "Change in selling prices, percent" },
        newMonthlyCost: { type: "number", description: "New recurring monthly cost in naira" },
        newMonthlyCostLabel: { type: "string" },
        oneOffSpend: { type: "number", description: "One-off spend in week 1, naira" },
        oneOffLabel: { type: "string" },
        loanAmount: { type: "number", description: "Loan received in week 1, naira" },
        loanMonthlyRatePct: { type: "number", description: "Flat monthly interest percent, default 4" },
        loanMonths: { type: "integer", description: "Loan term in months, default 6" },
        stockUpForSeason: { type: "number", description: "Extra stock bought in week 1 and sold over the next 6 weeks at normal margin, naira" },
      },
    },
  },
  { name: "get_stock", description: "Stock on hand per product: units, value at cost and retail, units sold in the last 30 days, days of stock left, items to reorder and suggested order quantities, slow movers.", input_schema: { type: "object", properties: {} } },
  { name: "get_invoices", description: "Invoices issued to customers: number, customer, total, amount paid, balance, due date and status (paid, part paid, unpaid, overdue).", input_schema: { type: "object", properties: {} } },
  { name: "get_passport", description: "The shop's Financial Passport: evidence score and band, what drives it, comfortable monthly loan repayment and the loan size that supports.", input_schema: { type: "object", properties: {} } },
] as const;

export interface ToolRun { name: string; input: unknown; result: unknown; summary: string; error?: boolean }

export function runTool(ds: Dataset, name: string, rawInput: unknown): ToolRun {
  const schema = (schemas as Record<string, z.ZodTypeAny>)[name];
  if (!schema) return { name, input: rawInput, result: { error: `Unknown tool ${name}` }, summary: "Unknown tool", error: true };
  const parsed = schema.safeParse(rawInput ?? {});
  if (!parsed.success) return { name, input: rawInput, result: { error: "Invalid input", issues: parsed.error.issues.slice(0, 5) }, summary: "Invalid input", error: true };
  const input = parsed.data as any;
  const asOf = ds.shop.asOf;
  switch (name as ToolName) {
    case "get_overview": {
      const thisMonth = monthKey(asOf);
      const lastMonth = monthKey(addDays(thisMonth + "-01", -1));
      const rec = reconcile(ds);
      return done(name, input, {
        shop: ds.shop, today: asOf,
        cash: cashPosition(ds),
        thisMonth: brief(pnl(ds, thisMonth + "-01", asOf)),
        lastMonth: brief(pnl(ds, lastMonth + "-01", lastMonth + "-31")),
        owedByCustomers: receivablesSummary(ds),
        bankConfirmedPct: rec.coveragePct,
        topProblems: rec.issues.slice(0, 4).map(({ title, date, amount, detail }) => ({ title, date, amount, detail })),
        lowStock: lowStock(ds),
        branches: ds.shop.branches.map((b) => b.name),
      }, "Read today's overview");
    }
    case "get_profit_and_loss":
      return done(name, input, pnl(ds, input.from, input.to), `Profit and loss ${input.from} to ${input.to}`);
    case "get_monthly_summary":
      return done(name, input, monthly(ds), "Monthly summary");
    case "get_top_products":
      return done(name, input, topProducts(ds, input.from, input.to, input.limit ?? 5), `Top products ${input.from} to ${input.to}`);
    case "get_expenses": {
      const list = expensesIn(ds, input.from, input.to, input.category);
      const byCategory: Record<string, number> = {};
      for (const e of list) byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount;
      return done(name, input, {
        total: sum(list.map((e) => e.amount)), count: list.length, byCategory,
        largest: [...list].sort((a, b) => b.amount - a.amount).slice(0, 12),
      }, `Expenses ${input.from} to ${input.to}${input.category ? ` (${input.category})` : ""}`);
    }
    case "get_sales": {
      const list = ds.sales.filter((s) => s.date >= input.from && s.date <= input.to && (!input.method || s.method === input.method));
      const byDay: Record<string, number> = {};
      for (const s of list) byDay[s.date] = (byDay[s.date] ?? 0) + s.total;
      const days = Object.entries(byDay).sort(([a], [b]) => a.localeCompare(b));
      return done(name, input, { count: list.length, total: sum(list.map((s) => s.total)), byDay: Object.fromEntries(days.slice(-62)) }, `Sales ${input.from} to ${input.to}`);
    }
    case "get_debtors":
      return done(name, input, debtors(ds), "Customers who owe money");
    case "get_bank_check": {
      const r = reconcile(ds);
      return done(name, input, {
        coveragePct: r.coveragePct, checkedRevenue: r.checkedRevenue, verifiedRevenue: r.verifiedRevenue,
        transfers: { days: r.transfer.days, matchedDays: r.transfer.matchedDays, missing: r.transfer.missing },
        pos: { days: r.pos.days, matchedDays: r.pos.matchedDays, feesPaid: r.pos.feesPaid },
        cash: { takings: r.cash.takings, deposited: r.cash.deposited, notBanked: r.cash.gap, shortPeriods: r.cash.periods.filter((p) => p.flagged) },
        bankPaymentsNotInBooks: r.unmatchedDebits,
      }, "Checked the bank statement");
    }
    case "run_forecast": {
      const f = forecast(ds, input);
      return done(name, input, {
        opening: f.opening, endBalance: f.endBalance, lowestBalance: f.lowestBalance, lowestWeek: f.lowestWeek,
        goesNegative: f.goesNegative, firstNegativeWeek: f.firstNegativeWeek, loan: f.loan,
        note: f.loan ? "endBalance includes loan money not yet repaid; see loan.stillOwedAtEnd" : undefined,
        weeks: f.weeks.map(({ week, start, net, closing, notes }) => ({ week, start, net, closing, notes })),
        assumptions: f.assumptions,
      }, Object.keys(input).length ? "Ran a what-if forecast" : "Ran the baseline forecast");
    }
    case "get_stock": {
      const s = stockSummary(ds);
      return done(name, input, {
        totals: { products: s.products, units: s.units, costValue: s.costValue, retailValue: s.retailValue },
        products: stockRows(ds).map(({ name: n, stock, soldLast30, daysCover, status, suggestedOrder, marginPct, price, cost }) => ({ name: n, stock, soldLast30, daysCover, status, suggestedOrder, marginPct, price, cost })),
      }, "Checked stock levels");
    }
    case "get_invoices":
      return done(name, input, ds.invoices.map((inv) => ({ number: inv.number, customer: ds.customers.find((c) => c.id === inv.customerId)?.name, date: inv.date, dueDate: inv.dueDate, ...invoiceState(ds, inv) })), "Checked invoices");
    case "get_passport": {
      const p = buildPassport(ds);
      return done(name, input, { score: p.score, band: p.band, parts: p.parts, capacity: p.capacity, metrics: p.metrics }, "Read the Financial Passport");
    }
  }
}

function done(name: string, input: unknown, result: unknown, summary: string): ToolRun {
  return { name, input, result, summary };
}

function brief(p: ReturnType<typeof pnl>) {
  const { from, to, revenue, grossProfit, grossMarginPct, operatingExpenses, netProfit, netMarginPct, salesCount, avgBasket } = p;
  return { from, to, revenue, grossProfit, grossMarginPct, operatingExpenses, netProfit, netMarginPct, salesCount, avgBasket };
}
