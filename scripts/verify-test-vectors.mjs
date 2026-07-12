import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const required = [
  "shared-core/test-fixtures/empty-vault.json",
  "shared-core/test-fixtures/login-item.json",
  "shared-core/test-fixtures/secure-note.json",
  "shared-core/test-fixtures/tombstone.json",
  "shared-core/test-fixtures/concurrent-conflict.json",
  "test-vectors/encryption/crypto-v1.json",
  "test-vectors/encryption/failure-cases.json",
  "test-vectors/vault-v1/canonical-item.json",
  "test-vectors/sync/revision-conflict.json",
  "test-vectors/expected-results/import-normalization.json",
  "test-vectors/expected-results/vault-failures.json"
];

function fail(message) { throw new Error(message); }
function readJson(relative) { return JSON.parse(readFileSync(join(root, relative), "utf8")); }
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  if (typeof value === "number" && (!Number.isSafeInteger(value) || value < 0)) fail("vectors require non-negative safe integers");
  return JSON.stringify(value);
}

for (const relative of required) if (!existsSync(join(root, relative))) fail(`Missing ${relative}`);
for (const file of readdirSync(join(root, "shared-core", "schemas"))) {
  if (!file.endsWith(".json")) continue;
  try { JSON.parse(readFileSync(join(root, "shared-core", "schemas", file), "utf8")); }
  catch { fail(`Invalid JSON schema: ${file}`); }
}
const vector = readJson("test-vectors/vault-v1/canonical-item.json");
const fixture = readJson(vector.fixture);
const rendered = canonical(fixture);
if (rendered !== vector.canonicalUtf8) fail("Canonical item serialization mismatch");
const digest = createHash("sha256").update(rendered, "utf8").digest("hex");
if (digest !== vector.sha256) fail("Canonical item SHA-256 mismatch");
const failures = readJson("test-vectors/encryption/failure-cases.json");
for (const name of ["wrongPassword", "wrongRecoveryKey", "tamperedCiphertext", "tamperedAssociatedData", "nonceLength", "nonceUniqueness"]) {
  if (!(name in failures)) fail(`Missing encryption failure case: ${name}`);
}
console.log("Shared structural vectors verified: canonical serialization, SHA-256, schemas, fixtures, and failure categories.");
