import { base64Url, canonicalJson, createHeader, decrypt, encrypt, fromBase64Url, itemAad, randomUuid, rewrapPassword, sha256, unlockWithPassword, unlockWithRecoveryKey, utf8, type VaultHeader } from "../crypto/vault-crypto.js";
import type { EncryptedItemEnvelope, ItemType } from "../shared/schema-contract.js";
import { VaultStore } from "../storage/vault-store.js";
import { previewCsv, type ImportPreview } from "./csv-import.js";
import { FirefoxSyncEngine, type SyncProvider, type SyncResult } from "./sync-service.js";

export type ItemInput = LoginInput | NoteInput;
export interface LoginInput { type: "login"; title: string; username: string; password: string; urls: string[]; notes?: string; tags?: string[]; favorite?: boolean; }
export interface NoteInput { type: "secure-note"; title: string; content: string; format?: "plain" | "markdown"; tags?: string[]; favorite?: boolean; }
interface ItemFields { id: string; title: string; tags: string[]; favorite: boolean; createdAt: number; updatedAt: number; revision: number; parentRevisionHash: string | null; lastWriterDeviceId: string; }
export type VaultItem = (ItemFields & { type: "login"; username: string; password: string; urls: string[]; notes: string }) | (ItemFields & { type: "secure-note"; content: string; format: "plain" | "markdown" });
export interface VaultSummary { id: string; type: "login" | "secure-note"; title: string; username?: string; urls?: string[]; tags: string[]; favorite: boolean; updatedAt: number; }
export interface EncryptedBackup { format: "xoovault-backup"; version: 1; header: VaultHeader; items: EncryptedItemEnvelope[]; tombstones: EncryptedItemEnvelope[]; manifest: { formatVersion: 1; vaultId: string; generation: number; }; integrity: string; }

export class FirefoxVaultService {
  private readonly storePromise = VaultStore.open();
  private vaultKey: Uint8Array | undefined;
  private header: VaultHeader | undefined;
  private readonly items = new Map<string, VaultItem>();
  private readonly deleted = new Map<string, { revision: number; envelope: EncryptedItemEnvelope }>();
  private deviceId = "";
  private unlockedAt = 0;

