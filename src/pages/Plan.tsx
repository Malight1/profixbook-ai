import { useMemo, useState } from "react";
import { ChatCircleText, Warning, CheckCircle } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { PageHead } from "../components/ui";
import { LineChart } from "../components/charts";
import { forecast, type Scenario } from "../engine/forecast";
import { shortDate } from "../engine/dates";
import { naira } from "../engine/format";

const PRESETS: { id: string; label: string; scenario: Scenario; question: string }[] = [
  { id: "loan", label: "Loan to stock up for Christmas", scenario: { loanAmount: 1500000, loanMonthlyRatePct: 4, loanMonths: 6, stockUpForSeason: 1500000 },
    question: "Can I take a ₦1.5m loan at 4% a month for 6 months to stock up for Christmas?" },
  { id: "hire", label: "Hire one more assistant", scenario: { newMonthlyCost: 70000, newMonthlyCostLabel: "New assistant", salesChangePct: 4 },
    question: "If I hire one more shop assistant at ₦70,000 a month and sales go up 4%, what happens to my cash?" },
  { id: "freezer", label: "Buy a new freezer", scenario: { oneOffSpend: 650000, oneOffLabel: "Chest freezer" },
    question: "Can I afford a ₦650,000 freezer this month?" },
  { id: "prices", label: "Raise prices 5%", scenario: { priceChangePct: 5, salesChangePct: -3 },
    question: "What happens if I raise prices by 5% and lose 3% of sales?" },
];

type Field = keyof Scenario;
const FIELDS: { key: Field; label: string; suffix?: string }[] = [
  { key: "loanAmount", label: "Loan amount", suffix: "₦" },
  { key: "loanMonthlyRatePct", label: "Interest per month", suffix: "%" },
  { key: "loanMonths", label: "Loan months" },
  { key: "stockUpForSeason", label: "Extra stock to buy", suffix: "₦" },
  { key: "newMonthlyCost", label: "New monthly cost", suffix: "₦" },
  { key: "oneOffSpend", label: "One-off purchase", suffix: "₦" },
  { key: "salesChangePct", label: "Change in sales", suffix: "%" },
  { key: "priceChangePct", label: "Change in prices", suffix: "%" },
];

export default function Plan() {
  const { ds, base } = useStore();
  const [preset, setPreset] = useState(PRESETS[0].id);
  const [sc, setSc] = useState<Scenario>(PRESETS[0].scenario);
  const f = useMemo(() => forecast(ds, sc), [ds, sc]);
  const p = PRESETS.find((x) => x.id === preset);
  const diffEnd = f.endBalance - base.endBalance;

  const choose = (id: string) => {
    const pr = PRESETS.find((x) => x.id === id)!;
    setPreset(id); setSc(pr.scenario);
  };
  const askAbout = () => {
    sessionStorage.setItem("pfb-ask", p?.question ?? "Is this plan safe for my cash?");
    window.location.hash = "/ask";
  };

  return (
    <>
      <PageHead title="Plan ahead" sub="Test a decision against your own numbers before you make it." />
      <div className="chips" role="group" aria-label="Decisions" style={{ marginBottom: 16 }}>
        {PRESETS.map((pr) => <button key={pr.id} className="chip" aria-pressed={preset === pr.id} onClick={() => choose(pr.id)}>{pr.label}</button>)}
      </div>

      <div className="grid g-main">
        <section className="card">
          <div className="card-head">
            <h2>Cash over the next 13 weeks</h2>
            {f.goesNegative ? <span className="badge bad"><Warning size={12} /> Runs out in week {f.firstNegativeWeek}</span> : <span className="badge ok"><CheckCircle size={12} /> Stays above zero</span>}
          </div>
          <LineChart
            ariaLabel={`With this decision cash ends at ${naira(f.endBalance)}, against ${naira(base.endBalance)} without it`}
            labels={["Today", ...f.weeks.map((w) => shortDate(w.start))]}
            series={[
              { label: "Without the decision", values: [base.opening, ...base.weeks.map((w) => w.closing)], color: "#94a3b8", dashed: true },
              { label: "With the decision", values: [f.opening, ...f.weeks.map((w) => w.closing)], color: "#2563eb" },
            ]}
          />
          <div className="grid g-3" style={{ marginTop: 18 }}>
            <Figure label="Lowest point" value={naira(f.lowestBalance)} sub={`Week ${f.lowestWeek}`} bad={f.lowestBalance < 0} />
            <Figure label="In 13 weeks" value={naira(f.endBalance)} sub={f.loan && f.loan.stillOwedAtEnd > 0 ? `${naira(f.loan.stillOwedAtEnd)} of the loan still to repay` : `${diffEnd >= 0 ? "+" : ""}${naira(diffEnd)} against no change`} />
            {f.loan ? <Figure label="Monthly repayment" value={naira(f.loan.monthlyRepayment)} sub={`${naira(f.loan.totalInterest)} interest in total`} />
              : <Figure label="Weekly running costs" value={naira(f.baseline.weeklyFixed)} sub="Before this decision" />}
          </div>
          <details style={{ marginTop: 16 }}>
            <summary className="small" style={{ cursor: "pointer", color: "var(--ink-2)" }}>How this is worked out</summary>
            <ul className="small muted" style={{ marginTop: 8 }}>{f.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
          </details>
        </section>

        <aside className="stack" style={{ gap: 16 }}>
          <section className="card stack">
            <h2>Adjust the numbers</h2>
            {FIELDS.map((fd) => (
              <div className="field" key={fd.key}>
                <label htmlFor={fd.key}>{fd.label}{fd.suffix ? ` (${fd.suffix})` : ""}</label>
                <input id={fd.key} className="input num" inputMode="decimal" value={(sc[fd.key] as number | undefined) ?? ""}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^\d.-]/g, "");
                    setPreset("custom");
                    setSc({ ...sc, [fd.key]: v === "" ? undefined : Number(v) });
                  }} />
              </div>
            ))}
          </section>
          <button className="btn primary block" onClick={askAbout}><ChatCircleText size={16} /> Ask Claude about this</button>
        </aside>
      </div>
    </>
  );
}

function Figure({ label, value, sub, bad }: { label: string; value: string; sub: string; bad?: boolean }) {
  return (
    <div>
      <div className="small muted">{label}</div>
      <div className="num" style={{ fontSize: 20, fontWeight: 500, color: bad ? "var(--bad)" : undefined }}>{value}</div>
      <div className="tiny muted">{sub}</div>
    </div>
  );
}
