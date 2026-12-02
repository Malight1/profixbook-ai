// A business's data = a starting point + everything entered in the app.
// The starting point is either the built-in sample shop or an empty new
// business. Only the entries travel to the server, which rebuilds the same
// dataset, so the Claude routes always see exactly what the owner sees.

import { sampleDataset } from "./seed";
import type { BankLine, Customer, Dataset, Expense, Invoice, Payment, Product, Sale, Shop } from "./types";

export type Base = { kind: "sample" } | { kind: "own"; shop: Shop };

export interface Changes {
  sales: Sale[];
  expenses: Expense[];
  payments: Payment[];
  bank: BankLine[]; // statement lines added by upload
  products: Product[]; // new or edited products (by id)
  customers: Customer[]; // new or edited customers (by id)
  invoices: Invoice[];
  stockDelta: Record<string, number>; // productId -> units added (restock) minus units sold
  shop: Partial<Shop>; // settings changed for the sample shop
}

export const emptyChanges = (): Changes => ({
  sales: [], expenses: [], payments: [], bank: [], products: [], customers: [], invoices: [], stockDelta: {}, shop: {},
});

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function newShop(fields: Partial<Shop> & { name: string; owner: string }): Shop {
  const today = todayIso();
  return {
    id: fields.id ?? `biz-${Math.random().toString(36).slice(2, 9)}`,
    area: "", kind: "Shop", phone: "", openedYear: Number(today.slice(0, 4)), openingCash: 0,
    asOf: today, vatRate: 7.5, vatRegistered: false, branches: [{ id: "b1", name: "Main shop" }],
    bankName: "", accountName: fields.name, accountNumber: "", receiptFooter: "Thank you for your custom.",
    ...fields,
  };
}

function mergeById<T extends { id: string }>(base: T[], upserts: T[]): T[] {
  if (!upserts.length) return base;
  const map = new Map(base.map((x) => [x.id, x]));
  for (const u of upserts) map.set(u.id, { ...(map.get(u.id) ?? {}), ...u });
  return [...map.values()];
}

export function buildDataset(base: Base, changes: Partial<Changes> = {}, today = todayIso()): Dataset {
  const c = { ...emptyChanges(), ...changes };
  const start: Dataset = base.kind === "sample"
    ? sampleDataset()
    : { shop: { ...base.shop, asOf: today }, products: [], sales: [], expenses: [], customers: [], payments: [], bank: [], invoices: [] };
  const shop = { ...start.shop, ...c.shop, id: start.shop.id };
  const last = [...c.sales, ...c.expenses, ...c.payments].map((x) => x.date).sort().pop();
  const asOf = [start.shop.asOf, last ?? ""].sort().pop()!;
  const products = mergeById(start.products, c.products).map((p) => ({ ...p, stock: Math.max(0, p.stock + (c.stockDelta[p.id] ?? 0)) }));
  return {
    shop: { ...shop, asOf },
    products,
    sales: c.sales.length ? [...start.sales, ...c.sales] : start.sales,
    expenses: c.expenses.length ? [...start.expenses, ...c.expenses] : start.expenses,
    payments: c.payments.length ? [...start.payments, ...c.payments] : start.payments,
    customers: mergeById(start.customers, c.customers),
    bank: c.bank.length ? [...start.bank, ...c.bank].sort((a, b) => a.date.localeCompare(b.date)) : start.bank,
    invoices: mergeById(start.invoices, c.invoices),
  };
}

/** Only keep branch-level records for one branch. Bank and customers stay business-wide. */
export function forBranch(ds: Dataset, branchId: string | null): Dataset {
  if (!branchId) return ds;
  return { ...ds, sales: ds.sales.filter((s) => (s.branchId ?? "b1") === branchId), expenses: ds.expenses.filter((e) => (e.branchId ?? "b1") === branchId) };
}

// ---------- Input checks for anything arriving from a browser ----------

const isDate = (d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const num = (n: unknown) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e11;
const str = (s: unknown, max = 200) => (typeof s === "string" ? s.slice(0, max) : "");
const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);

export function sanitizeShop(input: unknown): Shop | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, any>;
  if (!str(o.name)) return null;
  return newShop({
    id: str(o.id, 40) || undefined,
    name: str(o.name, 80), owner: str(o.owner, 80) || "Owner", area: str(o.area, 80), kind: str(o.kind, 80) || "Shop",
    phone: str(o.phone, 30), openedYear: num(o.openedYear) ? o.openedYear : 2024, openingCash: num(o.openingCash) ? o.openingCash : 0,
    vatRate: num(o.vatRate) ? o.vatRate : 7.5, vatRegistered: !!o.vatRegistered,
    branches: arr(o.branches, 50).filter((b: any) => str(b?.id) && str(b?.name)).map((b: any) => ({ id: str(b.id, 20), name: str(b.name, 60) })),
    bankName: str(o.bankName, 60), accountName: str(o.accountName, 80), accountNumber: str(o.accountNumber, 20), receiptFooter: str(o.receiptFooter, 160),
  });
}

export function sanitizeBase(input: unknown): Base {
  const o = (input ?? {}) as Record<string, unknown>;
  if (o.kind === "own") {
    const shop = sanitizeShop(o.shop);
    if (shop) return { kind: "own", shop };
  }
  return { kind: "sample" };
}

export function sanitizeChanges(input: unknown): Changes {
  const c = emptyChanges();
  if (!input || typeof input !== "object") return c;
  const o = input as Record<string, unknown>;
  c.sales = arr(o.sales, 5000).filter((s: any) => isDate(s?.date) && num(s?.total) && Array.isArray(s?.lines)) as Sale[];
  c.expenses = arr(o.expenses, 2000).filter((e: any) => isDate(e?.date) && num(e?.amount)) as Expense[];
  c.payments = arr(o.payments, 2000).filter((p: any) => isDate(p?.date) && num(p?.amount)) as Payment[];
  c.bank = arr(o.bank, 5000).filter((b: any) => isDate(b?.date) && num(b?.amount) && typeof b?.description === "string") as BankLine[];
  c.products = arr(o.products, 2000).filter((p: any) => str(p?.id) && str(p?.name) && num(p?.price) && num(p?.cost) && num(p?.stock)) as Product[];
  c.customers = arr(o.customers, 2000).filter((x: any) => str(x?.id) && str(x?.name)) as Customer[];
  c.invoices = arr(o.invoices, 2000).filter((i: any) => str(i?.id) && isDate(i?.date) && Array.isArray(i?.lines)) as Invoice[];
  const delta = (o.stockDelta ?? o.stock) as Record<string, unknown> | undefined;
  if (delta && typeof delta === "object") {
    for (const [k, v] of Object.entries(delta)) if (num(v)) c.stockDelta[k] = o.stockDelta ? (v as number) : -(v as number);
  }
  if (o.shop && typeof o.shop === "object") {
    const s = o.shop as Record<string, unknown>;
    for (const k of ["name", "owner", "area", "kind", "phone", "bankName", "accountName", "accountNumber", "receiptFooter"] as const) if (typeof s[k] === "string") (c.shop as any)[k] = str(s[k], 160);
    if (num(s.vatRate)) c.shop.vatRate = s.vatRate as number;
    if (typeof s.vatRegistered === "boolean") c.shop.vatRegistered = s.vatRegistered;
    if (Array.isArray(s.branches)) c.shop.branches = arr(s.branches, 50).filter((b: any) => str(b?.id) && str(b?.name)) as any;
  }
  return c;
}