  async createVault(masterPassword: string): Promise<string> {
    if (!masterPassword) throw new Error("A master password is required.");
    const { header, vaultKey, recoveryKey } = await createHeader(masterPassword);
    const store = await this.storePromise;
    if (await store.getHeader()) throw new Error("A vault already exists in this browser profile.");
    await store.putHeader(header);
    this.header = header; this.vaultKey = vaultKey; this.deviceId = await store.ensureDeviceId(randomUuid); this.unlockedAt = Date.now();
    return base64Url(recoveryKey);
  }
  async unlock(masterPassword: string): Promise<void> {
    const header = await this.requireHeader();
    this.vaultKey = await unlockWithPassword(header, masterPassword);
    this.header = header; this.deviceId = await (await this.storePromise).ensureDeviceId(randomUuid); this.unlockedAt = Date.now();
    await this.loadIndex();
  }
  async recover(recoveryKey: string): Promise<void> {
    const header = await this.requireHeader();
    this.vaultKey = await unlockWithRecoveryKey(header, fromBase64Url(recoveryKey));
    this.header = header; this.deviceId = await (await this.storePromise).ensureDeviceId(randomUuid); this.unlockedAt = Date.now();
    await this.loadIndex();
  }
  lock(): void { this.vaultKey?.fill(0); this.vaultKey = undefined; this.header = undefined; this.items.clear(); this.deleted.clear(); this.unlockedAt = 0; }
  isUnlocked(): boolean { return !!this.vaultKey; }
  async hasVault(): Promise<boolean> { return !!(await (await this.storePromise).getHeader()); }
  recentAuthentication(maxAgeMs = 5 * 60_000): boolean { return this.isUnlocked() && Date.now() - this.unlockedAt <= maxAgeMs; }
  async changeMasterPassword(oldPassword: string, newPassword: string): Promise<void> {
    if (!newPassword) throw new Error("A new master password is required.");
    const header = await this.requireHeader();
    const key = await unlockWithPassword(header, oldPassword);
    const replacement = await rewrapPassword(header, key, newPassword);
    await (await this.storePromise).putHeader(replacement); this.header = replacement; this.vaultKey = key; this.unlockedAt = Date.now();
  }
  async add(input: ItemInput): Promise<VaultItem> { return this.write(this.makeItem(input), "create"); }
  async update(id: string, input: ItemInput): Promise<VaultItem> {
    const current = this.requireItem(id); if (current.type !== input.type) throw new Error("Item type cannot change.");
    const next = { ...this.makeItem(input), id, createdAt: current.createdAt, revision: current.revision + 1, parentRevisionHash: await this.hashItem(current), lastWriterDeviceId: this.deviceId } as VaultItem;
    return this.write(next, "update");
  }
  async delete(id: string): Promise<void> {
    const current = this.requireItem(id); const parentRevisionHash = await this.hashItem(current); const revision = current.revision + 1;
    const tombstone = { itemId: id, revision, parentRevisionHash, operationId: randomUuid(), deviceId: this.deviceId, deviceCounter: revision, deletedAt: Date.now() };
    const envelope = await this.encryptEnvelope(id, "tombstone", revision, "delete", tombstone);
    await (await this.storePromise).putEnvelope(envelope); await (await this.syncEngine()).queue(envelope); this.items.delete(id); this.deleted.set(id, { revision, envelope });
  }
  async restore(id: string): Promise<VaultItem> {
    const deleted = this.deleted.get(id); if (!deleted) throw new Error("Deleted item is unavailable for restore.");
    const originalEnvelope = (await (await this.storePromise).listItems()).find((item) => item.itemId === id) ?? fail("Original item is unavailable.");
    const original = await this.decryptItem(originalEnvelope);
    const restored = { ...original, revision: deleted.revision + 1, updatedAt: Date.now(), parentRevisionHash: sha256(utf8(canonicalJson(await this.decryptEnvelope(deleted.envelope)))), lastWriterDeviceId: this.deviceId } as VaultItem;
    const item = await this.write(restored, "restore"); this.deleted.delete(id); return item;
  }
  list(filter?: { type?: "login" | "secure-note"; favorite?: boolean; tag?: string }): VaultSummary[] {
    this.requireKey(); return [...this.items.values()].filter((item) => (!filter?.type || item.type === filter.type) && (!filter?.favorite || item.favorite) && (!filter?.tag || item.tags.includes(filter.tag))).map(summary).sort((a, b) => a.title.localeCompare(b.title));
  }
  search(query: string): VaultSummary[] { const needle = query.normalize("NFC").toLocaleLowerCase(); return this.list().filter((summary) => JSON.stringify(summary).toLocaleLowerCase().includes(needle)); }
  get(id: string): VaultItem { return this.requireItem(id); }
  tags(): string[] { this.requireKey(); return [...new Set([...this.items.values()].flatMap((item) => item.tags))].sort(); }
  async exportEncryptedBackup(): Promise<EncryptedBackup> {
    const header = await this.requireHeader(); const items = await (await this.storePromise).listItems(); const tombstones = await (await this.storePromise).listTombstones();
    const base = { format: "xoovault-backup" as const, version: 1 as const, header, items, tombstones, manifest: { formatVersion: 1 as const, vaultId: header.vaultId, generation: Date.now() } };
    return { ...base, integrity: sha256(utf8(canonicalJson(base))) };
  }
  async restoreEncryptedBackup(backup: EncryptedBackup, confirmed: boolean): Promise<void> {
    if (!confirmed) throw new Error("Restore requires explicit confirmation.");
    if (backup.format !== "xoovault-backup" || backup.version !== 1 || backup.header.version !== 1) throw new Error("Unsupported backup version.");
    const { integrity, ...base } = backup; if (sha256(utf8(canonicalJson(base))) !== integrity) throw new Error("Backup integrity validation failed.");
    // Preserve the current local copy until validation succeeds; replacement is intentionally not automatic in this phase.
    throw new Error("Validated backup restore requires a local safety snapshot implementation and is not yet enabled.");
  }
  async plaintextExport(kind: "csv" | "json", confirmed: boolean): Promise<string> {
    if (!confirmed || !this.recentAuthentication()) throw new Error("Plaintext export requires recent authentication and explicit confirmation.");
    const items = [...this.items.values()];
    if (kind === "json") return JSON.stringify(items);
    const rows = [["title", "username", "password", "url", "notes", "tags"], ...items.filter((item): item is VaultItem & LoginInput => item.type === "login").map((item) => [item.title, item.username, item.password, item.urls[0] ?? "", item.notes ?? "", item.tags.join(",")])];
    return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  }
  previewCsv(text: string): ImportPreview { return previewCsv(text, this.list()); }
  async importCsv(text: string, selectedRows: number[], duplicateAction: "skip" | "create"): Promise<number> {
    const preview = this.previewCsv(text); let count = 0;
    for (const rowIndex of selectedRows) { const item = preview.rows[rowIndex]; if (!item) continue; const sourceLine = rowIndex + 2; if (duplicateAction === "skip" && preview.duplicates.includes(sourceLine)) continue; await this.add(item); count++; }
    return count;
  }
  /** The caller must explicitly supply an authorized direct provider. Without
   * one this is intentionally a safe, Drive-disabled no-op. */
  async synchronize(provider?: SyncProvider): Promise<SyncResult> {
    const result = await (await this.syncEngine()).synchronize(provider);
    if (result.applied) await this.loadIndex();
    return result;
  }
  private makeItem(input: ItemInput): VaultItem {
    this.requireKey(); const now = Date.now(); const common = { id: randomUuid(), title: validTitle(input.title), tags: cleanTags(input.tags), favorite: input.favorite === true, createdAt: now, updatedAt: now, revision: 1, parentRevisionHash: null, lastWriterDeviceId: this.deviceId };
    if (input.type === "login") return { ...common, type: "login", username: input.username, password: input.password, urls: cleanUrls(input.urls), notes: input.notes ?? "" };
    return { ...common, type: "secure-note", content: input.content, format: input.format ?? "plain" };
  }
  private async write(item: VaultItem, operationType: "create" | "update" | "restore"): Promise<VaultItem> { const envelope = await this.encryptEnvelope(item.id, item.type, item.revision, operationType, item); await (await this.storePromise).putEnvelope(envelope); await (await this.syncEngine()).queue(envelope); this.items.set(item.id, item); return item; }
  private async encryptEnvelope(itemId: string, itemType: ItemType, revision: number, operationType: "create" | "update" | "delete" | "restore", content: unknown): Promise<EncryptedItemEnvelope> {
    const key = this.requireKey(); const header = await this.requireHeader(); const updatedAt = Date.now(); const meta = { vaultId: header.vaultId, itemId, itemType, revision, deviceId: this.deviceId, operationType };
    const wrapped = await encrypt(key, utf8(canonicalJson(content)), itemAad(meta));
    return { formatVersion: 1, ...meta, updatedAt, nonce: wrapped.nonce, ciphertext: wrapped.ciphertext, contentHash: sha256(utf8(canonicalJson(content))) };
  }
  private async loadIndex(): Promise<void> { this.items.clear(); this.deleted.clear(); const store = await this.storePromise; for (const envelope of await store.listItems()) this.items.set(envelope.itemId, await this.decryptItem(envelope)); for (const envelope of await store.listTombstones()) { const value = await this.decryptEnvelope(envelope); this.deleted.set(envelope.itemId, { revision: envelope.revision, envelope }); this.items.delete((value as { itemId: string }).itemId); } }
  private async decryptItem(envelope: EncryptedItemEnvelope): Promise<VaultItem> { const item = await this.decryptEnvelope(envelope) as VaultItem; if (!item || (item.type !== "login" && item.type !== "secure-note")) throw new Error("Invalid decrypted item schema."); return item; }
  private async decryptEnvelope(envelope: EncryptedItemEnvelope): Promise<unknown> { const plaintext = await decrypt(this.requireKey(), { algorithm: "xchacha20-poly1305", nonce: envelope.nonce, ciphertext: envelope.ciphertext }, itemAad(envelope)); if (sha256(plaintext) !== envelope.contentHash) throw new Error("Encrypted item hash mismatch."); return JSON.parse(new TextDecoder().decode(plaintext)); }
  private async syncEngine(): Promise<FirefoxSyncEngine> { const header = await this.requireHeader(); const store = await this.storePromise; if (!this.deviceId) this.deviceId = await store.ensureDeviceId(randomUuid); return new FirefoxSyncEngine(store, header.vaultId, this.deviceId, async (envelope) => { try { const content = await this.decryptEnvelope(envelope); return envelope.itemType === "tombstone" ? typeof content === "object" && content !== null && (content as { itemId?: unknown }).itemId === envelope.itemId : !!content && typeof content === "object" && (content as { id?: unknown }).id === envelope.itemId; } catch { return false; } }); }
  private async hashItem(item: VaultItem): Promise<string> { return sha256(utf8(canonicalJson(item))); }
  private requireItem(id: string): VaultItem { const item = this.items.get(id); if (!item) throw new Error("Vault item not found."); return item; }
  private requireKey(): Uint8Array { if (!this.vaultKey) throw new Error("Vault is locked."); return this.vaultKey; }
  private async requireHeader(): Promise<VaultHeader> { return this.header ?? (await (await this.storePromise).getHeader()) ?? fail("No vault exists in this browser profile."); }
}
function validTitle(value: string): string { const title = value.normalize("NFC").trim(); if (!title) throw new Error("Item title is required."); return title; }
function cleanTags(tags: string[] | undefined): string[] { return [...new Set((tags ?? []).map((tag) => tag.normalize("NFC").trim()).filter(Boolean))]; }
function cleanUrls(urls: string[]): string[] { return [...new Set(urls.filter(Boolean).map((value) => { const url = new URL(value); if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only HTTP(S) login URLs are accepted."); return url.toString(); }))]; }
function summary(item: VaultItem): VaultSummary { return { id: item.id, type: item.type, title: item.title, ...(item.type === "login" ? { username: item.username, urls: item.urls } : {}), tags: item.tags, favorite: item.favorite, updatedAt: item.updatedAt }; }
function csvCell(value: string): string { const safe = /^[=+\-@]/.test(value) ? `'${value}` : value; return `"${safe.replaceAll('"', '""')}"`; }
function fail(message: string): never { throw new Error(message); }
