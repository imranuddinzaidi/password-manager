const sodium = require("libsodium-wrappers-sumo");
const { hkdfSync } = require("node:crypto");

const b64 = (bytes) => sodium.to_base64(bytes, sodium.base64_variants.URLSAFE_NO_PADDING);
const fromB64 = (value) => sodium.from_base64(value, sodium.base64_variants.URLSAFE_NO_PADDING);
const equal = (actual, expected, name) => { if (actual !== expected) throw new Error(`${name} did not match the V1 test vector.`); };

sodium.ready.then(() => {
  const passwordKey = sodium.crypto_pwhash(32, "correct horse battery staple", fromB64("MDEyMzQ1Njc4OWFiY2RlZg"), 3, 65536 * 1024, sodium.crypto_pwhash_ALG_ARGON2ID13);
  equal(b64(passwordKey), "lMhvVBq9s9mqv-pZqgOWNUlIPpwLGnkzbna1TO5skX4", "Argon2id key");
  const recoveryKey = hkdfSync("sha256", fromB64("ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8"), Buffer.from("11111111-1111-4111-8111-111111111111"), Buffer.from("vaultbridge/v1/recovery-wrap"), 32);
  equal(b64(new Uint8Array(recoveryKey)), "h1QIKo8VEdcrejkzshY769exgSYOjB4aOEmr93d5MW0", "Recovery HKDF key");
  const vaultKey = fromB64("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8");
  const passwordNonce = fromB64("MDEyMzQ1Njc4OWFiY2RlZmdoaWprbG1u");
  const passwordAad = sodium.from_string('{"formatVersion":1,"purpose":"password-wrap","vaultId":"11111111-1111-4111-8111-111111111111"}');
  equal(b64(sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(vaultKey, passwordAad, null, passwordNonce, passwordKey)), "UiSKgxwdIhtEYIQLZcBoGOqV28HQu3O6R-TqZ2KUP978hbS0Lnfkvft2WS9us4Fu", "Password wrapper");
  const headerNonce = sodium.from_string("0123456789abcdefghijklmn");
  const headerCiphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(sodium.from_string("vaultbridge/header/v1"), sodium.from_string("header|11111111-1111-4111-8111-111111111111|1"), null, headerNonce, vaultKey);
  equal(sodium.to_string(sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, headerCiphertext, sodium.from_string("header|11111111-1111-4111-8111-111111111111|1"), headerNonce, vaultKey)), "vaultbridge/header/v1", "Header integrity sentinel");
  console.log("PASS V1 Argon2id, HKDF-SHA256, and XChaCha20-Poly1305 vectors");
}).catch((error) => { console.error(error); process.exitCode = 1; });
