// Weekly CFO brief: Claude turns the computed fact sheet into three wins,
// three risks and three actions, each citing the facts it relies on.

import { arr, begin, enm, fail, HOUSE_STYLE, obj, str, structured, datasetFrom, type Req, type Res } from "./_lib/claude";
import { factsText, weeklyFacts } from "../src/engine/facts";

const SYSTEM = `You are the part-time finance manager for a small shop. Each week you write the owner a short brief from a fact sheet that was computed from their till and bank records.

Rules:
- Use only the facts given. Each item cites the fact keys it relies on in "cites".
- Headline: one sentence, the single most important thing this week.
- Wins and risks: up to 3 each, one sentence each, specific and with amounts.
- Actions: exactly 3, things the owner can do this week, most valuable first. Each has a short title (max 7 words) and a one-sentence reason.
${HOUSE_STYLE}`;

const item = obj({ text: str(), cites: arr(str()) });
const schema = obj({
  headline: str(),
  wins: arr(item),
  risks: arr(item),
  actions: arr(obj({ title: str(), why: str(), area: enm(["cash", "customers", "stock", "costs", "sales", "bank"]), cites: arr(str()) })),
});

export default async function handler(req: Req, res: Res) {
  const c = begin(req, res);
  if (!c) return;
  try {
    const facts = weeklyFacts(datasetFrom(req.body));
    const out = await structured<any>(c, { system: SYSTEM, content: `Fact sheet:\n${factsText(facts)}`, schema });
    const keys = new Set(facts.map((f) => f.key));
    const clean = (xs: any[]) => xs.map((x) => ({ ...x, cites: (x.cites ?? []).filter((k: string) => keys.has(k)) }));
    res.json({ headline: out.headline, wins: clean(out.wins).slice(0, 3), risks: clean(out.risks).slice(0, 3), actions: clean(out.actions).slice(0, 3), facts });
  } catch (err) {
    fail(res, err);
  }
}
