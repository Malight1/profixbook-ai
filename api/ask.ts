// Ask: an agent that answers the owner's questions by calling finance tools
// on their own data. Returns the answer plus a trace of every tool it used,
// so the owner (and a judge) can see where each number came from.

import type Anthropic from "@anthropic-ai/sdk";
import { begin, datasetFrom, fail, HOUSE_STYLE, MODEL, type Req, type Res } from "./_lib/claude";
import { runTool, toolDefinitions, type ToolRun } from "../src/engine/tools";

const SYSTEM = `You are the finance assistant inside ProfixBook, a till and bookkeeping app for small shops. You work for the shop owner.

How you work:
- Answer from the shop's own data by calling tools. Never guess or estimate a figure yourself; every number in your answer must come from a tool result.
- For "can I afford" or "what if" questions, call run_forecast with the scenario and compare it with the baseline forecast. State the lowest balance and the week it happens.
- Use several tools when a question needs it, and call independent tools in parallel.
- Today's date and the shop details are in get_overview. For stock and reordering use get_stock; for invoices use get_invoices.
- If the owner writes in Nigerian Pidgin, Yoruba, Igbo or Hausa, reply in the same language.

How you answer:
- Lead with the direct answer in one or two sentences, then up to four short bullet points of evidence, then one practical next step when it helps.
- Keep it under 170 words.
- You give business bookkeeping and cash planning help, not regulated financial, tax or investment advice. If asked about investing, shares or crypto, say that is outside what you do.
${HOUSE_STYLE}`;

const MAX_STEPS = 8;

export default async function handler(req: Req, res: Res) {
  const c = begin(req, res);
  if (!c) return;
  const question = String(req.body?.question ?? "").slice(0, 2000).trim();
  if (!question) return res.status(400).json({ error: "empty", message: "Ask a question first." });
  const ds = datasetFrom(req.body);

  // Earlier turns arrive as plain text. Tool calls from those turns are not replayed.
  const history: Anthropic.Beta.BetaMessageParam[] = (Array.isArray(req.body?.history) ? req.body.history : [])
    .slice(-8)
    .filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m?.text === "string")
    .map((m: any) => ({ role: m.role, content: m.text.slice(0, 4000) }));
  const messages: Anthropic.Beta.BetaMessageParam[] = [...history, { role: "user", content: question }];
  const trace: { tool: string; input: unknown; summary: string }[] = [];

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const msg = await c.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
        tools: toolDefinitions as unknown as Anthropic.Beta.BetaToolUnion[],
        output_config: { effort: "medium" },
        messages,
      });

      if (msg.stop_reason === "refusal") {
        return res.json({ answer: "I can't help with that one. Ask me about your sales, costs, cash or customers.", trace });
      }
      const toolUses = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (msg.stop_reason !== "tool_use" || toolUses.length === 0) {
        const answer = msg.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
        return res.json({ answer: answer || "I could not find an answer to that.", trace });
      }

      messages.push({ role: "assistant", content: msg.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = toolUses.map((t) => {
        const run: ToolRun = runTool(ds, t.name, t.input);
        trace.push({ tool: t.name, input: t.input, summary: run.summary });
        return { type: "tool_result", tool_use_id: t.id, content: JSON.stringify(run.result), ...(run.error ? { is_error: true } : {}) };
      });
      messages.push({ role: "user", content: results });
    }
    return res.json({ answer: "That needed more steps than I allow for one question. Try asking it in smaller parts.", trace });
  } catch (err) {
    return fail(res, err);
  }
}
