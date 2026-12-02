import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Camera, MagnifyingGlass, DownloadSimple, Sparkle, CheckCircle, Warning, Wallet } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { useRoute, clearParams } from "../lib/router";
import { callAI } from "../ai/client";
import type { ReadResult } from "../ai/types";
import { Field, Modal, MoneyInput, PageHead, Seg, Stat, download, useSort, Empty } from "../components/kit";
import { useRange } from "../components/shared";
import { shortDate } from "../engine/dates";
import { naira } from "../engine/format";
import { toCsv } from "../engine/csv";
import type { ExpenseCategory } from "../engine/types";

export const CATEGORIES: ExpenseCategory[] = ["Stock purchase", "Rent", "Salaries", "Power and fuel", "Transport", "Bank charges", "Market levy", "Repairs", "Other"];

export default function Expenses() {
  const { view, ds, users } = useStore();
  const { params } = useRoute();
  const { range, picker } = useRange("month");
  const [cat, setCat] = useState("All");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(!!params.get("new"));
  const [reading, setReading] = useState(false);
  useEffect(() => { if (params.get("new")) setAdding(true); }, [params]);

  const list = useMemo(() => view.expenses.filter((e) => e.date >= range.from && e.date <= range.to && (cat === "All" || e.category === cat) && (`${e.note} ${e.supplier ?? ""}`.toLowerCase().includes(q.toLowerCase()))).map((e) => ({ ...e, who: users.find((u) => u.id === e.userId)?.name ?? "" })), [view.expenses, range.from, range.to, cat, q, users]);
  const { sorted, Th } = useSort(list, "date");
  const total = list.reduce((t, e) => t + e.amount, 0);
  const byCat = CATEGORIES.map((c) => ({ c, v: list.filter((e) => e.category === c).reduce((t, e) => t + e.amount, 0) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const running = list.filter((e) => e.category !== "Stock purchase").reduce((t, e) => t + e.amount, 0);

  return (
    <>
      <PageHead title="Expenses" sub="Everything the business spends, from the till or the bank.">
        {picker}
        <button className="btn" onClick={() => download(`expenses-${range.from}-to-${range.to}.csv`, toCsv([["Date", "Type", "Note", "Supplier", "Paid from", "Recorded by", "Amount"], ...list.map((e) => [e.date, e.category, e.note, e.supplier ?? "", e.paidFrom, e.who, e.amount])]))}><DownloadSimple size={16} />Export</button>
        <button className="btn" onClick={() => setReading(true)}><Camera size={16} />Read a photo</button>
        <button className="btn primary" onClick={() => setAdding(true)}><Plus size={16} weight="bold" />Add expense</button>
      </PageHead>
      <div className="grid g-4" style={{ marginBottom: 16 }}>
        <Stat label="Total spent" value={naira(total)} sub={range.label} />
        <Stat label="Running costs" value={naira(running)} sub="Everything except stock" />
        <Stat label="Stock bought" value={naira(total - running)} />
        <Stat label="Biggest cost" value={byCat[0]?.c ?? "-"} sub={byCat[0] ? naira(byCat[0].v) : undefined} />
      </div>
      <div className="grid g-main">
        <section className="card pad-0">
          <div className="toolbar">
            <div className="input-wrap"><MagnifyingGlass size={16} /><input className="input has-icon" placeholder="Search notes or supplier" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search expenses" /></div>
            <select className="input" style={{ width: "auto" }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Type">{["All", ...CATEGORIES].map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          {list.length === 0 ? <Empty icon={<Wallet size={22} />} title="No expenses in this period" action={<button className="btn primary" onClick={() => setAdding(true)}>Add an expense</button>} /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><Th k="date">Date</Th><Th k="category">Type</Th><th>Note</th><Th k="paidFrom">From</Th><Th k="amount" right>Amount</Th></tr></thead>
                <tbody>{sorted.slice(0, 200).map((e) => (
                  <tr key={e.id}><td className="small">{shortDate(e.date)}</td><td className="small strong">{e.category}</td><td className="small"><span>{e.note}</span>{(e.supplier || e.who) && <div className="tiny muted">{[e.supplier, e.who].filter(Boolean).join(", ")}</div>}</td><td><span className="badge">{e.paidFrom === "cash" ? "Till" : "Bank"}</span></td><td className="r num strong">{naira(e.amount)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card">
          <h2 style={{ marginBottom: 12 }}>By type</h2>
          {byCat.map((x) => (
            <div key={x.c} style={{ padding: "6px 0" }}>
              <div className="row between small"><span>{x.c}</span><span className="num strong">{naira(x.v)}</span></div>
              <div className="meter" style={{ marginTop: 5 }}><span style={{ width: `${(x.v / (byCat[0]?.v || 1)) * 100}%` }} /></div>
            </div>
          ))}
          {!byCat.length && <p className="small muted">Nothing yet.</p>}
          <p className="tiny muted" style={{ marginTop: 12 }}>{ds.shop.branches.length > 1 ? "Use the branch switcher at the top to compare branches." : ""}</p>
        </section>
      </div>
      {adding && <ExpenseModal onClose={() => { setAdding(false); clearParams(); }} />}
      {reading && <PhotoReader onClose={() => setReading(false)} />}
    </>
  );
}

function ExpenseModal({ onClose }: { onClose: () => void }) {
  const { addExpense, toast, today } = useStore();
  const [f, setF] = useState({ amount: "", category: "Transport" as ExpenseCategory, note: "", supplier: "", paidFrom: "cash" as "cash" | "bank", date: today });
  const amount = Number(f.amount);
  return (
    <Modal open onClose={onClose} title="Add an expense"
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!(amount > 0)} onClick={() => { addExpense({ amount, category: f.category, note: f.note.trim() || f.category, paidFrom: f.paidFrom, supplier: f.supplier.trim() || undefined, date: f.date }); toast(`Expense saved: ${naira(amount)}`); onClose(); }}>Save expense</button></>}>
      <div className="form-grid">
        <Field label="Amount">{(id) => <MoneyInput id={id} value={f.amount} onChange={(v) => setF({ ...f, amount: v })} autoFocus />}</Field>
        <Field label="Date">{(id) => <input id={id} className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field>
        <Field label="Type" full>{(id) => <select id={id} className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ExpenseCategory })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>}</Field>
        <Field label="What was it for?" full>{(id) => <input id={id} className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Diesel for generator" />}</Field>
        <Field label="Paid to (optional)">{(id) => <input id={id} className="input" value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} />}</Field>
        <div className="field"><span className="label">Paid from</span><Seg label="Paid from" value={f.paidFrom} onChange={(v) => setF({ ...f, paidFrom: v })} items={[{ id: "cash", label: "Till cash" }, { id: "bank", label: "Bank" }]} /></div>
      </div>
    </Modal>
  );
}

function PhotoReader({ onClose }: { onClose: () => void }) {
  const { ds, today, addExpense, addSale, addPayment, toast } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const [result, setResult] = useState<ReadResult | null>(null);
  const [picked, setPicked] = useState<Record<number, boolean>>({});

  const onFile = async (file: File) => {
    setState("busy");
    const data = await resize(file);
    const r = await callAI<ReadResult>("read", { image: data, mediaType: "image/jpeg", today });
    if (!r.ok) { setState("error"); setMsg(r.reason === "offline" || r.reason === "network" ? "Reading photos needs the assistant, and it is offline right now." : r.message); return; }
    setResult(r.data); setPicked(Object.fromEntries(r.data.rows.map((row, i) => [i, row.confidence !== "low"]))); setState("done");
  };
  const save = () => {
    let n = 0;
    result?.rows.forEach((row, i) => {
      if (!picked[i] || !(row.amount > 0)) return;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : today;
      const cust = ds.customers.find((c) => row.customer && c.name.toLowerCase().includes(row.customer.toLowerCase().split(" ")[0]));
      const line = { productId: "notebook", qty: 1, price: row.amount, cost: Math.round(row.amount * 0.82), name: row.description };
      if (row.kind === "expense") { addExpense({ date, category: (CATEGORIES.includes(row.category as ExpenseCategory) ? row.category : "Other") as ExpenseCategory, amount: row.amount, note: row.description, paidFrom: "cash" }); n++; }
      else if (row.kind === "sale") { addSale({ lines: [line], total: row.amount, method: "cash" }); n++; }
      else if (row.kind === "credit_sale" && cust) { addSale({ lines: [line], total: row.amount, method: "credit", customerId: cust.id }); n++; }
      else if (row.kind === "payment_received" && cust) { addPayment({ date, customerId: cust.id, amount: row.amount, method: "cash" }); n++; }
    });
    toast(`${n} ${n === 1 ? "entry" : "entries"} added`); onClose();
  };

  return (
    <Modal open onClose={onClose} size="lg" title="Read a photo" sub="A notebook page, a receipt or a printed statement. Claude reads it; you check before saving."
      footer={state === "done" ? <><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}><CheckCircle size={16} />Add ticked rows</button></> : undefined}>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      {state === "idle" && (
        <button className="card soft" style={{ width: "100%", padding: 32, borderStyle: "dashed", textAlign: "center" }} onClick={() => fileRef.current?.click()}>
          <span className="ico blue" style={{ margin: "0 auto 10px", width: 44, height: 44 }}><Camera size={22} /></span>
          <div className="strong">Take or choose a photo</div><div className="small muted">JPG, PNG or WebP</div>
        </button>
      )}
      {state === "busy" && <div className="ai"><span className="ai-tag"><Sparkle size={14} weight="fill" />Claude is reading your photo</span><div className="stack" style={{ marginTop: 12 }}><div className="skeleton" /><div className="skeleton" style={{ width: "60%" }} /></div></div>}
      {state === "error" && <div className="notice warn"><Warning size={18} />{msg}</div>}
      {state === "done" && result && (
        result.rows.length === 0 ? <p>No money lines found on that page.</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th /><th>Type</th><th>Date</th><th>What</th><th className="r">Amount</th><th>Sure?</th></tr></thead>
              <tbody>{result.rows.map((row, i) => (
                <tr key={i}>
                  <td><input type="checkbox" checked={!!picked[i]} onChange={(e) => setPicked({ ...picked, [i]: e.target.checked })} aria-label={`Include ${row.description}`} /></td>
                  <td className="small">{row.kind.replace("_", " ")}</td><td className="small">{row.date}</td><td className="small">{row.description}{row.customer ? `, ${row.customer}` : ""}</td>
                  <td className="r num">{naira(row.amount)}</td><td><span className={`badge ${row.confidence === "high" ? "ok" : row.confidence === "medium" ? "warn" : "bad"}`}>{row.confidence}</span></td>
                </tr>
              ))}</tbody>
            </table>
            {result.unreadable && <p className="small muted" style={{ marginTop: 8 }}>Could not read: {result.unreadable}</p>}
          </div>
        )
      )}
    </Modal>
  );
}

async function resize(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1568 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
}
