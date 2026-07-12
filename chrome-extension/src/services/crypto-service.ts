import sodium from "libsodium-wrappers-sumo";
import { canonicalJson, utf8 } from "../shared/canonical.js";
import type { EncryptedItemEnvelope, VaultHeader, WrappedKey } from "../shared/contracts.js";

const decoder = new TextDecoder();
export const wrapAad = (vaultId: string, purpose: "password-wrap" | "recovery-wrap") => utf8(canonicalJson({ formatVersion: 1, purpose, vaultId }));
const headerMacAad = (vaultId: string) => utf8(`header|${vaultId}|1`);
const HEADER_MAC_PLAINTEXT = utf8("vaultbridge/header/v1");
export const ITEM_AAD = (item: Pick<EncryptedItemEnvelope, "deviceId" | "formatVersion" | "itemId" | "itemType" | "operationType" | "revision" | "vaultId">) =>
  utf8(canonicalJson({ deviceId: item.deviceId, formatVersion: item.formatVersion, itemId: item.itemId, itemType: item.itemType, operationType: item.operationType, revision: item.revision, vaultId: item.vaultId }));

export class CryptoService {
  private initialized = false;
  async ready(): Promise<void> { if (!this.initialized) { await sodium.ready; this.initialized = true; } }
  randomBytes(length: number): Uint8Array { if (!this.initialized) throw new Error("Crypto is not ready."); return sodium.randombytes_buf(length); }
  uuid(): string { const bytes = this.randomBytes(16); bytes[6] = (bytes[6]! & 0x0f) | 0x40; bytes[8] = (bytes[8]! & 0x3f) | 0x80; const hex = sodium.to_hex(bytes); return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`; }
  b64(bytes: Uint8Array): string { return sodium.to_base64(bytes, sodium.base64_variants.URLSAFE_NO_PADDING); }
  fromB64(value: string): Uint8Array { try { return sodium.from_base64(value, sodium.base64_variants.URLSAFE_NO_PADDING); } catch { throw new Error("Invalid base64url data."); } }
  async passwordKey(password: string, salt: Uint8Array, config: VaultHeader["kdf"]): Promise<Uint8Array> {
    await this.ready();
    if (salt.length < 16 || config.algorithm !== "argon2id" || config.outputBytes !== 32 || config.memoryKiB < 65536 || config.iterations < 3) throw new Error("Unsafe KDF configuration.");
    return sodium.crypto_pwhash(32, password.normalize("NFC"), salt, config.iterations, config.memoryKiB * 1024, sodium.crypto_pwhash_ALG_ARGON2ID13);
  }
  async recoveryKey(recoveryKey: Uint8Array, vaultId: string): Promise<Uint8Array> {
    if (recoveryKey.length !== 32) throw new Error("Invalid recovery key.");
    if (!globalThis.crypto?.subtle) throw new Error("WebCrypto HKDF is unavailable.");
    const material = await globalThis.crypto.subtle.importKey("raw", recoveryKey, "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await globalThis.crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: utf8(vaultId), info: utf8("vaultbridge/v1/recovery-wrap") }, material, 256));
  }
  encrypt(plaintext: Uint8Array, key: Uint8Array, aad: Uint8Array): WrappedKey {
    if (key.length !== 32) throw new Error("Invalid encryption key.");
    const nonce = this.randomBytes(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
    return { algorithm: "xchacha20-poly1305", nonce: this.b64(nonce), ciphertext: this.b64(sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(plaintext, aad, null, nonce, key)) };
  }
  decrypt(box: WrappedKey, key: Uint8Array, aad: Uint8Array): Uint8Array {
    if (box.algorithm !== "xchacha20-poly1305" || key.length !== 32) throw new Error("Invalid encrypted object.");
    const nonce = this.fromB64(box.nonce); if (nonce.length !== 24) throw new Error("Invalid nonce length.");
    try { return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, this.fromB64(box.ciphertext), aad, nonce, key); } catch { throw new Error("Encrypted object authentication failed."); }
  }
  hash(bytes: Uint8Array): string { return this.b64(sodium.crypto_hash_sha256(bytes)); }
  /** V1 wire format: base64url(nonce24 || XChaCha ciphertext+tag) of the fixed header sentinel. */
  headerMac(headerWithoutMac: Omit<VaultHeader, "headerMac">, vaultKey: Uint8Array): string {
    const box = this.encrypt(HEADER_MAC_PLAINTEXT, vaultKey, headerMacAad(headerWithoutMac.vaultId));
    const nonce = this.fromB64(box.nonce); const ciphertext = this.fromB64(box.ciphertext); const combined = new Uint8Array(nonce.length + ciphertext.length); combined.set(nonce); combined.set(ciphertext, nonce.length); return this.b64(combined);
  }
  verifyHeaderMac(header: VaultHeader, vaultKey: Uint8Array): void {
    const encoded = this.fromB64(header.headerMac); if (encoded.length < 24 + 16) throw new Error("Vault header authentication failed.");
    const plaintext = this.decrypt({ algorithm: "xchacha20-poly1305", nonce: this.b64(encoded.slice(0, 24)), ciphertext: this.b64(encoded.slice(24)) }, vaultKey, headerMacAad(header.vaultId));
    if (decoder.decode(plaintext) !== "vaultbridge/header/v1") throw new Error("Vault header authentication failed.");
  }
}
