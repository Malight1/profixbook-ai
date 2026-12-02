import { useEffect, useRef, useState } from "react";
import { ArrowLeft, LockKey } from "@phosphor-icons/react";
import { useStore, ROLE_LABEL } from "../lib/store";
import { Avatar } from "../components/kit";
import { AuthLayout } from "./Welcome";

export default function SignIn() {
  const { business, ds, signIn, switchBusiness } = useStore();
  const users = (business?.users ?? []).filter((u) => u.active);
  const [picked, setPicked] = useState<string | null>(users.length === 1 ? users[0].id : null);
  const [digits, setDigits] = useState(["", "", "", ""]);
  const [error, setError] = useState("");
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const sample = business?.base.kind === "sample";
  const u = users.find((x) => x.id === picked);

  useEffect(() => { if (picked) { setDigits(["", "", "", ""]); setError(""); setTimeout(() => refs.current[0]?.focus(), 0); } }, [picked]);

  const type = (i: number, v: string) => {
    const d = v.replace(/\D/g, "").slice(-1);
    const next = [...digits]; next[i] = d; setDigits(next); setError("");
    if (d && i < 3) refs.current[i + 1]?.focus();
    if (next.every(Boolean)) {
      if (!signIn(picked!, next.join(""))) { setError("That PIN is not right. Try again."); setDigits(["", "", "", ""]); setTimeout(() => refs.current[0]?.focus(), 0); }
    }
  };

  return (
    <AuthLayout>
      <button className="btn ghost sm" style={{ marginBottom: 18, marginLeft: -8 }} onClick={() => switchBusiness(null)}><ArrowLeft size={14} />All businesses</button>
      <h1 style={{ fontSize: 24 }}>{ds.shop.name}</h1>
      <p className="muted" style={{ margin: "6px 0 20px" }}>{picked ? "Enter your PIN" : "Who is signing in?"}</p>

      {!picked && (
        <div className="stack" style={{ gap: 8 }}>
          {users.map((x) => (
            <button key={x.id} className="pick" onClick={() => setPicked(x.id)}>
              <Avatar name={x.name} />
              <span style={{ flex: 1 }}>
                <span className="strong" style={{ display: "block" }}>{x.name}</span>
                <span className="tiny muted">{ROLE_LABEL[x.role]}{x.branchId ? `, ${ds.shop.branches.find((b) => b.id === x.branchId)?.name ?? ""}` : ""}</span>
              </span>
              {sample && <span className="tiny muted">PIN {x.pin}</span>}
            </button>
          ))}
        </div>
      )}

      {u && (
        <div className="card" style={{ textAlign: "center", padding: 28 }}>
          <Avatar name={u.name} size="lg" />
          <div className="strong" style={{ marginTop: 10 }}>{u.name}</div>
          <div className="tiny muted" style={{ marginBottom: 18 }}>{ROLE_LABEL[u.role]}</div>
          <div className="pin" role="group" aria-label="4-digit PIN">
            {digits.map((d, i) => (
              <input key={i} ref={(el) => { refs.current[i] = el; }} value={d} type="password" inputMode="numeric" maxLength={1} aria-label={`Digit ${i + 1}`}
                onChange={(e) => type(i, e.target.value)} onKeyDown={(e) => { if (e.key === "Backspace" && !d && i > 0) refs.current[i - 1]?.focus(); }} />
            ))}
          </div>
          {error && <p className="error-text" style={{ marginTop: 12 }} role="alert">{error}</p>}
          {sample && <p className="tiny muted" style={{ marginTop: 14 }}><LockKey size={12} /> Sample PIN: {u.pin}</p>}
          {users.length > 1 && <button className="btn ghost sm" style={{ marginTop: 16 }} onClick={() => setPicked(null)}>Not {u.name.split(" ")[0]}?</button>}
        </div>
      )}
    </AuthLayout>
  );
}
