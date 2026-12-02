// Deterministic sample business: six months of a neighbourhood provisions
// store. The same seed always produces the same data, so the browser and the
// server can rebuild it independently and only send the owner's own changes.
//
// A few real-world problems are planted on purpose so the demo has something
// to find: a short cash fortnight, two transfer sales that never reached the
// bank (fake alerts), a duplicated supplier debit, personal spending from the
// business account, unrecorded bank fees and two slow-paying credit customers.

import { addDays, dateRange, monthKey, weekday } from "./dates";
import type { BankLine, Customer, Dataset, Expense, Payment, PayMethod, Product, Sale } from "./types";

export const AS_OF = "2026-11-30";
export const START = "2026-06-03";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PRODUCTS: (Omit<Product, "stock"> & { weight: number; maxQty: number })[] = [
  { id: "p01", name: "Rice 5kg bag", category: "Grains", price: 11500, cost: 9800, weight: 5, maxQty: 2 },
  { id: "p02", name: "Noodles carton", category: "Grains", price: 13800, cost: 12100, weight: 3, maxQty: 1 },
  { id: "p03", name: "Evaporated milk tin", category: "Dairy", price: 950, cost: 780, weight: 12, maxQty: 6 },
  { id: "p04", name: "Malt drink can", category: "Drinks", price: 750, cost: 580, weight: 12, maxQty: 6 },
  { id: "p05", name: "Groundnut oil 3L", category: "Cooking", price: 8900, cost: 7600, weight: 4, maxQty: 1 },
  { id: "p06", name: "Sugar 1kg", category: "Cooking", price: 2100, cost: 1750, weight: 8, maxQty: 2 },
  { id: "p07", name: "Table water pack", category: "Drinks", price: 1600, cost: 1150, weight: 10, maxQty: 3 },
  { id: "p08", name: "Detergent 900g", category: "Household", price: 2600, cost: 2100, weight: 6, maxQty: 2 },
  { id: "p09", name: "Tomato paste tin", category: "Cooking", price: 650, cost: 510, weight: 10, maxQty: 6 },
  { id: "p10", name: "Semolina 2kg", category: "Grains", price: 3900, cost: 3300, weight: 6, maxQty: 2 },
  { id: "p11", name: "Soft drink 50cl", category: "Drinks", price: 500, cost: 370, weight: 14, maxQty: 6 },
  { id: "p12", name: "Bread loaf", category: "Bakery", price: 1700, cost: 1350, weight: 10, maxQty: 2 },
  { id: "p13", name: "Eggs crate", category: "Dairy", price: 6200, cost: 5300, weight: 4, maxQty: 1 },
  { id: "p14", name: "Tea bags 50", category: "Drinks", price: 2300, cost: 1850, weight: 5, maxQty: 2 },
];

const CUSTOMERS: (Customer & { payEveryDays: number; stopsPayingAfter?: string })[] = [
  { id: "c1", name: "Mama Tobi Kitchen", phone: "0803 412 7790", payEveryDays: 7 },
  { id: "c2", name: "Pastor Emeka Nwosu", phone: "0816 220 4158", payEveryDays: 14 },
  { id: "c3", name: "Kunle Adebayo (kiosk)", phone: "0705 881 2364", payEveryDays: 45 },
  { id: "c4", name: "Mrs Ifeoma Ibekwe", phone: "0809 517 0423", payEveryDays: 10 },
  { id: "c5", name: "Hassan Bello Supplies", phone: "0902 664 1187", payEveryDays: 12, stopsPayingAfter: "2026-09-10" },
  { id: "c6", name: "Blessing Canteen", phone: "0813 095 6672", payEveryDays: 9 },
];

const DAY_FACTOR = [0.55, 0.9, 0.95, 1, 1, 1.15, 1.35]; // Sun..Sat

