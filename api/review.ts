// Bank review: for each problem the matching engine found, Claude explains
// what it most likely is in plain words and what the owner should do.
// The engine finds the problems; Claude only interprets them.

import { arr, begin, datasetFrom, enm, fail, HOUSE_STYLE, obj, str, structured, type Req, type Res } from "./_lib/claude";
import { reconcile } from "../src/engine/reconcile";
import { naira } from "../src/engine/format";

const SYSTEM = `You review the result of matching a small shop's till and books against its bank statement. For each problem, say what it most likely is and what the owner should do next.

Labels:
- fake_alert: a sale recorded as a bank transfer at the till, but the money never arrived. In Nigeria fake transfer alerts are a common scam.
- cash_leak: cash taken at the till that was not banked. Could be theft, unrecorded spending or unrecorded personal use. Do not accuse anyone; suggest how to check.
- duplicate: the bank shows the same payment twice but the books have it once. The owner should ask the supplier or bank for a refund.
- personal: money moved from the business account for personal use. Not wrong, but it should be recorded as owner drawings so profit is not overstated.
- bank_fee: bank charges that should be recorded as a business expense.
- unknown: not enough information.

Group identical recurring items into one review (for example monthly personal transfers to the same name, or monthly fees). Keep "explanation" to two sentences and "action" to one sentence.
${HOUSE_STYLE}`;

const schema = obj({
  reviews: arr(obj({
    issue_ids: arr(str()),
    label: enm(["fake_alert", "cash_leak", "duplicate", "personal", "bank_fee", "unknown"]),
    title: str("Short title, max 8 words"),
    explanation: str(),
    action: str(),
    urgency: enm(["now", "this_week", "when_convenient"]),
  })),
});

export default async function handler(req: Req, res: Res) {
  const c = begin(req, res);
  if (!c) return;
  try {
    const rec = reconcile(datasetFrom(req.body));
    const lines = rec.issues.slice(0, 40).map((i) => `${i.id} | ${i.kind} | ${i.date} | ${naira(i.amount)} | ${i.title} | ${i.detail}`);
    const content = `Sales confirmed by bank: ${rec.coveragePct}%.\nProblems found (id | kind | date | amount | title | detail):\n${lines.join("\n")}`;
    const out = await structured<{ reviews: any[] }>(c, { system: SYSTEM, content, schema });
    const ids = new Set(rec.issues.map((i) => i.id));
    res.json({ reviews: out.reviews.map((r) => ({ ...r, issue_ids: r.issue_ids.filter((x: string) => ids.has(x)) })).filter((r) => r.issue_ids.length) });
  } catch (err) {
    fail(res, err);
  }
}
