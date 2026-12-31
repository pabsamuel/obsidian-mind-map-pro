// Release gate: a build without a license public key would reject every Pro key. Also checks that the
// version files agree. (Scripts are not part of the plugin bundle.)
import { readFileSync } from "node:fs";

const problems = [];
const keys = JSON.parse(readFileSync("src/license/public-keys.json", "utf8")).keys ?? {};
if (Object.keys(keys).length === 0) problems.push("src/license/public-keys.json has no public key; add the licence verification key before building a release.");
const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const versions = JSON.parse(readFileSync("versions.json", "utf8"));
if (pkg.version !== manifest.version) problems.push(`package.json ${pkg.version} != manifest.json ${manifest.version}`);
if (versions[manifest.version] !== manifest.minAppVersion) problems.push("versions.json does not list this version");
const revoked = JSON.parse(readFileSync("src/license/revoked.json", "utf8")).revoked;
if (!Array.isArray(revoked)) problems.push("src/license/revoked.json must contain a revoked array");
if (problems.length) {
  for (const p of problems) console.error(`RELEASE BLOCKED: ${p}`);
  process.exit(1);
}
console.log("Release checks passed.");
