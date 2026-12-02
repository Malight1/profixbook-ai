import { useEffect, useMemo, useState } from "react";
import { Plus, MagnifyingGlass, WhatsappLogo, Copy, ArrowsClockwise, HandCoins, PencilSimple, Phone, FileText, UsersThree, DownloadSimple } from "@phosphor-icons/react";
import { newId, useStore } from "../lib/store";
import { go, useRoute, clearParams } from "../lib/router";
import { useAI } from "../ai/client";
import { offlineReminder } from "../ai/offline";
import type { Reminder } from "../ai/types";
import { AITag } from "../components/ui";
import { Field, Lines, Modal, MoneyInput, PageHead, Seg, Stat, useSort, Empty, Avatar, download } from "../components/kit";
import { METHOD_LABEL } from "../components/shared";
import { shortDate } from "../engine/dates";
import { naira } from "../engine/format";
import { toCsv } from "../engine/csv";
import type { Customer } from "../engine/types";

export default function Customers() {
  const { ds, owed, can } = useStore();
  const { params } = useRoute();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "owe" | "risk">((params.get("filter") as any) ?? "all");
  const [openId, setOpenId] = useState<string | null>(params.get("id"));
  const [edit, setEdit] = useState<Customer | "new" | null>(params.get("new") ? "new" : null);
  useEffect(() => { if (params.get("id")) setOpenId(params.get("id")); if (params.get("new")) setEdit("new"); }, [params]);

  const rows = useMemo(() => ds.customers.map((c) => {
    const d = owed.find((x) => x.customerId === c.id);
    const bought = ds.sales.filter((s) => s.customerId === c.id).reduce((t, s) => t + s.total, 0);
    return { ...c, balance: d?.balance ?? 0, days: d?.daysOverdue ?? 0, lastPayment: d?.lastPayment ?? "", risk: d?.risk ?? "low", bought };
  }), [ds, owed]);
  const filtered = rows.filter((r) => (filter === "all" || (filter === "owe" ? r.balance > 0 : r.risk === "high")) && (r.name.toLowerCase().includes(q.toLowerCase()) || r.phone.includes(q)));
  const { sorted, Th } = useSort(filtered, "balance");
  const total = owed.reduce((t, d) => t + d.balance, 0);
  const over30 = owed.reduce((t, d) => t + d.buckets.d31_60 + d.buckets.d61_90 + d.buckets.d90p, 0);

  return (
    <>
      <PageHead title="Customers" sub="Who buys from you, who owes you, and reminders that get you paid.">
        <button className="btn" onClick={() => download("customers.csv", toCsv([["Name", "Phone", "Owes", "Oldest debt (days)", "Bought in total"], ...rows.map((r) => [r.name, r.phone, r.balance, r.days, r.bought])]))}><DownloadSimple size={16} />Export</button>
        <button className="btn primary" onClick={() => setEdit("new")}><Plus size={16} weight="bold" />Add customer</button>
      </PageHead>
      {can("viewProfit") && (
        <div className="grid g-4" style={{ marginBottom: 16 }}>
          <Stat label="Customers" value={ds.customers.length} />
          <Stat label="Owed to you" value={naira(total)} sub={`${owed.length} customers`} />
          <Stat label="Over 30 days" value={naira(over30)} sub={total ? `${Math.round((over30 / total) * 100)}% of what is owed` : undefined} />
          <Stat label="High risk" value={owed.filter((d) => d.risk === "high").length} sub="Over 60 days late" />
        </div>
      )}
      <section className="card pad-0">
        <div className="toolbar">
          <div className="input-wrap"><MagnifyingGlass size={16} /><input className="input has-icon" placeholder="Name or phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" /></div>
          <Seg label="Filter" value={filter} onChange={setFilter} items={[{ id: "all", label: "All" }, { id: "owe", label: "Owe money" }, { id: "risk", label: "High risk" }]} />
        </div>
        {rows.length === 0 ? <Empty icon={<UsersThree size={22} />} title="No customers yet" action={<button className="btn primary" onClick={() => setEdit("new")}>Add a customer</button>}>Add regular customers to sell on credit, send receipts and invoice them.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><Th k="name">Customer</Th><Th k="balance" right>Owes</Th><Th k="days" right>Oldest debt</Th><Th k="lastPayment">Last paid</Th><Th k="bought" right>Bought in total</Th><th>Risk</th></tr></thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => setOpenId(r.id)}>
                    <td><div className="row" style={{ gap: 10 }}><Avatar name={r.name} gray /><div><div className="strong">{r.name}</div><div className="tiny muted">{r.phone}</div></div></div></td>
                    <td className="r num strong">{r.balance ? naira(r.balance) : <span className="muted">-</span>}</td>
                    <td className="r num">{r.balance ? `${r.days} days` : "-"}</td>
                    <td className="small">{r.lastPayment ? shortDate(r.lastPayment) : "-"}</td>
                    <td className="r num">{naira(r.bought)}</td>
                    <td>{r.balance > 0 ? <span className={`badge ${r.risk === "high" ? "bad" : r.risk === "watch" ? "warn" : "ok"}`}>{r.risk === "high" ? "High" : r.risk === "watch" ? "Watch" : "Low"}</span> : <span className="badge">Clear</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {openId && <CustomerDrawer id={openId} onClose={() => { setOpenId(null); clearParams(); }} onEdit={(c) => setEdit(c)} />}
      {edit && <CustomerModal customer={edit === "new" ? null : edit} onClose={() => { setEdit(null); clearParams(); }} />}
    </>
  );
}

function CustomerModal({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const { upsertCustomer, toast } = useStore();
  const [f, setF] = useState({ name: customer?.name ?? "", phone: customer?.phone ?? "", email: customer?.email ?? "", creditLimit: String(customer?.creditLimit ?? ""), note: customer?.note ?? "" });
  return (
    <Modal open onClose={onClose} title={customer ? `Edit ${customer.name}` : "Add a customer"}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={f.name.trim().length < 2} onClick={() => {
        upsertCustomer({ id: customer?.id ?? newId("C"), name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim() || undefined, creditLimit: Number(f.creditLimit) || undefined, note: f.note.trim() || undefined }, !customer);
        toast(customer ? "Customer saved" : `${f.name.trim()} added`); onClose();
      }}>{customer ? "Save" : "Add customer"}</button></>}>
      <div className="form-grid">
        <Field label="Name" full>{(id) => <input id={id} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-autofocus />}</Field>
        <Field label="Phone">{(id) => <input id={id} className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />}</Field>
        <Field label="Email (optional)">{(id) => <input id={id} className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />}</Field>
        <Field label="Credit limit (optional)" help="The till warns before a credit sale goes over this." full>{(id) => <MoneyInput id={id} value={f.creditLimit} onChange={(v) => setF({ ...f, creditLimit: v })} />}</Field>
        <Field label="Note (optional)" full>{(id) => <textarea id={id} className="input" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />}</Field>
      </div>
    </Modal>
  );
}

function CustomerDrawer({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (c: Customer) => void }) {
  const { ds, owed, addPayment, toast, can } = useStore();
  const c = ds.customers.find((x) => x.id === id);
  const d = owed.find((x) => x.customerId === id);
  const [paying, setPaying] = useState(false);
  const [remind, setRemind] = useState(false);
  if (!c) return null;
  const history = [
    ...ds.sales.filter((s) => s.customerId === id).map((s) => ({ date: s.date, label: `${s.receiptNo ?? "Sale"}, ${METHOD_LABEL[s.method].toLowerCase()}`, amount: s.total, kind: "sale" as const })),
    ...ds.payments.filter((p) => p.customerId === id).map((p) => ({ date: p.date, label: `Payment by ${p.method}`, amount: p.amount, kind: "pay" as const })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  const phone = "234" + c.phone.replace(/\D/g, "").replace(/^0/, "");

  return (
    <Modal open drawer onClose={onClose} title={c.name} sub={c.phone}>
      <div className="row wrap" style={{ gap: 8, marginBottom: 16 }}>
        {d && <button className="btn primary sm" onClick={() => setPaying(true)}><HandCoins size={15} />Record payment</button>}
        {d && <button className="btn sm" onClick={() => setRemind(true)}><WhatsappLogo size={15} />Reminder</button>}
        {can("invoices") && <button className="btn sm" onClick={() => go(`invoices?new=1&customer=${c.id}`)}><FileText size={15} />Invoice</button>}
        <a className="btn sm" href={`tel:${c.phone}`}><Phone size={15} />Call</a>
        <button className="btn ghost sm" onClick={() => onEdit(c)}><PencilSimple size={15} />Edit</button>
      </div>
      <div className="grid g-2" style={{ gap: 10, marginBottom: 16 }}>
        <Stat label="Owes" value={naira(d?.balance ?? 0)} sub={d ? `Oldest ${d.daysOverdue} days` : "Nothing owing"} />
        <Stat label="Bought in total" value={naira(history.filter((h) => h.kind === "sale").reduce((t, h) => t + h.amount, 0))} sub={c.creditLimit ? `Credit limit ${naira(c.creditLimit)}` : undefined} />
      </div>
      {d && (
        <div className="card soft" style={{ marginBottom: 16, padding: 14 }}>
          <div className="small strong" style={{ marginBottom: 8 }}>How old the debt is</div>
          {[["0 to 30 days", d.buckets.d0_30], ["31 to 60 days", d.buckets.d31_60], ["61 to 90 days", d.buckets.d61_90], ["Over 90 days", d.buckets.d90p]].map(([l, v]) => (
            <div key={l as string} className="row between small" style={{ padding: "3px 0" }}><span className="muted">{l}</span><span className="num">{naira(v as number)}</span></div>
          ))}
        </div>
      )}
      {c.note && <div className="notice" style={{ marginBottom: 16 }}>{c.note}</div>}
      <h3 style={{ marginBottom: 8 }}>History</h3>
      <div className="divide">
        {history.map((h, i) => (
          <div key={i} className="row between small" style={{ padding: "8px 0" }}>
            <span><span style={{ display: "block" }}>{h.label}</span><span className="tiny muted">{shortDate(h.date)}</span></span>
            <span className={`num strong ${h.kind === "pay" ? "trend-up" : ""}`}>{h.kind === "pay" ? "-" : ""}{naira(h.amount)}</span>
          </div>
        ))}
        {!history.length && <p className="small muted">No sales yet.</p>}
      </div>

      {paying && d && <PaymentModal max={d.balance} name={c.name} onClose={() => setPaying(false)} onSave={(amount, method) => { addPayment({ customerId: c.id, amount, method }); toast(`Payment of ${naira(amount)} recorded`); setPaying(false); }} />}
      {remind && d && (
        <Modal open onClose={() => setRemind(false)} size="lg" title={`Reminder for ${c.name}`} sub="Claude writes it. You send it.">
          <ReminderPanel customerId={c.id} phone={phone} onSent={() => setRemind(false)} />
        </Modal>
      )}
    </Modal>
  );
}

export function PaymentModal({ max, name, onClose, onSave }: { max: number; name: string; onClose: () => void; onSave: (amount: number, method: "cash" | "transfer") => void }) {
  const [amount, setAmount] = useState(String(max));
  const [method, setMethod] = useState<"cash" | "transfer">("transfer");
  const n = Number(amount);
  return (
    <Modal open onClose={onClose} size="sm" title="Record a payment" sub={`${name} owes ${naira(max)}`}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!(n > 0 && n <= max)} onClick={() => onSave(n, method)}>Save payment</button></>}>
      <div className="stack">
        <Field label="Amount received" error={n > max ? `More than the ${naira(max)} owed` : undefined}>{(id) => <MoneyInput id={id} value={amount} onChange={setAmount} autoFocus />}</Field>
        <div className="field"><span className="label">Paid by</span><Seg label="Paid by" value={method} onChange={setMethod} items={[{ id: "transfer", label: "Transfer" }, { id: "cash", label: "Cash" }]} /></div>
      </div>
    </Modal>
  );
}

function ReminderPanel({ customerId, phone, onSent }: { customerId: string; phone: string; onSent: () => void }) {
  const { ds, owed, toast, log } = useStore();
  const [tone, setTone] = useState("gentle");
  const [language, setLanguage] = useState("english");
  const d = owed.find((x) => x.customerId === customerId)!;
  const [r, retry] = useAI<Reminder>("collect", { customerId, tone, language }, () => offlineReminder(d, ds.shop.name, ds.shop.owner, tone, language));
  const msg = r.status === "live" || r.status === "offline" ? r.data.message : "";
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row wrap" style={{ gap: 10 }}>
        <Seg label="Tone" value={tone} onChange={setTone} items={[{ id: "gentle", label: "Gentle" }, { id: "firm", label: "Firm" }, { id: "final", label: "Final" }]} />
        <Seg label="Language" value={language} onChange={setLanguage} items={[{ id: "english", label: "English" }, { id: "pidgin", label: "Pidgin" }]} />
      </div>
      <div className="ai">
        <div className="row between" style={{ marginBottom: 10 }}><AITag result={r} onRetry={retry} />{r.status === "live" && <button className="btn ghost sm" onClick={retry}><ArrowsClockwise size={14} />Rewrite</button>}</div>
        {r.status === "loading" ? <Lines n={4} /> : r.status === "error" ? <p>{r.message}</p> : (
          <>
            <div style={{ background: "#fff", border: "1px solid var(--line)", borderRadius: "var(--r)", padding: 14, whiteSpace: "pre-wrap" }}>{msg}</div>
            <p className="small muted" style={{ marginTop: 10 }}>{r.data.tip}</p>
          </>
        )}
      </div>
      <div className="row wrap">
        <a className="btn primary" href={`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" onClick={() => { log("Sent a payment reminder", `${d.name}, ${tone}`); onSent(); }}><WhatsappLogo size={16} />Open in WhatsApp</a>
        <button className="btn" onClick={() => { navigator.clipboard?.writeText(msg); toast("Message copied"); }}><Copy size={16} />Copy</button>
      </div>
    </div>
  );
}
