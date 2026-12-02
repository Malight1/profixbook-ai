// Core data model. Amounts are whole naira (integers) everywhere.

export type PayMethod = "cash" | "transfer" | "pos" | "credit";

export interface Branch {
  id: string;
  name: string;
}

export interface Shop {
  id: string;
  name: string;
  owner: string;
  area: string;
  kind: string;
  phone: string;
  openedYear: number;
  openingCash: number; // cash in till + bank at the start of the records
  asOf: string; // ISO date the records run up to ("today" for the business)
  vatRate: number; // percent, e.g. 7.5
  vatRegistered: boolean;
  branches: Branch[];
  bankName: string;
  accountName: string;
  accountNumber: string;
  receiptFooter: string;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  cost: number;
  stock: number;
  sku?: string;
  reorderLevel?: number;
  archived?: boolean;
}

export interface SaleLine {
  productId: string;
  qty: number;
  price: number;
  cost: number;
  name?: string; // for free-text lines (services, notebook entries)
}

export interface Sale {
  id: string;
  date: string; // ISO yyyy-mm-dd
  lines: SaleLine[];
  total: number;
  method: PayMethod;
  customerId?: string;
  branchId?: string;
  userId?: string;
  discount?: number; // already taken off total
  receiptNo?: string;
  invoiceId?: string;
  time?: string; // HH:MM for sales made in the app
}

export type ExpenseCategory =
  | "Stock purchase"
  | "Rent"
  | "Salaries"
  | "Power and fuel"
  | "Transport"
  | "Bank charges"
  | "Market levy"
  | "Repairs"
  | "Other";

export interface Expense {
  id: string;
  date: string;
  category: ExpenseCategory;
  amount: number;
  note: string;
  paidFrom: "cash" | "bank";
  branchId?: string;
  userId?: string;
  supplier?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  creditLimit?: number;
  note?: string;
}

export interface Payment {
  id: string;
  date: string;
  customerId: string;
  amount: number;
  method: "cash" | "transfer";
  invoiceId?: string;
}

export interface BankLine {
  id: string;
  date: string;
  description: string;
  amount: number; // positive = money in, negative = money out
}

export interface InvoiceLine {
  description: string;
  qty: number;
  price: number;
  productId?: string;
}

export interface Invoice {
  id: string;
  number: string;
  customerId: string;
  date: string;
  dueDate: string;
  lines: InvoiceLine[];
  notes: string;
  vat: boolean;
}

export interface Dataset {
  shop: Shop;
  products: Product[];
  sales: Sale[];
  expenses: Expense[];
  customers: Customer[];
  payments: Payment[];
  bank: BankLine[];
  invoices: Invoice[];
}

export type Role = "owner" | "manager" | "accountant" | "cashier";

export interface User {
  id: string;
  name: string;
  role: Role;
  pin: string;
  phone?: string;
  branchId?: string; // cashiers work at one branch
  active: boolean;
}

export interface Activity {
  id: string;
  at: string; // ISO datetime
  userId: string;
  action: string;
  detail: string;
}
