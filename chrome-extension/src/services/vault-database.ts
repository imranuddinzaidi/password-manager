import type { EncryptedItemEnvelope, VaultHeader } from "../shared/contracts.js";

const DB_NAME = "vaultbridge-chrome";
const VERSION = 1;
const HEADER = "header";
const ITEMS = "items";
const SNAPSHOTS = "snapshots";
const META = "meta";

export class VaultDatabase {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(HEADER)) db.createObjectStore(HEADER);
        if (!db.objectStoreNames.contains(ITEMS)) db.createObjectStore(ITEMS, { keyPath: "itemId" });
        if (!db.objectStoreNames.contains(SNAPSHOTS)) db.createObjectStore(SNAPSHOTS, { autoIncrement: true });
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("Encrypted local storage is unavailable."));
    });
    return this.dbPromise;
  }
  private async transaction<T>(stores: string[], mode: IDBTransactionMode, action: (tx: IDBTransaction) => Promise<T>): Promise<T> {
    const db = await this.open(); const tx = db.transaction(stores, mode);
    const result = await action(tx);
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error ?? new Error("Storage transaction aborted.")); tx.onerror = () => reject(tx.error ?? new Error("Storage transaction failed.")); });
    return result;
  }
  private request<T>(request: IDBRequest<T>): Promise<T> { return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error ?? new Error("Storage operation failed.")); }); }
  async getHeader(): Promise<VaultHeader | null> { return this.transaction([HEADER], "readonly", async (tx) => (await this.request(tx.objectStore(HEADER).get("current")) as VaultHeader | undefined) ?? null); }
  async putHeader(header: VaultHeader): Promise<void> { await this.transaction([HEADER], "readwrite", async (tx) => { await this.request(tx.objectStore(HEADER).put(header, "current")); }); }
  async putEnvelope(envelope: EncryptedItemEnvelope): Promise<void> { await this.transaction([ITEMS], "readwrite", async (tx) => { await this.request(tx.objectStore(ITEMS).put(envelope)); }); }
  async listEnvelopes(): Promise<EncryptedItemEnvelope[]> { return this.transaction([ITEMS], "readonly", async (tx) => this.request(tx.objectStore(ITEMS).getAll()) as Promise<EncryptedItemEnvelope[]>); }
  async snapshot(): Promise<void> { await this.transaction([HEADER, ITEMS, SNAPSHOTS], "readwrite", async (tx) => { const header = await this.request(tx.objectStore(HEADER).get("current")); const items = await this.request(tx.objectStore(ITEMS).getAll()); await this.request(tx.objectStore(SNAPSHOTS).add({ createdAt: Date.now(), header, items })); }); }
  async getDeviceId(): Promise<string | null> { return this.transaction([META], "readonly", async (tx) => (await this.request(tx.objectStore(META).get("deviceId")) as string | undefined) ?? null); }
  async putDeviceId(value: string): Promise<void> { await this.transaction([META], "readwrite", async (tx) => { await this.request(tx.objectStore(META).put(value, "deviceId")); }); }
}
