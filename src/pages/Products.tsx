import { useEffect, useMemo, useState } from "react";
import { Plus, MagnifyingGlass, DotsThree, PencilSimple, ArrowCircleDown, Archive, DownloadSimple, ClipboardText, Package, Copy, Sparkle } from "@phosphor-icons/react";
import { newId, useStore } from "../lib/store";
import { useRoute, clearParams } from "../lib/router";
import { Field, Menu, Modal, MoneyInput, PageHead, Seg, Stat, useConfirm, useSort, download, Empty } from "../components/kit";
import { stockRows, stockSummary, type StockRow } from "../engine/inventory";
import { naira } from "../engine/format";
import { toCsv } from "../engine/csv";
import type { Product } from "../engine/types";

const STATUS: Record<StockRow["status"], [string, string]> = { out: ["Out of stock", "bad"], low: ["Reorder", "warn"], ok: ["In stock", "ok"], slow: ["Not selling", ""] };

export default function Products() {
  const { ds, archiveProduct, toast } = useStore();
  const { params } = useRoute();
  const confirm = useConfirm();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [filter, setFilter] = useState<"all" | "low" | "slow">((params.get("filter") as any) ?? "all");
  const [cat, setCat] = useState("All");
  const [edit, setEdit] = useState<Product | "new" | null>(params.get("new") ? "new" : null);
  const [restock, setRestock] = useState<StockRow | null>(null);
  const [reorder, setReorder] = useState(false);
  const firstRun = params.get("first") === "1";
  useEffect(() => { if (params.get("new")) setEdit("new"); if (params.get("filter")) setFilter(params.get("filter") as any); if (params.get("q")) setQ(params.get("q")!); }, [params]);

  const rows = useMemo(() => stockRows(ds), [ds]);
  const summary = stockSummary(ds);
  const cats = ["All", ...new Set(rows.map((r) => r.category))];
  const filtered = rows.filter((r) =>
    (filter === "all" || (filter === "low" ? r.status === "low" || r.status === "out" : r.status === "slow")) &&
    (cat === "All" || r.category === cat) && (r.name.toLowerCase().includes(q.toLowerCase()) || (r.sku ?? "").toLowerCase().includes(q.toLowerCase())));
  const { sorted, Th } = useSort(filtered, "soldLast30");

  const exportCsv = () => download("stock.csv", toCsv([["Code", "Product", "Category", "Price", "Cost", "Stock", "Sold (30 days)", "Days left", "Value at cost"], ...rows.map((r) => [r.sku ?? "", r.name, r.category, r.price, r.cost, r.stock, r.soldLast30, r.daysCover ?? "", r.costValue])]));

  return (
    <>
      <PageHead title="Products and stock" sub="Prices, stock levels and what to reorder.">
        <button className="btn" onClick={exportCsv} disabled={!rows.length}><DownloadSimple size={16} />Export</button>
        <button className="btn" onClick={() => setReorder(true)} disabled={!summary.low.length}><ClipboardText size={16} />Reorder list{summary.low.length ? ` (${summary.low.length})` : ""}</button>
        <button className="btn primary" onClick={() => setEdit("new")}><Plus size={16} weight="bold" />Add product</button>
      </PageHead>

      {firstRun && rows.length === 0 && <div className="notice blue" style={{ marginBottom: 16 }}><Sparkle size={18} /><span>Welcome. Add a few of the things you sell to get started. You can always add more later.</span></div>}

      <div className="grid g-4" style={{ marginBottom: 16 }}>
        <Stat label="Products" value={summary.products} sub={`${summary.units.toLocaleString()} units on the shelf`} />
        <Stat label="Stock value at cost" value={naira(summary.costValue)} sub="What you paid" />
        <Stat label="Stock value at price" value={naira(summary.retailValue)} sub={`${naira(summary.retailValue - summary.costValue)} profit if all sold`} />
        <Stat label="Need reordering" value={summary.low.length} sub={summary.slow.length ? `${summary.slow.length} not selling in 30 days` : "Everything else is moving"} />
      </div>

      <section className="card pad-0">
        <div className="toolbar">
          <div className="input-wrap"><MagnifyingGlass size={16} /><input className="input has-icon" placeholder="Search name or code" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" /></div>
          <Seg label="Filter" value={filter} onChange={(v) => { setFilter(v); clearParams(); }} items={[{ id: "all", label: "All" }, { id: "low", label: "Reorder" }, { id: "slow", label: "Not selling" }]} />
          <select className="input" style={{ width: "auto" }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">{cats.map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        {rows.length === 0 ? <Empty icon={<Package size={22} />} title="No products yet" action={<button className="btn primary" onClick={() => setEdit("new")}><Plus size={16} />Add your first product</button>}>Add the things you sell, with what you pay and what you charge.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><Th k="name">Product</Th><Th k="price" right>Price</Th><Th k="marginPct" right>Margin</Th><Th k="stock" right>Stock</Th><Th k="soldLast30" right>Sold, 30 days</Th><Th k="daysCover" right>Days left</Th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.id}>
                    <td><div className="strong">{r.name}</div><div className="tiny muted">{r.sku ? `${r.sku}, ` : ""}{r.category}</div></td>
                    <td className="r num">{naira(r.price)}<div className="tiny muted">cost {naira(r.cost)}</div></td>
                    <td className="r num">{r.marginPct}%</td>
                    <td className="r num strong">{r.stock}</td>
                    <td className="r num">{r.soldLast30}</td>
                    <td className="r num">{r.daysCover ?? "-"}</td>
                    <td><span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span></td>
                    <td className="r">
                      <Menu align="right" trigger={(p) => <button className="icon-btn" aria-label={`Actions for ${r.name}`} {...p}><DotsThree size={20} weight="bold" /></button>}>
                        {(close) => (
                          <>
                            <button className="menu-item" onClick={() => { close(); setRestock(r); }}><ArrowCircleDown size={16} />Restock</button>
                            <button className="menu-item" onClick={() => { close(); setEdit(ds.products.find((p) => p.id === r.id)!); }}><PencilSimple size={16} />Edit</button>
                            <div className="menu-sep" />
                            <button className="menu-item danger" onClick={async () => { close(); if (await confirm({ title: `Archive ${r.name}?`, body: "It disappears from the till and stock list. Past sales keep it.", confirm: "Archive", danger: true })) { archiveProduct(r.id); toast(`${r.name} archived`); } }}><Archive size={16} />Archive</button>
                          </>
                        )}
                      </Menu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {edit && <ProductModal product={edit === "new" ? null : edit} onClose={() => { setEdit(null); clearParams(); }} />}
      {restock && <RestockModal row={restock} onClose={() => setRestock(null)} />}
      <ReorderModal open={reorder} onClose={() => setReorder(false)} rows={summary.low} />
    </>
  );
}

function ProductModal({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const { ds, upsertProduct, toast } = useStore();
  const isNew = !product;
  const cats = [...new Set(ds.products.map((p) => p.category))];
  const [f, setF] = useState({
    name: product?.name ?? "", category: product?.category ?? (cats[0] ?? "General"), sku: product?.sku ?? "",
    price: String(product?.price ?? ""), cost: String(product?.cost ?? ""), stock: String(product?.stock ?? ""), reorderLevel: String(product?.reorderLevel ?? 5),
  });
  const [another, setAnother] = useState(false);
  const price = Number(f.price), cost = Number(f.cost);
  const margin = price ? Math.round(((price - cost) / price) * 1000) / 10 : 0;
  const valid = f.name.trim().length > 1 && price > 0 && cost >= 0;
  const save = () => {
    const p: Product = {
      id: product?.id ?? newId("P"), name: f.name.trim(), category: f.category.trim() || "General", sku: f.sku.trim() || undefined,
      price, cost, reorderLevel: Number(f.reorderLevel) || 0,
      stock: isNew ? Number(f.stock) || 0 : product!.stock, // current stock; the store keeps restocks and sales separate
    };
    upsertProduct(p, isNew);
    toast(isNew ? `${p.name} added` : `${p.name} saved`);
    if (another && isNew) setF({ ...f, name: "", sku: "", price: "", cost: "", stock: "" });
    else onClose();
  };
  return (
    <Modal open onClose={onClose} title={isNew ? "Add a product" : `Edit ${product!.name}`}
      footer={<>
        {isNew && <label className="check" style={{ marginRight: "auto" }}><input type="checkbox" checked={another} onChange={(e) => setAnother(e.target.checked)} />Add another after this</label>}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!valid} onClick={save}>{isNew ? "Add product" : "Save changes"}</button>
      </>}>
      <div className="form-grid">
        <Field label="Product name" full>{(id) => <input id={id} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Rice 5kg bag" data-autofocus />}</Field>
        <Field label="Category">{(id) => <><input id={id} className="input" list="cats" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /><datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></>}</Field>
        <Field label="Code or barcode (optional)">{(id) => <input id={id} className="input" value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />}</Field>
        <Field label="Selling price">{(id) => <MoneyInput id={id} value={f.price} onChange={(v) => setF({ ...f, price: v })} />}</Field>
        <Field label="What you pay" help={price > 0 ? `Margin ${margin}%` : undefined} error={price > 0 && cost > price ? "Cost is higher than the price" : undefined}>{(id) => <MoneyInput id={id} value={f.cost} onChange={(v) => setF({ ...f, cost: v })} />}</Field>
        {isNew && <Field label="Stock on hand now">{(id) => <input id={id} className="input num" inputMode="numeric" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value.replace(/\D/g, "") })} />}</Field>}
        <Field label="Reorder when stock reaches">{(id) => <input id={id} className="input num" inputMode="numeric" value={f.reorderLevel} onChange={(e) => setF({ ...f, reorderLevel: e.target.value.replace(/\D/g, "") })} />}</Field>
      </div>
    </Modal>
  );
}

