import { useEffect, useMemo, useState, type ComponentType } from "react";
import {
  SquaresFour, CashRegister, Receipt, FileText, Package, UsersThree, Wallet, Bank, ChartBar, ChartLineUp,
  IdentificationCard, ChatCircleText, UserGear, ClockCounterClockwise, GearSix, MagnifyingGlass, Bell, List,
  CaretDown, Storefront, Plus, Check, SignOut, ArrowsLeftRight, Warning, UserCircle, Buildings,
} from "@phosphor-icons/react";
import { StoreProvider, useStore, ROLE_LABEL, type Perm } from "./lib/store";
import { useRoute, go } from "./lib/router";
import { ConfirmProvider, Menu, Avatar } from "./components/kit";
import { CommandPalette } from "./components/CommandPalette";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { stockSummary } from "./engine/inventory";
import { invoiceState } from "./engine/invoices";
import { naira } from "./engine/format";
import Dashboard from "./pages/Dashboard";
import Till from "./pages/Till";
import Sales from "./pages/Sales";
import Invoices from "./pages/Invoices";
import Products from "./pages/Products";
import Customers from "./pages/Customers";
import Expenses from "./pages/Expenses";
import BankCheck from "./pages/BankCheck";
import Reports from "./pages/Reports";
import Plan from "./pages/Plan";
import Passport from "./pages/Passport";
import Ask from "./pages/Ask";
import Team from "./pages/Team";
import ActivityPage from "./pages/Activity";
import Settings from "./pages/Settings";
import Lender from "./pages/Lender";
import Welcome from "./pages/Welcome";
import SignIn from "./pages/SignIn";

export interface RouteDef { path: string; label: string; icon: ComponentType<any>; page: ComponentType; perm?: Perm; group: string }

export const ROUTES: RouteDef[] = [
  { path: "", label: "Dashboard", icon: SquaresFour, page: Dashboard, group: "Overview", perm: "viewProfit" },
  { path: "till", label: "Till", icon: CashRegister, page: Till, perm: "sell", group: "Sell" },
  { path: "sales", label: "Sales", icon: Receipt, page: Sales, group: "Sell" },
  { path: "invoices", label: "Invoices", icon: FileText, page: Invoices, perm: "invoices", group: "Sell" },
  { path: "products", label: "Products and stock", icon: Package, page: Products, perm: "stock", group: "Stock and people" },
  { path: "customers", label: "Customers", icon: UsersThree, page: Customers, perm: "customers", group: "Stock and people" },
  { path: "expenses", label: "Expenses", icon: Wallet, page: Expenses, perm: "expenses", group: "Money" },
  { path: "bank", label: "Bank check", icon: Bank, page: BankCheck, perm: "bank", group: "Money" },
  { path: "reports", label: "Reports", icon: ChartBar, page: Reports, perm: "reports", group: "Money" },
  { path: "plan", label: "Plan ahead", icon: ChartLineUp, page: Plan, perm: "plan", group: "Money" },
  { path: "passport", label: "Financial Passport", icon: IdentificationCard, page: Passport, perm: "passport", group: "Grow with Claude" },
  { path: "ask", label: "Ask Claude", icon: ChatCircleText, page: Ask, perm: "ask", group: "Grow with Claude" },
  { path: "team", label: "Team", icon: UserGear, page: Team, perm: "team", group: "Manage" },
  { path: "activity", label: "Activity", icon: ClockCounterClockwise, page: ActivityPage, perm: "activity", group: "Manage" },
  { path: "settings", label: "Settings", icon: GearSix, page: Settings, perm: "settings", group: "Manage" },
];

