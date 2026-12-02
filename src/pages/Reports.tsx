import { useState } from "react";
import { DownloadSimple, Printer } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { PageHead, Tabs, Stat, download } from "../components/kit";
import { useRange, METHOD_LABEL } from "../components/shared";
import { BarChart } from "../components/charts";
import { monthly, pnl } from "../engine/books";
import { cashFlowByMonth, salesByBranch, salesByDay, salesByMethod, salesByProduct, salesByUser, vatReport } from "../engine/reports";
import { monthLabel, shortDate } from "../engine/dates";
import { naira } from "../engine/format";
import { toCsv } from "../engine/csv";
import type { PayMethod } from "../engine/types";

type Tab = "pnl" | "sales" | "branches" | "staff" | "vat" | "cash";

export default function Reports() {
  const { view, ds, users } = useStore();
  const [tab, setTab] = useState<Tab>("pnl");
  const { range, picker } = useRange("last_month");
  const p = pnl(view, range.from, range.to);
  const months = monthly(view).filter((m) => m.month + "-31" >= range.from && m.month + "-01" <= range.to);
  const products = salesByProduct(view, range.from, range.to);
  const methods = salesByMethod(view, range.from, range.to);
  const branches = salesByBranch(ds, range.from, range.to);
  const staff = salesByUser(view, users, range.from, range.to);
  const vat = vatReport(view, range.from, range.to);
  const flow = cashFlowByMonth(ds).filter((m) => m.month + "-31" >= range.from && m.month + "-01" <= range.to);
  const days = salesByDay(view, range.from, range.to);

  const csv: Record<Tab, () => (string | number)[][]> = {
    pnl: () => [["Line", "Amount"], ["Sales", p.revenue], ["Cost of goods sold", -p.cogs], ["Gross profit", p.grossProfit], ...Object.entries(p.expensesByCategory).filter(([k]) => k !== "Stock purchase").map(([k, v]) => [k, -(v ?? 0)]), ["Net profit", p.netProfit]],
    sales: () => [["Product", "Units", "Sales", "Profit"], ...products.map((x) => [x.name, x.qty, x.revenue, x.profit])],
    branches: () => [["Branch", "Sales count", "Sales", "Gross profit", "Average sale"], ...branches.map((b) => [b.name, b.count, b.revenue, b.profit, b.avgBasket])],
    staff: () => [["Staff", "Sales count", "Sales"], ...staff.map((s) => [s.name, s.count, s.revenue])],
    vat: () => [["Month", "Sales incl. VAT", "Sales excl. VAT", "Output VAT"], ...vat.map((v) => [v.month, v.gross, v.net, v.vat])],
    cash: () => [["Month", "Money in", "Money out", "Net"], ...flow.map((f) => [f.month, f.moneyIn, f.moneyOut, f.net])],
  };

  return (
    <>
      <PageHead title="Reports" sub={`${range.label}: ${shortDate(range.from)} to ${shortDate(range.to)}`}>
        {picker}
        <button className="btn" onClick={() => download(`${tab}-${range.from}-to-${range.to}.csv`, toCsv(csv[tab]()))}><DownloadSimple size={16} />Export CSV</button>
        <button className="btn" onClick={() => window.print()}><Printer size={16} />Print</button>
      </PageHead>
      <Tabs value={tab} onChange={setTab} items={[{ id: "pnl", label: "Profit and loss" }, { id: "sales", label: "Sales" }, { id: "branches", label: "Branches" }, { id: "staff", label: "Staff" }, { id: "vat", label: "VAT" }, { id: "cash", label: "Cash flow" }]} />

      <div className="printable">
        {tab === "pnl" && (
          <div className="grid g-main">
            <section className="card">
              <h2 style={{ marginBottom: 12 }}>Profit and loss statement</h2>
              <table className="table">
                <tbody>
                  <tr><td className="strong">Sales</td><td className="r num strong">{naira(p.revenue)}</td></tr>
                  <tr><td className="muted">Cost of goods sold</td><td className="r num">-{naira(p.cogs)}</td></tr>
                  <tr style={{ background: "var(--soft)" }}><td className="strong">Gross profit <span className="tiny muted">({p.grossMarginPct}%)</span></td><td className="r num strong">{naira(p.grossProfit)}</td></tr>
                  {Object.entries(p.expensesByCategory).filter(([k]) => k !== "Stock purchase").map(([k, v]) => <tr key={k}><td className="muted" style={{ paddingLeft: 26 }}>{k}</td><td className="r num">-{naira(v ?? 0)}</td></tr>)}
                  <tr><td className="muted">Total running costs</td><td className="r num">-{naira(p.operatingExpenses)}</td></tr>
                  <tr style={{ background: "var(--blue-50)" }}><td className="strong">Net profit <span className="tiny muted">({p.netMarginPct}%)</span></td><td className="r num strong" style={{ fontSize: 16, color: p.netProfit < 0 ? "var(--bad)" : undefined }}>{naira(p.netProfit)}</td></tr>
                </tbody>
              </table>
              <p className="tiny muted" style={{ marginTop: 10 }}>Stock purchases are counted through cost of goods sold when the stock is sold, not when it is bought.</p>
            </section>
            <section className="card">
              <h2 style={{ marginBottom: 12 }}>{months.length > 1 ? "By month" : "By day"}</h2>
              {months.length <= 1 ? (days.length ? <BarChart height={200} ariaLabel="Sales by day" labels={days.map((d, i) => (i % Math.ceil(days.length / 6) === 0 ? shortDate(d.date) : ""))} values={days.map((d) => d.total)} primaryLabel="Sales" /> : <p className="small muted">No sales in this period.</p>) : months.length ? <BarChart height={200} ariaLabel="Sales and net profit by month" labels={months.map((m) => monthLabel(m.month).slice(0, 3))} values={months.map((m) => m.revenue)} secondary={months.map((m) => m.netProfit)} primaryLabel="Sales" secondaryLabel="Net profit" /> : <p className="small muted">No sales in this period.</p>}
            </section>
          </div>
        )}

        {tab === "sales" && (
          <>
            <div className="grid g-4" style={{ marginBottom: 16 }}>
              {(Object.keys(methods) as PayMethod[]).map((m) => <Stat key={m} label={METHOD_LABEL[m]} value={naira(methods[m])} sub={p.revenue ? `${Math.round((methods[m] / p.revenue) * 100)}% of sales` : undefined} />)}
            </div>
            <section className="card" style={{ marginBottom: 16 }}>
              <h2 style={{ marginBottom: 12 }}>Sales by day</h2>
              <BarChart height={190} ariaLabel="Sales by day" labels={days.map((d, i) => (days.length <= 14 || i % Math.ceil(days.length / 10) === 0 ? shortDate(d.date) : ""))} values={days.map((d) => d.total)} primaryLabel="Sales" />
            </section>
            <section className="card pad-0">
              <div className="section-pad"><h2>By product</h2></div>
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Product</th><th className="r">Units</th><th className="r">Sales</th><th className="r">Profit</th><th className="r">Margin</th></tr></thead>
                <tbody>{products.map((x) => <tr key={x.name}><td className="strong">{x.name}</td><td className="r num">{x.qty.toLocaleString()}</td><td className="r num">{naira(x.revenue)}</td><td className="r num">{naira(x.profit)}</td><td className="r num">{x.revenue ? Math.round((x.profit / x.revenue) * 1000) / 10 : 0}%</td></tr>)}</tbody>
              </table></div>
            </section>
          </>
        )}

        {tab === "branches" && (
          <section className="card pad-0">
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Branch</th><th className="r">Sales count</th><th className="r">Sales</th><th className="r">Gross profit</th><th className="r">Average sale</th><th>Share</th></tr></thead>
              <tbody>{branches.map((b) => {
                const total = branches.reduce((t, x) => t + x.revenue, 0) || 1;
                return <tr key={b.id}><td className="strong">{b.name}</td><td className="r num">{b.count}</td><td className="r num">{naira(b.revenue)}</td><td className="r num">{naira(b.profit)}</td><td className="r num">{naira(b.avgBasket)}</td><td style={{ minWidth: 140 }}><div className="meter"><span style={{ width: `${(b.revenue / total) * 100}%` }} /></div></td></tr>;
              })}</tbody>
            </table></div>
          </section>
        )}

        {tab === "staff" && (
          <section className="card pad-0">
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Served by</th><th className="r">Sales count</th><th className="r">Sales</th><th className="r">Average sale</th></tr></thead>
              <tbody>{staff.map((s) => <tr key={s.id}><td className="strong">{s.name}</td><td className="r num">{s.count}</td><td className="r num">{naira(s.revenue)}</td><td className="r num">{naira(s.count ? Math.round(s.revenue / s.count) : 0)}</td></tr>)}</tbody>
            </table></div>
          </section>
        )}

        {tab === "vat" && (
          <section className="card pad-0">
            <div className="section-pad"><h2>Output VAT at {ds.shop.vatRate}%</h2><p className="small muted" style={{ marginTop: 4 }}>{ds.shop.vatRegistered ? "Worked out from sales, assuming shelf prices include VAT." : "Your business is not marked as VAT registered. Shown for planning only."} Check with your accountant before filing.</p></div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Month</th><th className="r">Sales incl. VAT</th><th className="r">Sales excl. VAT</th><th className="r">VAT</th></tr></thead>
              <tbody>{vat.map((v) => <tr key={v.month}><td className="strong">{monthLabel(v.month)}</td><td className="r num">{naira(v.gross)}</td><td className="r num">{naira(v.net)}</td><td className="r num strong">{naira(v.vat)}</td></tr>)}</tbody>
            </table></div>
          </section>
        )}

        {tab === "cash" && (
          <section className="card pad-0">
            <div className="section-pad"><h2>Money in and out of the bank</h2></div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Month</th><th className="r">Money in</th><th className="r">Money out</th><th className="r">Net</th></tr></thead>
              <tbody>{flow.map((f) => <tr key={f.month}><td className="strong">{monthLabel(f.month)}</td><td className="r num">{naira(f.moneyIn)}</td><td className="r num">{naira(f.moneyOut)}</td><td className="r num strong" style={{ color: f.net < 0 ? "var(--bad)" : "var(--ok)" }}>{naira(f.net)}</td></tr>)}</tbody>
            </table></div>
            {!flow.length && <p className="small muted section-pad">Upload a bank statement to see cash flow.</p>}
          </section>
        )}
      </div>
    </>
  );
}