// Planted problems
const CASH_SHORT_FROM = "2026-10-12";
const CASH_SHORT_TO = "2026-10-25";
const CASH_SHORT_RATE = 0.28; // share of cash takings that never reached the bank
const FAKE_ALERTS: { date: string; amount: number }[] = [
  { date: "2026-11-07", amount: 18000 },
  { date: "2026-11-19", amount: 20500 },
];
const DUPLICATE_DEBIT_DATE = "2026-09-18";

export function buildSampleDataset(): Dataset {
  const rnd = mulberry32(20261130);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
  const totalWeight = PRODUCTS.reduce((s, p) => s + p.weight, 0);
  const pickProduct = () => {
    let r = rnd() * totalWeight;
    for (const p of PRODUCTS) {
      r -= p.weight;
      if (r <= 0) return p;
    }
    return PRODUCTS[0];
  };

  const sales: Sale[] = [];
  const expenses: Expense[] = [];
  const payments: Payment[] = [];
  const bank: BankLine[] = [];
  let saleN = 0, expN = 0, payN = 0, bankN = 0;
  const bankLine = (date: string, description: string, amount: number) =>
    bank.push({ id: `B${String(++bankN).padStart(4, "0")}`, date, description, amount });
  const expense = (date: string, category: Expense["category"], amount: number, note: string, paidFrom: Expense["paidFrom"]) => {
    expenses.push({ id: `E${String(++expN).padStart(4, "0")}`, date, category, amount, note, paidFrom });
    return amount;
  };

  const days = dateRange(START, AS_OF);
  let tillCash = 20000; // float kept in the till
  let pendingPos = 0;
  let weekCogs = 0;
  const owed: Record<string, number> = {};
  const lastPaid: Record<string, string> = {};
  CUSTOMERS.forEach((c) => { owed[c.id] = 0; lastPaid[c.id] = START; });

  days.forEach((day, i) => {
    const wd = weekday(day);
    const monthsIn = i / 30;
    const n = Math.round(24 * DAY_FACTOR[wd] * (1 + 0.045 * monthsIn) * (0.85 + rnd() * 0.3));

    let cashIn = 0, transferIn = 0, transferCount = 0, posIn = 0;

    for (let k = 0; k < n; k++) {
      const lines = [];
      const items = 1 + Math.floor(rnd() * 3.2);
      for (let j = 0; j < items; j++) {
        const p = pickProduct();
        const qty = 1 + Math.floor(rnd() * p.maxQty);
        lines.push({ productId: p.id, qty, price: p.price, cost: p.cost });
      }
      const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
      const r = rnd();
      let method: PayMethod = r < 0.42 ? "cash" : r < 0.8 ? "transfer" : r < 0.94 ? "pos" : "credit";
      let customerId: string | undefined;
      if (method === "credit") {
        const c = pick(CUSTOMERS);
        customerId = c.id;
        owed[c.id] += total;
      }
      sales.push({ id: `S${String(++saleN).padStart(5, "0")}`, date: day, lines, total, method, customerId });
      weekCogs += lines.reduce((s, l) => s + l.qty * l.cost, 0);
      if (method === "cash") cashIn += total;
      if (method === "transfer") { transferIn += total; transferCount++; }
      if (method === "pos") posIn += total;
    }

    // Fake transfer alerts: recorded at the till as transfers, never arrived.
    for (const fa of FAKE_ALERTS) {
      if (fa.date === day) {
        const p = PRODUCTS[1];
        const qty = Math.round(fa.amount / p.price) || 1;
        const lines = [{ productId: p.id, qty, price: Math.round(fa.amount / qty), cost: p.cost }];
        sales.push({ id: `S${String(++saleN).padStart(5, "0")}`, date: day, lines, total: fa.amount, method: "transfer" });
        weekCogs += qty * p.cost;
        // deliberately not added to transferIn: the money never landed
      }
    }

    // Bank: transfers land same day, POS settles next day less 0.5%.
    if (transferIn > 0) bankLine(day, `INWARD TRANSFERS x${transferCount}`, transferIn);
    if (pendingPos > 0) bankLine(day, "POS SETTLEMENT", Math.round(pendingPos * 0.995));
    pendingPos = posIn;

    // Credit customers paying back
    for (const c of CUSTOMERS) {
      const stopped = c.stopsPayingAfter && day > c.stopsPayingAfter;
      const due = addDaysDiff(lastPaid[c.id], day) >= c.payEveryDays;
      if (!stopped && due && owed[c.id] > 0) {
        const share = c.id === "c3" ? 0.45 : 0.85 + rnd() * 0.15;
        const amount = Math.round((owed[c.id] * share) / 100) * 100;
        if (amount > 0) {
          const method = rnd() < 0.6 ? "transfer" : "cash";
          payments.push({ id: `P${String(++payN).padStart(4, "0")}`, date: day, customerId: c.id, amount, method });
          owed[c.id] -= amount;
          lastPaid[c.id] = day;
          if (method === "transfer") bankLine(day, `TRF FROM ${c.name.toUpperCase().replace(/ \(.*\)/, "")}`, amount);
          else cashIn += amount;
        }
      }
    }

    // Cash spending from the till
    let cashOut = 0;
    if (wd === 1) cashOut += expense(day, "Power and fuel", Math.round((18000 + rnd() * 8000) / 500) * 500, "Generator diesel", "cash");
    if (rnd() < 0.45) cashOut += expense(day, "Transport", Math.round((3500 + rnd() * 4500) / 100) * 100, pick(["Keke to market", "Delivery bike", "Okada to depot"]), "cash");
    if (day.endsWith("-05")) cashOut += expense(day, "Market levy", 5000, "LGA market levy", "cash");
    if (rnd() < 0.04) cashOut += expense(day, "Repairs", Math.round((6000 + rnd() * 20000) / 500) * 500, pick(["Freezer repair", "Shelf welding", "Generator service"]), "cash");
    if (wd === 3) cashOut += expense(day, "Stock purchase", Math.round((25000 + rnd() * 15000) / 500) * 500, "Bread and eggs from market", "cash");

    tillCash += cashIn - cashOut;

    // Cash deposits every Tuesday and Friday, keeping a ₦20,000 float.
    if (wd === 2 || wd === 5) {
      let deposit = tillCash - 20000;
      if (day >= CASH_SHORT_FROM && day <= CASH_SHORT_TO) {
        const missing = Math.round((deposit * CASH_SHORT_RATE) / 1000) * 1000;
        deposit -= missing;
        tillCash -= missing; // the cash left the business unrecorded
      }
      if (deposit > 0) {
        bankLine(day, "CASH DEPOSIT", deposit);
        tillCash -= deposit;
      }
    }

    // Weekly supplier payment on Saturday, roughly last week's cost of goods
    if (wd === 6) {
      const amount = Math.round((weekCogs * 0.93) / 100) * 100;
      const supplier = i % 14 < 7 ? "OBI WHOLESALE" : "ADEX DISTRIBUTORS";
      expense(day, "Stock purchase", amount, `Restock from ${supplier === "OBI WHOLESALE" ? "Obi Wholesale" : "Adex Distributors"}`, "bank");
      bankLine(day, `TRF TO ${supplier}`, -amount);
      weekCogs = 0;
    }
    if (day === DUPLICATE_DEBIT_DATE) {
      // A duplicated supplier debit the shop never recorded or noticed
      bankLine(day, "TRF TO OBI WHOLESALE", -612400);
      expense(day, "Stock purchase", 612400, "Restock from Obi Wholesale", "bank");
      bankLine(day, "TRF TO OBI WHOLESALE", -612400);
    }

    // Monthly and quarterly bank payments
    if (day.endsWith("-01") && ["07", "10"].includes(day.slice(5, 7))) {
      expense(day, "Rent", 390000, "Quarterly shop rent", "bank");
      bankLine(day, "TRF TO ALHAJI SALAU (RENT)", -390000);
    }
    if (day === lastDayOfMonth(day)) {
      expense(day, "Salaries", 140000, "Two shop assistants", "bank");
      bankLine(day, "SALARY PAYMENTS x2", -140000);
      bankLine(day, "ACCOUNT MAINTENANCE FEE", -1000);
      bankLine(day, "SMS ALERT CHARGES", -640);
    }
    if (day.endsWith("-15")) bankLine(day, "TRF TO CHIDI OKONKWO", -150000);
    if (day.endsWith("-27")) bankLine(day, "TRF TO ADAEZE OKONKWO GTB", -200000);
    if (day === "2026-08-09") bankLine(day, "WEB PAYMENT DSTV PREMIUM", -29500);
    if (day === "2026-07-22") {
      expense(day, "Power and fuel", 45000, "Prepaid electricity units", "bank");
      bankLine(day, "BUYPOWER PREPAID UNITS", -45000);
    }
    if (day === "2026-10-22") {
      expense(day, "Power and fuel", 52000, "Prepaid electricity units", "bank");
      bankLine(day, "BUYPOWER PREPAID UNITS", -52000);
    }
  });

  // Stock on hand today (simple, plausible levels with two items running low)
  const products: Product[] = PRODUCTS.map(({ weight: _w, maxQty: _m, ...p }, i) => ({
    ...p,
    sku: `ADP-${String(101 + i)}`,
    reorderLevel: p.price > 5000 ? 5 : 12,
    stock: p.id === "p03" ? 9 : p.id === "p13" ? 2 : 12 + Math.floor(rnd() * 40),
  }));

  // Two branches. Assignment uses the record number, not the random stream,
  // so adding branches did not change any of the figures above.
  for (const s of sales) {
    const n = Number(s.id.slice(1));
    s.branchId = (n * 7919) % 100 < 66 ? "b1" : "b2";
    s.userId = s.branchId === "b1" ? (n % 3 === 0 ? "u1" : "u3") : "u5";
    s.receiptNo = `R${s.id.slice(1)}`;
  }
  for (const e of expenses) {
    const n = Number(e.id.slice(1));
    e.branchId = e.paidFrom === "bank" || n % 3 !== 0 ? "b1" : "b2";
    e.userId = e.paidFrom === "bank" ? "u1" : "u2";
  }

  return {
    shop: {
      id: "sample",
      name: "Adaeze Provisions",
      owner: "Adaeze Okonkwo",
      area: "Ogba, Ikeja",
      kind: "Provisions and drinks store",
      phone: "0803 555 0142",
      openedYear: 2019,
      openingCash: 350000,
      asOf: AS_OF,
      vatRate: 7.5,
      vatRegistered: false,
      branches: [{ id: "b1", name: "Ogba (main)" }, { id: "b2", name: "Allen Avenue" }],
      bankName: "Sample Bank",
      accountName: "Adaeze Provisions",
      accountNumber: "0123456789",
      receiptFooter: "Thank you for shopping with us.",
    },
    products,
    sales,
    expenses,
    customers: CUSTOMERS.map(({ payEveryDays: _p, stopsPayingAfter: _s, ...c }) => c),
    payments,
    bank,
    invoices: [],
  };
}

function addDaysDiff(a: string, b: string) {
  return (Date.parse(b) - Date.parse(a)) / 86400000;
}

function lastDayOfMonth(iso: string): string {
  const next = addDays(monthKey(iso) + "-01", 32);
  return addDays(monthKey(next) + "-01", -1);
}

let cached: Dataset | null = null;
/** Shared, read-only sample. Clone before mutating. */
export function sampleDataset(): Dataset {
  if (!cached) cached = buildSampleDataset();
  return cached;
}
