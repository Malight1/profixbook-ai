// Shared Claude plumbing for the serverless routes.
// Model: Claude Opus 5.5 with server-side refusal fallbacks enabled.

import Anthropic from "@anthropic-ai/sdk";
import { buildDataset, sanitizeBase, sanitizeChanges } from "../../src/engine/workspace";
import type { Dataset } from "../../src/engine/types";

export const MODEL = "claude-opus-5-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export interface Req { method?: string; body?: any; headers?: Record<string, unknown> }
export interface Res { status(code: number): Res; json(data: unknown): void }

let client: Anthropic | null = null;
let testClient: Anthropic | null = null;
/** Tests inject a fake client here; production never calls it. */
export function setTestClient(c: unknown) { testClient = c as Anthropic | null; }
export function claude(): Anthropic | null {
  if (testClient) return testClient;
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return null;
  // Explicit base URL so a stray ANTHROPIC_BASE_URL from another tool on the
  // machine can't redirect the app's traffic. Override deliberately if needed.
  client ??= new Anthropic({ maxRetries: 2, baseURL: process.env.PROFIXBOOK_API_BASE_URL || "https://api.anthropic.com" });
  return client;
}

export function datasetFrom(body: any): Dataset {
  const today = typeof body?.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : undefined;
  return buildDataset(sanitizeBase(body?.base), sanitizeChanges(body?.changes), today);
}

/** Common guard: POST only, Claude configured. Returns the client or sends a reply. */
export function begin(req: Req, res: Res): Anthropic | null {
  if (req.method !== "POST") { res.status(405).json({ error: "POST only" }); return null; }
  const c = claude();
  if (!c) { res.status(503).json({ error: "offline", message: "The assistant is not connected." }); return null; }
  return c;
}

export function fail(res: Res, err: unknown) {
  if (err instanceof Anthropic.RateLimitError) return res.status(429).json({ error: "busy", message: "The assistant is busy. Try again in a minute." });
  if (err instanceof Anthropic.AuthenticationError) return res.status(503).json({ error: "offline", message: "The assistant is not connected." });
  if (err instanceof Anthropic.BadRequestError) { console.error(err.message); return res.status(400).json({ error: "bad_request", message: "That request could not be processed." }); }
  if (err instanceof Anthropic.APIError) { console.error(err.status, err.message); return res.status(502).json({ error: "upstream", message: "The assistant had a problem. Try again." }); }
  console.error(err);
  return res.status(500).json({ error: "server", message: "Something went wrong." });
}

type JsonSchema = Record<string, unknown>;

/**
 * One structured call: Claude returns JSON matching `schema`.
 * Used for the brief, bank review, reminders, passport write-up and photo reading.
 */
export async function structured<T>(
  c: Anthropic,
  opts: { system: string; content: Anthropic.Beta.BetaContentBlockParam[] | string; schema: JsonSchema; effort?: "low" | "medium" | "high"; maxTokens?: number },
): Promise<T> {
  const msg = await c.beta.messages.create({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
    output_config: { effort: opts.effort ?? "medium", format: { type: "json_schema", schema: opts.schema } },
    messages: [{ role: "user", content: opts.content }],
  });
  if (msg.stop_reason === "refusal") throw new Error("refused");
  if (msg.stop_reason === "max_tokens") throw new Error("too long");
  const text = msg.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")?.text;
  if (!text) throw new Error("empty");
  return JSON.parse(text) as T;
}

/** Strict-object helper for JSON schemas: every property required, no extras. */
export function obj(properties: Record<string, JsonSchema>): JsonSchema {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}
export const str = (description?: string): JsonSchema => ({ type: "string", ...(description ? { description } : {}) });
export const arr = (items: JsonSchema): JsonSchema => ({ type: "array", items });
export const enm = (values: string[]): JsonSchema => ({ type: "string", enum: values });
export const num = (): JsonSchema => ({ type: "number" });

export const HOUSE_STYLE = `Write for a busy Nigerian shop owner: plain, warm, direct English. Short sentences. Amounts in naira with the ₦ sign and thousands separators (₦184,500). No jargon: say "money owed to you", not "receivables". Never invent a number: use only figures you were given. No dashes as punctuation. No emoji.`;
