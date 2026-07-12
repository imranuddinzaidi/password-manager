import type { VaultHeader } from "../crypto/vault-crypto.js";
import type { EncryptedItemEnvelope } from "../shared/schema-contract.js";

const DB_NAME = "backend-free-vault-v1";
const DB_VERSION = 1;
const HEADER = "header";
const ITEMS = "items";
const TOMBSTONES = "tombstones";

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
      };
      request.onsuccess = () => resolve(new VaultStore(request.result));
      request.onerror = () => reject(request.error ?? new Error("Unable to open encrypted vault storage."));
    });
  }
  async getHeader(): Promise<VaultHeader | undefined> { return this.get(HEADER, "current") as Promise<VaultHeader | undefined>; }
  async putHeader(header: VaultHeader): Promise<void> { await this.put(HEADER, header, "current"); }
  async putEnvelope(envelope: EncryptedItemEnvelope): Promise<void> { await this.put(envelope.itemType === "tombstone" ? TOMBSTONES : ITEMS, envelope); }
  async listItems(): Promise<EncryptedItemEnvelope[]> { return this.list(ITEMS); }
  async listTombstones(): Promise<EncryptedItemEnvelope[]> { return this.list(TOMBSTONES); }
  async clear(): Promise<void> { await this.transaction([HEADER, ITEMS, TOMBSTONES], "readwrite", (stores) => { stores[HEADER]!.clear(); stores[ITEMS]!.clear(); stores[TOMBSTONES]!.clear(); }); }
  private async get(store: string, key: IDBValidKey): Promise<unknown> { return this.request(this.db.transaction(store, "readonly").objectStore(store).get(key)); }
  private async put(store: string, value: unknown, key?: IDBValidKey): Promise<void> { await this.request(this.db.transaction(store, "readwrite").objectStore(store).put(value, key)); }
  private async list(store: string): Promise<EncryptedItemEnvelope[]> { return this.request(this.db.transaction(store, "readonly").objectStore(store).getAll()) as Promise<EncryptedItemEnvelope[]>; }
  private async request<T>(request: IDBRequest<T>): Promise<T> { return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error ?? new Error("Encrypted vault storage operation failed.")); }); }
  private async transaction(stores: string[], mode: IDBTransactionMode, action: (stores: Record<string, IDBObjectStore>) => void): Promise<void> {
    return new Promise((resolve, reject) => { const tx = this.db.transaction(stores, mode); const map: Record<string, IDBObjectStore> = {}; for (const name of stores) map[name] = tx.objectStore(name); action(map); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error ?? new Error("Encrypted vault transaction failed.")); });
  }
}