function RestockModal({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const { restock, toast } = useStore();
  const [qty, setQty] = useState(String(row.suggestedOrder || ""));
  const [cost, setCost] = useState(String(row.cost));
  const [supplier, setSupplier] = useState("");
  const [paidFrom, setPaidFrom] = useState<"cash" | "bank">("bank");
  const n = Number(qty), c = Number(cost);
  return (
    <Modal open onClose={onClose} title={`Restock ${row.name}`} sub={`${row.stock} in stock now. Sells about ${row.perDay} a day.`}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!(n > 0 && c > 0)} onClick={() => { restock({ productId: row.id, qty: n, unitCost: c, supplier: supplier.trim(), paidFrom }); toast(`${n} x ${row.name} added to stock`); onClose(); }}>Add to stock</button></>}>
      <div className="form-grid">
        <Field label="Units received" help={row.suggestedOrder ? `Suggested: ${row.suggestedOrder} for two weeks of sales` : undefined}>{(id) => <input id={id} className="input num" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} data-autofocus />}</Field>
        <Field label="Cost per unit">{(id) => <MoneyInput id={id} value={cost} onChange={setCost} />}</Field>
        <Field label="Supplier (optional)" full>{(id) => <input id={id} className="input" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="e.g. Obi Wholesale" />}</Field>
        <div className="field full"><span className="label">Paid from</span><Seg label="Paid from" value={paidFrom} onChange={setPaidFrom} items={[{ id: "bank", label: "Bank" }, { id: "cash", label: "Till cash" }]} /></div>
      </div>
      {n > 0 && c > 0 && <div className="notice" style={{ marginTop: 14 }}>Records a stock purchase of <strong>&nbsp;{naira(n * c)}&nbsp;</strong> in expenses.</div>}
    </Modal>
  );
}

