// Packs a passport into a shareable link and back. The fingerprint is a
// SHA-256 of the passport's canonical JSON; when the server has a signing
// secret it also adds an HMAC signature that only the server can produce.

import type { PassportData } from "../engine/passport";
import type { PassportText } from "../ai/types";

export interface SharedPassport {
  p: PassportData;
  t: PassportText | null;
  fp: string;
  sig?: string;
}

export function encodeShare(s: SharedPassport): string {
  const bytes = new TextEncoder().encode(JSON.stringify(s));
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeShare(payload: string): SharedPassport | null {
  try {
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const s = JSON.parse(new TextDecoder().decode(bytes));
    if (!s?.p || typeof s.fp !== "string") return null;
    return s as SharedPassport;
  } catch {
    return null;
  }
}
