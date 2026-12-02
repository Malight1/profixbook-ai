// Collections: Claude drafts a WhatsApp reminder for one customer, in the
// tone and language the owner picks. The owner always sends it themselves.

import { begin, datasetFrom, fail, obj, str, structured, type Req, type Res } from "./_lib/claude";
import { debtors } from "../src/engine/debtors";
import { naira } from "../src/engine/format";

const SYSTEM = `You write WhatsApp payment reminders for a small Nigerian shop owner to send to customers who bought on credit. The relationship matters: these are neighbours and regular customers.

Tones:
- gentle: friendly nudge, assumes they forgot.
- firm: clear and polite, asks for a date to pay.
- final: respectful but serious, says credit is paused until the balance is cleared.

Languages: "english" (Nigerian English) or "pidgin" (natural Nigerian Pidgin, not a caricature).
Rules: under 70 words. Greet them by name. State the exact amount owed with ₦. Mention the shop name. Offer transfer or cash. No threats, no shaming, no emoji, no dashes as punctuation. Sign off with the owner's first name.`;

const schema = obj({ message: str(), tip: str("One short sentence of advice to the owner about this customer, from the numbers given") });

export default async function handler(req: Req, res: Res) {
  const c = begin(req, res);
  if (!c) return;
  try {
    const ds = datasetFrom(req.body);
    const d = debtors(ds).find((x) => x.customerId === req.body?.customerId);
    if (!d) return res.status(404).json({ error: "not_found", message: "That customer has nothing owing." });
    const tone = ["gentle", "firm", "final"].includes(req.body?.tone) ? req.body.tone : "gentle";
    const language = req.body?.language === "pidgin" ? "pidgin" : "english";
    const content = [
      `Shop: ${ds.shop.name}. Owner: ${ds.shop.owner}.`,
      `Customer: ${d.name}. Owes ${naira(d.balance)}. Oldest unpaid purchase ${d.daysOverdue} days ago.`,
      `Last payment: ${d.lastPayment ? `${naira(d.lastPaymentAmount)} on ${d.lastPayment}` : "none"}. Total bought on credit: ${naira(d.totalCredit)}, paid so far: ${naira(d.totalPaid)}.`,
      `Tone: ${tone}. Language: ${language}.`,
    ].join("\n");
    const out = await structured<{ message: string; tip: string }>(c, { system: SYSTEM, content, schema, effort: "low" });
    res.json({ ...out, tone, language });
  } catch (err) {
    fail(res, err);
  }
}
