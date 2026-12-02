import { useState } from "react";
import { ShareNetwork, Printer, CheckCircle, Copy, ArrowSquareOut, Seal } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { callAI, useAI } from "../ai/client";
import { offlinePassportText } from "../ai/offline";
import type { PassportText } from "../ai/types";
import { AITag, Cites, Lines, PageHead } from "../components/ui";
import { Modal } from "../components/kit";
import { BarChart, ScoreRing } from "../components/charts";
import { fingerprint } from "../engine/passport";
import { monthLabel, shortDate } from "../engine/dates";
import { naira } from "../engine/format";
import { encodeShare } from "../lib/share";

export default function Passport() {
  const { passport: p, toast, ds } = useStore();
  const [text, retry] = useAI<PassportText>("passport", {}, () => offlinePassportText(p));
  const [link, setLink] = useState<string | null>(null);
  const [signed, setSigned] = useState(false);
  const [busy, setBusy] = useState(false);

  const share = async () => {
    setBusy(true);
    const fp = await fingerprint(p);
    const sig = await callAI<{ signature: string }>("sign", { action: "sign", passport: p });
    const t = text.status === "live" || text.status === "offline" ? text.data : null;
    const payload = encodeShare({ p, t, fp, ...(sig.ok ? { sig: sig.data.signature } : {}) });
    const url = `${window.location.origin}${window.location.pathname}#/lender/${payload}`;
    setLink(url); setSigned(sig.ok); setBusy(false);
    navigator.clipboard?.writeText(url).then(() => toast("Link copied"), () => {});
  };

  if (p.period.months < 3 || !ds.bank.length) {
    const steps = [
      { done: p.period.months >= 3, text: `Three full months of sales in the till (you have ${p.period.months})` },
      { done: ds.bank.length > 0, text: "A bank statement uploaded, so sales can be confirmed" },
    ];
    return (
      <>
        <PageHead title="Financial Passport" sub="A summary of your business that lenders can trust." />
        <div className="card" style={{ maxWidth: 640 }}>
          <h2>Your Passport is not ready yet</h2>
          <p className="small muted" style={{ margin: "6px 0 16px" }}>Lenders need proof over time. Keep selling through the till and the Passport builds itself.</p>
          {steps.map((x) => <div key={x.text} className="row" style={{ padding: "8px 0", gap: 10 }}><span className={`ico ${x.done ? "ok" : ""}`} style={{ width: 28, height: 28 }}><CheckCircle size={16} weight={x.done ? "fill" : "regular"} /></span><span className="small">{x.text}</span></div>)}
          {!ds.bank.length && <a className="btn primary" style={{ marginTop: 14 }} href="#/bank?upload=1">Upload a statement</a>}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHead title="Financial Passport" sub={`Evidence a lender can check, built from ${p.period.months} months of till records matched to your bank.`}>
        <button className="btn no-print" onClick={() => window.print()}><Printer size={16} /> Print</button>
        <button className="btn primary no-print" onClick={share} disabled={busy}><ShareNetwork size={16} /> {busy ? "Preparing" : "Share with a lender"}</button>
      </PageHead>

      <Modal open={!!link} onClose={() => setLink(null)} title="Share with a lender" sub="Send this link to your bank or microfinance lender."
        footer={<><a className="btn" href={link ?? "#"} target="_blank" rel="noreferrer"><ArrowSquareOut size={16} />See what they see</a><button className="btn primary" onClick={() => { navigator.clipboard?.writeText(link!); toast("Link copied"); }}><Copy size={16} />Copy link</button></>}>
        <div className="input num" style={{ height: "auto", padding: 10, wordBreak: "break-all", fontSize: 12, maxHeight: 90, overflow: "hidden", color: "var(--ink-3)" }}>{link}</div>
        <div className="notice ok" style={{ marginTop: 14 }}><CheckCircle size={18} weight="fill" /><span>{signed ? "Signed by ProfixBook. If anyone changes a single figure, the lender will see a warning." : "Carries a fingerprint. If anyone changes a figure, the lender will see a warning."}</span></div>
        <p className="tiny muted" style={{ marginTop: 10 }}>The link shows the figures on this page as of today. Share a new link after more months of records.</p>
      </Modal>

      <div className="grid g-main">
        <section className="card">
          <div className="row wrap" style={{ gap: 28, alignItems: "center" }}>
            <ScoreRing score={p.score} band={p.band} />
            <div style={{ flex: 1, minWidth: 240 }}>
              <h2>{p.shop.name}</h2>
              <p className="small muted">{p.shop.kind}, {p.shop.area}. Trading since {p.shop.openedYear}. Records {shortDate(p.period.from)} to {shortDate(p.period.to)}.</p>
              <div className="grid g-2" style={{ marginTop: 14, gap: 12 }}>
                <Mini label="Average monthly sales" value={naira(p.metrics.avgMonthlyRevenue)} />
                <Mini label="Average monthly net profit" value={naira(p.metrics.avgMonthlyNetProfit)} />
                <Mini label="Comfortable repayment" value={`${naira(p.capacity.monthlyRepayment)} a month`} />
                <Mini label={`Loan this supports (${p.capacity.termMonths} months, ${p.capacity.monthlyRatePct}%)`} value={naira(p.capacity.suggestedLoan)} />
              </div>
            </div>
          </div>
          <h3 style={{ marginTop: 22, marginBottom: 10 }}>What makes up the score</h3>
          <div className="stack" style={{ gap: 12 }}>
            {p.parts.map((part) => (
              <div key={part.key}>
                <div className="row between small"><span style={{ fontWeight: 500 }}>{part.label} <span className="muted">({part.weight}%)</span></span><span className="num">{part.score}</span></div>
                <div className={`meter ${part.score < 45 ? "bad" : part.score < 65 ? "warn" : ""}`} style={{ margin: "5px 0 3px" }}><span style={{ width: `${part.score}%` }} /></div>
                <div className="tiny muted">{part.evidence}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2 style={{ marginBottom: 12 }}>Monthly sales</h2>
          <BarChart height={180} ariaLabel="Monthly sales and net profit" labels={p.monthlyRevenue.map((m) => monthLabel(m.month).slice(0, 3))} values={p.monthlyRevenue.map((m) => m.revenue)} secondary={p.monthlyRevenue.map((m) => m.netProfit)} primaryLabel="Sales" secondaryLabel="Net profit" />
          <div className="notice" style={{ marginTop: 14 }}>
            <Seal size={18} />
            <span className="small">{p.metrics.verifiedPct}% of sales are confirmed by the bank statement. Figures are worked out by the app, never typed in.</span>
          </div>
        </section>
      </div>

      <section className="ai" style={{ marginTop: 16 }}>
        <div className="card-head"><h2>What a lender will read</h2><AITag result={text} onRetry={retry} /></div>
        {text.status === "loading" ? <Lines n={6} /> : text.status === "error" ? <p>{text.message}</p> : <Narrative t={text.data} facts={p.facts} />}
      </section>
    </>
  );
}

export function Narrative({ t, facts }: { t: PassportText; facts: { key: string; label: string; value: string }[] }) {
  return (
    <>
      <p style={{ fontSize: 16, maxWidth: "75ch" }}>{t.summary}</p>
      <div className="grid g-2" style={{ marginTop: 18 }}>
        <div>
          <h3 style={{ marginBottom: 6 }}>Strengths</h3>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{t.strengths.map((x, i) => <li key={i} style={{ marginBottom: 6 }}>{x.text}<Cites keys={x.cites} facts={facts} /></li>)}</ul>
        </div>
        <div>
          <h3 style={{ marginBottom: 6 }}>Watch points</h3>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{t.watch_points.map((x, i) => <li key={i} style={{ marginBottom: 6 }}>{x.text}<Cites keys={x.cites} facts={facts} /></li>)}</ul>
        </div>
        <div>
          <h3 style={{ marginBottom: 6 }}>Questions to ask the owner</h3>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{t.lender_questions.map((x, i) => <li key={i} style={{ marginBottom: 6 }}>{x}</li>)}</ul>
        </div>
        <div>
          <h3 style={{ marginBottom: 6 }}>To raise the score in 60 days</h3>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{t.improve.map((x, i) => <li key={i} style={{ marginBottom: 6 }}>{x.text}<Cites keys={x.cites} facts={facts} /></li>)}</ul>
        </div>
      </div>
      <p className="tiny muted" style={{ marginTop: 14 }}>This summarises evidence. It is not a credit decision.</p>
    </>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="tiny muted">{label}</div>
      <div className="num" style={{ fontSize: 17, fontWeight: 500 }}>{value}</div>
    </div>
  );
}
