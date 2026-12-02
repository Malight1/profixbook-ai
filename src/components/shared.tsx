import { useState } from "react";
import { Printer, WhatsappLogo, CalendarBlank } from "@phosphor-icons/react";
import { Modal, Menu } from "./kit";
import { useStore } from "../lib/store";
import { addDays, monthKey, shortDate, weekStart } from "../engine/dates";
import { naira } from "../engine/format";
import type { Sale } from "../engine/types";

export type RangeId = "today" | "week" | "month" | "last_month" | "3m" | "all" | "custom";
export interface Range { id: RangeId; from: string; to: string; label: string }

export function makeRange(id: RangeId, asOf: string, first: string, custom?: { from: string; to: string }): Range {
  const m = monthKey(asOf);
  const lastM = monthKey(addDays(m + "-01", -1));
  switch (id) {
    case "today": return { id, from: asOf, to: asOf, label: "Today" };
    case "week": return { id, from: weekStart(asOf), to: asOf, label: "This week" };
    case "month": return { id, from: m + "-01", to: asOf, label: "This month" };
    case "last_month": return { id, from: lastM + "-01", to: addDays(m + "-01", -1), label: "Last month" };
    case "3m": return { id, from: addDays(asOf, -89), to: asOf, label: "Last 90 days" };
    case "all": return { id, from: first, to: asOf, label: "All time" };
    default: return { id: "custom", from: custom?.from ?? first, to: custom?.to ?? asOf, label: `${shortDate(custom?.from ?? first)} to ${shortDate(custom?.to ?? asOf)}` };
  }
}

export function useRange(initial: RangeId = "month") {
  const { ds } = useStore();
  const first = ds.sales[0]?.date ?? ds.shop.asOf;
  const [id, setId] = useState<RangeId>(initial);
  const [custom, setCustom] = useState({ from: first, to: ds.shop.asOf });
  const range = makeRange(id, ds.shop.asOf, first, custom);
  const picker = (
    <Menu align="right" width={260} trigger={(p) => <button className="btn" {...p}><CalendarBlank size={15} />{range.label}</button>}>
      {(close) => (
        <>
          {(["today", "week", "month", "last_month", "3m", "all"] as RangeId[]).map((r) => (
            <button key={r} className={`menu-item ${r === id ? "active" : ""}`} onClick={() => { setId(r); close(); }}>{makeRange(r, ds.shop.asOf, first).label}</button>
          ))}
          <div className="menu-sep" />
          <div className="menu-label">Custom dates</div>
          <div className="row" style={{ padding: "4px 8px 8px", gap: 6 }}>
            <input aria-label="From" type="date" className="input" style={{ height: 34, fontSize: 12.5, padding: "0 6px" }} value={custom.from} onChange={(e) => { setCustom({ ...custom, from: e.target.value }); setId("custom"); }} />
            <input aria-label="To" type="date" className="input" style={{ height: 34, fontSize: 12.5, padding: "0 6px" }} value={custom.to} onChange={(e) => { setCustom({ ...custom, to: e.target.value }); setId("custom"); }} />
          </div>
        </>
      )}
    </Menu>
  );
  return { range, picker };
}

export const METHOD_LABEL: Record<Sale["method"], string> = { cash: "Cash", transfer: "Transfer", pos: "POS card", credit: "On credit" };

export function ReceiptModal({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  const { ds, users } = useStore();
  if (!sale) return null;
  const cashier = users.find((u) => u.id === sale.userId)?.name;
  const branch = ds.shop.branches.find((b) => b.id === sale.branchId)?.name;
  const customer = ds.customers.find((c) => c.id === sale.customerId);
  const lineName = (l: Sale["lines"][number]) => l.name ?? ds.products.find((p) => p.id === l.productId)?.name ?? "Item";
  const subtotal = sale.lines.reduce((t, l) => t + l.qty * l.price, 0);
  const text = [
    ds.shop.name, branch ?? "", `Receipt ${sale.receiptNo ?? sale.id}`, `${shortDate(sale.date)} ${sale.time ?? ""}`, "",
    ...sale.lines.map((l) => `${l.qty} x ${lineName(l)}  ${naira(l.qty * l.price)}`),
    sale.discount ? `Discount  -${naira(sale.discount)}` : "", `Total  ${naira(sale.total)}`, `Paid by ${METHOD_LABEL[sale.method]}`, "", ds.shop.receiptFooter,
  ].filter((x) => x !== undefined).join("\n");
  const phone = customer?.phone ? "234" + customer.phone.replace(/\D/g, "").replace(/^0/, "") : "";
  return (
    <Modal open onClose={onClose} size="sm" title={`Receipt ${sale.receiptNo ?? ""}`} sub={`${shortDate(sale.date)}${sale.time ? `, ${sale.time}` : ""}`}
      footer={<>
        <a className="btn" href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><WhatsappLogo size={16} />Send</a>
        <button className="btn primary" onClick={() => window.print()}><Printer size={16} />Print</button>
      </>}>
      <div className="receipt printable">
        <div style={{ textAlign: "center", marginBottom: 10 }}>
          <div className="strong" style={{ fontSize: 15 }}>{ds.shop.name}</div>
          <div className="tiny muted">{branch}{ds.shop.phone ? `, ${ds.shop.phone}` : ""}</div>
        </div>
        {sale.lines.map((l, i) => (
          <div key={i} className="rl"><span>{l.qty} x {lineName(l)}</span><span>{naira(l.qty * l.price)}</span></div>
        ))}
        <div className="hr" style={{ margin: "8px 0" }} />
        {sale.discount ? <><div className="rl muted"><span>Subtotal</span><span>{naira(subtotal)}</span></div><div className="rl muted"><span>Discount</span><span>-{naira(sale.discount)}</span></div></> : null}
        <div className="rl strong" style={{ fontSize: 15 }}><span>Total</span><span>{naira(sale.total)}</span></div>
        <div className="rl muted small"><span>Paid by</span><span>{METHOD_LABEL[sale.method]}</span></div>
        {customer && <div className="rl muted small"><span>Customer</span><span>{customer.name}</span></div>}
        {cashier && <div className="rl muted small"><span>Served by</span><span>{cashier}</span></div>}
        <p className="tiny muted" style={{ textAlign: "center", marginTop: 10 }}>{ds.shop.receiptFooter}</p>
      </div>
    </Modal>
  );
}