function useAlerts() {
  const { ds, rec, owed, can } = useStore();
  return useMemo(() => {
    const out: { id: string; tone: "bad" | "warn"; title: string; detail: string; to: string }[] = [];
    if (can("stock")) {
      const low = stockSummary(ds).low;
      if (low.length) out.push({ id: "stock", tone: "warn", title: `${low.length} products running low`, detail: low.slice(0, 3).map((p) => p.name).join(", "), to: "products?filter=low" });
    }
    if (can("bank")) {
      const serious = rec.issues.filter((i) => i.kind !== "not_in_books");
      if (serious.length) out.push({ id: "bank", tone: "bad", title: `${serious.length} problems in the bank check`, detail: serious[0].title, to: "bank" });
    }
    if (can("invoices")) {
      const overdue = ds.invoices.filter((i) => invoiceState(ds, i).status === "overdue");
      if (overdue.length) out.push({ id: "inv", tone: "bad", title: `${overdue.length} overdue invoices`, detail: overdue.map((i) => i.number).join(", "), to: "invoices" });
    }
    if (can("customers")) {
      const high = owed.filter((d) => d.risk === "high");
      if (high.length) out.push({ id: "debt", tone: "warn", title: `${high.length} customers over 60 days late`, detail: high.map((d) => `${d.name} ${naira(d.balance)}`).join(", "), to: "customers?filter=risk" });
    }
    return out;
  }, [ds, rec, owed]); // eslint-disable-line react-hooks/exhaustive-deps
}