function ReorderModal({ open, onClose, rows }: { open: boolean; onClose: () => void; rows: StockRow[] }) {
  const { ds, toast } = useStore();
  const total = rows.reduce((t, r) => t + r.suggestedOrder * r.cost, 0);
  const msg = `Hello, please send for ${ds.shop.name}:\n${rows.map((r) => `${r.suggestedOrder} x ${r.name}`).join("\n")}\nThank you.`;
  return (
    <Modal open={open} onClose={onClose} size="lg" title="Reorder list" sub="Enough to cover about two weeks of sales."
      footer={<><button className="btn" onClick={() => { navigator.clipboard?.writeText(msg); toast("Order copied for WhatsApp"); }}><Copy size={16} />Copy as message</button><button className="btn primary" onClick={onClose}>Done</button></>}>
      <table className="table">
        <thead><tr><th>Product</th><th className="r">In stock</th><th className="r">Days left</th><th className="r">Order</th><th className="r">Cost</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td className="strong">{r.name}</td><td className="r num">{r.stock}</td><td className="r num">{r.daysCover ?? "-"}</td><td className="r num strong">{r.suggestedOrder}</td><td className="r num">{naira(r.suggestedOrder * r.cost)}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={4} className="r strong" style={{ padding: "12px 14px" }}>Total</td><td className="r num strong" style={{ padding: "12px 14px" }}>{naira(total)}</td></tr></tfoot>
      </table>
    </Modal>
  );
}
