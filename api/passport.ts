// Passport write-up: Claude explains the evidence to a lender and to the
// owner. It may only cite facts from the computed passport; citations that
// don't exist are dropped before the response leaves the server.

import { arr, begin, datasetFrom, fail, HOUSE_STYLE, obj, str, structured, type Req, type Res } from "./_lib/claude";
import { buildPassport } from "../src/engine/passport";
import { factsText } from "../src/engine/facts";

const SYSTEM = `You write the explanation section of a small shop's Financial Passport, a summary a microfinance lender reads before deciding on a working-capital loan. The figures were computed from six months of till records cross-checked against the bank statement.

Write:
- summary: three sentences for the lender. What the business is, how strong the evidence is, what it can comfortably repay.
- strengths: up to 3 points, each citing fact keys.
- watch_points: up to 3 honest risks a careful lender would notice, each citing fact keys. Be fair, not alarming.
- lender_questions: 3 sensible questions the lender should ask the owner.
- improve: 3 concrete things the owner can do in the next 60 days to raise the score, each citing fact keys.

You are describing evidence, not approving or refusing credit. Never say "approved" or "guaranteed". Use only the facts given.
${HOUSE_STYLE}`;

const point = obj({ text: str(), cites: arr(str()) });
const schema = obj({ summary: str(), strengths: arr(point), watch_points: arr(point), lender_questions: arr(str()), improve: arr(point) });

export default async function handler(req: Req, res: Res) {
  const c = begin(req, res);
  if (!c) return;
  try {
    const p = buildPassport(datasetFrom(req.body));
    const parts = p.parts.map((x) => `${x.label}: ${x.score}/100 (weight ${x.weight}%). ${x.evidence}`).join("\n");
    const content = `Shop: ${p.shop.name}, ${p.shop.kind}, ${p.shop.area}, trading since ${p.shop.openedYear}. Owner: ${p.shop.owner}.\n\nFacts:\n${factsText(p.facts)}\n\nScore parts:\n${parts}`;
    const out = await structured<any>(c, { system: SYSTEM, content, schema, effort: "high" });
    const keys = new Set(p.facts.map((f) => f.key));
    const clean = (xs: any[]) => xs.slice(0, 3).map((x) => ({ text: x.text, cites: x.cites.filter((k: string) => keys.has(k)) }));
    res.json({ summary: out.summary, strengths: clean(out.strengths), watch_points: clean(out.watch_points), lender_questions: out.lender_questions.slice(0, 3), improve: clean(out.improve) });
  } catch (err) {
    fail(res, err);
  }
}
