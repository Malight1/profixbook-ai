import { useState } from "react";
import { CashRegister, Bank, Sparkle, IdentificationCard, Storefront, Plus, ArrowRight, ArrowLeft, Buildings, UsersThree } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { go } from "../lib/router";
import { Field, MoneyInput } from "../components/kit";

const KINDS = ["Provisions and drinks store", "Supermarket", "Pharmacy", "Fashion and fabrics", "Phones and accessories", "Building materials", "Restaurant or food", "Salon or beauty", "Wholesale distributor", "Other"];

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-side">
        <div className="row" style={{ gap: 12 }}>
          <div className="logo lg"><CashRegister size={22} weight="bold" /></div>
          <div><div style={{ color: "#fff", fontWeight: 700, fontSize: 17 }}>ProfixBook AI</div><div className="small" style={{ color: "var(--nav-dim)" }}>Till, books and a finance team</div></div>
        </div>
        <h1>Run every branch, and prove what you earn.</h1>
        <div className="stack" style={{ gap: 18 }}>
          {[
            [CashRegister, "One till for the whole team", "Cashiers, managers and accountants each see what their role allows."],
            [Bank, "Checked against your bank", "Every transfer, POS and cash deposit matched, so fake alerts and missing cash show up."],
            [Sparkle, "Claude as your finance team", "Weekly briefs, answers to any money question, reminders for customers who owe you."],
            [IdentificationCard, "A Passport lenders trust", "Six months of verified sales turned into a signed summary a bank can check."],
          ].map(([Icon, t, d]: any) => (
            <div key={t} className="point">
              <span className="ico" style={{ background: "rgba(37,99,235,.18)", color: "#93c5fd" }}><Icon size={17} /></span>
              <div><b>{t}</b><span className="small">{d}</span></div>
            </div>
          ))}
        </div>
      </aside>
      <main className="auth-main"><div className="auth-box">{children}</div></main>
    </div>
  );
}

export default function Welcome({ startNew }: { startNew: boolean }) {
  const { businesses, switchBusiness } = useStore();
  const [creating, setCreating] = useState(startNew);
  if (creating) return <AuthLayout><CreateBusiness onCancel={() => { setCreating(false); go(""); }} /></AuthLayout>;
  return (
    <AuthLayout>
      <h1 style={{ fontSize: 26 }}>Welcome</h1>
      <p className="muted" style={{ margin: "6px 0 22px" }}>Choose a business to open, or set up a new one.</p>
      <div className="stack" style={{ gap: 10 }}>
        {businesses.map((b) => {
          const sample = b.base.kind === "sample";
          const name = sample ? "Adaeze Provisions" : b.base.kind === "own" ? b.base.shop.name : "";
          return (
            <button key={b.id} className="pick" onClick={() => { switchBusiness(b.id); go(""); }}>
              <span className="ico blue"><Storefront size={18} weight="fill" /></span>
              <span style={{ flex: 1 }}>
                <span className="strong" style={{ display: "block" }}>{name}</span>
                <span className="tiny muted">{sample ? "Sample shop with six months of records, two branches and a team of five" : `${b.users.length} ${b.users.length === 1 ? "person" : "people"} on the team`}</span>
              </span>
              {sample && <span className="badge blue">Try it</span>}
              <ArrowRight size={16} color="var(--ink-3)" />
            </button>
          );
        })}
        <button className="pick" onClick={() => setCreating(true)}>
          <span className="ico"><Plus size={18} /></span>
          <span style={{ flex: 1 }}><span className="strong" style={{ display: "block" }}>Set up my business</span><span className="tiny muted">Takes about a minute. You can add branches and staff later.</span></span>
          <ArrowRight size={16} color="var(--ink-3)" />
        </button>
      </div>
      <p className="tiny muted" style={{ marginTop: 22 }}>Records are kept on this device in this version.</p>
    </AuthLayout>
  );
}

