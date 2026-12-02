import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowsLeftRight, CreditCard, Money, ShieldCheck, Warning, Copy, User, Receipt, Question, UploadSimple, FileCsv, MagnifyingGlass, Bank } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { useRoute, clearParams } from "../lib/router";
import { useAI } from "../ai/client";
import { offlineReviews } from "../ai/offline";
import type { Review, Reviews } from "../ai/types";
import { AITag } from "../components/ui";
import { Lines, Modal, PageHead, Tabs, Empty, Stat } from "../components/kit";
import { BarChart } from "../components/charts";
import { shortDate } from "../engine/dates";
import { naira } from "../engine/format";
import { sum, cashPosition } from "../engine/books";
import { readStatement, type StatementResult } from "../engine/csv";

const LABELS: Record<Review["label"], { text: string; tone: string; icon: React.ReactNode }> = {
  fake_alert: { text: "Possible fake alert", tone: "bad", icon: <ArrowsLeftRight size={16} /> },
  cash_leak: { text: "Cash not banked", tone: "warn", icon: <Money size={16} /> },
  duplicate: { text: "Paid twice", tone: "bad", icon: <Copy size={16} /> },
  personal: { text: "Personal spending", tone: "", icon: <User size={16} /> },
  bank_fee: { text: "Bank charges", tone: "", icon: <Receipt size={16} /> },
  unknown: { text: "Needs a look", tone: "warn", icon: <Question size={16} /> },
};
const URGENCY: Record<Review["urgency"], string> = { now: "Act now", this_week: "This week", when_convenient: "When you can" };

export default function BankCheck() {
  const { rec, ds } = useStore();
  const { params } = useRoute();
  const [tab, setTab] = useState<"check" | "lines">("check");
  const [upload, setUpload] = useState(!!params.get("upload"));
  useEffect(() => { if (params.get("upload")) setUpload(true); }, [params]);
  const hasBank = ds.bank.length > 0;

  return (
    <>
      <PageHead title="Bank check" sub={hasBank ? `Your till and books matched against your bank statement, up to ${shortDate(rec.statementEnd)}.` : "Upload your bank statement to check every sale against the money that arrived."}>
        <button className="btn primary" onClick={() => setUpload(true)}><UploadSimple size={16} />Upload statement</button>
      </PageHead>
      {!hasBank ? (
        <div className="card"><Empty icon={<Bank size={22} />} title="No bank statement yet" action={<button className="btn primary" onClick={() => setUpload(true)}><UploadSimple size={16} />Upload a CSV statement</button>}>
          Download your statement as CSV from your bank or OPay, Moniepoint or Palmpay app. We match every transfer, POS settlement and cash deposit to your till.
        </Empty></div>
      ) : (
        <>
          <Tabs value={tab} onChange={setTab} items={[{ id: "check", label: "Check" }, { id: "lines", label: `Statement lines (${ds.bank.length})` }]} />
          {tab === "check" ? <CheckView /> : <LinesView />}
        </>
      )}
      {upload && <UploadModal onClose={() => { setUpload(false); clearParams(); }} />}
    </>
  );
}

