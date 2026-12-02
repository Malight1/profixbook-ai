// Read a photo: a page from the shop's notebook, a receipt or a printed
// statement. Claude reads it into rows the owner checks before saving.

import type Anthropic from "@anthropic-ai/sdk";
import { arr, begin, enm, fail, num, obj, str, structured, type Req, type Res } from "./_lib/claude";

const SYSTEM = `You read photos of small-business records in Nigeria: handwritten sales or credit notebooks, supplier receipts, and printed bank or mobile-money statements. Handwriting may mix English, Pidgin and local words, and use shorthand like "2k" for ₦2,000 or "bal" for balance.

Extract every money line you can read into rows. For each row:
- kind: "sale" (money in from a customer), "expense" (money the shop paid out), "credit_sale" (goods given on credit, a customer name is usually written), "payment_received" (a customer paying back a debt), or "bank_line" (a line of a printed statement).
- date as yyyy-mm-dd if written; if only day and month, use the year given; if no date, use the date given.
- amount in whole naira as a positive number.
- description: short, in plain English.
- customer: name if written, else empty string.
- category for expenses: one of Stock purchase, Rent, Salaries, Power and fuel, Transport, Bank charges, Market levy, Repairs, Other. Empty string for non-expenses.
- confidence: "high", "medium" or "low". Use low for anything you had to guess.
Also give "unreadable": a short note of anything you could not read, or an empty string. Never invent rows that are not on the page.`;

const schema = obj({
  document_type: enm(["sales_notebook", "credit_notebook", "receipt", "bank_statement", "other"]),
  rows: arr(obj({
    kind: enm(["sale", "expense", "credit_sale", "payment_received", "bank_line"]),
    date: str(), amount: num(), description: str(), customer: str(), category: str(),
    confidence: enm(["high", "medium", "low"]),
  })),
  unreadable: str(),
});

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

export default async function handler(req: Req, res: Res) {
  const c = begin(req, res);
  if (!c) return;
  const data = String(req.body?.image ?? "");
  const mediaType = String(req.body?.mediaType ?? "");
  const today = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.today) ? req.body.today : new Date().toISOString().slice(0, 10);
  if (!TYPES.includes(mediaType as any) || !data) return res.status(400).json({ error: "bad_image", message: "Upload a JPG, PNG or WebP photo." });
  if (data.length > 7_000_000) return res.status(413).json({ error: "too_big", message: "That photo is too large. Try a smaller one." });
  try {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      { type: "image", source: { type: "base64", media_type: mediaType as (typeof TYPES)[number], data } },
      { type: "text", text: `Read this record. Today's date is ${today}; the year is ${today.slice(0, 4)} unless the page says otherwise.` },
    ];
    const out = await structured<any>(c, { system: SYSTEM, content, schema, effort: "high" });
    res.json(out);
  } catch (err) {
    fail(res, err);
  }
}
