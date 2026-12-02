import { useEffect, useRef, useState } from "react";
import { PaperPlaneRight, Sparkle, Wrench, Info } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { callAI } from "../ai/client";
import { offlineAsk } from "../ai/offline";
import type { AskAnswer } from "../ai/types";
import { PageHead } from "../components/ui";

const SUGGESTED = [
  "Can I take a ₦1.5m loan at 4% a month for 6 months to stock up for Christmas?",
  "What should I reorder this week, and how much will it cost?",
  "How much profit did I make last month, and what sold best?",
  "Why is my cash lower than my profit says it should be?",
  "Which customers should I stop giving credit to?",
  "Abeg, which product dey give me the most gain?",
];

interface Turn { role: "user" | "assistant"; text: string; trace?: AskAnswer["trace"]; offline?: boolean }

export default function Ask() {
  const { ds, apiBody } = useStore();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const send = async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    setQ("");
    const history = turns.map((t) => ({ role: t.role, text: t.text }));
    setTurns((t) => [...t, { role: "user", text }]);
    setBusy(true);
    const r = await callAI<AskAnswer>("ask", { question: text, history, ...apiBody() });
    if (r.ok) setTurns((t) => [...t, { role: "assistant", text: r.data.answer, trace: r.data.trace }]);
    else {
      const fallback = offlineAsk(text, ds);
      setTurns((t) => [...t, fallback
        ? { role: "assistant", text: fallback.answer, trace: fallback.trace, offline: true }
        : { role: "assistant", text: "The assistant is offline right now, so I can only answer the first two suggested questions. Try one of those.", offline: true }]);
    }
    setBusy(false);
  };

  useEffect(() => {
    const pending = sessionStorage.getItem("pfb-ask");
    if (pending) { sessionStorage.removeItem("pfb-ask"); send(pending); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns, busy]);

  return (
    <>
      <PageHead title="Ask Claude" sub="Ask anything about your shop's money. Claude answers from your own records and shows what it checked." />
      <div className="chat" aria-live="polite">
        {turns.length === 0 && (
          <div className="card flat">
            <h3 style={{ marginBottom: 10 }}>Try asking</h3>
            <div className="stack" style={{ gap: 8 }}>
              {SUGGESTED.map((s) => <button key={s} className="btn" style={{ justifyContent: "flex-start", height: "auto", padding: "10px 14px", whiteSpace: "normal", textAlign: "left" }} onClick={() => send(s)}>{s}</button>)}
            </div>
          </div>
        )}
        {turns.map((t, i) => t.role === "user" ? (
          <div key={i} className="bubble me">{t.text}</div>
        ) : (
          <div key={i} className="bubble">
            <div className={`ai-tag ${t.offline ? "offline" : ""}`} style={{ marginBottom: 6 }}>
              {t.offline ? <><Info size={14} /> Basic answer. The assistant is offline</> : <><Sparkle size={14} weight="fill" /> Claude</>}
            </div>
            <div className="answer">{t.text}</div>
            {t.trace && t.trace.length > 0 && (
              <div className="trace" aria-label="What was checked">
                {t.trace.map((x, j) => <span key={j} className="badge"><Wrench size={11} /> {x.summary}</span>)}
              </div>
            )}
          </div>
        ))}
        {busy && (
          <div className="bubble">
            <div className="ai-tag" style={{ marginBottom: 8 }}><Sparkle size={14} weight="fill" /> Checking your records</div>
            <div className="stack" style={{ gap: 8, width: 320 }}><div className="skeleton" /><div className="skeleton" style={{ width: "70%" }} /></div>
          </div>
        )}
        <div ref={endRef} />
      </div>
      <form className="row" style={{ position: "sticky", bottom: 16, marginTop: 24, background: "var(--bg)", padding: 8, border: "1px solid var(--line)", borderRadius: "var(--radius)", boxShadow: "var(--shadow-lg)" }}
        onSubmit={(e) => { e.preventDefault(); send(q); }}>
        <label htmlFor="q" className="sr-only">Your question</label>
        <input id="q" className="input" style={{ border: 0 }} placeholder="Ask in English or Pidgin" value={q} onChange={(e) => setQ(e.target.value)} disabled={busy} />
        <button className="btn primary" type="submit" disabled={busy || !q.trim()} aria-label="Send"><PaperPlaneRight size={16} weight="fill" /></button>
      </form>
    </>
  );
}
