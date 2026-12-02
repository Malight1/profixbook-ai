import { useEffect, useState } from "react";
import { ShieldCheck, ShieldWarning, IdentificationCard } from "@phosphor-icons/react";
import { decodeShare } from "../lib/share";
import { fingerprint } from "../engine/passport";
import { callAI } from "../ai/client";
import { ScoreRing, BarChart } from "../components/charts";
import { Narrative } from "./Passport";
import { monthLabel, shortDate } from "../engine/dates";
import { naira } from "../engine/format";

type Check = "checking" | "signed" | "fingerprint" | "changed" | "invalid";

export default function Lender({ payload }: { payload: string }) {
  const shared = decodeShare(payload);
  const [check, setCheck] = useState<Check>("checking");

  useEffect(() => {
    if (!shared) { setCheck("invalid"); return; }
    (async () => {
      const fp = await fingerprint(shared.p);
      if (fp !== shared.fp) { setCheck("changed"); return; }
      if (shared.sig) {
        const v = await callAI<{ valid: boolean }>("sign", { action: "verify", passport: shared.p, signature: shared.sig });
        if (v.ok) { setCheck(v.data.valid ? "signed" : "changed"); return; }
      }
      setCheck("fingerprint");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload]);

  useEffect(() => { document.title = "Financial Passport | ProfixBook"; }, []);

  if (!shared) {
    return <div className="page"><div className="notice bad"><ShieldWarning size={18} /> This passport link is damaged or incomplete. Ask the business to send it again.</div></div>;
  }
  const { p, t } = shared;
  return (
    <div style={{ background: "var(--surface)", minHeight: "100%" }}>
      <div className="page" style={{ maxWidth: 980 }}>
        <div className="row between wrap" style={{ marginBottom: 18 }}>
          <div className="row" style={{ gap: 10 }}>
            <div className="logo"><IdentificationCard size={18} weight="bold" /></div>
            <div><div style={{ fontWeight: 600 }}>Financial Passport</div><div className="tiny muted">Issued through ProfixBook on {shortDate(p.issuedOn)}</div></div>
          </div>
          <Verify check={check} />
        </div>

        <section className="card" style={{ marginBottom: 16 }}>
          <div className="row wrap" style={{ gap: 28 }}>
            <ScoreRing score={p.score} band={p.band} />
            <div style={{ flex: 1, minWidth: 260 }}>
              <h1 style={{ fontSize: 24 }}>{p.shop.name}</h1>
              <p className="muted small">{p.shop.kind}, {p.shop.area}. Owner {p.shop.owner}. Trading since {p.shop.openedYear}.</p>
              <p className="muted small">Records from {shortDate(p.period.from)} to {shortDate(p.period.to)} ({p.period.months} full months).</p>
              <div className="grid g-2" style={{ marginTop: 14, gap: 12 }}>
                <Kv k="Average monthly sales" v={naira(p.metrics.avgMonthlyRevenue)} />
                <Kv k="Average monthly net profit" v={naira(p.metrics.avgMonthlyNetProfit)} />
                <Kv k="Sales confirmed by bank" v={`${p.metrics.verifiedPct}%`} />
                <Kv k="Cash and bank at issue" v={naira(p.metrics.cashNow)} />
                <Kv k="Comfortable repayment" v={`${naira(p.capacity.monthlyRepayment)} a month`} />
                <Kv k={`Loan supported (${p.capacity.termMonths} months at ${p.capacity.monthlyRatePct}%)`} v={naira(p.capacity.suggestedLoan)} />
              </div>
            </div>
          </div>
        </section>

        <div className="grid g-2" style={{ marginBottom: 16 }}>
          <section className="card">
            <h2 style={{ marginBottom: 12 }}>Score breakdown</h2>
            <table className="table">
              <tbody>
                {p.parts.map((x) => (
                  <tr key={x.key}><td><div style={{ fontWeight: 500 }} className="small">{x.label}</div><div className="tiny muted">{x.evidence}</div></td><td className="r num">{x.score}</td><td className="r tiny muted">{x.weight}%</td></tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="card">
            <h2 style={{ marginBottom: 12 }}>Monthly sales and profit</h2>
            <BarChart height={190} ariaLabel="Monthly sales and net profit" labels={p.monthlyRevenue.map((m) => monthLabel(m.month).slice(0, 3))} values={p.monthlyRevenue.map((m) => m.revenue)} secondary={p.monthlyRevenue.map((m) => m.netProfit)} primaryLabel="Sales" secondaryLabel="Net profit" />
          </section>
        </div>

        {t && <section className="ai" style={{ marginBottom: 16 }}><h2 style={{ marginBottom: 10 }}>Summary</h2><Narrative t={t} facts={p.facts} /></section>}

        <section className="card">
          <h2 style={{ marginBottom: 10 }}>All figures</h2>
          <table className="table"><tbody>{p.facts.map((f) => <tr key={f.key}><td className="small">{f.label}</td><td className="r num small">{f.value}</td></tr>)}</tbody></table>
          <p className="tiny muted" style={{ marginTop: 12 }}>Figures are calculated by the app from till records and the bank statement, not entered by the business. Fingerprint {shared.fp.slice(0, 16)}</p>
        </section>
      </div>
    </div>
  );
}

function Verify({ check }: { check: Check }) {
  if (check === "checking") return <span className="badge">Checking</span>;
  if (check === "signed") return <span className="badge ok"><ShieldCheck size={14} weight="fill" /> Signed and unchanged</span>;
  if (check === "fingerprint") return <span className="badge" title="The content matches its fingerprint. A server signature was not available to confirm who issued it."><ShieldCheck size={14} /> Fingerprint matches</span>;
  return <span className="badge bad"><ShieldWarning size={14} weight="fill" /> Changed after it was issued</span>;
}

function Kv({ k, v }: { k: string; v: string }) {
  return <div><div className="tiny muted">{k}</div><div className="num" style={{ fontSize: 16, fontWeight: 500 }}>{v}</div></div>;
}
