import { createCodeChallenge, createRandomVerifier, createState } from "../security/pkce.js";
import { createHeader, derivePasswordKey, deriveRecoveryKey, encryptWithNonce, fromBase64Url, itemAad, sha256, unlockWithPassword, utf8 } from "../crypto/vault-crypto.js";
import { isPublicOAuthConfig } from "../services/google-drive.js";
import { previewCsv } from "../services/csv-import.js";
import { isSafeExactHostMatch, parseContentMessage, parsePopupMessage } from "../security/messaging.js";
import { isEncryptedItemEnvelope } from "../shared/schema-contract.js";
import { FirefoxSyncEngine, validateRemoteSyncBytes } from "../services/sync-service.js";
import type { EncryptedItemEnvelope } from "../shared/schema-contract.js";
import type { VaultStore } from "../storage/vault-store.js";

export interface SelfCheckResult { name: string; passed: boolean; detail?: string; }

export async function runSelfChecks(): Promise<SelfCheckResult[]> {
  const checks: Array<[string, () => boolean | Promise<boolean>]> = [
    ["Accepts a valid encrypted item envelope", () => isEncryptedItemEnvelope(validEnvelope())],
    ["Rejects plaintext-shaped envelopes", () => !isEncryptedItemEnvelope({ ...validEnvelope(), password: "not allowed" })],
    ["Validates only bounded encrypted remote sync objects for the active vault", () => {
      const bytes = new TextEncoder().encode(JSON.stringify(remoteOperation(validEnvelope())));
      return validateRemoteSyncBytes(bytes, "vault-id").valid && !validateRemoteSyncBytes(bytes, "other-vault").valid && !validateRemoteSyncBytes(new Uint8Array(512 * 1024 + 1), "vault-id").valid;
    }],
    ["Keeps sync safely disabled when no direct provider is configured", async () => {
      const store = new MemorySyncStore(); const engine = new FirefoxSyncEngine(store as unknown as VaultStore, "vault-id", "device-id-12345678");
      const result = await engine.synchronize(); return result.state === "disabled" && store.calls === 0;
    }],
    ["Queues only encrypted envelopes with monotonic device counters", async () => {
      const store = new MemorySyncStore(); const engine = new FirefoxSyncEngine(store as unknown as VaultStore, "vault-id", "device-id-12345678");
      const first = await engine.queue(validEnvelope()); const second = await engine.queue({ ...validEnvelope(), itemId: "item-id-2", revision: 2 });
      return first.deviceCounter === 1 && second.deviceCounter === 2 && store.pending.length === 2 && !JSON.stringify(store.pending).includes("synthetic plaintext");
    }],
    ["Snapshots before a remote overwrite and preserves both conflict branches", async () => {
      const store = new MemorySyncStore(); const current = { ...validEnvelope(), revision: 1, ciphertext: "local-ciphertext", contentHash: "local-hash" }; await store.putEnvelope(current);
      const engine = new FirefoxSyncEngine(store as unknown as VaultStore, "vault-id", "device-id-12345678");
      const newer = { ...validEnvelope(), revision: 2, ciphertext: "remote-ciphertext", contentHash: "remote-hash" };
      const applied = await engine.applyRemoteBytes(new TextEncoder().encode(JSON.stringify(remoteOperation(newer))), "remote-new");
      const stale = await engine.applyRemoteBytes(new TextEncoder().encode(JSON.stringify(remoteOperation(current))), "remote-old");
      return applied.applied && applied.conflict && stale.conflict && store.snapshots.length === 1 && store.conflicts.length === 2 && (await store.getCurrentEnvelope("item-id"))?.revision === 2;
    }],
    ["Quarantines malformed remote data without changing current encrypted state", async () => {
      const store = new MemorySyncStore(); const current = validEnvelope(); await store.putEnvelope(current);
      const engine = new FirefoxSyncEngine(store as unknown as VaultStore, "vault-id", "device-id-12345678");
      const result = await engine.applyRemoteBytes(new TextEncoder().encode("not-json"), "bad");
      return result.quarantined && store.quarantined.length === 1 && (await store.getCurrentEnvelope("item-id"))?.ciphertext === current.ciphertext;
    }],
    ["Rejects a lookalike autofill domain", () => !isSafeExactHostMatch("https://example.com", "https://example.com.attacker.test")],
    ["Allows only exact HTTPS host matching", () => isSafeExactHostMatch("https://login.example.com/a", "https://login.example.com") && !isSafeExactHostMatch("http://login.example.com", "https://login.example.com")],
    ["Rejects malformed popup messages", () => parsePopupMessage({ type: "SET_AUTO_LOCK_MINUTES", minutes: 0 }) === undefined],
    ["Rejects non-HTTP content origins", () => parseContentMessage({ type: "PAGE_CONTEXT", origin: "moz-extension://fake", isTopFrame: true }) === undefined],
    ["Creates PKCE verifier, state, and SHA-256 challenge", async () => {
      const verifier = createRandomVerifier();
      const state = createState();
      const challenge = await createCodeChallenge(verifier);
      return verifier.length >= 43 && state.length >= 43 && challenge.length >= 43 && verifier !== state;
    }],
    ["Matches the V1 Argon2id and recovery HKDF vectors", async () => {
      const passwordKey = await derivePasswordKey("correct horse battery staple", { algorithm: "argon2id", salt: "MDEyMzQ1Njc4OWFiY2RlZg", memoryKiB: 65536, iterations: 3, parallelism: 1, outputBytes: 32 });
      const recoveryKey = await deriveRecoveryKey(fromBase64Url("ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8"), "11111111-1111-4111-8111-111111111111");
      return b64(passwordKey) === "lMhvVBq9s9mqv-pZqgOWNUlIPpwLGnkzbna1TO5skX4" && b64(recoveryKey) === "4-2IgvJUL4Nx5q_cHPSS0p-jT9EldpTc7kWaK8LJdXc";
    }],
    ["Matches the V1 XChaCha password-wrapper vector", async () => {
      const key = fromBase64Url("lMhvVBq9s9mqv-pZqgOWNUlIPpwLGnkzbna1TO5skX4");
      const vaultKey = fromBase64Url("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8");
      const wrapped = await encryptWithNonce(key, vaultKey, "{\"formatVersion\":1,\"purpose\":\"password-wrap\",\"vaultId\":\"11111111-1111-4111-8111-111111111111\"}", fromBase64Url("MDEyMzQ1Njc4OWFiY2RlZmdoaWprbG1u"));
      return wrapped.ciphertext === "UiSKgxwdIhtEYIQLZcBoGOqV28HQu3O6R-TqZ2KUP978hbS0Lnfkvft2WS9us4Fu";
    }],
    ["Builds canonical V1 item AAD and content hash", () => {
      const aad = itemAad({ vaultId: "11111111-1111-4111-8111-111111111111", itemId: "22222222-2222-4222-8222-222222222222", itemType: "login", revision: 1, deviceId: "33333333-3333-4333-8333-333333333333", operationType: "create" });
      return aad === "{\"deviceId\":\"33333333-3333-4333-8333-333333333333\",\"formatVersion\":1,\"itemId\":\"22222222-2222-4222-8222-222222222222\",\"itemType\":\"login\",\"operationType\":\"create\",\"revision\":1,\"vaultId\":\"11111111-1111-4111-8111-111111111111\"}" && sha256(utf8("{\"createdAt\":1700000000000,\"favorite\":true,\"id\":\"22222222-2222-4222-8222-222222222222\",\"lastWriterDeviceId\":\"33333333-3333-4333-8333-333333333333\",\"notes\":\"Synthetic fixture only\",\"parentRevisionHash\":null,\"password\":\"not-a-real-password\",\"revision\":1,\"tags\":[\"demo\",\"work\"],\"title\":\"Example login\",\"type\":\"login\",\"updatedAt\":1700000001000,\"urls\":[\"https://accounts.example.test/login\"],\"username\":\"demo@example.test\"}")) === "WeWHeR8VQSxwfMzJ4cK9oh-yK-h9K9MiT7C7tX1PVOU";
    }],
    ["Requires a real user-supplied public OAuth client ID", () => !isPublicOAuthConfig({ clientId: "" }) && isPublicOAuthConfig({ clientId: "12345-test.apps.googleusercontent.com" })],
    ["Parses quoted CSV and identifies duplicate imports", () => { const preview = previewCsv("name,username,password,url,note\n\"Example, Inc.\",alice,synthetic,example.test,hello", [{ title: "Example, Inc.", username: "alice", urls: ["https://example.test/"] }]); return preview.rows.length === 1 && preview.rows[0]!.title === "Example, Inc." && preview.duplicates[0] === 2; }]
    , ["Authenticates the V1 headerMac envelope", async () => { const { header, vaultKey } = await createHeader("synthetic-master-password"); const unlocked = await unlockWithPassword(header, "synthetic-master-password"); const tampered = { ...header, headerMac: `${header.headerMac.slice(0, -1)}${header.headerMac.endsWith("A") ? "B" : "A"}` }; try { await unlockWithPassword(tampered, "synthetic-master-password"); return false; } catch { return unlocked.every((value, index) => value === vaultKey[index]); } }]
  ];
  const results: SelfCheckResult[] = [];
  for (const [name, check] of checks) {
    try {
      results.push({ name, passed: await check() });
    } catch {
      results.push({ name, passed: false, detail: "Check threw without exposing sensitive data." });
    }
  }
  return results;
}

