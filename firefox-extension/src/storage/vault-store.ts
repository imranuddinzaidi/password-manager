import type { VaultHeader } from "../crypto/vault-crypto.js";
import type { EncryptedItemEnvelope, PendingSyncOperation } from "../shared/schema-contract.js";

const DB_NAME = "xoovault-v1";
const DB_VERSION = 2;
const HEADER = "header";
const ITEMS = "items";
const TOMBSTONES = "tombstones";
const SYNC_META = "sync-meta";
const PENDING_OPERATIONS = "pending-operations";
const SNAPSHOTS = "snapshots";
const CONFLICTS = "conflicts";
const QUARANTINE = "quarantine";

export interface EncryptedSafetySnapshot {
  snapshotId: string;
  createdAt: number;
  reason: "remote-apply" | "restore";
  header: VaultHeader | undefined;
  items: EncryptedItemEnvelope[];
  tombstones: EncryptedItemEnvelope[];
}
/** Only diagnostic metadata is retained; untrusted remote bytes are never
 * copied into local persistent storage as a side effect of quarantine. */
export interface QuarantinedRemoteObject { quarantineId: string; receivedAt: number; reason: string; digest: string; }

export class VaultStore {
  private constructor(private readonly db: IDBDatabase) {}
  static async open(): Promise<VaultStore> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(HEADER)) db.createObjectStore(HEADER);
        if (!db.objectStoreNames.contains(ITEMS)) db.createObjectStore(ITEMS, { keyPath: "itemId" });
        if (!db.objectStoreNames.contains(TOMBSTONES)) db.createObjectStore(TOMBSTONES, { keyPath: "itemId" });
        if (!db.objectStoreNames.contains(SYNC_META)) db.createObjectStore(SYNC_META);
        if (!db.objectStoreNames.contains(PENDING_OPERATIONS)) db.createObjectStore(PENDING_OPERATIONS, { keyPath: "operationId" });
        if (!db.objectStoreNames.contains(SNAPSHOTS)) db.createObjectStore(SNAPSHOTS, { keyPath: "snapshotId" });
        if (!db.objectStoreNames.contains(CONFLICTS)) db.createObjectStore(CONFLICTS, { keyPath: "conflictId" });
        if (!db.objectStoreNames.contains(QUARANTINE)) db.createObjectStore(QUARANTINE, { keyPath: "quarantineId" });
      };
      request.onsuccess = () => resolve(new VaultStore(request.result));
      request.onerror = () => reject(request.error ?? new Error("Unable to open encrypted vault storage."));
    });
  }
  async getHeader(): Promise<VaultHeader | undefined> { return this.get(HEADER, "current") as Promise<VaultHeader | undefined>; }
  async putHeader(header: VaultHeader): Promise<void> { await this.put(HEADER, header, "current"); }
  /** Atomically switches an item between live and tombstone representations. */
  async putEnvelope(envelope: EncryptedItemEnvelope): Promise<void> {
    await this.transaction([ITEMS, TOMBSTONES], "readwrite", (stores) => {
      if (envelope.itemType === "tombstone") { stores[ITEMS]!.delete(envelope.itemId); stores[TOMBSTONES]!.put(envelope); }
      else { stores[TOMBSTONES]!.delete(envelope.itemId); stores[ITEMS]!.put(envelope); }
    });
  }
  async listItems(): Promise<EncryptedItemEnvelope[]> { return this.list(ITEMS); }
  async listTombstones(): Promise<EncryptedItemEnvelope[]> { return this.list(TOMBSTONES); }
  async getCurrentEnvelope(itemId: string): Promise<EncryptedItemEnvelope | undefined> {
    const item = await this.get(ITEMS, itemId) as EncryptedItemEnvelope | undefined;
    return item ?? await this.get(TOMBSTONES, itemId) as EncryptedItemEnvelope | undefined;
  }
  async ensureDeviceId(create: () => string): Promise<string> {
    const existing = await this.get(SYNC_META, "device-id") as string | undefined;
    if (typeof existing === "string" && existing.length >= 16) return existing;
    const deviceId = create(); await this.put(SYNC_META, deviceId, "device-id"); return deviceId;
  }
  async nextDeviceCounter(): Promise<number> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(SYNC_META, "readwrite"); const store = tx.objectStore(SYNC_META);
      let counter: number | undefined;
      const request = store.get("device-counter");
      request.onerror = () => reject(request.error ?? new Error("Unable to reserve sync counter."));
      request.onsuccess = () => { counter = typeof request.result === "number" && Number.isSafeInteger(request.result) ? request.result + 1 : 1; store.put(counter, "device-counter"); };
      tx.oncomplete = () => { if (counter === undefined) reject(new Error("Unable to reserve sync counter.")); else resolve(counter); };
      tx.onerror = () => reject(tx.error ?? new Error("Unable to reserve sync counter."));
    });
  }
  async enqueue(operation: PendingSyncOperation): Promise<void> { await this.put(PENDING_OPERATIONS, operation); }
  async listPending(): Promise<PendingSyncOperation[]> { return this.request(this.db.transaction(PENDING_OPERATIONS, "readonly").objectStore(PENDING_OPERATIONS).getAll()) as Promise<PendingSyncOperation[]>; }
  async removePending(operationId: string): Promise<void> { await this.delete(PENDING_OPERATIONS, operationId); }
  async putConflict(conflictId: string, envelope: EncryptedItemEnvelope, receivedAt: number): Promise<void> { await this.put(CONFLICTS, { conflictId, envelope, receivedAt }); }
  async listConflicts(): Promise<Array<{ conflictId: string; envelope: EncryptedItemEnvelope; receivedAt: number }>> { return this.request(this.db.transaction(CONFLICTS, "readonly").objectStore(CONFLICTS).getAll()) as Promise<Array<{ conflictId: string; envelope: EncryptedItemEnvelope; receivedAt: number }>>; }
  async quarantine(entry: QuarantinedRemoteObject): Promise<void> { await this.put(QUARANTINE, entry); }
  async listQuarantine(): Promise<QuarantinedRemoteObject[]> { return this.request(this.db.transaction(QUARANTINE, "readonly").objectStore(QUARANTINE).getAll()) as Promise<QuarantinedRemoteObject[]>; }
  async createSnapshot(snapshot: EncryptedSafetySnapshot): Promise<void> {
    await this.put(SNAPSHOTS, snapshot);
    const snapshots = (await this.request(this.db.transaction(SNAPSHOTS, "readonly").objectStore(SNAPSHOTS).getAll()) as EncryptedSafetySnapshot[]).sort((a, b) => b.createdAt - a.createdAt);
    await Promise.all(snapshots.slice(5).map((value) => this.delete(SNAPSHOTS, value.snapshotId)));
  }
  async listSnapshots(): Promise<EncryptedSafetySnapshot[]> { return (await this.request(this.db.transaction(SNAPSHOTS, "readonly").objectStore(SNAPSHOTS).getAll()) as EncryptedSafetySnapshot[]).sort((a, b) => b.createdAt - a.createdAt); }
  async clear(): Promise<void> { await this.transaction([HEADER, ITEMS, TOMBSTONES, SYNC_META, PENDING_OPERATIONS, SNAPSHOTS, CONFLICTS, QUARANTINE], "readwrite", (stores) => { for (const store of Object.values(stores)) store.clear(); }); }
  private async get(store: string, key: IDBValidKey): Promise<unknown> { return this.request(this.db.transaction(store, "readonly").objectStore(store).get(key)); }
  private async put(store: string, value: unknown, key?: IDBValidKey): Promise<void> { await this.request(this.db.transaction(store, "readwrite").objectStore(store).put(value, key)); }
  private async delete(store: string, key: IDBValidKey): Promise<void> { await this.request(this.db.transaction(store, "readwrite").objectStore(store).delete(key)); }
  private async list(store: string): Promise<EncryptedItemEnvelope[]> { return this.request(this.db.transaction(store, "readonly").objectStore(store).getAll()) as Promise<EncryptedItemEnvelope[]>; }
  private async request<T>(request: IDBRequest<T>): Promise<T> { return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error ?? new Error("Encrypted vault storage operation failed.")); }); }
  private async transaction(stores: string[], mode: IDBTransactionMode, action: (stores: Record<string, IDBObjectStore>) => void): Promise<void> {
    return new Promise((resolve, reject) => { const tx = this.db.transaction(stores, mode); const map: Record<string, IDBObjectStore> = {}; for (const name of stores) map[name] = tx.objectStore(name); action(map); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error ?? new Error("Encrypted vault transaction failed.")); });
  }
}
