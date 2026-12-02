import { afterEach, describe, expect, it, vi } from "vitest";
import { setTestClient } from "../api/_lib/claude";
import ask from "../api/ask";
import brief from "../api/brief";
import review from "../api/review";
import collect from "../api/collect";
import passportRoute from "../api/passport";
import sign from "../api/sign";
import { buildPassport } from "../src/engine/passport";
import { sampleDataset } from "../src/engine/seed";

function mockRes() {
  const r: any = { code: 200, body: undefined };
  r.status = (c: number) => { r.code = c; return r; };
  r.json = (b: unknown) => { r.body = b; };
  return r;
}

function fakeClient(responses: any[]) {
  const calls: any[] = [];
  return {
    calls,
    beta: { messages: { create: vi.fn(async (params: any) => { calls.push(JSON.parse(JSON.stringify(params))); return responses.shift(); }) } },
  };
}

afterEach(() => setTestClient(null));

describe("ask route (agent loop)", () => {
  it("runs the tools Claude asks for and returns the answer with a trace", async () => {
    const fake = fakeClient([
      { stop_reason: "tool_use", content: [
        { type: "text", text: "Let me check." },
        { type: "tool_use", id: "t1", name: "get_overview", input: {} },
        { type: "tool_use", id: "t2", name: "run_forecast", input: { loanAmount: 1500000 } },
      ] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Yes, you can afford it." }] },
    ]);
    setTestClient(fake);
    const res = mockRes();
    await ask({ method: "POST", body: { question: "Can I take a loan?" } }, res);
    expect(res.code).toBe(200);
    expect(res.body.answer).toBe("Yes, you can afford it.");
    expect(res.body.trace.map((t: any) => t.tool)).toEqual(["get_overview", "run_forecast"]);
    // Second call carries both tool results in ONE user message, matching ids
    const second = fake.calls[1];
    const last = second.messages[second.messages.length - 1];
    expect(last.role).toBe("user");
    expect(last.content.map((c: any) => c.tool_use_id)).toEqual(["t1", "t2"]);
    const forecastResult = JSON.parse(last.content[1].content);
    expect(forecastResult.loan.monthlyRepayment).toBe(310000);
    // Model, fallbacks and caching are set
    expect(second.model).toBe("claude-opus-5-5");
    expect(second.fallbacks).toBe("default");
    expect(second.system[0].cache_control).toEqual({ type: "ephemeral" });
  });

  it("flags bad tool input as an error result instead of crashing", async () => {
    const fake = fakeClient([
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "get_profit_and_loss", input: { from: "yesterday" } }] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Done." }] },
    ]);
    setTestClient(fake);
    const res = mockRes();
    await ask({ method: "POST", body: { question: "profit?" } }, res);
    const result = fake.calls[1].messages.at(-1).content[0];
    expect(result.is_error).toBe(true);
  });

  it("handles a refusal politely", async () => {
    setTestClient(fakeClient([{ stop_reason: "refusal", content: [] }]));
    const res = mockRes();
    await ask({ method: "POST", body: { question: "x" } }, res);
    expect(res.body.answer).toMatch(/can't help/);
  });

  it("stops after the step limit", async () => {
    const loop = Array.from({ length: 10 }, (_, i) => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: `t${i}`, name: "get_overview", input: {} }] }));
    setTestClient(fakeClient(loop));
    const res = mockRes();
    await ask({ method: "POST", body: { question: "loop" } }, res);
    expect(res.body.answer).toMatch(/more steps/);
    expect(res.body.trace.length).toBe(8);
  });

  it("rejects empty questions and GET", async () => {
    setTestClient(fakeClient([]));
    const r1 = mockRes(); await ask({ method: "POST", body: { question: "  " } }, r1); expect(r1.code).toBe(400);
    const r2 = mockRes(); await ask({ method: "GET" }, r2); expect(r2.code).toBe(405);
  });

  it("reports offline when no key is configured", async () => {
    const saved = { k: process.env.ANTHROPIC_API_KEY, t: process.env.ANTHROPIC_AUTH_TOKEN };
    delete process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_AUTH_TOKEN;
    const res = mockRes();
    await ask({ method: "POST", body: { question: "hi" } }, res);
    expect(res.code).toBe(503);
    if (saved.k) process.env.ANTHROPIC_API_KEY = saved.k;
    if (saved.t) process.env.ANTHROPIC_AUTH_TOKEN = saved.t;
  });
});

