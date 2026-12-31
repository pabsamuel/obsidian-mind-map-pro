// Test key material: a fresh Ed25519 key pair and a signer using the real key format.
import { assembleKey, b64urlEncode, type LicensePayload, signingInput } from "../../src/license/format";

export interface TestKeys {
  jwk: JsonWebKey;
  privateKey: CryptoKey;
  publicKeys: Record<string, string>;
}

export async function makeKeys(kid = "k1"): Promise<TestKeys> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.privateKey)), kid } as JsonWebKey;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { jwk, privateKey: pair.privateKey, publicKeys: { [kid]: b64urlEncode(raw) } };
}

export function payload(p: Partial<LicensePayload> = {}): LicensePayload {
  return { v: 1, prod: "mind-map-pro", plan: "pro", eh: "0123456789abcdef", kid: "k_test_0001", pk: "k1", iat: "2026-10-04", ...p };
}

export async function signKey(keys: TestKeys, p: Partial<LicensePayload> = {}): Promise<string> {
  const input = signingInput(payload(p));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, keys.privateKey, new TextEncoder().encode(input)));
  return assembleKey(input, sig);
}