function CreateBusiness({ onCancel }: { onCancel: () => void }) {
  const { createBusiness } = useStore();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ name: "", kind: KINDS[0], area: "", phone: "", owner: "", ownerPhone: "", openingCash: "", branches: "", pin: "", pin2: "", vat: false });
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }));
  const valid = [f.name.trim().length > 1 && f.owner.trim().length > 1, true, /^\d{4}$/.test(f.pin) && f.pin === f.pin2];

  const finish = () => {
    const extra = f.branches.split(",").map((s) => s.trim()).filter(Boolean);
    createBusiness({
      shop: {
        name: f.name.trim(), owner: f.owner.trim(), kind: f.kind, area: f.area.trim(), phone: f.phone.trim(), openingCash: Number(f.openingCash) || 0, vatRegistered: f.vat,
        accountName: f.name.trim(), branches: [{ id: "b1", name: f.area.trim() || "Main shop" }, ...extra.map((n, i) => ({ id: `b${i + 2}`, name: n }))],
      },
      pin: f.pin, ownerPhone: f.ownerPhone.trim(),
    });
    go("products?new=1&first=1");
  };

  return (
    <>
      <div className="steps" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className={i <= step ? "on" : ""} />)}</div>
      <p className="tiny muted">Step {step + 1} of 3</p>
      {step === 0 && (
        <>
          <h1 style={{ fontSize: 24, margin: "4px 0 18px" }}>Tell us about your business</h1>
          <div className="form-grid">
            <Field label="Business name" full>{(id) => <input id={id} className="input" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Bola Fabrics" data-autofocus />}</Field>
            <Field label="What do you sell?" full>{(id) => <select id={id} className="input" value={f.kind} onChange={(e) => set("kind", e.target.value)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>}</Field>
            <Field label="Your full name">{(id) => <input id={id} className="input" value={f.owner} onChange={(e) => set("owner", e.target.value)} />}</Field>
            <Field label="Your phone">{(id) => <input id={id} className="input" inputMode="tel" value={f.ownerPhone} onChange={(e) => set("ownerPhone", e.target.value)} />}</Field>
            <Field label="Shop location">{(id) => <input id={id} className="input" value={f.area} onChange={(e) => set("area", e.target.value)} placeholder="e.g. Balogun Market" />}</Field>
            <Field label="Shop phone">{(id) => <input id={id} className="input" inputMode="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} />}</Field>
          </div>
        </>
      )}
      {step === 1 && (
        <>
          <h1 style={{ fontSize: 24, margin: "4px 0 18px" }}>Money and branches</h1>
          <div className="stack" style={{ gap: 14 }}>
            <Field label="Cash and bank you have today" help="Count the till and check your bank app. This is your starting balance.">{(id) => <MoneyInput id={id} value={f.openingCash} onChange={(v) => set("openingCash", v)} placeholder="0" autoFocus />}</Field>
            <Field label="Other branches (optional)" help="Separate with commas, for example: Ikeja, Lekki. Leave empty for one shop.">{(id) => <input id={id} className="input" value={f.branches} onChange={(e) => set("branches", e.target.value)} />}</Field>
            <label className="check"><input type="checkbox" checked={f.vat} onChange={(e) => set("vat", e.target.checked)} /><span>We are registered for VAT<br /><span className="tiny muted">Turns on VAT on invoices and the VAT report.</span></span></label>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <h1 style={{ fontSize: 24, margin: "4px 0 6px" }}>Choose your PIN</h1>
          <p className="muted small" style={{ marginBottom: 18 }}>You will use this 4-digit PIN to sign in. Each team member gets their own.</p>
          <div className="form-grid">
            <Field label="PIN">{(id) => <input id={id} className="input num" type="password" inputMode="numeric" maxLength={4} value={f.pin} onChange={(e) => set("pin", e.target.value.replace(/\D/g, ""))} data-autofocus />}</Field>
            <Field label="Type it again" error={f.pin2.length === 4 && f.pin !== f.pin2 ? "PINs do not match" : undefined}>{(id) => <input id={id} className="input num" type="password" inputMode="numeric" maxLength={4} value={f.pin2} onChange={(e) => set("pin2", e.target.value.replace(/\D/g, ""))} />}</Field>
          </div>
          <div className="notice blue" style={{ marginTop: 18 }}><UsersThree size={18} /><span>Next you will add your first products. Invite cashiers and managers from Team whenever you are ready.</span></div>
        </>
      )}
      <div className="row between" style={{ marginTop: 24 }}>
        <button className="btn ghost" onClick={() => (step ? setStep(step - 1) : onCancel())}><ArrowLeft size={15} />{step ? "Back" : "Cancel"}</button>
        {step < 2
          ? <button className="btn primary" disabled={!valid[step]} onClick={() => setStep(step + 1)}>Continue<ArrowRight size={15} /></button>
          : <button className="btn primary" disabled={!valid[2]} onClick={finish}><Buildings size={16} />Create business</button>}
      </div>
    </>
  );
}