describe("structured routes", () => {
  it("brief drops citations to facts that don't exist", async () => {
    const out = { headline: "Good week.", wins: [{ text: "Sales up", cites: ["week_sales", "made_up"] }], risks: [], actions: [{ title: "Chase Hassan", why: "Owes most", area: "customers", cites: ["top_debtor"] }] };
    const fake = fakeClient([{ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(out) }] }]);
    setTestClient(fake);
    const res = mockRes();
    await brief({ method: "POST", body: {} }, res);
    expect(res.body.wins[0].cites).toEqual(["week_sales"]);
    expect(fake.calls[0].output_config.format.type).toBe("json_schema");
    expect(fake.calls[0].messages[0].content).toContain("[week_sales]");
  });

  it("review keeps only real issue ids", async () => {
    const out = { reviews: [{ issue_ids: ["trf-2026-11-07", "fake-id"], label: "fake_alert", title: "t", explanation: "e", action: "a", urgency: "now" }, { issue_ids: ["nope"], label: "unknown", title: "t", explanation: "e", action: "a", urgency: "now" }] };
    setTestClient(fakeClient([{ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(out) }] }]));
    const res = mockRes();
    await review({ method: "POST", body: {} }, res);
    expect(res.body.reviews).toHaveLength(1);
    expect(res.body.reviews[0].issue_ids).toEqual(["trf-2026-11-07"]);
  });

  it("collect refuses unknown customers and passes tone through", async () => {
    setTestClient(fakeClient([{ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ message: "Hello", tip: "Tip" }) }] }]));
    const r1 = mockRes(); await collect({ method: "POST", body: { customerId: "zzz" } }, r1); expect(r1.code).toBe(404);
    const r2 = mockRes(); await collect({ method: "POST", body: { customerId: "c5", tone: "final", language: "pidgin" } }, r2);
    expect(r2.body).toMatchObject({ message: "Hello", tone: "final", language: "pidgin" });
  });

  it("passport write-up maps API errors to a friendly message", async () => {
    setTestClient({ beta: { messages: { create: async () => { throw new Error("boom"); } } } });
    const res = mockRes();
    await passportRoute({ method: "POST", body: {} }, res);
    expect(res.code).toBe(500);
    expect(res.body.message).toBe("Something went wrong.");
  });
});

describe("businesses created in the app", () => {
  it("the agent sees a new business's own products and sales, not the sample", async () => {
    const fake = fakeClient([
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "get_stock", input: {} }] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "ok" }] },
    ]);
    setTestClient(fake);
    const res = mockRes();
    const shop = { name: "Bola Fabrics", owner: "Bola", openingCash: 250000, branches: [{ id: "b1", name: "Balogun" }] };
    const changes = { products: [{ id: "x1", name: "Ankara 6 yards", category: "Fabrics", price: 18000, cost: 12500, stock: 40 }], sales: [{ id: "s1", date: "2026-12-02", total: 18000, method: "cash", lines: [{ productId: "x1", qty: 1, price: 18000, cost: 12500 }] }], stockDelta: { x1: -1 } };
    await ask({ method: "POST", body: { question: "stock?", base: { kind: "own", shop }, changes, today: "2026-12-02" } }, res);
    const result = JSON.parse(fake.calls[1].messages.at(-1).content[0].content);
    expect(result.products).toHaveLength(1);
    expect(result.products[0]).toMatchObject({ name: "Ankara 6 yards", stock: 39 });
  });
});

describe("passport signing", () => {
  it("signs, verifies and rejects edits", async () => {
    process.env.PASSPORT_SECRET = "test-secret-123";
    const p = buildPassport(sampleDataset());
    const r1 = mockRes(); await sign({ method: "POST", body: { action: "sign", passport: p } }, r1);
    const sig = r1.body.signature;
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    const r2 = mockRes(); await sign({ method: "POST", body: { action: "verify", passport: p, signature: sig } }, r2);
    expect(r2.body.valid).toBe(true);
    const edited = { ...p, score: 99 };
    const r3 = mockRes(); await sign({ method: "POST", body: { action: "verify", passport: edited, signature: sig } }, r3);
    expect(r3.body.valid).toBe(false);
    delete process.env.PASSPORT_SECRET;
  });
});
