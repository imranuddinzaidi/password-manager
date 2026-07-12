import sodium from "libsodium-wrappers-sumo";

export interface KdfParameters { algorithm: "argon2id"; salt: string; memoryKiB: number; iterations: number; parallelism: 1; outputBytes: 32; }
export interface KeyWrapper { algorithm: "xchacha20-poly1305"; nonce: string; ciphertext: string; }
export interface VaultHeader {
  format: "backend-free-vault"; version: 1; vaultId: string; createdAt: number; kdf: KdfParameters;
  passwordWrappedVaultKey: KeyWrapper; recoveryWrappedVaultKey: KeyWrapper;
  encryption: "xchacha20-poly1305"; migration: null; headerMac: string;
}

export async function ready(): Promise<void> { await sodium.ready; }
export function canonicalJson(value: unknown): string { return serialize(value); }
export function utf8(value: string): Uint8Array { return new TextEncoder().encode(value.normalize("NFC")); }
export function base64Url(bytes: Uint8Array): string { return sodium.to_base64(bytes, sodium.base64_variants.URLSAFE_NO_PADDING); }
export function fromBase64Url(value: string): Uint8Array { return sodium.from_base64(value, sodium.base64_variants.URLSAFE_NO_PADDING); }
export function randomBytes(length: number): Uint8Array { return sodium.randombytes_buf(length); }
export function randomUuid(): string { return crypto.randomUUID().toLowerCase(); }
export function sha256(value: Uint8Array): string { return base64Url(sodium.crypto_hash_sha256(value)); }

export async function derivePasswordKey(password: string, kdf: KdfParameters): Promise<Uint8Array> {
  await ready();
  return sodium.crypto_pwhash(32, password.normalize("NFC"), fromBase64Url(kdf.salt), kdf.iterations,
    kdf.memoryKiB * 1024, sodium.crypto_pwhash_ALG_ARGON2ID13);
}

export async function deriveRecoveryKey(recoveryKey: Uint8Array, vaultId: string): Promise<Uint8Array> {
  const material = await crypto.subtle.importKey("raw", recoveryKey, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: utf8(vaultId), info: utf8("vaultbridge/v1/recovery-wrap") }, material, 256);
  return new Uint8Array(bits);
}

export async function encrypt(key: Uint8Array, plaintext: Uint8Array, aad: string): Promise<KeyWrapper> {
  await ready();
  const nonce = randomBytes(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  return encryptWithNonce(key, plaintext, aad, nonce);
}
export async function encryptWithNonce(key: Uint8Array, plaintext: Uint8Array, aad: string, nonce: Uint8Array): Promise<KeyWrapper> {
  await ready();
  if (nonce.length !== sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES) throw new Error("Invalid XChaCha20 nonce.");
  return { algorithm: "xchacha20-poly1305", nonce: base64Url(nonce), ciphertext: base64Url(sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(plaintext, utf8(aad), null, nonce, key)) };
}

export async function decrypt(key: Uint8Array, wrapper: KeyWrapper, aad: string): Promise<Uint8Array> {
  await ready();
  const nonce = fromBase64Url(wrapper.nonce);
  if (nonce.length !== sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES) throw new Error("Invalid XChaCha20 nonce.");
  try { return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, fromBase64Url(wrapper.ciphertext), utf8(aad), nonce, key); }
  catch { throw new Error("Authentication failed; encrypted data may be corrupt or tampered."); }
}

