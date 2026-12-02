import { useState } from "react";
import { ArrowRight, Bank, Coins, CashRegister, FileText, Wallet, Warning, ArrowsClockwise, TrendUp, Storefront, UsersThree, Receipt } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { go } from "../lib/router";
import { useAI } from "../ai/client";
import { offlineBrief } from "../ai/offline";
import type { Brief } from "../ai/types";
import { AITag, Cites } from "../components/ui";
import { Lines, PageHead, Stat, Empty } from "../components/kit";
import { BarChart, LineChart } from "../components/charts";
import { ReceiptModal, METHOD_LABEL } from "../components/shared";
import { addDays, monthKey, shortDate } from "../engine/dates";
import { cashPosition, pnl, topProducts } from "../engine/books";
import { receivablesSummary } from "../engine/debtors";
import { salesByBranch, salesByDay } from "../engine/reports";
import { naira, nairaShort } from "../engine/format";
import type { Sale } from "../engine/types";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
function pctChange(a: number, b: number) { return b ? Math.round(((a - b) / Math.abs(b)) * 100) : 0; }

export default function Dashboard() {
  const { ds, view, rec, base, passport, user, can, branchId } = useStore();
  const asOf = ds.shop.asOf;
  const m = monthKey(asOf);
  const day = asOf.slice(8, 10);
  const prevM = monthKey(addDays(m + "-01", -1));
  const mtd = pnl(view, m + "-01", asOf);
  const prev = pnl(view, prevM + "-01", `${prevM}-${day}`);
  const today = pnl(view, asOf, asOf);
  const cash = cashPosition(ds);
  const recv = receivablesSummary(ds);
  const days = salesByDay(view, addDays(asOf, -29), asOf);
  const top = topProducts(view, m + "-01", asOf, 5);
  const branches = salesByBranch(ds, m + "-01", asOf);
  const recent = [...view.sales].slice(-6).reverse();
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [brief, retry] = useAI<Brief>("brief", {}, () => offlineBrief(ds), ds.sales.length > 0);
  const issues = rec.issues.filter((i) => i.kind !== "not_in_books").slice(0, 4);
  const empty = ds.sales.length === 0;
  const branchLabel = branchId ? ds.shop.branches.find((b) => b.id === branchId)?.name : null;

  return (
    <>
      <PageHead title={`${greeting()}, ${user!.name.split(" ")[0]}`} sub={`${ds.shop.name}${branchLabel ? `, ${branchLabel}` : ""}. Figures up to ${shortDate(asOf)}.`}>
        {can("expenses") && <button className="btn" onClick={() => go("expenses?new=1")}><Wallet size={16} />Expense</button>}
        {can("invoices") && <button className="btn" onClick={() => go("invoices?new=1")}><FileText size={16} />Invoice</button>}
        {can("sell") && <button className="btn primary" onClick={() => go("till")}><CashRegister size={16} />New sale</button>}
      </PageHead>

      {empty ? (
        <div className="card">
          <Empty icon={<Storefront size={22} />} title="Your business is set up" action={
            <div className="row" style={{ justifyContent: "center" }}>
              <button className="btn" onClick={() => go("products?new=1")}>Add products</button>
              <button className="btn primary" onClick={() => go("till")}>Make your first sale</button>
            </div>}>
            Add your products, then sell from the till. Your dashboard, bank check and Passport fill up as you go. Claude starts writing your weekly brief after your first week of sales.
          </Empty>
        </div>
      ) : (
        <>
          <section className="grid g-4" style={{ marginBottom: 16 }} aria-label="Key numbers">
            <Stat icon={<Receipt size={15} />} label="Sales today" value={naira(today.revenue)} sub={`${today.salesCount} sales, average ${naira(today.avgBasket)}`} />
            <Stat icon={<TrendUp size={15} />} label="Sales this month" value={naira(mtd.revenue)}
              sub={prev.revenue ? <><span className={pctChange(mtd.revenue, prev.revenue) >= 0 ? "trend-up" : "trend-down"}>{pctChange(mtd.revenue, prev.revenue) >= 0 ? "+" : ""}{pctChange(mtd.revenue, prev.revenue)}%</span> on the same days last month</> : "First month of sales"} />
            <Stat icon={<Coins size={15} />} label="Profit this month" value={naira(mtd.netProfit)} sub={`${mtd.netMarginPct}% of sales, after running costs`} />
            <Stat icon={<Bank size={15} />} label="Cash and bank" value={naira(cash.total)} sub={`Covers ${passport.metrics.bufferWeeks} weeks of spending`} />
          </section>

          <div className="grid g-main">
            <div className="stack" style={{ gap: 16 }}>
              <section className="card">
                <div className="card-head">
                  <div><h2>Sales, last 30 days</h2><div className="sub">{naira(days.reduce((t, d) => t + d.total, 0))} in total</div></div>
                  <a href="#/reports">Reports <ArrowRight size={12} /></a>
                </div>
                <BarChart height={200} ariaLabel="Daily sales for the last 30 days" labels={days.map((d) => (Number(d.date.slice(8)) % 5 === 0 ? shortDate(d.date) : ""))} values={days.map((d) => d.total)} primaryLabel="Sales" />
              </section>

              <section className="ai" aria-labelledby="brief-h">
                <div className="card-head">
                  <div><h2 id="brief-h">This week's brief</h2><div style={{ marginTop: 4 }}><AITag result={brief} onRetry={retry} /></div></div>
                  {brief.status === "live" && <button className="btn ghost sm" onClick={retry} aria-label="Write again"><ArrowsClockwise size={14} /></button>}
                </div>
                {brief.status === "loading" ? <Lines n={5} /> : brief.status === "error" ? <p>{brief.message}</p> : (
                  <>
                    <p style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.4, maxWidth: "62ch" }}>{brief.data.headline}</p>
                    <div className="grid g-3" style={{ marginTop: 16, gap: 10 }}>
                      {brief.data.actions.map((a, i) => (
                        <div key={i} className="card" style={{ padding: 14 }}>
                          <div className="row" style={{ gap: 8, marginBottom: 6 }}><span className="badge blue">{i + 1}</span><span className="strong small">{a.title}</span></div>
                          <p className="tiny muted">{a.why}</p>
                        </div>
                      ))}
                    </div>
                    <div className="grid g-2" style={{ marginTop: 16 }}>
                      <div><h3 className="small" style={{ marginBottom: 6 }}>Going well</h3><ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{brief.data.wins.map((w, i) => <li key={i} style={{ marginBottom: 6 }}>{w.text}<Cites keys={w.cites} facts={brief.data.facts} /></li>)}</ul></div>
                      <div><h3 className="small" style={{ marginBottom: 6 }}>Watch</h3><ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{brief.data.risks.map((w, i) => <li key={i} style={{ marginBottom: 6 }}>{w.text}<Cites keys={w.cites} facts={brief.data.facts} /></li>)}</ul></div>
                    </div>
                  </>
                )}
              </section>

              <section className="card">
                <div className="card-head"><div><h2>Cash for the next 13 weeks</h2><div className="sub">If sales and spending follow the last eight weeks</div></div><a href="#/plan">Test a decision <ArrowRight size={12} /></a></div>
                <LineChart height={190} ariaLabel={`Forecast cash, ${naira(base.opening)} today to ${naira(base.endBalance)} in 13 weeks`}
                  labels={["Today", ...base.weeks.map((w) => shortDate(w.start))]} series={[{ label: "Expected cash", values: [base.opening, ...base.weeks.map((w) => w.closing)], color: "#2563eb" }]} />
              </section>
            </div>

            <div className="stack" style={{ gap: 16 }}>
              {can("bank") && (
                <section className="card">
                  <div className="card-head"><h2>Needs attention</h2><a href="#/bank">Bank check</a></div>
                  {ds.bank.length ? (
                    <div className="row" style={{ gap: 12, padding: "4px 0 10px" }}>
                      <div className="num" style={{ fontSize: 26, fontWeight: 700 }}>{rec.coveragePct}%</div>
                      <div className="small muted">of sales confirmed by your bank statement</div>
                    </div>
                  ) : (
                    <div className="notice blue" style={{ marginBottom: 6 }}><Bank size={18} /><span>Upload a bank statement to confirm your sales and catch missing money. <a href="#/bank?upload=1">Upload</a></span></div>
                  )}
                  <div className="divide">
                    {issues.map((i) => (
                      <button key={i.id} onClick={() => go("bank")} className="list-item" style={{ width: "100%", border: 0, background: "none", textAlign: "left", padding: "10px 0" }}>
                        <span className={`ico ${i.kind === "cash_short" ? "warn" : "bad"}`} style={{ width: 30, height: 30 }}><Warning size={15} /></span>
                        <span style={{ flex: 1, minWidth: 0 }}><span className="small strong" style={{ display: "block" }}>{i.title}</span><span className="tiny muted">{shortDate(i.date)}</span></span>
                        <span className="num small strong">{nairaShort(i.amount)}</span>
                      </button>
                    ))}
                    {issues.length === 0 && ds.bank.length > 0 && <p className="small muted" style={{ padding: "8px 0" }}>Everything matches.</p>}
                  </div>
                </section>
              )}

              <section className="card">
                <div className="card-head"><h2>Best sellers this month</h2><a href="#/products">Stock</a></div>
                {top.map((t, i) => (
                  <div key={t.productId} className="row between small" style={{ padding: "7px 0", borderTop: i ? "1px solid var(--line)" : 0 }}>
                    <span className="row" style={{ gap: 10 }}><span className="badge">{i + 1}</span>{t.name}</span>
                    <span className="num strong">{nairaShort(t.revenue)}</span>
                  </div>
                ))}
              </section>

              {ds.shop.branches.length > 1 && !branchId && (
                <section className="card">
                  <div className="card-head"><h2>Branches this month</h2></div>
                  {branches.map((b) => {
                    const max = Math.max(...branches.map((x) => x.revenue)) || 1;
                    return (
                      <div key={b.id} style={{ padding: "6px 0" }}>
                        <div className="row between small"><span className="strong">{b.name}</span><span className="num">{naira(b.revenue)}</span></div>
                        <div className="meter" style={{ margin: "6px 0 2px" }}><span style={{ width: `${(b.revenue / max) * 100}%` }} /></div>
                        <div className="tiny muted">{b.count} sales, average {naira(b.avgBasket)}</div>
                      </div>
                    );
                  })}
                </section>
              )}

              <section className="card">
                <div className="card-head"><h2>Owed to you</h2><a href="#/customers">Customers</a></div>
                <div className="row" style={{ gap: 12 }}>
                  <span className="ico warn"><UsersThree size={17} /></span>
                  <div><div className="num strong" style={{ fontSize: 18 }}>{naira(recv.total)}</div><div className="tiny muted">{recv.count} customers, {recv.over30Pct}% over 30 days</div></div>
                </div>
              </section>

              <section className="card pad-0">
                <div className="section-pad card-head" style={{ marginBottom: 0 }}><h2>Latest sales</h2><a href="#/sales">All sales</a></div>
                <div className="divide">
                  {recent.map((s) => (
                    <button key={s.id} onClick={() => setReceipt(s)} className="row between small" style={{ width: "100%", padding: "10px 18px", border: 0, background: "none", textAlign: "left", borderTop: "1px solid var(--line)" }}>
                      <span><span className="strong">{s.receiptNo}</span><span className="tiny muted" style={{ display: "block" }}>{shortDate(s.date)}{s.time ? `, ${s.time}` : ""}, {METHOD_LABEL[s.method]}</span></span>
                      <span className="num strong">{naira(s.total)}</span>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
      <ReceiptModal sale={receipt} onClose={() => setReceipt(null)} />
    </>
  );
}
