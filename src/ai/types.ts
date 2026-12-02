import type { Fact } from "../engine/passport";

export interface Cited { text: string; cites: string[] }
export interface Brief {
  headline: string;
  wins: Cited[];
  risks: Cited[];
  actions: { title: string; why: string; area: string; cites: string[] }[];
  facts: Fact[];
}
export interface Review {
  issue_ids: string[];
  label: "fake_alert" | "cash_leak" | "duplicate" | "personal" | "bank_fee" | "unknown";
  title: string;
  explanation: string;
  action: string;
  urgency: "now" | "this_week" | "when_convenient";
}
export interface Reviews { reviews: Review[] }
export interface PassportText {
  summary: string;
  strengths: Cited[];
  watch_points: Cited[];
  lender_questions: string[];
  improve: Cited[];
}
export interface Reminder { message: string; tip: string; tone?: string; language?: string }
export interface AskAnswer { answer: string; trace: { tool: string; input: unknown; summary: string }[] }
export interface ReadResult {
  document_type: string;
  rows: { kind: string; date: string; amount: number; description: string; customer: string; category: string; confidence: "high" | "medium" | "low" }[];
  unreadable: string;
}
