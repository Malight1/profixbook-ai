import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MagnifyingGlass, Lightning, Package, User, ArrowRight } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { go } from "../lib/router";
import { naira } from "../engine/format";
import type { RouteDef } from "../App";

interface Item { id: string; label: string; hint?: string; icon: React.ReactNode; group: string; run: () => void }

export function CommandPalette({ open, onClose, routes }: { open: boolean; onClose: () => void; routes: RouteDef[] }) {
  const { ds, can } = useStore();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setQ(""); setActive(0); setTimeout(() => inputRef.current?.focus(), 0); } }, [open]);

  const items = useMemo<Item[]>(() => {
    const actions: Item[] = [
      can("sell") && { id: "a-sale", label: "New sale", hint: "Open the till", group: "Actions", icon: <Lightning size={16} />, run: () => go("till") },
      can("invoices") && { id: "a-inv", label: "New invoice", group: "Actions", icon: <Lightning size={16} />, run: () => go("invoices?new=1") },
      can("stock") && { id: "a-prod", label: "Add a product", group: "Actions", icon: <Lightning size={16} />, run: () => go("products?new=1") },
      can("stock") && { id: "a-restock", label: "Restock a product", group: "Actions", icon: <Lightning size={16} />, run: () => go("products?filter=low") },
      can("expenses") && { id: "a-exp", label: "Record an expense", group: "Actions", icon: <Lightning size={16} />, run: () => go("expenses?new=1") },
      can("customers") && { id: "a-cust", label: "Add a customer", group: "Actions", icon: <Lightning size={16} />, run: () => go("customers?new=1") },
      can("bank") && { id: "a-bank", label: "Upload a bank statement", group: "Actions", icon: <Lightning size={16} />, run: () => go("bank?upload=1") },
      can("team") && { id: "a-team", label: "Invite a team member", group: "Actions", icon: <Lightning size={16} />, run: () => go("team?new=1") },
    ].filter(Boolean) as Item[];
    const pages: Item[] = routes.map((r) => ({ id: `p-${r.path}`, label: r.label, group: "Go to", icon: <r.icon size={16} />, run: () => go(r.path) }));
    const needle = q.trim().toLowerCase();
    const products: Item[] = needle && can("stock") ? ds.products.filter((p) => !p.archived && p.name.toLowerCase().includes(needle)).slice(0, 5).map((p) => ({
      id: `pr-${p.id}`, label: p.name, hint: `${naira(p.price)}, ${p.stock} in stock`, group: "Products", icon: <Package size={16} />, run: () => go(`products?q=${encodeURIComponent(p.name)}`),
    })) : [];
    const customers: Item[] = needle && can("customers") ? ds.customers.filter((c) => c.name.toLowerCase().includes(needle) || c.phone.replace(/\D/g, "").includes(needle.replace(/\D/g, "") || "x")).slice(0, 5).map((c) => ({
      id: `cu-${c.id}`, label: c.name, hint: c.phone, group: "Customers", icon: <User size={16} />, run: () => go(`customers?id=${c.id}`),
    })) : [];
    const all = [...actions, ...pages];
    const filtered = needle ? all.filter((i) => i.label.toLowerCase().includes(needle)) : all;
    const ask: Item[] = needle && can("ask") ? [{ id: "ask", label: `Ask Claude: "${q.trim()}"`, group: "Claude", icon: <ArrowRight size={16} />, run: () => { sessionStorage.setItem("pfb-ask", q.trim()); go("ask"); } }] : [];
    return [...filtered, ...products, ...customers, ...ask];
  }, [q, ds, routes]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;
  const run = (i: Item) => { onClose(); i.run(); };
  let lastGroup = "";
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal palette" role="dialog" aria-modal="true" aria-label="Search and quick actions"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          if (e.key === "Enter" && items[active]) run(items[active]);
        }}>
        <div style={{ position: "relative" }}>
          <MagnifyingGlass size={18} style={{ position: "absolute", left: 16, top: 17, color: "var(--ink-4)" }} />
          <input ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} placeholder="Search pages, products, customers, or ask Claude" aria-label="Search" />
        </div>
        <div className="list" role="listbox">
          {items.length === 0 && <div className="small muted" style={{ padding: 14 }}>No matches.</div>}
          {items.map((i, idx) => {
            const header = i.group !== lastGroup ? <div className="menu-label" key={`g-${i.group}`}>{i.group}</div> : null;
            lastGroup = i.group;
            return (
              <div key={i.id}>
                {header}
                <button role="option" aria-selected={idx === active} className={`menu-item ${idx === active ? "active" : ""}`} onMouseEnter={() => setActive(idx)} onClick={() => run(i)}>
                  {i.icon}<span style={{ flex: 1 }}>{i.label}</span>{i.hint && <span className="tiny muted">{i.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
