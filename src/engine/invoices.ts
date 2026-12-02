// Invoices. Issuing one records a credit sale for the customer, so the money
// owed shows up in debtors, the bank check and the Passport automatically.
// Payments carrying the invoice id settle it.

import { daysBetween } from "./dates";
import type { Dataset, Invoice } from "./types";

export function invoiceTotals(inv: Invoice, vatRate: number) {
  const subtotal = inv.lines.reduce((t, l) => t + Math.round(l.qty * l.price), 0);
  const vat = inv.vat ? Math.round((subtotal * vatRate) / 100) : 0;
  return { subtotal, vat, total: subtotal + vat };
}

export type InvoiceStatus = "paid" | "part_paid" | "unpaid" | "overdue";

export function invoiceState(ds: Dataset, inv: Invoice) {
  const { total, subtotal, vat } = invoiceTotals(inv, ds.shop.vatRate);
  const paid = ds.payments.filter((p) => p.invoiceId === inv.id).reduce((t, p) => t + p.amount, 0);
  const balance = Math.max(0, total - paid);
  const overdueDays = Math.max(0, daysBetween(inv.dueDate, ds.shop.asOf));
  const status: InvoiceStatus = balance === 0 ? "paid" : overdueDays > 0 ? "overdue" : paid > 0 ? "part_paid" : "unpaid";
  return { subtotal, vat, total, paid, balance, status, overdueDays: balance ? overdueDays : 0 };
}

export function nextInvoiceNumber(ds: Dataset): string {
  const nums = ds.invoices.map((i) => Number(i.number.replace(/\D/g, ""))).filter(Number.isFinite);
  return `INV-${String((nums.length ? Math.max(...nums) : 1000) + 1).padStart(4, "0")}`;
}
