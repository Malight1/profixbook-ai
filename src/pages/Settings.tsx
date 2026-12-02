import { useRef, useState } from "react";
import { Plus, Trash, DownloadSimple, ArrowCounterClockwise, Warning, FloppyDisk } from "@phosphor-icons/react";
import { useStore } from "../lib/store";
import { Field, PageHead, Tabs, useConfirm, download } from "../components/kit";
import type { Shop } from "../engine/types";

export default function Settings() {
  const { ds, business, updateShop, deleteBusiness, resetSample, toast } = useStore();
  const confirm = useConfirm();
  const [tab, setTab] = useState<"business" | "branches" | "money" | "data">("business");
  const [f, setF] = useState<Shop>(ds.shop);
  const [branches, setBranches] = useState(ds.shop.branches);
  const newBranch = useRef<HTMLInputElement>(null);
  const set = (k: keyof Shop, v: any) => setF((x) => ({ ...x, [k]: v }));
  const save = (patch: Partial<Shop>) => { updateShop(patch); toast("Settings saved"); };
  const sample = business?.base.kind === "sample";

  return (
    <>
      <PageHead title="Settings" sub="Business details, branches, receipts and your data." />
      <Tabs value={tab} onChange={setTab} items={[{ id: "business", label: "Business" }, { id: "branches", label: "Branches" }, { id: "money", label: "Receipts, invoices and VAT" }, { id: "data", label: "Your data" }]} />

      {tab === "business" && (
        <section className="card" style={{ maxWidth: 720 }}>
          <div className="form-grid">
            <Field label="Business name">{(id) => <input id={id} className="input" value={f.name} onChange={(e) => set("name", e.target.value)} />}</Field>
            <Field label="Owner">{(id) => <input id={id} className="input" value={f.owner} onChange={(e) => set("owner", e.target.value)} />}</Field>
            <Field label="What you sell">{(id) => <input id={id} className="input" value={f.kind} onChange={(e) => set("kind", e.target.value)} />}</Field>
            <Field label="Location">{(id) => <input id={id} className="input" value={f.area} onChange={(e) => set("area", e.target.value)} />}</Field>
            <Field label="Phone">{(id) => <input id={id} className="input" value={f.phone} onChange={(e) => set("phone", e.target.value)} />}</Field>
          </div>
          <div className="row" style={{ marginTop: 18 }}><button className="btn primary" onClick={() => save({ name: f.name, owner: f.owner, kind: f.kind, area: f.area, phone: f.phone })}><FloppyDisk size={16} />Save</button></div>
        </section>
      )}

      {tab === "branches" && (
        <section className="card" style={{ maxWidth: 620 }}>
          <p className="small muted" style={{ marginBottom: 14 }}>Each sale and expense belongs to a branch. Cashiers work at one branch. Owners and managers can switch between branches at the top of the screen.</p>
          <div className="stack" style={{ gap: 8 }}>
            {branches.map((b, i) => (
              <div key={b.id} className="row" style={{ gap: 8 }}>
                <input className="input" value={b.name} onChange={(e) => setBranches(branches.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} aria-label={`Branch ${i + 1} name`} />
                <button className="icon-btn" disabled={branches.length === 1 || ds.sales.some((s) => s.branchId === b.id)} title={ds.sales.some((s) => s.branchId === b.id) ? "Has sales, so it cannot be removed" : "Remove"} onClick={() => setBranches(branches.filter((_, j) => j !== i))} aria-label={`Remove ${b.name}`}><Trash size={16} /></button>
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 12, gap: 8 }}>
            <input ref={newBranch} className="input" placeholder="New branch name" aria-label="New branch name" />
            <button className="btn" onClick={() => { const n = newBranch.current!.value.trim(); if (n) { setBranches([...branches, { id: `b${Date.now().toString(36)}`, name: n }]); newBranch.current!.value = ""; } }}><Plus size={14} />Add</button>
          </div>
          <div className="row" style={{ marginTop: 18 }}><button className="btn primary" disabled={branches.some((b) => !b.name.trim())} onClick={() => save({ branches })}><FloppyDisk size={16} />Save branches</button></div>
        </section>
      )}

      {tab === "money" && (
        <section className="card" style={{ maxWidth: 720 }}>
          <div className="form-grid">
            <Field label="Bank name" help="Printed on invoices so customers know where to pay.">{(id) => <input id={id} className="input" value={f.bankName} onChange={(e) => set("bankName", e.target.value)} />}</Field>
            <Field label="Account number">{(id) => <input id={id} className="input num" inputMode="numeric" maxLength={10} value={f.accountNumber} onChange={(e) => set("accountNumber", e.target.value.replace(/\D/g, ""))} />}</Field>
            <Field label="Account name" full>{(id) => <input id={id} className="input" value={f.accountName} onChange={(e) => set("accountName", e.target.value)} />}</Field>
            <Field label="Message at the bottom of receipts" full>{(id) => <input id={id} className="input" value={f.receiptFooter} onChange={(e) => set("receiptFooter", e.target.value)} />}</Field>
            <Field label="VAT rate (%)">{(id) => <input id={id} className="input num" inputMode="decimal" value={f.vatRate} onChange={(e) => set("vatRate", Number(e.target.value.replace(/[^\d.]/g, "")) || 0)} />}</Field>
            <div className="field" style={{ justifyContent: "flex-end" }}><label className="check"><input type="checkbox" checked={f.vatRegistered} onChange={(e) => set("vatRegistered", e.target.checked)} />Registered for VAT</label></div>
          </div>
          <div className="row" style={{ marginTop: 18 }}><button className="btn primary" onClick={() => save({ bankName: f.bankName, accountNumber: f.accountNumber, accountName: f.accountName, receiptFooter: f.receiptFooter, vatRate: f.vatRate, vatRegistered: f.vatRegistered })}><FloppyDisk size={16} />Save</button></div>
        </section>
      )}

      {tab === "data" && (
        <div className="stack" style={{ maxWidth: 720, gap: 16 }}>
          <section className="card">
            <h2>Back up your records</h2>
            <p className="small muted" style={{ margin: "4px 0 14px" }}>Download everything entered for this business as one file. Keep it somewhere safe.</p>
            <button className="btn" onClick={() => download(`${ds.shop.name.replace(/\W+/g, "-").toLowerCase()}-backup.json`, JSON.stringify({ exportedAt: new Date().toISOString(), business }, null, 2), "application/json")}><DownloadSimple size={16} />Download backup</button>
          </section>
          {sample && (
            <section className="card">
              <h2>Reset the sample shop</h2>
              <p className="small muted" style={{ margin: "4px 0 14px" }}>Removes everything entered in the sample and puts it back to how it started.</p>
              <button className="btn" onClick={async () => { if (await confirm({ title: "Reset the sample shop?", body: "Sales, products and settings you added to the sample will be removed.", confirm: "Reset", danger: true })) { resetSample(); toast("Sample shop reset"); } }}><ArrowCounterClockwise size={16} />Reset sample</button>
            </section>
          )}
          {!sample && (
            <section className="card" style={{ borderColor: "#fecaca" }}>
              <h2 style={{ color: "var(--bad)" }}>Delete this business</h2>
              <p className="small muted" style={{ margin: "4px 0 14px" }}>Removes the business, its team and all its records from this device. This cannot be undone. Download a backup first.</p>
              <button className="btn danger" onClick={async () => { if (await confirm({ title: `Delete ${ds.shop.name}?`, body: <span className="row" style={{ gap: 8 }}><Warning size={16} color="var(--bad)" />All records for this business will be deleted from this device.</span>, confirm: "Delete forever", danger: true, typeToConfirm: ds.shop.name })) deleteBusiness(business!.id); }}><Trash size={16} />Delete business</button>
            </section>
          )}
        </div>
      )}
    </>
  );
}
