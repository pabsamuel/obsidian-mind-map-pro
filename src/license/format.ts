// License key format, shared by the plugin (offline verification) and the licensing Worker (signing):
//   "MMP1.<base64url(JSON payload)>.<base64url(Ed25519 signature over 'MMP1.<payload>')>"
// Keys are perpetual unless the payload has `exp` (support/review keys). No network is ever used to check a
// key: the plugin verifies the signature against public keys bundled in the release.
// Pure and import-free so that Node scripts and the Worker can load this file directly.

// `Object.hasOwn` needs iOS Safari 15.4+; mobile Obsidian may run on older WebViews.
const hasOwn = (o: object, key: string): boolean => Object.prototype.hasOwnProperty.call(o, key);

export type Plan = "pro" | "pro_manual";
export const PLANS: Record<Plan, { label: string }> = {
  pro: { label: "Mind Map Pro" },
  pro_manual: { label: "Mind Map Pro" },
};
export const KEY_PREFIX = "MMP1";
export const PRODUCT = "mind-map-pro";

export interface LicensePayload {
  v: 1;
  prod: typeof PRODUCT;
  plan: Plan;
  /**
   * First 16 hex chars of SHA-256 of the issuer's lower-cased identifier. Website purchases use a random-proof
   * based pseudonym (no e-mail is collected); keys issued by hand use the e-mail address given.
   */
  eh: string;
  /** Key id (revocation lists name key ids). */
  kid: string;
  /** Signing key id (rotation). */
  pk: string;
  /** Issue date YYYY-MM-DD. */
  iat: string;
  /** Optional last valid day YYYY-MM-DD; absent = perpetual. */
  exp?: string;
}

export type Verifier = (publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array) => Promise<boolean>;

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("bad_base64");
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validatePayload(p: unknown): p is LicensePayload {
  if (typeof p !== "object" || p === null) return false;
  const o = p as Record<string, unknown>;
  return (
    o.v === 1 &&
    o.prod === PRODUCT &&
    typeof o.plan === "string" &&
    hasOwn(PLANS, o.plan) &&
    typeof o.eh === "string" &&
    /^[0-9a-f]{16}$/.test(o.eh) &&
    typeof o.kid === "string" &&
    /^[A-Za-z0-9_-]{4,40}$/.test(o.kid) &&
    typeof o.pk === "string" &&
    /^[A-Za-z0-9_-]{1,20}$/.test(o.pk) &&
    typeof o.iat === "string" &&
    DATE.test(o.iat) &&
    (o.exp === undefined || (typeof o.exp === "string" && DATE.test(o.exp)))
  );
}

/** The exact text that gets signed. */
export function signingInput(payload: LicensePayload): string {
  return `${KEY_PREFIX}.${b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)))}`;
}

export function assembleKey(input: string, signature: Uint8Array): string {
  return `${input}.${b64urlEncode(signature)}`;
}

export type VerifyFailure = "empty" | "format" | "unknown_signing_key" | "bad_signature" | "expired" | "revoked";
export type VerifyResult =
  | { ok: true; payload: LicensePayload }
  | { ok: false; reason: VerifyFailure; payload?: LicensePayload };

export async function verifyKey(
  rawKey: string,
  publicKeys: Record<string, string>,
  verify: Verifier,
  now: Date,
  revoked: ReadonlySet<string> = new Set(),
): Promise<VerifyResult> {
  const key = rawKey.replace(/\s+/g, "");
  if (!key) return { ok: false, reason: "empty" };
  const parts = key.split(".");
  if (parts.length !== 3 || parts[0] !== KEY_PREFIX || parts[1]!.length > 2000)
    return { ok: false, reason: "format" };
  let payload: unknown;
  let sig: Uint8Array;
  try {
    payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b64urlDecode(parts[1]!)));
    sig = b64urlDecode(parts[2]!);
  } catch {
    return { ok: false, reason: "format" };
  }
  if (!validatePayload(payload) || sig.length !== 64) return { ok: false, reason: "format" };
  const pub = hasOwn(publicKeys, payload.pk) ? publicKeys[payload.pk] : undefined;
  if (!pub) return { ok: false, reason: "unknown_signing_key" };
  let valid = false;
  try {
    valid = await verify(b64urlDecode(pub), new TextEncoder().encode(`${parts[0]}.${parts[1]}`), sig);
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, reason: "bad_signature" };
  if (revoked.has(payload.kid)) return { ok: false, reason: "revoked", payload };
  if (payload.exp && now.getTime() > Date.parse(`${payload.exp}T23:59:59Z`))
    return { ok: false, reason: "expired", payload };
  return { ok: true, payload };
}