function CheckView() {
  const { rec } = useStore();
  const [reviews, retry] = useAI<Reviews>("review", {}, () => offlineReviews(rec));
  const issueById = new Map(rec.issues.map((i) => [i.id, i]));
  const flagged = rec.cash.periods.filter((p) => p.flagged);
  const recentPeriods = rec.cash.periods.slice(-20);
  return (
    <>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="grid g-3" style={{ alignItems: "start" }}>
          <div>
            <div className="row" style={{ gap: 8 }}><ShieldCheck size={20} color="var(--blue)" weight="fill" /><h2>Sales confirmed by your bank</h2></div>
            <div className="num" style={{ fontSize: 44, fontWeight: 800, letterSpacing: "-0.04em", marginTop: 6 }}>{rec.coveragePct}%</div>
            <div className="meter" style={{ margin: "8px 0" }}><span style={{ width: `${rec.coveragePct}%` }} /></div>
            <p className="small muted">{naira(rec.verifiedRevenue)} of {naira(rec.checkedRevenue)} in cash, transfer and POS sales has matching money in the bank. Credit sales are checked when they are paid.</p>
          </div>
          <div className="stack" style={{ gap: 16 }}>
            <Line icon={<ArrowsLeftRight size={16} />} title="Transfers" good={!rec.transfer.missing.length} line={`${rec.transfer.matchedDays} of ${rec.transfer.days} days match exactly`} note={rec.transfer.missing.length ? `${rec.transfer.missing.length} days short by ${naira(sum(rec.transfer.missing.map((m) => m.gap)))}` : "Nothing missing"} />
            <Line icon={<CreditCard size={16} />} title="POS card" good={!rec.pos.short.length} line={`${rec.pos.matchedDays} of ${rec.pos.days} days settled`} note={`${naira(rec.pos.feesPaid)} paid in POS fees`} />
          </div>
          <div className="stack" style={{ gap: 16 }}>
            <Line icon={<Money size={16} />} title="Cash" good={!flagged.length} line={`${naira(rec.cash.deposited)} banked of ${naira(rec.cash.expectedBanked)} expected`} note={rec.cash.gap > 0 ? `${naira(rec.cash.gap)} not banked` : "All cash banked"} />
            <Line icon={<Receipt size={16} />} title="Bank payments" good={!rec.unmatchedDebits.length} line={`${rec.unmatchedDebits.length} payments not in your books`} note={`${naira(sum(rec.unmatchedDebits.map((u) => u.amount)))} in total`} />
          </div>
        </div>
      </section>

      <section className="ai" style={{ marginBottom: 16 }}>
        <div className="card-head"><div><h2>What we found, and what to do</h2><div style={{ marginTop: 4 }}><AITag result={reviews} onRetry={retry} /></div></div></div>
        {reviews.status === "loading" ? <Lines n={6} /> : reviews.status === "error" ? <p>{reviews.message}</p> : reviews.data.reviews.length === 0 ? <p className="small">Everything matches. Nothing to do.</p> : (
          <div className="divide">
            {reviews.data.reviews.map((r, idx) => {
              const items = r.issue_ids.map((id) => issueById.get(id)).filter(Boolean) as typeof rec.issues;
              const meta = LABELS[r.label] ?? LABELS.unknown;
              return (
                <div key={idx} className="list-item" style={{ padding: "14px 0" }}>
                  <span className={`ico ${meta.tone}`}>{meta.icon}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row wrap" style={{ gap: 8 }}><h3>{r.title}</h3><span className={`badge ${meta.tone}`}>{meta.text}</span><span className="badge">{URGENCY[r.urgency]}</span></div>
                    <p className="small" style={{ marginTop: 4, color: "var(--ink-2)" }}>{r.explanation}</p>
                    <p className="small" style={{ marginTop: 4 }}><strong>Next:</strong> {r.action}</p>
                    <p className="tiny muted" style={{ marginTop: 4 }}>{items.slice(0, 6).map((i) => shortDate(i.date)).join(", ")}{items.length > 6 ? ` and ${items.length - 6} more` : ""}</p>
                  </div>
                  <div className="num strong" style={{ whiteSpace: "nowrap" }}>{naira(sum(items.map((i) => i.amount)))}</div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {recentPeriods.length > 0 && (
        <section className="card">
          <div className="card-head"><div><h2>Cash takings and deposits</h2><div className="sub">Each bar is one bank deposit, against the cash that should have been in the till</div></div>{flagged.length > 0 && <span className="badge warn"><Warning size={12} />{flagged.length} short deposits</span>}</div>
          <BarChart ariaLabel="Expected cash against cash deposited" labels={recentPeriods.map((p) => shortDate(p.to))} values={recentPeriods.map((p) => p.deposited)} secondary={recentPeriods.map((p) => p.expected)} primaryLabel="Banked" secondaryLabel="Should have been" />
        </section>
      )}
    </>
  );
}

function LinesView() {
  const { ds, rec } = useStore();
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(80);
  const flagged = new Set(rec.unmatchedDebits.map((u) => u.id));
  const lines = useMemo(() => [...ds.bank].reverse().filter((b) => b.description.toLowerCase().includes(q.toLowerCase())), [ds.bank, q]);
  const cash = cashPosition(ds);
  return (
    <>
      <div className="grid g-3" style={{ marginBottom: 16 }}>
        <Stat label="Bank balance" value={naira(cash.bank)} sub={`Statement up to ${shortDate(rec.statementEnd)}`} />
        <Stat label="Money in" value={naira(sum(ds.bank.filter((b) => b.amount > 0).map((b) => b.amount)))} />
        <Stat label="Money out" value={naira(-sum(ds.bank.filter((b) => b.amount < 0).map((b) => b.amount)))} />
      </div>
      <section className="card pad-0">
        <div className="toolbar"><div className="input-wrap"><MagnifyingGlass size={16} /><input className="input has-icon" placeholder="Search descriptions" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search statement" /></div></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Description</th><th className="r">Money in</th><th className="r">Money out</th><th>Check</th></tr></thead>
            <tbody>{lines.slice(0, limit).map((b) => (
              <tr key={b.id}><td className="small">{shortDate(b.date)}</td><td className="small">{b.description}</td>
                <td className="r num">{b.amount > 0 ? naira(b.amount) : ""}</td><td className="r num">{b.amount < 0 ? naira(-b.amount) : ""}</td>
                <td>{flagged.has(b.id) ? <span className="badge warn">Not in books</span> : <span className="badge ok">Matched</span>}</td></tr>
            ))}</tbody>
          </table>
        </div>
        {lines.length > limit && <div style={{ padding: 14, textAlign: "center" }}><button className="btn" onClick={() => setLimit(limit + 200)}>Show more</button></div>}
      </section>
    </>
  );
}

function UploadModal({ onClose }: { onClose: () => void }) {
  const { addBankLines, toast } = useStore();
  const ref = useRef<HTMLInputElement>(null);
  const [res, setRes] = useState<StatementResult | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const onFile = async (f: File) => {
    setError(""); setName(f.name);
    try { setRes(readStatement(await f.text())); } catch (e) { setRes(null); setError((e as Error).message); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title="Upload a bank statement" sub="CSV from your bank or mobile-money app. Lines already uploaded are skipped."
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!res?.lines.length} onClick={() => { addBankLines(res!.lines, `${name}, ${res!.lines.length} lines`); toast(`${res!.lines.length} statement lines added`); onClose(); }}>Add {res?.lines.length ?? ""} lines</button></>}>
      <input ref={ref} type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      <button className="card soft" style={{ width: "100%", padding: 26, borderStyle: "dashed", textAlign: "center" }} onClick={() => ref.current?.click()}>
        <span className="ico blue" style={{ margin: "0 auto 10px", width: 44, height: 44 }}><FileCsv size={22} /></span>
        <div className="strong">{name || "Choose a CSV file"}</div>
        <div className="small muted">Needs a date column and either an amount column or debit and credit columns.</div>
      </button>
      {error && <div className="notice bad" style={{ marginTop: 14 }}><Warning size={18} />{error}</div>}
      {res && (
        <div style={{ marginTop: 16 }}>
          <div className="notice ok" style={{ marginBottom: 12 }}>Found {res.lines.length} lines{res.skipped ? `, skipped ${res.skipped} without a date or amount` : ""}. Reading dates from "{res.columns.date}", amounts from "{res.columns.amount}".</div>
          <table className="table">
            <thead><tr><th>Date</th><th>Description</th><th className="r">Amount</th></tr></thead>
            <tbody>{res.lines.slice(0, 6).map((l) => <tr key={l.id}><td className="small">{l.date}</td><td className="small">{l.description}</td><td className="r num" style={{ color: l.amount < 0 ? "var(--bad)" : undefined }}>{naira(l.amount)}</td></tr>)}</tbody>
          </table>
          {res.lines.length > 6 && <p className="tiny muted" style={{ marginTop: 6 }}>and {res.lines.length - 6} more</p>}
        </div>
      )}
    </Modal>
  );
}

function Line({ icon, title, line, note, good }: { icon: React.ReactNode; title: string; line: string; note: string; good: boolean }) {
  return (
    <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
      <span className={`ico ${good ? "ok" : "warn"}`}>{icon}</span>
      <div><div className="strong">{title}</div><div className="small">{line}</div><div className="small" style={{ color: good ? "var(--ink-3)" : "var(--warn)" }}>{note}</div></div>
    </div>
  );
}
