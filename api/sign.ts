// Signs and verifies shared passports with a server secret (HMAC-SHA256).
// POST { action: "sign", passport }  -> { fingerprint, signature }
// POST { action: "verify", passport, signature } -> { valid }
// The passport is rebuilt from canonical JSON, so any edit breaks the check.

import { createHmac, timingSafeEqual } from "node:crypto";
import { canonical, fingerprint } from "../src/engine/passport";
import type { Req, Res } from "./_lib/claude";

export default async function handler(req: Req, res: Res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const secret = process.env.PASSPORT_SECRET;
  if (!secret) return res.status(503).json({ error: "unsigned", message: "Signing is not available." });
  const passport = req.body?.passport;
  if (!passport || typeof passport !== "object") return res.status(400).json({ error: "missing" });
  const fp = await fingerprint(passport);
  const sig = createHmac("sha256", secret).update(canonical(passport)).digest("hex");
  if (req.body?.action === "verify") {
    const given = String(req.body?.signature ?? "");
    const valid = given.length === sig.length && timingSafeEqual(Buffer.from(given), Buffer.from(sig));
    return res.json({ valid, fingerprint: fp });
  }
  return res.json({ fingerprint: fp, signature: sig });
}