function b64(bytes: Uint8Array): string { let text = ""; for (const byte of bytes) text += String.fromCharCode(byte); return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""); }

function validEnvelope() {
  return {
    formatVersion: 1 as const,
    vaultId: "vault-id",
    itemId: "item-id",
    itemType: "login" as const,
    revision: 1,
    deviceId: "device-id-12345678",
    updatedAt: 0,
    operationType: "create" as const,
    nonce: "base64-nonce",
    ciphertext: "base64-ciphertext",
    contentHash: "base64-hash"
  };
}

function remoteOperation(envelope: EncryptedItemEnvelope) { return { format: "xoovault-sync-operation" as const, version: 1 as const, operation: { formatVersion: 1 as const, operationId: "operation-id-12345678", deviceId: envelope.deviceId, deviceCounter: 1, queuedAt: 0, envelope } }; }

/** Minimal in-memory port used to test the sync decision logic independently
 * from browser IndexedDB. It only holds encrypted fixtures. */
class MemorySyncStore {
  calls = 0; counter = 0; pending: unknown[] = []; snapshots: unknown[] = []; conflicts: unknown[] = []; quarantined: unknown[] = [];
  private items = new Map<string, EncryptedItemEnvelope>(); private tombstones = new Map<string, EncryptedItemEnvelope>();
  async nextDeviceCounter(): Promise<number> { this.calls++; return ++this.counter; }
  async enqueue(value: unknown): Promise<void> { this.calls++; this.pending.push(value); }
  async listPending(): Promise<never[]> { this.calls++; return this.pending as never[]; }
  async removePending(): Promise<void> { this.calls++; }
  async getCurrentEnvelope(id: string): Promise<EncryptedItemEnvelope | undefined> { this.calls++; return this.items.get(id) ?? this.tombstones.get(id); }
  async putEnvelope(envelope: EncryptedItemEnvelope): Promise<void> { this.calls++; if (envelope.itemType === "tombstone") { this.items.delete(envelope.itemId); this.tombstones.set(envelope.itemId, envelope); } else { this.tombstones.delete(envelope.itemId); this.items.set(envelope.itemId, envelope); } }
  async getHeader(): Promise<undefined> { this.calls++; return undefined; }
  async listItems(): Promise<EncryptedItemEnvelope[]> { this.calls++; return [...this.items.values()]; }
  async listTombstones(): Promise<EncryptedItemEnvelope[]> { this.calls++; return [...this.tombstones.values()]; }
  async createSnapshot(snapshot: unknown): Promise<void> { this.calls++; this.snapshots.push(snapshot); }
  async putConflict(_id: string, envelope: EncryptedItemEnvelope): Promise<void> { this.calls++; this.conflicts.push(envelope); }
  async quarantine(value: unknown): Promise<void> { this.calls++; this.quarantined.push(value); }
}
