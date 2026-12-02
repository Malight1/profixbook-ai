import { useMemo, useState } from "react";
import { Minus, Plus, MagnifyingGlass, Trash, ShoppingCart, CheckCircle, UserPlus, Tag, Warning } from "@phosphor-icons/react";
import { newId, useStore } from "../lib/store";
import { Field, Modal, MoneyInput, PageHead, Empty, Seg } from "../components/kit";
import { ReceiptModal } from "../components/shared";
import { naira } from "../engine/format";
import { debtors } from "../engine/debtors";
import type { PayMethod, Sale } from "../engine/types";

const METHODS: { id: PayMethod; label: string }[] = [
  { id: "cash", label: "Cash" }, { id: "transfer", label: "Transfer" }, { id: "pos", label: "POS card" }, { id: "credit", label: "On credit" },
];

export default function Till() {
  const { ds, user, addSale, upsertCustomer, toast, branchId } = useStore();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<PayMethod>("cash");
  const [customerId, setCustomerId] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [discount, setDiscount] = useState("");
  const [tendered, setTendered] = useState("");
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [addCust, setAddCust] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);

  const products = ds.products.filter((p) => !p.archived);
  const cats = ["All", ...new Set(products.map((p) => p.category))];
  const shown = useMemo(() => products.filter((p) => (cat === "All" || p.category === cat) && (p.name.toLowerCase().includes(q.toLowerCase()) || (p.sku ?? "").toLowerCase().includes(q.toLowerCase()))), [products, q, cat]);
  const lines = Object.entries(cart).filter(([, n]) => n > 0).map(([id, qty]) => {
    const p = ds.products.find((x) => x.id === id)!;
    return { productId: id, qty, price: p.price, cost: p.cost, name: p.name, stock: p.stock };
  });
  const subtotal = lines.reduce((t, l) => t + l.qty * l.price, 0);
  const maxDiscount = user!.role === "cashier" ? Math.floor(subtotal * 0.05) : subtotal;
  const disc = Math.min(Number(discount) || 0, maxDiscount);
  const total = subtotal - disc;
  const owedNow = customerId ? debtors(ds).find((d) => d.customerId === customerId)?.balance ?? 0 : 0;
  const cust = ds.customers.find((c) => c.id === customerId);
  const overLimit = method === "credit" && cust?.creditLimit ? owedNow + total > cust.creditLimit : false;
  const change = method === "cash" && Number(tendered) > 0 ? Number(tendered) - total : null;
  const add = (id: string, d: number) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) }));
  const canSell = lines.length > 0 && (method !== "credit" || !!customerId) && (method !== "transfer" || confirmed) && !overLimit && (change === null || change >= 0);
  const branchName = ds.shop.branches.find((b) => b.id === (branchId ?? user!.branchId ?? ds.shop.branches[0]?.id))?.name;

  const sell = () => {
    const sale = addSale({ lines: lines.map(({ productId, qty, price, cost }) => ({ productId, qty, price, cost })), total, method, ...(disc ? { discount: disc } : {}), ...(customerId ? { customerId } : {}) });
    setCart({}); setConfirmed(false); setDiscount(""); setTendered(""); setCustomerId(""); setMethod("cash");
    setReceipt(sale);
    toast(`Sale saved: ${naira(total)}`);
  };

  return (
    <>
      <PageHead title="Till" sub={`${branchName ?? ""}${branchName ? ". " : ""}Selling as ${user!.name.split(" ")[0]}.`} />
      {products.length === 0 ? (
        <div className="card"><Empty icon={<ShoppingCart size={22} />} title="No products yet" action={<a className="btn primary" href="#/products?new=1">Add products</a>}>Add what you sell, with prices and stock, and they will appear here.</Empty></div>
      ) : (
        <div className="till">
          <section>
            <div className="row wrap" style={{ marginBottom: 12, gap: 10 }}>
              <div className="input-wrap" style={{ flex: 1, minWidth: 220 }}>
                <MagnifyingGlass size={16} />
                <input className="input has-icon" placeholder="Search by name or code" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
              </div>
            </div>
            <div className="chips" style={{ marginBottom: 14 }}>
              {cats.map((c) => <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}
            </div>
            <div className="products">
              {shown.map((p) => {
                const inCart = cart[p.id] ?? 0;
                return (
                  <button key={p.id} className="product" onClick={() => add(p.id, 1)} disabled={p.stock - inCart <= 0}>
                    {inCart > 0 && <span className="in-cart">{inCart}</span>}
                    <span className="name">{p.name}</span>
                    <span className={`tiny ${p.stock <= (p.reorderLevel ?? 5) ? "" : "muted"}`} style={{ color: p.stock <= (p.reorderLevel ?? 5) ? "var(--warn)" : undefined }}>{p.stock <= 0 ? "Out of stock" : `${p.stock} in stock`}</span>
                    <span className="price">{naira(p.price)}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <aside className="card cart" aria-label="Current sale">
            <div className="card-head">
              <h2>Current sale</h2>
              {lines.length > 0 && <button className="btn ghost sm" onClick={() => setCart({})}><Trash size={14} />Clear</button>}
            </div>
            {lines.length === 0 ? <p className="small muted" style={{ padding: "18px 0", textAlign: "center" }}>Tap a product to add it.</p> : (
              <div className="divide" style={{ marginBottom: 10 }}>
                {lines.map((l) => (
                  <div key={l.productId} className="row between" style={{ padding: "9px 0" }}>
                    <div style={{ minWidth: 0 }}><div className="small strong">{l.name}</div><div className="tiny muted num">{naira(l.price)} each</div></div>
                    <div className="row" style={{ gap: 10 }}>
                      <div className="qty">
                        <button onClick={() => add(l.productId, -1)} aria-label={`One less ${l.name}`}><Minus size={12} /></button>
                        <span>{l.qty}</span>
                        <button onClick={() => add(l.productId, 1)} disabled={l.qty >= l.stock} aria-label={`One more ${l.name}`}><Plus size={12} /></button>
                      </div>
                      <span className="num small strong" style={{ width: 78, textAlign: "right" }}>{naira(l.qty * l.price)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="stack" style={{ gap: 12 }}>
              <div className="field">
                <span className="label">Customer {method === "credit" ? "" : "(optional)"}</span>
                <div className="row" style={{ gap: 6 }}>
                  <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)} aria-label="Customer">
                    <option value="">Walk-in customer</option>
                    {ds.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <button className="icon-btn" style={{ border: "1px solid var(--line-2)" }} onClick={() => setAddCust(true)} aria-label="Add a new customer"><UserPlus size={16} /></button>
                </div>
                {customerId && owedNow > 0 && <span className="help">Already owes {naira(owedNow)}{cust?.creditLimit ? ` (limit ${naira(cust.creditLimit)})` : ""}</span>}
              </div>

              <div className="field">
                <span className="label">Payment</span>
                <Seg label="Payment method" value={method} onChange={setMethod} items={METHODS} />
              </div>
              {method === "cash" && lines.length > 0 && (
                <Field label="Cash received">{(id) => <MoneyInput id={id} value={tendered} onChange={setTendered} placeholder={String(total)} />}</Field>
              )}
              {change !== null && <div className={`notice ${change < 0 ? "bad" : "ok"}`} style={{ padding: "8px 12px" }}>{change < 0 ? `${naira(-change)} short` : `Give change: ${naira(change)}`}</div>}
              {method === "transfer" && (
                <label className="check notice warn" style={{ padding: "10px 12px" }}>
                  <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                  <span>I have seen this money in the bank app, not just an SMS alert.</span>
                </label>
              )}
              {overLimit && <div className="notice bad" style={{ padding: "8px 12px" }}><Warning size={16} />This sale takes {cust?.name} over their credit limit.</div>}
            </div>

            <div style={{ borderTop: "1px solid var(--line)", marginTop: 14, paddingTop: 12 }}>
              {disc > 0 && <div className="row between small muted"><span>Subtotal</span><span className="num">{naira(subtotal)}</span></div>}
              {disc > 0 && <div className="row between small muted"><span>Discount</span><span className="num">-{naira(disc)}</span></div>}
              <div className="row between" style={{ margin: "4px 0 12px" }}>
                <button className="btn ghost sm" style={{ marginLeft: -8 }} onClick={() => setDiscountOpen(true)} disabled={!lines.length}><Tag size={14} />{disc ? "Edit discount" : "Discount"}</button>
                <span className="num" style={{ fontSize: 24, fontWeight: 800 }}>{naira(total)}</span>
              </div>
              <button className="btn primary lg block" disabled={!canSell} onClick={sell}><CheckCircle size={18} />Complete sale</button>
            </div>
          </aside>
        </div>
      )}

      <ReceiptModal sale={receipt} onClose={() => setReceipt(null)} />

      <Modal open={discountOpen} onClose={() => setDiscountOpen(false)} size="sm" title="Discount" sub={user!.role === "cashier" ? `Cashiers can give up to 5% (${naira(maxDiscount)}).` : "Taken off the total."}
        footer={<><button className="btn" onClick={() => { setDiscount(""); setDiscountOpen(false); }}>Remove</button><button className="btn primary" onClick={() => setDiscountOpen(false)}>Apply</button></>}>
        <Field label="Amount off" error={Number(discount) > maxDiscount ? `The most you can give is ${naira(maxDiscount)}` : undefined}>{(id) => <MoneyInput id={id} value={discount} onChange={setDiscount} autoFocus />}</Field>
      </Modal>

      <QuickCustomer open={addCust} onClose={() => setAddCust(false)} onSave={(name, phone) => {
        const c = { id: newId("C"), name, phone };
        upsertCustomer(c, true); setCustomerId(c.id); setAddCust(false); toast(`${name} added`);
      }} />
    </>
  );
}

export function QuickCustomer({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (name: string, phone: string) => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  return (
    <Modal open={open} onClose={onClose} size="sm" title="New customer"
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={name.trim().length < 2} onClick={() => { onSave(name.trim(), phone.trim()); setName(""); setPhone(""); }}>Add customer</button></>}>
      <div className="stack">
        <Field label="Name">{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} data-autofocus />}</Field>
        <Field label="Phone" help="Used for WhatsApp receipts and reminders.">{(id) => <input id={id} className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
      </div>
    </Modal>
  );
}
