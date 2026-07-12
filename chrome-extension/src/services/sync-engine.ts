import type { EncryptedItemEnvelope, OperationType } from "../shared/contracts.js";
import type { RemoteObjectStore } from "./google-drive-provider.js";

/**
 * The outer object contains only random identifiers and an encrypted operation.
 * It is safe to persist in IndexedDB or Drive; item names and credential data are
 * exclusively inside ciphertext.
 */
export interface EncryptedSyncOperation {
  readonly formatVersion: 1;
  readonly operationId: string;
  readonly vaultId: string;
  readonly nonce: string;
  readonly ciphertext: string;
}

export interface SyncOperation {
  readonly formatVersion: 1;
  readonly operationId: string;
  readonly vaultId: string;
  readonly itemId: string;
  readonly deviceId: string;
  readonly deviceCounter: number;
  readonly operationType: OperationType;
  readonly parentRevision: number | null;
  readonly parentRevisionHash: string | null;
  readonly newRevision: number;
  readonly timestamp: number;
  readonly envelope: EncryptedItemEnvelope;
}

export interface StoredConflict {
  readonly id: string;
  readonly itemId: string;
  readonly detectedAt: number;
  readonly localOperation: EncryptedSyncOperation | null;
  readonly remoteOperation: EncryptedSyncOperation;
  readonly reason: "divergent-parent" | "same-revision" | "stale-branch";
}

export interface QuarantineRecord {
  readonly objectId: string;
  readonly detectedAt: number;
  readonly reason: string;
  /** A digest only: arbitrary hostile bytes are never persisted. */
  readonly digest: string;
}

export interface SyncStorage {
  snapshot(): Promise<void>;
  listPendingOperations(): Promise<EncryptedSyncOperation[]>;
  removePendingOperation(operationId: string): Promise<void>;
  getSyncCursor(): Promise<string | null>;
  putSyncCursor(cursor: string): Promise<void>;
  putLastSuccessfulSync(value: number): Promise<void>;
  putConflict(conflict: StoredConflict): Promise<void>;
  quarantine(record: QuarantineRecord): Promise<void>;
}

export type MergeResult =
  | { readonly kind: "applied" }
  | { readonly kind: "duplicate" }
  | { readonly kind: "conflict"; readonly itemId: string; readonly localOperation: EncryptedSyncOperation | null; readonly reason: StoredConflict["reason"] };

/** The vault owns all cryptographic operations; the engine never receives a vault key. */
export interface SyncVaultAdapter {
  isUnlocked(): boolean;
  decryptRemoteOperation(bytes: Uint8Array): Promise<EncryptedSyncOperation>;
  mergeRemoteOperation(operation: EncryptedSyncOperation): Promise<MergeResult>;
  digest(bytes: Uint8Array): Promise<string>;
}

export type SyncStatus = "offline" | "idle" | "syncing" | "error";
export interface SyncReport { readonly status: SyncStatus; readonly downloaded: number; readonly uploaded: number; readonly quarantined: number; readonly conflicts: number; }

const MAX_REMOTE_OBJECT_BYTES = 1024 * 1024;
const encoder = new TextEncoder();

export function opaqueRemoteObjectId(operationId: string): string { return `op-${operationId}`; }

/** Coordinates a pull-before-push, fail-closed sync cycle. No provider means local-only mode. */
export class SyncEngine {
  private status: SyncStatus = "offline";
  constructor(private readonly storage: SyncStorage, private readonly vault: SyncVaultAdapter, private readonly provider: RemoteObjectStore | null) {}
  getStatus(): SyncStatus { return this.status; }

  async sync(): Promise<SyncReport> {
    if (!this.provider) { this.status = "offline"; return { status: this.status, downloaded: 0, uploaded: 0, quarantined: 0, conflicts: 0 }; }
    if (!this.vault.isUnlocked()) throw new Error("Unlock the vault before synchronizing.");
    this.status = "syncing";
    let downloaded = 0; let uploaded = 0; let quarantined = 0; let conflicts = 0;
    try {
      // A snapshot is deliberately taken before an untrusted remote merge.
      await this.storage.snapshot();
      await this.provider.authorize();
      const changes = await this.provider.listChanges(await this.storage.getSyncCursor() ?? undefined);
      for (const objectId of changes.objectIds) {
        const bytes = await this.provider.download(objectId);
        if (bytes.length > MAX_REMOTE_OBJECT_BYTES) {
          await this.quarantine(objectId, bytes, "Remote object exceeds the 1 MiB safety limit."); quarantined++; continue;
        }
        try {
          const encrypted = await this.vault.decryptRemoteOperation(bytes);
          const result = await this.vault.mergeRemoteOperation(encrypted);
          downloaded++;
          if (result.kind === "conflict") {
            conflicts++;
            await this.storage.putConflict({ id: crypto.randomUUID(), itemId: result.itemId, detectedAt: Date.now(), localOperation: result.localOperation, remoteOperation: encrypted, reason: result.reason });
          }
        } catch (error) {
          await this.quarantine(objectId, bytes, error instanceof Error ? error.message : "Remote object failed validation."); quarantined++;
        }
      }
      // Do not advance the cursor before every downloaded object was handled.
      for (const operation of await this.storage.listPendingOperations()) {
        await this.provider.upload(opaqueRemoteObjectId(operation.operationId), encoder.encode(JSON.stringify(operation)));
        await this.storage.removePendingOperation(operation.operationId);
        uploaded++;
      }
      await this.storage.putSyncCursor(changes.cursor);
      await this.storage.putLastSuccessfulSync(Date.now());
      this.status = "idle";
      return { status: this.status, downloaded, uploaded, quarantined, conflicts };
    } catch (error) {
      // Pending uploads and the prior cursor remain intact, making retry safe.
      this.status = "error";
      throw error;
    }
  }

  private async quarantine(objectId: string, bytes: Uint8Array, reason: string): Promise<void> {
    await this.storage.quarantine({ objectId, detectedAt: Date.now(), reason: reason.slice(0, 240), digest: await this.vault.digest(bytes) });
  }
}
