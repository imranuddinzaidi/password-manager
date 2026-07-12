import { createHash, hkdfSync } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const sodium = require("libsodium-wrappers-sumo");
await sodium.ready;
const root = resolve(import.meta.dirname, "..");
const vector = JSON.parse(readFileSync(resolve(root, "test-vectors/encryption/crypto-v1.json"), "utf8"));
const decoder = new TextDecoder();
const encoder = new TextEncoder();
const fromBase64url = (value) => new Uint8Array(Buffer.from(value, "base64url"));
const base64url = (value) => Buffer.from(value).toString("base64url");
const canonical = (value) => Array.isArray(value) ? `[${value.map(canonical).join(",")}]` : value && typeof value === "object" ? `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}` : JSON.stringify(value);
const equal = (actual, expected, label) => { if (actual !== expected) throw new Error(`${label} mismatch`); };

const passwordKey = sodium.crypto_pwhash(32, vector.masterPasswordUtf8, fromBase64url(vector.argon2id.saltBase64url), vector.argon2id.iterations, vector.argon2id.memoryKiB * 1024, sodium.crypto_pwhash_ALG_ARGON2ID13);
equal(base64url(passwordKey), vector.argon2id.expectedWrappingKeyBase64url, "Argon2id");
const recoveryKey = fromBase64url(vector.recovery.keyBase64url);
const recoveryWrappingKey = new Uint8Array(hkdfSync("sha256", Buffer.from(recoveryKey), Buffer.from(vector.vaultId), Buffer.from(vector.recovery.hkdfInfoUtf8), 32));
equal(base64url(recoveryWrappingKey), vector.recovery.expectedWrappingKeyBase64url, "recovery HKDF");
const vaultKey = fromBase64url(vector.vaultKeyBase64url);
for (const [name, key] of [["passwordWrapper", passwordKey], ["recoveryWrapper", recoveryWrappingKey]]) {
  const input = vector[name];
  const encrypted = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(vaultKey, encoder.encode(input.aadCanonicalUtf8), null, fromBase64url(input.nonceBase64url), key);
  equal(base64url(encrypted), input.expectedCiphertextBase64url, `${name} encrypt`);
  const decrypted = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, encrypted, encoder.encode(input.aadCanonicalUtf8), fromBase64url(input.nonceBase64url), key);
  equal(base64url(decrypted), vector.vaultKeyBase64url, `${name} decrypt`);
}
const confirmation = vector.headerConfirmation;
const confirmationCiphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(encoder.encode(confirmation.plaintextUtf8), encoder.encode(confirmation.aadUtf8), null, fromBase64url(confirmation.nonceBase64url), vaultKey);
equal(base64url(new Uint8Array([...fromBase64url(confirmation.nonceBase64url), ...confirmationCiphertext])), confirmation.expectedHeaderMacBase64url, "header confirmation");
equal(decoder.decode(sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, confirmationCiphertext, encoder.encode(confirmation.aadUtf8), fromBase64url(confirmation.nonceBase64url), vaultKey)), confirmation.plaintextUtf8, "header confirmation decrypt");
const item = vector.item;
const plaintext = canonical(JSON.parse(readFileSync(resolve(root, item.fixture), "utf8")));
equal(createHash("sha256").update(plaintext).digest("base64url"), item.expectedContentHashBase64url, "content hash");
const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(encoder.encode(plaintext), encoder.encode(item.aadCanonicalUtf8), null, fromBase64url(item.nonceBase64url), vaultKey);
equal(base64url(ciphertext), item.expectedCiphertextBase64url, "item encrypt");
try { sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, ciphertext, encoder.encode(`${item.aadCanonicalUtf8}!`), fromBase64url(item.nonceBase64url), vaultKey); throw new Error("tampered AAD accepted"); } catch (error) { if (error.message === "tampered AAD accepted") throw error; }
try { sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, ciphertext, encoder.encode(item.aadCanonicalUtf8), fromBase64url(item.nonceBase64url), passwordKey); throw new Error("wrong key accepted"); } catch (error) { if (error.message === "wrong key accepted") throw error; }
console.log(`Crypto vectors verified with libsodium ${sodium.sodium_version_string()}: Argon2id, HKDF, XChaCha20-Poly1305, AAD failures.`);
