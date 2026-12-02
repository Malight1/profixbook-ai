// App state: several businesses on one device, each with its own team,
// records and activity log. Everything is kept in this browser. A real
// deployment would put the same records behind a server and proper sign-in.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildDataset, emptyChanges, forBranch, newShop, todayIso, type Base, type Changes } from "../engine/workspace";
import { reconcile, type Reconciliation } from "../engine/reconcile";
import { debtors, type Debtor } from "../engine/debtors";
import { buildPassport, type PassportData } from "../engine/passport";
import { forecast, type Forecast } from "../engine/forecast";
import { nextInvoiceNumber, invoiceTotals } from "../engine/invoices";
import type { Activity, BankLine, Customer, Dataset, Expense, Invoice, Payment, Product, Role, Sale, Shop, User } from "../engine/types";

const KEY = "profixbook-ai.v2";

export interface BusinessRecord {
  id: string;
  base: Base;
  users: User[];
  changes: Changes;
  activity: Activity[];
  createdAt: string;
}

interface Persisted {
  businesses: BusinessRecord[];
  currentId: string | null;
  sessions: Record<string, string>; // businessId -> signed-in userId
  branch: Record<string, string | null>;
}

export type Perm = "sell" | "viewProfit" | "stock" | "customers" | "expenses" | "bank" | "reports" | "invoices" | "plan" | "passport" | "ask" | "team" | "settings" | "activity";

const PERMS: Record<Role, Perm[] | "all"> = {
  owner: "all",
  manager: ["sell", "viewProfit", "stock", "customers", "expenses", "bank", "reports", "invoices", "plan", "passport", "ask", "activity"],
  accountant: ["viewProfit", "customers", "expenses", "bank", "reports", "invoices", "plan", "passport", "ask", "activity"],
  cashier: ["sell", "customers"],
};
export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", manager: "Manager", accountant: "Accountant", cashier: "Cashier" };
export const ROLE_HELP: Record<Role, string> = {
  owner: "Everything, including team and settings.",
  manager: "Runs the shop day to day. Cannot change the team or settings.",
  accountant: "Books, bank, reports and invoices. Cannot sell.",
  cashier: "Sells at the till and adds customers. Cannot see profit.",
};

function sampleRecord(): BusinessRecord {
  const now = new Date().toISOString();
  return {
    id: "sample",
    base: { kind: "sample" },
    createdAt: now,
    changes: emptyChanges(),
    users: [
      { id: "u1", name: "Adaeze Okonkwo", role: "owner", pin: "1234", phone: "0803 555 0142", active: true },
      { id: "u2", name: "Tunde Bakare", role: "manager", pin: "2580", phone: "0810 555 0190", active: true },
      { id: "u3", name: "Ngozi Eze", role: "cashier", pin: "1111", branchId: "b1", active: true },
      { id: "u5", name: "Emeka Obi", role: "cashier", pin: "2222", branchId: "b2", active: true },
      { id: "u4", name: "Femi Bello", role: "accountant", pin: "4321", active: true },
    ],
    activity: [
      { id: "a3", at: "2026-11-30T19:42:00", userId: "u3", action: "Closed the till", detail: "Ogba (main)" },
      { id: "a2", at: "2026-11-30T09:05:00", userId: "u1", action: "Uploaded bank statement", detail: "June to November" },
      { id: "a1", at: "2026-11-28T16:20:00", userId: "u4", action: "Exported accounts", detail: "Profit and loss, November" },
    ],
  };
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Persisted;
      if (Array.isArray(p.businesses) && p.businesses.length) {
        for (const b of p.businesses) b.changes = { ...emptyChanges(), ...b.changes };
        return { ...p, branch: p.branch ?? {}, sessions: p.sessions ?? {} };
      }
    }
  } catch { /* fall through to a fresh start */ }
  return { businesses: [sampleRecord()], currentId: null, sessions: {}, branch: {} };
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
const nowTime = () => new Date().toTimeString().slice(0, 5);

