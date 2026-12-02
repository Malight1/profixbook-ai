import { useEffect, useState } from "react";
import { Plus, DotsThree, PencilSimple, UserMinus, Pause, Play, ShieldCheck } from "@phosphor-icons/react";
import { newId, useStore, ROLE_LABEL, ROLE_HELP } from "../lib/store";
import { useRoute, clearParams } from "../lib/router";
import { Avatar, Field, Menu, Modal, PageHead, useConfirm } from "../components/kit";
import { salesByUser } from "../engine/reports";
import { addDays } from "../engine/dates";
import { naira } from "../engine/format";
import type { Role, User } from "../engine/types";

export default function Team() {
  const { users, ds, user: me, saveUser, removeUser, toast } = useStore();
  const { params } = useRoute();
  const confirm = useConfirm();
  const [edit, setEdit] = useState<User | "new" | null>(params.get("new") ? "new" : null);
  useEffect(() => { if (params.get("new")) setEdit("new"); }, [params]);
  const perf = salesByUser(ds, users, addDays(ds.shop.asOf, -29), ds.shop.asOf);

  return (
    <>
      <PageHead title="Team" sub="Everyone who uses the app, what they can do, and how they are selling.">
        <button className="btn primary" onClick={() => setEdit("new")}><Plus size={16} weight="bold" />Add team member</button>
      </PageHead>
      <div className="grid g-main">
        <section className="card pad-0">
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Name</th><th>Role</th><th className="hide-sm">Branch</th><th className="r">Sales, 30 days</th><th>Status</th><th /></tr></thead>
            <tbody>{users.map((u) => {
              const p = perf.find((x) => x.id === u.id);
              return (
                <tr key={u.id}>
                  <td><div className="row" style={{ gap: 10 }}><Avatar name={u.name} gray={!u.active} /><div><div className="strong">{u.name}{u.id === me!.id && <span className="tiny muted"> (you)</span>}</div><div className="tiny muted">{u.phone}</div></div></div></td>
                  <td><span className={`badge ${u.role === "owner" ? "blue" : ""}`}>{ROLE_LABEL[u.role]}</span></td>
                  <td className="small hide-sm">{u.branchId ? ds.shop.branches.find((b) => b.id === u.branchId)?.name : "All branches"}</td>
                  <td className="r num">{p ? naira(p.revenue) : "-"}<div className="tiny muted">{p ? `${p.count} sales` : ""}</div></td>
                  <td>{u.active ? <span className="badge ok">Active</span> : <span className="badge">Paused</span>}</td>
                  <td className="r">
                    {u.id !== me!.id && (
                      <Menu align="right" trigger={(pp) => <button className="icon-btn" aria-label={`Actions for ${u.name}`} {...pp}><DotsThree size={20} weight="bold" /></button>}>
                        {(close) => (
                          <>
                            <button className="menu-item" onClick={() => { close(); setEdit(u); }}><PencilSimple size={16} />Edit</button>
                            <button className="menu-item" onClick={() => { close(); saveUser({ ...u, active: !u.active }, false); toast(u.active ? `${u.name} paused` : `${u.name} can sign in again`); }}>{u.active ? <Pause size={16} /> : <Play size={16} />}{u.active ? "Pause access" : "Restore access"}</button>
                            <div className="menu-sep" />
                            <button className="menu-item danger" onClick={async () => { close(); if (await confirm({ title: `Remove ${u.name}?`, body: "They will not be able to sign in. Their past sales stay in your records.", confirm: "Remove", danger: true })) { removeUser(u.id); toast(`${u.name} removed`); } }}><UserMinus size={16} />Remove</button>
                          </>
                        )}
                      </Menu>
                    )}
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </section>
        <section className="card">
          <div className="row" style={{ gap: 8, marginBottom: 12 }}><ShieldCheck size={18} color="var(--blue)" /><h2>What each role can do</h2></div>
          {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
            <div key={r} style={{ padding: "8px 0", borderTop: "1px solid var(--line)" }}><div className="strong small">{ROLE_LABEL[r]}</div><div className="tiny muted">{ROLE_HELP[r]}</div></div>
          ))}
        </section>
      </div>
      {edit && <UserModal user={edit === "new" ? null : edit} onClose={() => { setEdit(null); clearParams(); }} />}
    </>
  );
}

function UserModal({ user, onClose }: { user: User | null; onClose: () => void }) {
  const { ds, users, saveUser, toast } = useStore();
  const [f, setF] = useState({ name: user?.name ?? "", phone: user?.phone ?? "", role: user?.role ?? ("cashier" as Role), branchId: user?.branchId ?? ds.shop.branches[0]?.id ?? "", pin: user?.pin ?? "" });
  const pinTaken = users.some((u) => u.id !== user?.id && u.pin === f.pin);
  const valid = f.name.trim().length > 1 && /^\d{4}$/.test(f.pin) && !pinTaken;
  return (
    <Modal open onClose={onClose} title={user ? `Edit ${user.name}` : "Add a team member"} sub="They sign in on this device with their own PIN."
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!valid} onClick={() => {
        saveUser({ id: user?.id ?? newId("U"), name: f.name.trim(), phone: f.phone.trim(), role: f.role, branchId: f.role === "cashier" ? f.branchId : undefined, pin: f.pin, active: user?.active ?? true }, !user);
        toast(user ? "Saved" : `${f.name.trim()} added. Share their PIN with them.`); onClose();
      }}>{user ? "Save" : "Add"}</button></>}>
      <div className="form-grid">
        <Field label="Full name">{(id) => <input id={id} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-autofocus />}</Field>
        <Field label="Phone">{(id) => <input id={id} className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />}</Field>
        <div className="field full">
          <span className="label">Role</span>
          <div className="grid g-2" style={{ gap: 8 }}>
            {(["cashier", "manager", "accountant", "owner"] as Role[]).map((r) => (
              <button key={r} type="button" className="pick" aria-pressed={f.role === r} onClick={() => setF({ ...f, role: r })} style={{ padding: 10 }}>
                <span><span className="strong small" style={{ display: "block" }}>{ROLE_LABEL[r]}</span><span className="tiny muted">{ROLE_HELP[r]}</span></span>
              </button>
            ))}
          </div>
        </div>
        {f.role === "cashier" && ds.shop.branches.length > 1 && (
          <Field label="Works at">{(id) => <select id={id} className="input" value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}>{ds.shop.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}</Field>
        )}
        <Field label="4-digit PIN" error={pinTaken ? "Someone else already uses this PIN" : undefined} help="Give it to them privately.">{(id) => <input id={id} className="input num" inputMode="numeric" maxLength={4} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, "") })} />}</Field>
      </div>
    </Modal>
  );
}
