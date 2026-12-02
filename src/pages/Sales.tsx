import { useMemo, useState } from "react";
import { MagnifyingGlass, DownloadSimple, Receipt } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { PageHead, Seg, download, Empty, Stat } from "../components/kit";
import { ReceiptModal, useRange, METHOD_LABEL } from "../components/shared";
import { shortDate } from "../engine/dates";
import { naira } from "../engine/format";
import { toCsv } from "../engine/csv";
import type { PayMethod, Sale } from "../engine/types";

export default function Sales() {
  const { view, ds, users, user, can } = useStore();
  const cashierOnly = !can("viewProfit");
  const { range, picker } = useRange(cashierOnly ? "today" : "week");
  const [method, setMethod] = useState<"all" | PayMethod>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Sale | null>(null);
  const [limit, setLimit] = useState(60);

  const list = useMemo(() => view.sales.filter((s) =>
    s.date >= range.from && s.date <= range.to && (method === "all" || s.method === method) && (!cashierOnly || s.userId === user!.id) &&
    (!q || (s.receiptNo ?? "").toLowerCase().includes(q.toLowerCase()) || (ds.customers.find((c) => c.id === s.customerId)?.name ?? "").toLowerCase().includes(q.toLowerCase())),
  ).reverse(), [view.sales, range.from, range.to, method, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = list.reduce((t, s) => t + s.total, 0);
  const name = (id?: string) => users.find((u) => u.id === id)?.name ?? "";
  const exportCsv = () => download(`sales-${range.from}-to-${range.to}.csv`, toCsv([
    ["Receipt", "Date", "Time", "Branch", "Served by", "Customer", "Payment", "Items", "Discount", "Total"],
    ...list.map((s) => [s.receiptNo ?? s.id, s.date, s.time ?? "", ds.shop.branches.find((b) => b.id === s.branchId)?.name ?? "", name(s.userId), ds.customers.find((c) => c.id === s.customerId)?.name ?? "", METHOD_LABEL[s.method], s.lines.reduce((t, l) => t + l.qty, 0), s.discount ?? 0, s.total]),
  ]));

  return (
    <>
      <PageHead title={cashierOnly ? "My sales" : "Sales"} sub="Every sale from the till and from invoices.">
        {picker}
        <button className="btn" onClick={exportCsv} disabled={!list.length}><DownloadSimple size={16} />Export</button>
      </PageHead>
      <div className="grid g-4" style={{ marginBottom: 16 }}>
        <Stat label="Sales" value={naira(total)} sub={range.label} />
        <Stat label="Number of sales" value={list.length.toLocaleString()} />
        <Stat label="Average sale" value={naira(list.length ? Math.round(total / list.length) : 0)} />
        <Stat label="Items sold" value={list.reduce((t, s) => t + s.lines.reduce((u, l) => u + l.qty, 0), 0).toLocaleString()} />
      </div>
      <section className="card pad-0">
        <div className="toolbar">
          <div className="input-wrap"><MagnifyingGlass size={16} /><input className="input has-icon" placeholder="Receipt number or customer" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search sales" /></div>
          <Seg label="Payment method" value={method} onChange={setMethod} items={[{ id: "all", label: "All" }, { id: "cash", label: "Cash" }, { id: "transfer", label: "Transfer" }, { id: "pos", label: "POS" }, { id: "credit", label: "Credit" }]} />
        </div>
        {list.length === 0 ? <Empty icon={<Receipt size={22} />} title="No sales in this period">Try a wider date range.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Receipt</th><th>Date</th><th className="hide-sm">Branch</th><th className="hide-sm">Served by</th><th>Payment</th><th className="r">Total</th></tr></thead>
              <tbody>
                {list.slice(0, limit).map((s) => (
                  <tr key={s.id} className="clickable" onClick={() => setOpen(s)}>
                    <td><span className="strong">{s.receiptNo ?? s.id}</span>{s.customerId && <div className="tiny muted">{ds.customers.find((c) => c.id === s.customerId)?.name}</div>}</td>
                    <td className="small">{shortDate(s.date)}{s.time ? `, ${s.time}` : ""}</td>
                    <td className="small hide-sm">{ds.shop.branches.find((b) => b.id === s.branchId)?.name}</td>
                    <td className="small hide-sm">{name(s.userId) || <span className="muted">Imported</span>}</td>
                    <td><span className={`badge ${s.method === "credit" ? "warn" : s.method === "transfer" ? "blue" : ""}`}>{METHOD_LABEL[s.method]}</span></td>
                    <td className="r num strong">{naira(s.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.length > limit && <div style={{ padding: 14, textAlign: "center" }}><button className="btn" onClick={() => setLimit(limit + 100)}>Show more ({list.length - limit} left)</button></div>}
      </section>
      <ReceiptModal sale={open} onClose={() => setOpen(null)} />
    </>
  );
}
