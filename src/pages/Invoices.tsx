import { useEffect, useMemo, useState } from "react";
import { Plus, Trash, Printer, WhatsappLogo, HandCoins, FileText, MagnifyingGlass } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { useRoute, clearParams } from "../lib/router";
import { Field, Modal, MoneyInput, PageHead, Seg, Stat, Empty } from "../components/kit";
import { PaymentModal } from "./Customers";
import { QuickCustomer } from "./Till";
import { newId } from "../lib/store";
import { addDays, shortDate } from "../engine/dates";
import { naira } from "../engine/format";
import { invoiceState, invoiceTotals } from "../engine/invoices";
import type { Invoice, InvoiceLine } from "../engine/types";

const STATUS = { paid: ["Paid", "ok"], part_paid: ["Part paid", "blue"], unpaid: ["Unpaid", ""], overdue: ["Overdue", "bad"] } as const;

export default function Invoices() {
  const { ds } = useStore();
  const { params } = useRoute();
  const [creating, setCreating] = useState(!!params.get("new"));
  const [view, setView] = useState<Invoice | null>(null);
  const [filter, setFilter] = useState<"all" | "open" | "overdue" | "paid">("all");
  const [q, setQ] = useState("");
  useEffect(() => { if (params.get("new")) setCreating(true); }, [params]);

  const rows = useMemo(() => ds.invoices.map((i) => ({ inv: i, st: invoiceState(ds, i), customer: ds.customers.find((c) => c.id === i.customerId)?.name ?? "" })).reverse(), [ds]);
  const shown = rows.filter((r) => (filter === "all" || (filter === "open" ? r.st.balance > 0 : filter === "overdue" ? r.st.status === "overdue" : r.st.status === "paid")) && (r.inv.number.toLowerCase().includes(q.toLowerCase()) || r.customer.toLowerCase().includes(q.toLowerCase())));
  const outstanding = rows.reduce((t, r) => t + r.st.balance, 0);

  return (
    <>
      <PageHead title="Invoices" sub="Bill customers, track who has paid, and send invoices on WhatsApp.">
        <button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} weight="bold" />New invoice</button>
      </PageHead>
      <div className="grid g-4" style={{ marginBottom: 16 }}>
        <Stat label="Invoices" value={rows.length} />
        <Stat label="Waiting to be paid" value={naira(outstanding)} />
        <Stat label="Overdue" value={rows.filter((r) => r.st.status === "overdue").length} />
        <Stat label="Paid" value={naira(rows.reduce((t, r) => t + r.st.paid, 0))} />
      </div>
      <section className="card pad-0">
        <div className="toolbar">
          <div className="input-wrap"><MagnifyingGlass size={16} /><input className="input has-icon" placeholder="Invoice number or customer" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search invoices" /></div>
          <Seg label="Filter" value={filter} onChange={setFilter} items={[{ id: "all", label: "All" }, { id: "open", label: "Unpaid" }, { id: "overdue", label: "Overdue" }, { id: "paid", label: "Paid" }]} />
        </div>
        {rows.length === 0 ? <Empty icon={<FileText size={22} />} title="No invoices yet" action={<button className="btn primary" onClick={() => setCreating(true)}>Create an invoice</button>}>Invoices you issue appear in what customers owe, the bank check and your Passport.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Invoice</th><th>Customer</th><th>Issued</th><th>Due</th><th className="r">Total</th><th className="r">Balance</th><th>Status</th></tr></thead>
              <tbody>
                {shown.map(({ inv, st, customer }) => (
                  <tr key={inv.id} className="clickable" onClick={() => setView(inv)}>
                    <td className="strong">{inv.number}</td><td>{customer}</td><td className="small">{shortDate(inv.date)}</td>
                    <td className="small">{shortDate(inv.dueDate)}{st.overdueDays ? <div className="tiny" style={{ color: "var(--bad)" }}>{st.overdueDays} days late</div> : null}</td>
                    <td className="r num">{naira(st.total)}</td><td className="r num strong">{naira(st.balance)}</td>
                    <td><span className={`badge ${STATUS[st.status][1]}`}>{STATUS[st.status][0]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {creating && <InvoiceEditor initialCustomer={params.get("customer") ?? ""} onClose={() => { setCreating(false); clearParams(); }} onCreated={(inv) => { setCreating(false); clearParams(); setView(inv); }} />}
      {view && <InvoiceView inv={view} onClose={() => setView(null)} />}
    </>
  );
}

function InvoiceEditor({ initialCustomer, onClose, onCreated }: { initialCustomer: string; onClose: () => void; onCreated: (i: Invoice) => void }) {
  const { ds, today, createInvoice, upsertCustomer, toast } = useStore();
  const [customerId, setCustomerId] = useState(initialCustomer);
  const [date, setDate] = useState(today);
  const [dueDays, setDueDays] = useState("14");
  const [lines, setLines] = useState<InvoiceLine[]>([{ description: "", qty: 1, price: 0 }]);
  const [notes, setNotes] = useState("");
  const [vat, setVat] = useState(ds.shop.vatRegistered);
  const [addCust, setAddCust] = useState(false);
  const draft: Invoice = { id: "", number: "", customerId, date, dueDate: addDays(date, Number(dueDays) || 0), lines: lines.filter((l) => l.description && l.qty > 0), notes, vat };
  const t = invoiceTotals(draft, ds.shop.vatRate);
  const setLine = (i: number, patch: Partial<InvoiceLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const pickProduct = (i: number, name: string) => {
    const p = ds.products.find((x) => x.name === name && !x.archived);
    setLine(i, p ? { description: p.name, price: p.price, productId: p.id } : { description: name, productId: undefined });
  };
  const stockProblem = draft.lines.find((l) => l.productId && l.qty > (ds.products.find((p) => p.id === l.productId)?.stock ?? 0));

  return (
    <Modal open onClose={onClose} size="xl" title="New invoice" sub="Issuing it records the amount as owed by the customer."
      footer={<>
        <span className="small muted" style={{ marginRight: "auto" }}>Total <strong className="num" style={{ color: "var(--ink)", fontSize: 16 }}>{naira(t.total)}</strong></span>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!customerId || !draft.lines.length || !!stockProblem} onClick={() => { const inv = createInvoice({ customerId, date, dueDate: draft.dueDate, lines: draft.lines, notes, vat }); toast(`${inv.number} issued`); onCreated(inv); }}>Issue invoice</button>
      </>}>
      <div className="form-grid" style={{ gridTemplateColumns: "2fr 1fr 1fr" }}>
        <div className="field">
          <span className="label">Customer</span>
          <div className="row" style={{ gap: 6 }}>
            <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)} aria-label="Customer" data-autofocus><option value="">Choose a customer</option>{ds.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <button className="btn" onClick={() => setAddCust(true)}><Plus size={14} />New</button>
          </div>
        </div>
        <Field label="Date">{(id) => <input id={id} className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label="Due in">{(id) => <select id={id} className="input" value={dueDays} onChange={(e) => setDueDays(e.target.value)}>{["0", "7", "14", "30", "60"].map((d) => <option key={d} value={d}>{d === "0" ? "On receipt" : `${d} days`}</option>)}</select>}</Field>
      </div>
      <div className="table-wrap" style={{ marginTop: 16, border: "1px solid var(--line)", borderRadius: "var(--r-lg)" }}>
        <table className="table">
          <thead><tr><th style={{ width: "50%" }}>Item or service</th><th style={{ width: 90 }}>Qty</th><th style={{ width: 160 }}>Price</th><th className="r">Amount</th><th /></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td><input className="input" list="inv-products" value={l.description} onChange={(e) => pickProduct(i, e.target.value)} placeholder="Product or a description" aria-label={`Line ${i + 1} item`} /></td>
                <td><input className="input num" inputMode="numeric" value={l.qty || ""} onChange={(e) => setLine(i, { qty: Number(e.target.value.replace(/\D/g, "")) })} aria-label={`Line ${i + 1} quantity`} /></td>
                <td><MoneyInput id={`price-${i}`} value={l.price ? String(l.price) : ""} onChange={(v) => setLine(i, { price: Number(v) })} /></td>
                <td className="r num strong">{naira(l.qty * l.price)}</td>
                <td className="r"><button className="icon-btn" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [{ description: "", qty: 1, price: 0 }])} aria-label={`Remove line ${i + 1}`}><Trash size={16} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <datalist id="inv-products">{ds.products.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.name} />)}</datalist>
        <div style={{ padding: 10 }}><button className="btn ghost sm" onClick={() => setLines([...lines, { description: "", qty: 1, price: 0 }])}><Plus size={14} />Add a line</button></div>
      </div>
      {stockProblem && <div className="notice bad" style={{ marginTop: 10 }}>Not enough {stockProblem.description} in stock.</div>}
      <div className="grid g-2" style={{ marginTop: 16, alignItems: "start" }}>
        <Field label="Note to the customer (optional)">{(id) => <textarea id={id} className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Thank you for your order" />}</Field>
        <div className="card soft" style={{ padding: 14 }}>
          <div className="row between small"><span className="muted">Subtotal</span><span className="num">{naira(t.subtotal)}</span></div>
          <label className="check small" style={{ margin: "8px 0" }}><input type="checkbox" checked={vat} onChange={(e) => setVat(e.target.checked)} />Add VAT at {ds.shop.vatRate}%<span className="num" style={{ marginLeft: "auto" }}>{naira(t.vat)}</span></label>
          <div className="row between strong" style={{ fontSize: 16, borderTop: "1px solid var(--line)", paddingTop: 8 }}><span>Total</span><span className="num">{naira(t.total)}</span></div>
        </div>
      </div>
      <QuickCustomer open={addCust} onClose={() => setAddCust(false)} onSave={(name, phone) => { const c = { id: newId("C"), name, phone }; upsertCustomer(c, true); setCustomerId(c.id); setAddCust(false); }} />
    </Modal>
  );
}

function InvoiceView({ inv, onClose }: { inv: Invoice; onClose: () => void }) {
  const { ds, addPayment, toast } = useStore();
  const [paying, setPaying] = useState(false);
  const st = invoiceState(ds, inv);
  const c = ds.customers.find((x) => x.id === inv.customerId);
  const phone = c?.phone ? "234" + c.phone.replace(/\D/g, "").replace(/^0/, "") : "";
  const text = `Hello ${c?.name ?? ""}, here is invoice ${inv.number} from ${ds.shop.name}.\n${inv.lines.map((l) => `${l.qty} x ${l.description}: ${naira(l.qty * l.price)}`).join("\n")}\n${st.vat ? `VAT: ${naira(st.vat)}\n` : ""}Total: ${naira(st.total)}\nBalance due by ${shortDate(inv.dueDate)}: ${naira(st.balance)}${ds.shop.accountNumber ? `\nPay to ${ds.shop.bankName}, ${ds.shop.accountNumber}, ${ds.shop.accountName}` : ""}\nThank you.`;
  return (
    <Modal open onClose={onClose} size="lg" title={inv.number} sub={<span className={`badge ${STATUS[st.status][1]}`}>{STATUS[st.status][0]}</span>}
      footer={<>
        {st.balance > 0 && <button className="btn" style={{ marginRight: "auto" }} onClick={() => setPaying(true)}><HandCoins size={16} />Record payment</button>}
        <a className="btn" href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><WhatsappLogo size={16} />Send</a>
        <button className="btn primary" onClick={() => window.print()}><Printer size={16} />Print or save PDF</button>
      </>}>
      <div className="doc printable">
        <div className="row between" style={{ alignItems: "flex-start", marginBottom: 24 }}>
          <div><div style={{ fontSize: 20, fontWeight: 800 }}>{ds.shop.name}</div><div className="small muted">{ds.shop.area}{ds.shop.phone ? `, ${ds.shop.phone}` : ""}</div></div>
          <div style={{ textAlign: "right" }}><div style={{ fontSize: 20, fontWeight: 800, color: "var(--blue)" }}>INVOICE</div><div className="small">{inv.number}</div></div>
        </div>
        <div className="grid g-3" style={{ marginBottom: 20 }}>
          <div><div className="tiny muted">Bill to</div><div className="strong">{c?.name}</div><div className="small muted">{c?.phone}</div></div>
          <div><div className="tiny muted">Issued</div><div className="strong">{shortDate(inv.date)}</div></div>
          <div><div className="tiny muted">Due</div><div className="strong">{shortDate(inv.dueDate)}</div></div>
        </div>
        <table className="table">
          <thead><tr><th>Item</th><th className="r">Qty</th><th className="r">Price</th><th className="r">Amount</th></tr></thead>
          <tbody>{inv.lines.map((l, i) => <tr key={i}><td>{l.description}</td><td className="r num">{l.qty}</td><td className="r num">{naira(l.price)}</td><td className="r num">{naira(l.qty * l.price)}</td></tr>)}</tbody>
        </table>
        <div style={{ marginLeft: "auto", maxWidth: 280, marginTop: 14 }}>
          <div className="row between small"><span className="muted">Subtotal</span><span className="num">{naira(st.subtotal)}</span></div>
          {st.vat > 0 && <div className="row between small"><span className="muted">VAT {ds.shop.vatRate}%</span><span className="num">{naira(st.vat)}</span></div>}
          <div className="row between strong" style={{ fontSize: 16, borderTop: "1px solid var(--line)", paddingTop: 6, marginTop: 6 }}><span>Total</span><span className="num">{naira(st.total)}</span></div>
          {st.paid > 0 && <div className="row between small"><span className="muted">Paid</span><span className="num">-{naira(st.paid)}</span></div>}
          <div className="row between strong" style={{ color: st.balance ? "var(--bad)" : "var(--ok)" }}><span>Balance due</span><span className="num">{naira(st.balance)}</span></div>
        </div>
        {ds.shop.accountNumber && <div className="notice" style={{ marginTop: 20 }}>Pay to {ds.shop.bankName}, account {ds.shop.accountNumber}, {ds.shop.accountName}</div>}
        {inv.notes && <p className="small muted" style={{ marginTop: 12 }}>{inv.notes}</p>}
      </div>
      {paying && <PaymentModal max={st.balance} name={c?.name ?? ""} onClose={() => setPaying(false)} onSave={(amount, method) => { addPayment({ customerId: inv.customerId, amount, method, invoiceId: inv.id }); toast(`Payment recorded on ${inv.number}`); setPaying(false); }} />}
    </Modal>
  );
}
