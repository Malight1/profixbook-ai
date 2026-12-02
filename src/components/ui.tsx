import { ArrowsClockwise, Sparkle, Info } from "@phosphor-icons/react";
import type { AIResult } from "../ai/client";
import type { Fact } from "../engine/passport";

/** Header strip for anything Claude wrote, or its offline stand-in. */
export function AITag({ result, onRetry }: { result: AIResult<unknown>; onRetry?: () => void }) {
  if (result.status === "loading") return <span className="ai-tag"><Sparkle size={14} weight="fill" /> Claude is reading your books</span>;
  if (result.status === "live") return <span className="ai-tag"><Sparkle size={14} weight="fill" /> Written by Claude from your records</span>;
  if (result.status === "offline")
    return (
      <span className="row" style={{ gap: 8 }}>
        <span className="ai-tag offline" title={result.reason}><Info size={14} /> Basic summary. The assistant is offline</span>
        {onRetry && <button className="btn ghost sm" onClick={onRetry}><ArrowsClockwise size={14} /> Retry</button>}
      </span>
    );
  return <span className="ai-tag offline">{result.message}</span>;
}

export function Cites({ keys, facts }: { keys: string[]; facts: Fact[] }) {
  if (!keys?.length) return null;
  return (
    <>
      {keys.map((k) => {
        const f = facts.find((x) => x.key === k);
        if (!f) return null;
        return <span key={k} className="cite" title={`${f.label}: ${f.value}`}>{f.value.length > 18 ? f.label.split(" ").slice(0, 2).join(" ") : f.value}</span>;
      })}
    </>
  );
}

export { Lines, PageHead, Empty } from "./kit";