function Shell() {
  const store = useStore();
  const { business, user, ds, can, businesses, branchId, setBranch, switchBusiness, signOut } = store;
  const { path } = useRoute();
  const [navOpen, setNavOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const alerts = useAlerts();
  const allowed = ROUTES.filter((r) => !r.perm || can(r.perm));
  const home = can("viewProfit") ? "" : "till";
  const route = allowed.find((r) => r.path === path.split("/")[0]) ?? allowed.find((r) => r.path === home) ?? allowed[0];
  const Page = route.page;

  useEffect(() => { document.title = `${route.label} | ${ds.shop.name}`; setNavOpen(false); }, [route.label, ds.shop.name]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const groups = [...new Set(allowed.map((r) => r.group))];
  const multiBranch = ds.shop.branches.length > 1;
  const branchName = branchId ? ds.shop.branches.find((b) => b.id === branchId)?.name : "All branches";
  const badge = (p: string) => (p === "bank" ? alerts.find((a) => a.id === "bank") : p === "products" ? alerts.find((a) => a.id === "stock") : undefined);

  return (
    <div className="shell">
      <aside className={`side ${navOpen ? "open" : ""}`} aria-label="Main">
        <div className="side-brand">
          <div className="logo"><CashRegister size={18} weight="bold" /></div>
          <div><b>ProfixBook AI</b><span>Till, books and a finance team</span></div>
        </div>
        {groups.map((g) => (
          <div key={g} className="nav-group">
            <div className="nav-label">{g}</div>
            {allowed.filter((r) => r.group === g).map((r) => {
              const b = badge(r.path);
              return (
                <a key={r.path} href={`#/${r.path}`} className="nav-item" aria-current={r === route ? "page" : undefined}>
                  <r.icon size={18} weight={r === route ? "fill" : "regular"} />{r.label}
                  {b && <span className="badge-count">{b.title.split(" ")[0]}</span>}
                </a>
              );
            })}
          </div>
        ))}
        <div className="side-foot">Signed in as {user!.name.split(" ")[0]}, {ROLE_LABEL[user!.role].toLowerCase()}</div>
      </aside>
      {navOpen && <div className="overlay mobile-only" style={{ zIndex: 65 }} onClick={() => setNavOpen(false)} />}

      <div className="main">
        <header className="topbar">
          <button className="icon-btn mobile-only" onClick={() => setNavOpen(true)} aria-label="Open menu"><List size={20} /></button>
          <Menu width={300} trigger={(p) => (
            <button className="btn ghost" style={{ padding: "0 8px", maxWidth: 260 }} {...p}>
              <span className="avatar" style={{ borderRadius: 8, width: 28, height: 28 }}><Storefront size={15} weight="fill" /></span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{ds.shop.name}</span><CaretDown size={13} />
            </button>
          )}>
            {(close) => (
              <>
                <div className="menu-label">Your businesses</div>
                {businesses.map((b) => {
                  const name = b.base.kind === "sample" ? "Adaeze Provisions" : b.base.shop.name;
                  return (
                    <button key={b.id} className="menu-item" onClick={() => { close(); switchBusiness(b.id); go(""); }}>
                      <Buildings size={16} /><span style={{ flex: 1 }}>{name}{b.base.kind === "sample" && <span className="tiny muted"> (sample)</span>}</span>
                      {b.id === business!.id && <Check size={14} color="var(--blue)" weight="bold" />}
                    </button>
                  );
                })}
                <div className="menu-sep" />
                <button className="menu-item" onClick={() => { close(); switchBusiness(null); setTimeout(() => go("new"), 0); }}><Plus size={16} />Add a business</button>
              </>
            )}
          </Menu>
          {multiBranch && user!.role !== "cashier" && (
            <Menu trigger={(p) => <button className="btn ghost hide-sm" {...p}><ArrowsLeftRight size={15} />{branchName}<CaretDown size={13} /></button>}>
              {(close) => (
                <>
                  <div className="menu-label">Show figures for</div>
                  {[{ id: null as string | null, name: "All branches" }, ...ds.shop.branches].map((b) => (
                    <button key={b.id ?? "all"} className="menu-item" onClick={() => { setBranch(b.id); close(); }}>
                      <span style={{ flex: 1 }}>{b.name}</span>{branchId === b.id && <Check size={14} color="var(--blue)" weight="bold" />}
                    </button>
                  ))}
                </>
              )}
            </Menu>
          )}
          <div className="grow" />
          <button className="search-btn" onClick={() => setPalette(true)} aria-label="Search and quick actions">
            <MagnifyingGlass size={16} /><span className="label-text">Search or jump to</span><span className="kbd hide-sm">Ctrl K</span>
          </button>
          <Menu align="right" width={340} trigger={(p) => (
            <button className="icon-btn" aria-label={`Alerts, ${alerts.length}`} {...p}><Bell size={19} />{alerts.length > 0 && <span className="dot" />}</button>
          )}>
            {(close) => (
              <>
                <div className="menu-label">Needs attention</div>
                {alerts.length === 0 && <div className="small muted" style={{ padding: "8px 10px" }}>Nothing needs you right now.</div>}
                {alerts.map((a) => (
                  <button key={a.id} className="menu-item" style={{ alignItems: "flex-start" }} onClick={() => { close(); go(a.to); }}>
                    <span className={`ico ${a.tone}`} style={{ width: 28, height: 28 }}><Warning size={14} /></span>
                    <span><span className="strong" style={{ display: "block", color: "var(--ink)" }}>{a.title}</span><span className="tiny muted">{a.detail}</span></span>
                  </button>
                ))}
              </>
            )}
          </Menu>
          <Menu align="right" width={240} trigger={(p) => <button className="icon-btn" style={{ width: "auto", padding: "0 4px" }} aria-label="Account" {...p}><Avatar name={user!.name} /></button>}>
            {(close) => (
              <>
                <div style={{ padding: "8px 10px" }}>
                  <div className="strong">{user!.name}</div>
                  <div className="tiny muted">{ROLE_LABEL[user!.role]}{user!.branchId ? `, ${ds.shop.branches.find((b) => b.id === user!.branchId)?.name}` : ""}</div>
                </div>
                <div className="menu-sep" />
                {can("settings") && <button className="menu-item" onClick={() => { close(); go("settings"); }}><GearSix size={16} />Settings</button>}
                <button className="menu-item" onClick={() => { close(); signOut(); }}><UserCircle size={16} />Switch user</button>
                <button className="menu-item danger" onClick={() => { close(); signOut(); switchBusiness(null); }}><SignOut size={16} />Sign out</button>
              </>
            )}
          </Menu>
        </header>
        <main className="page" id="main"><ErrorBoundary resetKey={route.path}><Page /></ErrorBoundary></main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} routes={allowed} />
    </div>
  );
}

function Gate() {
  const { business, user } = useStore();
  const { path } = useRoute();
  if (!business) return <Welcome startNew={path === "new"} />;
  if (!user) return <SignIn />;
  return <Shell />;
}

export default function App() {
  const { path } = useRoute();
  if (path.startsWith("lender/")) return <Lender payload={path.slice(7)} />;
  return (
    <StoreProvider>
      <ConfirmProvider>
        <Gate />
      </ConfirmProvider>
    </StoreProvider>
  );
}
