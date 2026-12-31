import { beforeAll, describe, expect, it } from "vitest";
import { b64urlDecode, b64urlEncode, signingInput, validatePayload, verifyKey } from "../src/license/format";
import { bundledLicenseDeps, checkLicense, licenseMessage, nobleVerifier } from "../src/license/verify";
import { makeKeys, payload, signKey, type TestKeys } from "./helpers/keys";

let keys: TestKeys;
beforeAll(async () => {
  keys = await makeKeys();
});
const now = new Date("2026-10-04T12:00:00Z");
const deps = () => ({ publicKeys: keys.publicKeys, revoked: new Set<string>(), verifier: nobleVerifier });

describe("license keys (offline, Ed25519)", () => {
  it("accepts a perpetual key signed by a bundled public key, with whitespace and line breaks", async () => {
    const key = await signKey(keys);
    const spaced = `  ${key.slice(0, 20)}\n${key.slice(20)}  `;
    const r = await checkLicense(spaced, now, deps());
    expect(r).toMatchObject({ pro: true, reason: "ok", payload: { plan: "pro", kid: "k_test_0001" } });
    expect((await checkLicense(key, new Date("2099-01-01"), deps())).pro).toBe(true);
  });

  it("rejects tampering, unknown signing keys, wrong products, revoked and expired keys", async () => {
    const key = await signKey(keys);
    const [prefix, body, sig] = key.split(".");
    const forged = payload({ plan: "pro_manual", kid: "k_forged_001" });
    const swapped = `${signingInput(forged)}.${sig}`;
    expect((await checkLicense(swapped, now, deps())).reason).toBe("bad_signature");
    const badSig = `${prefix}.${body}.${b64urlEncode(new Uint8Array(64))}`;
    expect((await checkLicense(badSig, now, deps())).reason).toBe("bad_signature");
    expect((await checkLicense(await signKey(keys, { pk: "k9" }), now, deps())).reason).toBe("unknown_signing_key");
    expect((await checkLicense(key, now, { ...deps(), revoked: new Set(["k_test_0001"]) })).reason).toBe("revoked");
    const exp = await signKey(keys, { exp: "2026-10-03" });
    expect(await checkLicense(exp, now, deps())).toMatchObject({ pro: false, reason: "expired", payload: { exp: "2026-10-03" } });
    expect((await checkLicense(await signKey(keys, { exp: "2026-10-04" }), now, deps())).pro).toBe(true);
    const other = await makeKeys("k1");
    expect((await checkLicense(key, now, { ...deps(), publicKeys: other.publicKeys })).reason).toBe("bad_signature");
  });

  it("rejects malformed input without throwing", async () => {
    for (const bad of ["MM1.a.b", "MMP1.a", "MMP1.!!!.x", "MMP1.e30.AA", `MMP1.${"a".repeat(2001)}.x`, "MMP1.bm90IGpzb24.AA"])
      expect((await checkLicense(bad, now, deps())).reason).toBe("format");
    expect((await checkLicense("   ", now, deps())).reason).toBe("empty");
    const throwing = { ...deps(), verifier: async () => Promise.reject(new Error("boom")) };
    expect((await checkLicense(await signKey(keys), now, throwing)).reason).toBe("bad_signature");
    const garbagePub = { ...deps(), publicKeys: { k1: "%%%" } };
    expect((await checkLicense(await signKey(keys), now, garbagePub)).reason).toBe("bad_signature");
  });

  it("validates payload fields strictly", () => {
    expect(validatePayload(payload())).toBe(true);
    expect(validatePayload(payload({ exp: "2027-01-01" }))).toBe(true);
    for (const bad of [
      null,
      "x",
      { ...payload(), v: 2 },
      { ...payload(), prod: "mindmap-io" },
      { ...payload(), plan: "pro_monthly" },
      { ...payload(), eh: "XYZ" },
      { ...payload(), kid: "a" },
      { ...payload(), pk: "" },
      { ...payload(), iat: "04.10.2026" },
      { ...payload(), exp: 5 },
    ])
      expect(validatePayload(bad)).toBe(false);
  });

  it("base64url round trip and rejects foreign alphabets", () => {
    const bytes = new Uint8Array([0, 255, 62, 63, 128]);
    expect(b64urlDecode(b64urlEncode(bytes))).toEqual(bytes);
    expect(() => b64urlDecode("a+b/")).toThrow();
  });

  it("verifyKey works with the platform verifier too (same format as the Worker signs)", async () => {
    const key = await signKey(keys);
    const webcrypto = async (pub: Uint8Array, msg: Uint8Array, sig: Uint8Array) => {
      const k = await crypto.subtle.importKey("raw", new Uint8Array(pub), { name: "Ed25519" }, false, ["verify"]);
      return crypto.subtle.verify({ name: "Ed25519" }, k, new Uint8Array(sig), new Uint8Array(msg));
    };
    expect((await verifyKey(key, keys.publicKeys, webcrypto, now)).ok).toBe(true);
  });

  it("bundled deps: no network, keys come from the release files", async () => {
    expect(bundledLicenseDeps.verifier).toBe(nobleVerifier);
    expect(typeof bundledLicenseDeps.publicKeys).toBe("object");
    expect((await checkLicense(await signKey(keys, { pk: "zz" }), now)).pro).toBe(false);
  });

  it("has a message for every outcome", () => {
    for (const r of ["ok", "empty", "format", "unknown_signing_key", "bad_signature", "expired", "revoked"] as const)
      expect(licenseMessage(r).length).toBeGreaterThan(10);
  });
});
