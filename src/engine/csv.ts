// CSV in and out. Reads bank statements exported from Nigerian banks and
// mobile-money apps, which differ in column names, date formats and whether
// money in and out share one column.

import type { BankLine } from "./types";

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows.map((r) => r.map((c) => c.trim()));
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map((c) => {
    const s = String(c);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")).join("\n");
}

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

export function parseDate(raw: string): string | null {
  const s = raw.trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?.*$/, "");
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); // day first, as Nigerian banks print it
  if (m) return iso(year(+m[3]), +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]*(\d{2,4})$/);
  if (m && MON[m[2].toLowerCase()]) return iso(year(+m[3]), MON[m[2].toLowerCase()], +m[1]);
  return null;
}
const year = (y: number) => (y < 100 ? 2000 + y : y);
function iso(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseAmount(raw: string): number | null {
  if (!raw || !raw.trim()) return null;
  const neg = /^\(.*\)$/.test(raw.trim()) || /^-/.test(raw.trim()) || /\bDR\b/i.test(raw);
  const n = Number(raw.replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || raw.replace(/[^\d]/g, "") === "") return null;
  return Math.round(neg ? -n : n);
}

export interface StatementResult { lines: BankLine[]; skipped: number; columns: { date: string; description: string; amount: string } }

/** Finds the date, description and amount columns by their headers. */
export function readStatement(text: string, idPrefix = "U"): StatementResult {
  const rows = parseCsv(text);
  const headerIdx = rows.findIndex((r) => r.some((c) => /date/i.test(c)));
  if (headerIdx < 0) throw new Error("Could not find a header row with a Date column.");
  const h = rows[headerIdx].map((c) => c.toLowerCase());
  const find = (...names: RegExp[]) => h.findIndex((c) => names.some((n) => n.test(c)));
  const date = find(/^trans(action)?\.? ?date/, /^date/, /value date/, /date/);
  const desc = find(/narration/, /description/, /details/, /remarks?/, /particulars/);
  const amount = find(/^amount/, /amount \(ngn\)/);
  const credit = find(/credit/, /money in/, /deposit/, /^in$/);
  const debit = find(/debit/, /money out/, /withdrawal/, /^out$/);
  if (date < 0 || (amount < 0 && credit < 0 && debit < 0)) throw new Error("Could not find date and amount columns.");
  const lines: BankLine[] = [];
  let skipped = 0;
  rows.slice(headerIdx + 1).forEach((r, i) => {
    const d = parseDate(r[date] ?? "");
    let amt: number | null = null;
    if (amount >= 0) amt = parseAmount(r[amount] ?? "");
    else {
      const cr = parseAmount(r[credit] ?? "") ?? 0;
      const dr = parseAmount(r[debit] ?? "") ?? 0;
      amt = Math.abs(cr) - Math.abs(dr);
    }
    if (!d || !amt) { skipped++; return; }
    lines.push({ id: `${idPrefix}${String(i + 1).padStart(5, "0")}`, date: d, description: (r[desc] ?? "Statement line").toUpperCase().slice(0, 120), amount: amt });
  });
  return {
    lines, skipped,
    columns: { date: rows[headerIdx][date], description: desc >= 0 ? rows[headerIdx][desc] : "(none)", amount: amount >= 0 ? rows[headerIdx][amount] : [credit, debit].filter((x) => x >= 0).map((x) => rows[headerIdx][x]).join(" / ") },
  };
}
