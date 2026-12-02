// Calls the Claude routes. If the assistant can't be reached, callers fall
// back to a basic summary built by the finance engine and label it as such.

import { useEffect, useState } from "react";
import { useStore } from "../lib/store";

export type AIResult<T> =
  | { status: "loading" }
  | { status: "live"; data: T }
  | { status: "offline"; data: T; reason: string }
  | { status: "error"; message: string };

export async function callAI<T>(route: string, body: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; reason: string; message: string }> {
  try {
    const res = await fetch(`/api/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, reason: json.error ?? `http_${res.status}`, message: json.message ?? "The assistant is not available." };
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, reason: "network", message: "No connection to the assistant." };
  }
}


/**
 * Load an AI write-up once per data version. `offline` builds the fallback
 * from engine numbers when the assistant can't be reached.
 */
export function useAI<T>(route: string, extra: Record<string, unknown>, offline: () => T, enabled = true): [AIResult<T>, () => void] {
  const { apiBody, version, aiMemo } = useStore();
  const key = `${route}|${version}|${JSON.stringify(extra)}`;
  const [state, setState] = useState<AIResult<T>>(() => (aiMemo.get(key) as AIResult<T>) ?? { status: "loading" });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const cached = aiMemo.get(key) as AIResult<T> | undefined;
    if (cached && nonce === 0) { setState(cached); return; }
    let alive = true;
    setState({ status: "loading" });
    callAI<T>(route, { ...extra, ...apiBody() }).then((r) => {
      const next: AIResult<T> = r.ok ? { status: "live", data: r.data } : { status: "offline", data: offline(), reason: r.message };
      aiMemo.set(key, next);
      if (alive) setState(next);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce, enabled]);

  return [state, () => { aiMemo.delete(key); setNonce((n) => n + 1); }];
}