export async function createHeader(masterPassword: string): Promise<{ header: VaultHeader; vaultKey: Uint8Array; recoveryKey: Uint8Array }> {
  await ready();
  const vaultId = randomUuid();
  const kdf: KdfParameters = { algorithm: "argon2id", salt: base64Url(randomBytes(16)), memoryKiB: 65536, iterations: 3, parallelism: 1, outputBytes: 32 };
  const vaultKey = randomBytes(32);
  const recoveryKey = randomBytes(32);
  const passwordKey = await derivePasswordKey(masterPassword, kdf);
  const recoveryWrapKey = await deriveRecoveryKey(recoveryKey, vaultId);
  const headerWithoutMac = {
    format: "backend-free-vault" as const, version: 1 as const, vaultId, createdAt: Date.now(), kdf,
    passwordWrappedVaultKey: await encrypt(passwordKey, vaultKey, wrapperAad("password-wrap", vaultId)),
    recoveryWrappedVaultKey: await encrypt(recoveryWrapKey, vaultKey, wrapperAad("recovery-wrap", vaultId)),
    encryption: "xchacha20-poly1305" as const, migration: null
  };
  const headerMac = await createHeaderMac(vaultKey, vaultId);
  return { header: { ...headerWithoutMac, headerMac }, vaultKey, recoveryKey };
}

export async function unlockWithPassword(header: VaultHeader, password: string): Promise<Uint8Array> {
  const vaultKey = await decrypt(await derivePasswordKey(password, header.kdf), header.passwordWrappedVaultKey, wrapperAad("password-wrap", header.vaultId));
  await verifyHeader(header, vaultKey); return vaultKey;
}
export async function unlockWithRecoveryKey(header: VaultHeader, recovery: Uint8Array): Promise<Uint8Array> {
  const vaultKey = await decrypt(await deriveRecoveryKey(recovery, header.vaultId), header.recoveryWrappedVaultKey, wrapperAad("recovery-wrap", header.vaultId));
  await verifyHeader(header, vaultKey); return vaultKey;
}
export async function rewrapPassword(header: VaultHeader, vaultKey: Uint8Array, newPassword: string): Promise<VaultHeader> {
  const replacement = { ...header, passwordWrappedVaultKey: await encrypt(await derivePasswordKey(newPassword, header.kdf), vaultKey, wrapperAad("password-wrap", header.vaultId)) };
  return { ...replacement, headerMac: await createHeaderMac(vaultKey, header.vaultId) };
}

export function itemAad(meta: { vaultId: string; itemId: string; itemType: string; revision: number; deviceId: string; operationType: string }): string {
  return canonicalJson({ deviceId: meta.deviceId, formatVersion: 1, itemId: meta.itemId, itemType: meta.itemType, operationType: meta.operationType, revision: meta.revision, vaultId: meta.vaultId });
}

function wrapperAad(purpose: "password-wrap" | "recovery-wrap", vaultId: string): string { return canonicalJson({ formatVersion: 1, purpose, vaultId }); }
async function createHeaderMac(vaultKey: Uint8Array, vaultId: string): Promise<string> {
  const wrapped = await encrypt(vaultKey, utf8("vaultbridge/header/v1"), `header|${vaultId}|1`);
  const packed = new Uint8Array(fromBase64Url(wrapped.nonce).length + fromBase64Url(wrapped.ciphertext).length);
  packed.set(fromBase64Url(wrapped.nonce)); packed.set(fromBase64Url(wrapped.ciphertext), 24); return base64Url(packed);
}
async function verifyHeader(header: VaultHeader, vaultKey: Uint8Array): Promise<void> {
  const packed = fromBase64Url(header.headerMac); if (packed.length < 24 + 16) throw new Error("Vault header authentication failed.");
  const plaintext = await decrypt(vaultKey, { algorithm: "xchacha20-poly1305", nonce: base64Url(packed.slice(0, 24)), ciphertext: base64Url(packed.slice(24)) }, `header|${header.vaultId}|1`);
  if (new TextDecoder().decode(plaintext) !== "vaultbridge/header/v1") throw new Error("Vault header authentication failed.");
}
function serialize(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value.normalize("NFC"));
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") { if (!Number.isSafeInteger(value) || value < 0) throw new Error("Canonical JSON only permits non-negative safe integers."); return String(value); }
  if (Array.isArray(value)) return `[${value.map(serialize).join(",")}]`;
  if (typeof value === "object" && value) {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key.normalize("NFC"))}:${serialize(record[key])}`).join(",")}}`;
  }
  throw new Error("Unsupported canonical JSON value.");
}