interface Store {
  businesses: BusinessRecord[];
  business: BusinessRecord | null;
  user: User | null;
  users: User[];
  can: (p: Perm) => boolean;
  switchBusiness: (id: string | null) => void;
  createBusiness: (input: { shop: Partial<Shop> & { name: string; owner: string }; pin: string; ownerPhone?: string }) => string;
  deleteBusiness: (id: string) => void;
  resetSample: () => void;
  signIn: (userId: string, pin: string) => boolean;
  signOut: () => void;

  ds: Dataset; // whole business
  view: Dataset; // filtered to the chosen branch
  branchId: string | null;
  setBranch: (id: string | null) => void;
  today: string; // date to stamp new entries
  rec: Reconciliation;
  owed: Debtor[];
  passport: PassportData;
  base: Forecast;

  addSale: (s: Omit<Sale, "id" | "date" | "userId" | "branchId" | "receiptNo" | "time">) => Sale;
  addExpense: (e: Omit<Expense, "id" | "date" | "userId" | "branchId"> & { date?: string }) => void;
  addPayment: (p: Omit<Payment, "id" | "date"> & { date?: string }) => void;
  upsertProduct: (p: Product, isNew: boolean) => void;
  archiveProduct: (id: string) => void;
  restock: (input: { productId: string; qty: number; unitCost: number; supplier: string; paidFrom: "cash" | "bank" }) => void;
  upsertCustomer: (c: Customer, isNew: boolean) => void;
  createInvoice: (inv: Omit<Invoice, "id" | "number">) => Invoice;
  addBankLines: (lines: BankLine[], label: string) => void;
  updateShop: (patch: Partial<Shop>) => void;
  saveUser: (u: User, isNew: boolean) => void;
  removeUser: (id: string) => void;
  log: (action: string, detail: string) => void;

