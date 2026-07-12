import { canonicalJson, utf8 } from "../shared/canonical.js";
import type { EncryptedItemEnvelope, ItemType, LoginItem, SecureNoteItem, Tombstone, VaultHeader, VaultItem, WrappedKey } from "../shared/contracts.js";
import { schemaAdapter } from "../shared/schema-adapter.js";
import { CryptoService, ITEM_AAD, wrapAad } from "./crypto-service.js";
import { VaultDatabase } from "./vault-database.js";
import { SyncEngine, type EncryptedSyncOperation, type MergeResult, type SyncOperation, type SyncReport } from "./sync-engine.js";
import type { RemoteObjectStore } from "./google-drive-provider.js";

type DecryptedRecord = VaultItem | Tombstone;
const decoder = new TextDecoder();
const INITIAL_KDF = { algorithm: "argon2id" as const, memoryKiB: 65536, iterations: 3, parallelism: 1, outputBytes: 32 as const };
const SYNC_AAD = (vaultId: string, operationId: string) => utf8(canonicalJson({ formatVersion: 1, operationId, purpose: "sync-operation", vaultId }));

function parseJson(bytes: Uint8Array): unknown { try { return JSON.parse(decoder.decode(bytes)); } catch { throw new Error("Encrypted vault item is malformed."); } }
function normalizeTags(tags: string[]): string[] { return [...new Set(tags.map((tag) => tag.normalize("NFC").trim()).filter(Boolean))].sort(); }
function normalizedUrls(urls: string[]): string[] { return urls.map((url) => { const parsed = new URL(url.trim()); if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Only HTTP(S) login URLs are supported."); return parsed.toString(); }); }
function validOperation(value: unknown): value is SyncOperation {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const input = value as Record<string, unknown>;
  return input.formatVersion === 1 && typeof input.operationId === "string" && typeof input.vaultId === "string" && typeof input.itemId === "string" && typeof input.deviceId === "string" && Number.isSafeInteger(input.deviceCounter) && (input.operationType === "create" || input.operationType === "update" || input.operationType === "delete" || input.operationType === "restore") && (input.parentRevision === null || Number.isSafeInteger(input.parentRevision)) && (input.parentRevisionHash === null || typeof input.parentRevisionHash === "string") && Number.isSafeInteger(input.newRevision) && Number.isSafeInteger(input.timestamp) && typeof input.envelope === "object" && input.envelope !== null;
}

export class LocalVaultService {
  private readonly crypto = new CryptoService();
  private readonly database = new VaultDatabase();
  private vaultKey: Uint8Array | null = null;
  private header: VaultHeader | null = null;
  private decrypted = new Map<string, DecryptedRecord>();
  private deviceId: string | null = null;

  async createVault(masterPassword: string): Promise<{ recoveryKey: string }> {
    if (masterPassword.length < 1) throw new Error("A master password is required.");
    if (await this.database.getHeader()) throw new Error("A local vault already exists.");
    await this.crypto.ready();
    const vaultId = this.crypto.uuid(); const vaultKey = this.crypto.randomBytes(32); const recoveryKey = this.crypto.randomBytes(32); const salt = this.crypto.randomBytes(16);
    const kdf = { ...INITIAL_KDF, salt: this.crypto.b64(salt) };
    const passwordKey = await this.crypto.passwordKey(masterPassword, salt, kdf);
    const recoveryWrappingKey = await this.crypto.recoveryKey(recoveryKey, vaultId);
    const base = {
      format: "xoovault" as const, version: 1 as const, vaultId, createdAt: Date.now(), kdf,
      passwordWrappedVaultKey: this.crypto.encrypt(vaultKey, passwordKey, wrapAad(vaultId, "password-wrap")),
      recoveryWrappedVaultKey: this.crypto.encrypt(vaultKey, recoveryWrappingKey, wrapAad(vaultId, "recovery-wrap")),
      encryption: "xchacha20-poly1305" as const, migration: null
    };
    const header: VaultHeader = { ...base, headerMac: this.crypto.headerMac(base, vaultKey) };
    await this.database.putHeader(header); this.vaultKey = vaultKey; this.header = header; await this.ensureDeviceId();
    passwordKey.fill(0); recoveryWrappingKey.fill(0);
    return { recoveryKey: this.crypto.b64(recoveryKey) };
  }

  async unlock(masterPassword: string): Promise<void> {
    await this.crypto.ready(); const header = await this.database.getHeader(); if (!header) throw new Error("No local vault exists.");
    const salt = this.crypto.fromB64(header.kdf.salt); const passwordKey = await this.crypto.passwordKey(masterPassword, salt, header.kdf);
    const key = this.crypto.decrypt(header.passwordWrappedVaultKey, passwordKey, wrapAad(header.vaultId, "password-wrap")); passwordKey.fill(0);
    if (key.length !== 32) throw new Error("Invalid vault key."); this.crypto.verifyHeaderMac(header, key);
    this.vaultKey = key; this.header = header; await this.ensureDeviceId(); await this.loadDecryptedItems();
  }

  async unlockWithRecoveryKey(recoveryKey: string): Promise<void> {
    await this.crypto.ready(); const header = await this.database.getHeader(); if (!header) throw new Error("No local vault exists.");
    const material = this.crypto.fromB64(recoveryKey); const wrappingKey = await this.crypto.recoveryKey(material, header.vaultId);
    const key = this.crypto.decrypt(header.recoveryWrappedVaultKey, wrappingKey, wrapAad(header.vaultId, "recovery-wrap")); material.fill(0); wrappingKey.fill(0);
    if (key.length !== 32) throw new Error("Invalid vault key."); this.crypto.verifyHeaderMac(header, key);
    this.vaultKey = key; this.header = header; await this.ensureDeviceId(); await this.loadDecryptedItems();
  }

  lock(): void { this.vaultKey?.fill(0); this.vaultKey = null; this.header = null; this.decrypted.clear(); }
  isUnlocked(): boolean { return this.vaultKey !== null && this.header !== null; }
  async hasVault(): Promise<boolean> { return (await this.database.getHeader()) !== null; }
  private requireUnlocked(): { key: Uint8Array; header: VaultHeader; deviceId: string } { if (!this.vaultKey || !this.header || !this.deviceId) throw new Error("Vault is locked."); return { key: this.vaultKey, header: this.header, deviceId: this.deviceId }; }
  private async ensureDeviceId(): Promise<void> { const stored = await this.database.getDeviceId(); if (stored) { this.deviceId = stored; return; } const id = this.crypto.uuid(); await this.database.putDeviceId(id); this.deviceId = id; }
  private async loadDecryptedItems(): Promise<void> { this.decrypted.clear(); for (const envelope of await this.database.listEnvelopes()) { const record = this.decryptEnvelope(envelope); this.decrypted.set(record.id, record); } }
  private decryptEnvelope(envelope: EncryptedItemEnvelope): DecryptedRecord {
    const { key, header } = this.requireUnlocked();
    if (envelope.formatVersion !== 1 || envelope.vaultId !== header.vaultId) throw new Error("Item envelope vault mismatch.");
    const plain = this.crypto.decrypt({ algorithm: "xchacha20-poly1305", nonce: envelope.nonce, ciphertext: envelope.ciphertext }, key, ITEM_AAD(envelope));
    if (this.crypto.hash(plain) !== envelope.contentHash) throw new Error("Item content hash mismatch.");
    const record = parseJson(plain) as DecryptedRecord;
    if (typeof record !== "object" || record === null || !("id" in record) || record.id !== envelope.itemId || !("type" in record)) throw new Error("Invalid encrypted item payload.");
    return record;
  }
  private async persist(record: DecryptedRecord, operationType: EncryptedItemEnvelope["operationType"], queue = true): Promise<EncryptedItemEnvelope> {
    const { key, header, deviceId } = this.requireUnlocked();
    const itemType = record.type; const envelopeBase = { formatVersion: 1 as const, vaultId: header.vaultId, itemId: record.id, itemType, revision: record.revision, deviceId, updatedAt: record.type === "tombstone" ? record.deletedAt : record.updatedAt, operationType };
    const plaintext = utf8(canonicalJson(record)); const box = this.crypto.encrypt(plaintext, key, ITEM_AAD(envelopeBase));
    const envelope: EncryptedItemEnvelope = { ...envelopeBase, nonce: box.nonce, ciphertext: box.ciphertext, contentHash: this.crypto.hash(plaintext) };
    await this.database.putEnvelope(envelope); this.decrypted.set(record.id, record);
    if (queue) {
      const deviceCounter = (await this.database.getDeviceCounter()) + 1;
      await this.database.putDeviceCounter(deviceCounter);
      await this.database.queueOperation(this.encryptSyncOperation({
        formatVersion: 1, operationId: this.crypto.uuid(), vaultId: header.vaultId, itemId: record.id, deviceId,
        deviceCounter, operationType, parentRevision: record.revision > 1 ? record.revision - 1 : null,
        parentRevisionHash: record.parentRevisionHash, newRevision: record.revision,
        timestamp: envelope.updatedAt, envelope
      }));
    }
    return envelope;
  }
  private encryptSyncOperation(operation: SyncOperation): EncryptedSyncOperation {
    const { key } = this.requireUnlocked();
    const box = this.crypto.encrypt(utf8(canonicalJson(operation)), key, SYNC_AAD(operation.vaultId, operation.operationId));
    return { formatVersion: 1, operationId: operation.operationId, vaultId: operation.vaultId, nonce: box.nonce, ciphertext: box.ciphertext };
  }
  private decryptSyncOperation(bytes: Uint8Array): { encrypted: EncryptedSyncOperation; operation: SyncOperation } {
    let raw: unknown; try { raw = JSON.parse(decoder.decode(bytes)); } catch { throw new Error("Remote object is not valid JSON."); }
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("Remote object has an invalid shape.");
    const encrypted = raw as EncryptedSyncOperation;
    if (encrypted.formatVersion !== 1 || typeof encrypted.operationId !== "string" || typeof encrypted.vaultId !== "string" || typeof encrypted.nonce !== "string" || typeof encrypted.ciphertext !== "string") throw new Error("Remote object has an invalid encrypted envelope.");
    const { key, header } = this.requireUnlocked();
    if (encrypted.vaultId !== header.vaultId) throw new Error("Remote object belongs to another vault.");
    const plain = this.crypto.decrypt({ algorithm: "xchacha20-poly1305", nonce: encrypted.nonce, ciphertext: encrypted.ciphertext }, key, SYNC_AAD(encrypted.vaultId, encrypted.operationId));
    const operation = parseJson(plain);
    if (!validOperation(operation)) throw new Error("Remote operation failed consistency validation.");
    const envelope = schemaAdapter.parseEncryptedItemEnvelope(operation.envelope);
    if (operation.operationId !== encrypted.operationId || operation.vaultId !== encrypted.vaultId || envelope.vaultId !== header.vaultId || envelope.itemId !== operation.itemId || envelope.deviceId !== operation.deviceId || envelope.revision !== operation.newRevision || envelope.operationType !== operation.operationType) throw new Error("Remote operation failed consistency validation.");
    return { encrypted, operation: { ...operation, envelope } };
  }
  listItems(): VaultItem[] { this.requireUnlocked(); return [...this.decrypted.values()].filter((value): value is VaultItem => value.type !== "tombstone").sort((a, b) => a.title.localeCompare(b.title)); }
  getItem(id: string): VaultItem | null { this.requireUnlocked(); const item = this.decrypted.get(id); return item && item.type !== "tombstone" ? item : null; }
  search(query: string): Array<{ id: string; title: string; type: ItemType }> { const needle = query.normalize("NFC").toLocaleLowerCase(); return this.listItems().filter((item) => [item.title, item.tags.join(" "), item.type === "login" ? `${item.username} ${item.urls.join(" ")} ${item.notes}` : item.content].join(" ").toLocaleLowerCase().includes(needle)).map(({ id, title, type }) => ({ id, title, type })); }
  async addLogin(input: Pick<LoginItem, "title" | "username" | "password" | "urls" | "notes" | "tags" | "favorite">): Promise<LoginItem> {
    const { deviceId } = this.requireUnlocked(); const now = Date.now(); const item: LoginItem = { id: this.crypto.uuid(), type: "login", title: input.title.normalize("NFC").trim(), username: input.username.normalize("NFC"), password: input.password, urls: normalizedUrls(input.urls), notes: input.notes.normalize("NFC"), tags: normalizeTags(input.tags), favorite: input.favorite, createdAt: now, updatedAt: now, revision: 1, parentRevisionHash: null, lastWriterDeviceId: deviceId };
    if (!item.title || !item.password) throw new Error("Login title and password are required."); await this.persist(item, "create"); return item;
  }
  async addSecureNote(input: Pick<SecureNoteItem, "title" | "content" | "format" | "tags" | "favorite">): Promise<SecureNoteItem> {
    const { deviceId } = this.requireUnlocked(); const now = Date.now(); const item: SecureNoteItem = { id: this.crypto.uuid(), type: "secure-note", title: input.title.normalize("NFC").trim(), content: input.content.normalize("NFC"), format: input.format, tags: normalizeTags(input.tags), favorite: input.favorite, createdAt: now, updatedAt: now, revision: 1, parentRevisionHash: null, lastWriterDeviceId: deviceId };
    if (!item.title) throw new Error("Secure note title is required."); await this.persist(item, "create"); return item;
  }
  async updateItem(id: string, changes: Partial<Pick<LoginItem, "title" | "username" | "password" | "urls" | "notes" | "tags" | "favorite">> & Partial<Pick<SecureNoteItem, "content" | "format">>): Promise<VaultItem> {
    const current = this.getItem(id); if (!current) throw new Error("Item not found."); const { deviceId } = this.requireUnlocked();
    const parent = this.crypto.hash(utf8(canonicalJson(current))); const common = { ...current, ...changes, title: (changes.title ?? current.title).normalize("NFC").trim(), tags: normalizeTags(changes.tags ?? current.tags), favorite: changes.favorite ?? current.favorite, updatedAt: Date.now(), revision: current.revision + 1, parentRevisionHash: parent, lastWriterDeviceId: deviceId };
    const updated = current.type === "login" ? { ...common, type: "login" as const, username: (changes.username ?? current.username).normalize("NFC"), password: changes.password ?? current.password, urls: normalizedUrls(changes.urls ?? current.urls), notes: (changes.notes ?? current.notes).normalize("NFC") } : { ...common, type: "secure-note" as const, content: (changes.content ?? current.content).normalize("NFC"), format: changes.format ?? current.format };
    if (!updated.title) throw new Error("Item title is required."); await this.persist(updated, "update"); return updated;
  }
  async deleteItem(id: string): Promise<void> { const current = this.getItem(id); if (!current) throw new Error("Item not found."); const { deviceId } = this.requireUnlocked(); const tombstone: Tombstone = { id, type: "tombstone", deletedItemType: current.type, revision: current.revision + 1, parentRevisionHash: this.crypto.hash(utf8(canonicalJson(current))), deletionOperationId: this.crypto.uuid(), deviceId, deviceCounter: current.revision + 1, deletedAt: Date.now() }; await this.persist(tombstone, "delete"); }
  /**
   * Remote operation authentication is intentionally performed again at merge
   * time. Drive is untrusted and no remote payload is ever accepted on a
   * successful JSON parse alone.
   */
  async decryptRemoteOperation(bytes: Uint8Array): Promise<EncryptedSyncOperation> { return this.decryptSyncOperation(bytes).encrypted; }
  async mergeRemoteOperation(encrypted: EncryptedSyncOperation): Promise<MergeResult> {
    const { operation } = this.decryptSyncOperation(utf8(JSON.stringify(encrypted)));
    const remote = this.decryptEnvelope(operation.envelope);
    const local = this.decrypted.get(operation.itemId);
    if (!local) {
      await this.database.putEnvelope(operation.envelope);
      this.decrypted.set(operation.itemId, remote);
      return { kind: "applied" };
    }
    const localHash = this.crypto.hash(utf8(canonicalJson(local)));
    if (localHash === operation.envelope.contentHash) return { kind: "duplicate" };
    // A direct descendant is safe to apply. Everything else is preserved as a
    // conflict; timestamps are deliberately not used to pick a winner.
    if (operation.parentRevisionHash === localHash && operation.newRevision > local.revision) {
      await this.database.putEnvelope(operation.envelope);
      this.decrypted.set(operation.itemId, remote);
      return { kind: "applied" };
    }
    const reason: "divergent-parent" | "same-revision" | "stale-branch" =
      operation.newRevision === local.revision ? "same-revision" : operation.parentRevisionHash === local.parentRevisionHash ? "divergent-parent" : "stale-branch";
    return { kind: "conflict", itemId: operation.itemId, localOperation: null, reason };
  }
  async digest(bytes: Uint8Array): Promise<string> { this.requireUnlocked(); return this.crypto.hash(bytes); }
  async sync(provider: RemoteObjectStore | null): Promise<SyncReport> {
    // Passing null is the supported, safe default for builds with no configured
    // public OAuth client. It performs no Drive authorization or network I/O.
    return new SyncEngine(this.database, this, provider).sync();
  }
  async changeMasterPassword(currentPassword: string, nextPassword: string): Promise<void> { const { key, header } = this.requireUnlocked(); if (!nextPassword) throw new Error("A new master password is required."); const oldKey = await this.crypto.passwordKey(currentPassword, this.crypto.fromB64(header.kdf.salt), header.kdf); const verified = this.crypto.decrypt(header.passwordWrappedVaultKey, oldKey, wrapAad(header.vaultId, "password-wrap")); oldKey.fill(0); verified.fill(0); const salt = this.crypto.randomBytes(16); const kdf = { ...INITIAL_KDF, salt: this.crypto.b64(salt) }; const passwordKey = await this.crypto.passwordKey(nextPassword, salt, kdf); const base = { ...header, kdf, passwordWrappedVaultKey: this.crypto.encrypt(key, passwordKey, wrapAad(header.vaultId, "password-wrap")) }; const { headerMac: _oldMac, ...withoutMac } = base; const next = { ...withoutMac, headerMac: this.crypto.headerMac(withoutMac, key) }; passwordKey.fill(0); await this.database.putHeader(next); this.header = next; }
  async encryptedBackup(): Promise<string> { const { header } = this.requireUnlocked(); await this.database.snapshot(); return canonicalJson({ format: "xoovault-backup", version: 1, header, items: await this.database.listEnvelopes() }); }
  async restoreEncryptedBackup(serialized: string, confirmed: boolean): Promise<void> { if (!confirmed) throw new Error("Restore requires explicit confirmation."); let backup: unknown; try { backup = JSON.parse(serialized); } catch { throw new Error("Backup is not valid JSON."); } if (typeof backup !== "object" || backup === null) throw new Error("Backup is invalid."); const input = backup as Record<string, unknown>; if (input.format !== "xoovault-backup" || input.version !== 1 || !Array.isArray(input.items) || typeof input.header !== "object" || input.header === null) throw new Error("Unsupported or invalid backup."); await this.database.snapshot(); await this.database.putHeader(input.header as VaultHeader); for (const item of input.items) { if (typeof item !== "object" || item === null) throw new Error("Backup contains an invalid item."); await this.database.putEnvelope(item as EncryptedItemEnvelope); } this.lock(); }
}
