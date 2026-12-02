// Reusable interface pieces: modal, drawer, confirm dialog, dropdown menu,
// tabs, segmented control, form fields, stats and empty states.

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, CaretUp, CaretDown } from "@phosphor-icons/react";

/* ---------- Modal and drawer ---------- */

function useFocusTrap(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () => [...(el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])].filter((x) => !x.hasAttribute("disabled"));
    const first = el?.querySelector<HTMLElement>("[data-autofocus]") ?? focusables().find((x) => x.tagName !== "BUTTON") ?? focusables()[0];
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      if (e.key === "Tab") {
        const f = focusables();
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; prev?.focus?.(); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

export function Modal({ open, onClose, title, sub, children, footer, size = "", drawer = false, className = "" }: {
  open: boolean; onClose: () => void; title: ReactNode; sub?: ReactNode; children: ReactNode; footer?: ReactNode; size?: "" | "sm" | "lg" | "xl"; drawer?: boolean; className?: string;
}) {
  const ref = useFocusTrap(open, onClose);
  const id = useId();
  if (!open) return null;
  return createPortal(
    <div className={`overlay ${drawer ? "drawer-overlay" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`${drawer ? "drawer" : `modal ${size}`} ${className}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="modal-head">
          <div style={{ minWidth: 0 }}>
            <h2 id={id} style={{ fontSize: 17 }}>{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Confirm dialog (promise based) ---------- */

interface ConfirmOpts { title: string; body?: ReactNode; confirm?: string; danger?: boolean; typeToConfirm?: string }
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOpts | null>(null);
  const [typed, setTyped] = useState("");
  const resolver = useRef<(v: boolean) => void>(() => {});
  const ask = useCallback((o: ConfirmOpts) => new Promise<boolean>((res) => { resolver.current = res; setTyped(""); setOpts(o); }), []);
  const close = (v: boolean) => { resolver.current(v); setOpts(null); };
  const blocked = !!opts?.typeToConfirm && typed.trim() !== opts.typeToConfirm;
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal open={!!opts} onClose={() => close(false)} size="sm" title={opts?.title ?? ""}
        footer={<><button className="btn" onClick={() => close(false)}>Cancel</button><button className={`btn ${opts?.danger ? "danger" : "primary"}`} disabled={blocked} onClick={() => close(true)}>{opts?.confirm ?? "Confirm"}</button></>}>
        {opts?.body && <div className="small" style={{ color: "var(--ink-2)" }}>{opts.body}</div>}
        {opts?.typeToConfirm && (
          <div className="field" style={{ marginTop: 14 }}>
            <label htmlFor="confirm-type">Type <strong>{opts.typeToConfirm}</strong> to confirm</label>
            <input id="confirm-type" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} data-autofocus />
          </div>
        )}
      </Modal>
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

/* ---------- Dropdown menu ---------- */

export function Menu({ trigger, children, align = "left", width }: { trigger: (p: { onClick: () => void; "aria-expanded": boolean; "aria-haspopup": "menu" }) => ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right"; width?: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      {trigger({ onClick: () => setOpen((o) => !o), "aria-expanded": open, "aria-haspopup": "menu" })}
      {open && <div className="menu" role="menu" style={{ [align]: 0, top: "calc(100% + 6px)", width }}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

/* ---------- Small pieces ---------- */

export function PageHead({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode }[] }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((i) => <button key={i.id} role="tab" aria-selected={value === i.id} onClick={() => onChange(i.id)}>{i.label}</button>)}
    </div>
  );
}

export function Seg<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode }[]; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {items.map((i) => <button key={i.id} type="button" aria-pressed={value === i.id} onClick={() => onChange(i.id)}>{i.label}</button>)}
    </div>
  );
}

export function Field({ label, help, error, children, full }: { label: string; help?: ReactNode; error?: string; children: (id: string) => ReactNode; full?: boolean }) {
  const id = useId();
  return (
    <div className={`field ${full ? "full" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <span className="error-text">{error}</span> : help ? <span className="help">{help}</span> : null}
    </div>
  );
}

export function MoneyInput({ id, value, onChange, placeholder, autoFocus }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean }) {
  return (
    <div className="input-wrap">
      <span className="input-prefix">₦</span>
      <input id={id} className="input prefixed num" inputMode="numeric" value={value ? Number(value).toLocaleString("en-NG") : ""} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} data-autofocus={autoFocus ? "" : undefined} />
    </div>
  );
}

export function Stat({ label, value, sub, icon }: { label: ReactNode; value: ReactNode; sub?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-label">{icon}{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="ico blue">{icon}</div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Lines({ n = 3 }: { n?: number }) {
  return <div className="stack" style={{ gap: 10 }}>{Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ width: `${92 - i * 13}%` }} />)}</div>;
}

export function Avatar({ name, size = "", gray }: { name: string; size?: "" | "lg"; gray?: boolean }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <span className={`avatar ${size} ${gray ? "gray" : ""}`} aria-hidden>{initials}</span>;
}

/** Sortable column header state for tables. */
export function useSort<T>(rows: T[], initial: keyof T, dir: "asc" | "desc" = "desc") {
  const [key, setKey] = useState<keyof T>(initial);
  const [d, setD] = useState(dir);
  const sorted = [...rows].sort((a, b) => {
    const x = a[key] as unknown, y = b[key] as unknown;
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""));
    return d === "asc" ? c : -c;
  });
  const Th = ({ k, children, right }: { k: keyof T; children: ReactNode; right?: boolean }) => (
    <th className={right ? "r" : ""} aria-sort={key === k ? (d === "asc" ? "ascending" : "descending") : "none"}>
      <button onClick={() => { if (key === k) setD(d === "asc" ? "desc" : "asc"); else { setKey(k); setD("desc"); } }}>
        {children}{key === k && (d === "asc" ? <CaretUp size={11} weight="bold" /> : <CaretDown size={11} weight="bold" />)}
      </button>
    </th>
  );
  return { sorted, Th };
}

export function download(filename: string, text: string, type = "text/csv") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