  apiBody: () => { base: Base; changes: Changes; today: string };
  aiMemo: Map<string, unknown>;
  version: string;
  toast: (msg: string, tone?: "ok" | "bad") => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Persisted>(load);
  const [toasts, setToasts] = useState<{ id: number; msg: string; tone: string }[]>([]);
  const memo = useRef(new Map<string, unknown>());
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ } }, [state]);

  const business = state.businesses.find((b) => b.id === state.currentId) ?? null;
  const user = business ? business.users.find((u) => u.id === state.sessions[business.id] && u.active) ?? null : null;
  const today = business?.base.kind === "sample" ? [ "2026-12-01", todayIso() ].sort().pop()! : todayIso();

  const ds = useMemo(() => (business ? buildDataset(business.base, business.changes) : buildDataset({ kind: "sample" })), [business?.base, business?.changes]); // eslint-disable-line react-hooks/exhaustive-deps
  const branchId = business ? (user?.role === "cashier" ? user.branchId ?? null : state.branch[business.id] ?? null) : null;
  const view = useMemo(() => forBranch(ds, branchId), [ds, branchId]);
  const rec = useMemo(() => reconcile(ds), [ds]);
  const owed = useMemo(() => debtors(ds), [ds]);
  const passport = useMemo(() => buildPassport(ds), [ds]);
  const base = useMemo(() => forecast(ds), [ds]);
  const c = business?.changes ?? emptyChanges();
  const version = `${business?.id}.${c.sales.length}.${c.expenses.length}.${c.payments.length}.${c.bank.length}.${c.products.length}.${c.invoices.length}`;

  const toast = useCallback((msg: string, tone: "ok" | "bad" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, msg, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  /** Update the current business, adding an activity entry. */
  const mutate = (fn: (b: BusinessRecord) => BusinessRecord, action?: string, detail = "") => {
    setState((s) => ({
      ...s,
      businesses: s.businesses.map((b) => {
        if (b.id !== s.currentId) return b;
        const next = fn(b);
        if (!action) return next;
        const entry: Activity = { id: newId("A"), at: new Date().toISOString(), userId: s.sessions[b.id] ?? "", action, detail };
        return { ...next, activity: [entry, ...next.activity].slice(0, 500) };
      }),
    }));
  };
  const change = (fn: (c: Changes) => Changes, action?: string, detail?: string) => mutate((b) => ({ ...b, changes: fn(b.changes) }), action, detail);

  const role = user?.role;
  const can = (p: Perm) => !!role && (PERMS[role] === "all" || (PERMS[role] as Perm[]).includes(p));

  const value: Store = {
    businesses: state.businesses, business, user, users: business?.users ?? [], can,
    switchBusiness: (id) => setState((s) => ({ ...s, currentId: id })),
    createBusiness: ({ shop, pin, ownerPhone }) => {
      const s = newShop(shop);
      const owner: User = { id: newId("U"), name: shop.owner, role: "owner", pin, phone: ownerPhone, active: true };
      const rec: BusinessRecord = {
        id: s.id, base: { kind: "own", shop: s }, users: [owner], changes: emptyChanges(), createdAt: new Date().toISOString(),
        activity: [{ id: newId("A"), at: new Date().toISOString(), userId: owner.id, action: "Created the business", detail: s.name }],
      };
      setState((st) => ({ ...st, businesses: [...st.businesses, rec], currentId: rec.id, sessions: { ...st.sessions, [rec.id]: owner.id } }));
      return rec.id;
    },
    deleteBusiness: (id) => setState((s) => ({ ...s, businesses: s.businesses.filter((b) => b.id !== id), currentId: s.currentId === id ? null : s.currentId })),
    resetSample: () => { memo.current.clear(); setState((s) => ({ ...s, businesses: s.businesses.map((b) => (b.id === "sample" ? { ...sampleRecord() } : b)) })); },
    signIn: (userId, pin) => {
      const u = business?.users.find((x) => x.id === userId && x.active);
      if (!business || !u || u.pin !== pin) return false;
      setState((s) => ({ ...s, sessions: { ...s.sessions, [business.id]: u.id } }));
      mutate((b) => b, "Signed in", ROLE_LABEL[u.role]);
      return true;
    },
    signOut: () => business && setState((s) => { const sessions = { ...s.sessions }; delete sessions[business.id]; return { ...s, sessions }; }),

    ds, view, branchId, today, rec, owed, passport, base,
    setBranch: (id) => business && setState((s) => ({ ...s, branch: { ...s.branch, [business.id]: id } })),

    addSale: (input) => {
      const sale: Sale = {
        ...input, id: newId("S"), date: today, time: nowTime(), userId: user?.id, branchId: branchId ?? user?.branchId ?? ds.shop.branches[0]?.id,
        receiptNo: `R${Date.now().toString().slice(-7)}`,
      };
      change((ch) => {
        const stockDelta = { ...ch.stockDelta };
        for (const l of sale.lines) if (ds.products.some((p) => p.id === l.productId)) stockDelta[l.productId] = (stockDelta[l.productId] ?? 0) - l.qty;
        return { ...ch, sales: [...ch.sales, sale], stockDelta };
      }, "Made a sale", `${sale.receiptNo}, ₦${sale.total.toLocaleString("en-NG")} by ${sale.method}`);
      return sale;
    },
    addExpense: (e) => change((ch) => ({ ...ch, expenses: [...ch.expenses, { ...e, id: newId("E"), date: e.date ?? today, userId: user?.id, branchId: branchId ?? ds.shop.branches[0]?.id }] }),
      "Recorded an expense", `${e.category}, ₦${e.amount.toLocaleString("en-NG")}`),
    addPayment: (p) => change((ch) => ({ ...ch, payments: [...ch.payments, { ...p, id: newId("P"), date: p.date ?? today }] }),
      "Recorded a payment", `${ds.customers.find((x) => x.id === p.customerId)?.name ?? ""}, ₦${p.amount.toLocaleString("en-NG")}`),
    upsertProduct: (p, isNew) => change((ch) => ({ ...ch, products: [...ch.products.filter((x) => x.id !== p.id), isNew ? p : { ...p, stock: p.stock - (ch.stockDelta[p.id] ?? 0) }] }), isNew ? "Added a product" : "Edited a product", p.name),
    archiveProduct: (id) => {
      const p = ds.products.find((x) => x.id === id);
      if (p) change((ch) => ({ ...ch, products: [...ch.products.filter((x) => x.id !== id), { ...p, stock: p.stock - (ch.stockDelta[id] ?? 0), archived: true }] }), "Archived a product", p.name);
    },
    restock: ({ productId, qty, unitCost, supplier, paidFrom }) => {
      const p = ds.products.find((x) => x.id === productId);
      if (!p) return;
      change((ch) => ({
        ...ch,
        stockDelta: { ...ch.stockDelta, [productId]: (ch.stockDelta[productId] ?? 0) + qty },
        products: unitCost !== p.cost ? [...ch.products.filter((x) => x.id !== productId), { ...p, stock: p.stock - (ch.stockDelta[productId] ?? 0), cost: unitCost }] : ch.products,
        expenses: [...ch.expenses, { id: newId("E"), date: today, category: "Stock purchase", amount: qty * unitCost, note: `${qty} x ${p.name}`, paidFrom, supplier, userId: user?.id, branchId: branchId ?? ds.shop.branches[0]?.id }],
      }), "Restocked", `${qty} x ${p.name}${supplier ? ` from ${supplier}` : ""}`);
    },
    upsertCustomer: (cu, isNew) => change((ch) => ({ ...ch, customers: [...ch.customers.filter((x) => x.id !== cu.id), cu] }), isNew ? "Added a customer" : "Edited a customer", cu.name),
    createInvoice: (input) => {
      const inv: Invoice = { ...input, id: newId("I"), number: nextInvoiceNumber(ds) };
      const t = invoiceTotals(inv, ds.shop.vatRate);
      const lines = inv.lines.map((l) => {
        const p = l.productId ? ds.products.find((x) => x.id === l.productId) : undefined;
        return { productId: p?.id ?? "service", qty: l.qty, price: l.price, cost: p?.cost ?? 0, name: p ? undefined : l.description };
      });
      if (t.vat) lines.push({ productId: "vat", qty: 1, price: t.vat, cost: t.vat, name: "VAT" });
      const sale: Sale = { id: newId("S"), date: inv.date, lines, total: t.total, method: "credit", customerId: inv.customerId, invoiceId: inv.id, userId: user?.id, branchId: branchId ?? ds.shop.branches[0]?.id, receiptNo: inv.number };
      change((ch) => {
        const stockDelta = { ...ch.stockDelta };
        for (const l of inv.lines) if (l.productId) stockDelta[l.productId] = (stockDelta[l.productId] ?? 0) - l.qty;
        return { ...ch, invoices: [...ch.invoices, inv], sales: [...ch.sales, sale], stockDelta };
      }, "Issued an invoice", `${inv.number}, ₦${t.total.toLocaleString("en-NG")}`);
      return inv;
    },
    addBankLines: (lines, label) => change((ch) => {
      const seen = new Set(ch.bank.map((b) => `${b.date}|${b.amount}|${b.description}`));
      const fresh = lines.filter((l) => !seen.has(`${l.date}|${l.amount}|${l.description}`)).map((l) => ({ ...l, id: newId("B") }));
      return { ...ch, bank: [...ch.bank, ...fresh] };
    }, "Uploaded bank statement", label),
    updateShop: (patch) => change((ch) => ({ ...ch, shop: { ...ch.shop, ...patch } }), "Changed business settings", Object.keys(patch).join(", ")),
    saveUser: (u, isNew) => mutate((b) => ({ ...b, users: isNew ? [...b.users, u] : b.users.map((x) => (x.id === u.id ? u : x)) }), isNew ? "Added a team member" : "Updated a team member", `${u.name}, ${ROLE_LABEL[u.role]}`),
    removeUser: (id) => mutate((b) => ({ ...b, users: b.users.filter((x) => x.id !== id) }), "Removed a team member", business?.users.find((x) => x.id === id)?.name ?? ""),
    log: (action, detail) => mutate((b) => b, action, detail),

    apiBody: () => ({ base: business?.base ?? { kind: "sample" }, changes: c, today }),
    aiMemo: memo.current, version, toast,
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}>{t.msg}</div>)}
      </div>
    </Ctx.Provider>
  );
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("StoreProvider missing");
  return s;
}
