// Offline license check: Ed25519 signature against the public keys bundled with this release (pure-JS
// verifier, no network). Key ids of refunded purchases are listed in revoked.json at release time.
import { verifyAsync } from "@noble/ed25519";
import { type LicensePayload, type Verifier, type VerifyFailure, verifyKey } from "./format";
import publicKeyFile from "./public-keys.json";
import revokedFile from "./revoked.json";

export const nobleVerifier: Verifier = (publicKey, message, signature) =>
  verifyAsync(signature, message, publicKey);

export interface LicenseState {
  pro: boolean;
  reason: "ok" | VerifyFailure;
  payload?: LicensePayload;
}

export interface LicenseDeps {
  publicKeys: Record<string, string>;
  revoked: ReadonlySet<string>;
  verifier: Verifier;
}

export const bundledLicenseDeps: LicenseDeps = {
  publicKeys: publicKeyFile.keys,
  revoked: new Set(revokedFile.revoked as string[]),
  verifier: nobleVerifier,
};

export async function checkLicense(key: string, now: Date, deps: LicenseDeps = bundledLicenseDeps): Promise<LicenseState> {
  const r = await verifyKey(key, deps.publicKeys, deps.verifier, now, deps.revoked);
  return r.ok ? { pro: true, reason: "ok", payload: r.payload } : { pro: false, reason: r.reason, ...(r.payload ? { payload: r.payload } : {}) };
}

/** User-facing text for a failed check. */
export function licenseMessage(reason: LicenseState["reason"]): string {
  switch (reason) {
    case "ok":
      return "Pro is active. Thank you for supporting Mind Map Pro.";
    case "empty":
      return "No license key entered. Free features are fully available.";
    case "format":
      return "This does not look like a Mind Map Pro license key. Copy the whole key from the product page, where it was delivered after payment.";
    case "unknown_signing_key":
      return "This key was signed with a newer key. Update the plugin, then try again.";
    case "bad_signature":
      return "This license key is not valid. Check that it was copied completely.";
    case "expired":
      return "This license key has expired.";
    case "revoked":
      return "This license key was refunded or disabled. Contact support if this is a mistake.";
  }
}
