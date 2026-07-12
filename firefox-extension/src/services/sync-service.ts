import { randomUuid, ready, sha256 } from "../crypto/vault-crypto.js";
import { isRemoteSyncObject, type EncryptedItemEnvelope, type PendingSyncOperation, type RemoteSyncObject } from "../shared/schema-contract.js";
import { type EncryptedSafetySnapshot, type QuarantinedRemoteObject, VaultStore } from "../storage/vault-store.js";

const MAX_REMOTE_OBJECT_BYTES = 512 * 1024;

/** Deliberately small Drive-shaped boundary. The engine never creates a network
 * provider itself, so sync is a safe no-op until the UI has explicitly
 * configured and authorized a direct provider. */
export interface SyncProvider {
  listChanges(): Promise<{ cursor: string; objectIds: string[] }>;
  download(objectId: string): Promise<Uint8Array>;
  upload(name: string, object: Uint8Array): Promise<string>;
}

export interface SyncResult { state: "disabled" | "complete" | "partial"; uploaded: number; applied: number; conflicts: number; quarantined: number; }
export type RemoteValidation = { valid: true; object: RemoteSyncObject } | { valid: false; reason: string };

export function validateRemoteSyncBytes(bytes: Uint8Array, vaultId: string): RemoteValidation {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_REMOTE_OBJECT_BYTES) return { valid: false, reason: "Remote object exceeds the permitted size." };
  let value: unknown;
  try { value = JSON.parse(new TextDecoder().decode(bytes)); } catch { return { valid: false, reason: "Remote object is not valid JSON." }; }
  if (!isRemoteSyncObject(value)) return { valid: false, reason: "Remote object does not match the encrypted sync schema." };
  if (value.operation.envelope.vaultId !== vaultId) return { valid: false, reason: "Remote object belongs to a different vault." };
  return { valid: true, object: value };
}

export class FirefoxSyncEngine {
  constructor(private readonly store: VaultStore, private readonly vaultId: string, private readonly deviceId: string, private readonly validateEnvelope?: (envelope: EncryptedItemEnvelope) => Promise<boolean>) {}

  async queue(envelope: EncryptedItemEnvelope): Promise<PendingSyncOperation> {
    if (envelope.vaultId !== this.vaultId || envelope.deviceId !== this.deviceId) throw new Error("Refusing to queue an envelope from another vault or device.");
    const operation: PendingSyncOperation = { formatVersion: 1, operationId: randomUuid(), deviceId: this.deviceId, deviceCounter: await this.store.nextDeviceCounter(), queuedAt: Date.now(), envelope };
    await this.store.enqueue(operation);
    return operation;
  }

  async synchronize(provider?: SyncProvider): Promise<SyncResult> {
    if (!provider) return { state: "disabled", uploaded: 0, applied: 0, conflicts: 0, quarantined: 0 };
    let applied = 0; let conflicts = 0; let quarantined = 0; let failed = false;
    try {
      const changes = await provider.listChanges();
      // A hostile or misconfigured account must not induce an unbounded fetch.
      for (const objectId of changes.objectIds.slice(0, 500)) {
        try {
          const outcome = await this.applyRemoteBytes(await provider.download(objectId), objectId);
          applied += outcome.applied ? 1 : 0; conflicts += outcome.conflict ? 1 : 0; quarantined += outcome.quarantined ? 1 : 0;
        } catch { failed = true; }
      }
      const pending = (await this.store.listPending()).sort((a, b) => a.deviceCounter - b.deviceCounter);
      let uploaded = 0;
      for (const operation of pending) {
        try {
          const payload = new TextEncoder().encode(JSON.stringify({ format: "xoovault-sync-operation", version: 1, operation } satisfies RemoteSyncObject));
          await provider.upload(`xv-sync-${operation.operationId}`, payload);
          await this.store.removePending(operation.operationId); uploaded++;
        } catch { failed = true; break; }
      }
      return { state: failed ? "partial" : "complete", uploaded, applied, conflicts, quarantined };
    } catch {
      // Local queue and current vault are intentionally untouched on provider failure.
      return { state: "partial", uploaded: 0, applied, conflicts, quarantined };
    }
  }

  async applyRemoteBytes(bytes: Uint8Array, sourceId = "remote"): Promise<{ applied: boolean; conflict: boolean; quarantined: boolean }> {
    const validation = validateRemoteSyncBytes(bytes, this.vaultId);
    if (!validation.valid) { await this.quarantine(sourceId, validation.reason, bytes); return { applied: false, conflict: false, quarantined: true }; }
    const incoming = validation.object.operation.envelope;
    if (this.validateEnvelope && !(await this.validateEnvelope(incoming))) { await this.quarantine(sourceId, "Remote envelope failed authenticated vault validation.", bytes); return { applied: false, conflict: false, quarantined: true }; }
    const current = await this.store.getCurrentEnvelope(incoming.itemId);
    if (!current) { await this.snapshot("remote-apply"); await this.store.putEnvelope(incoming); return { applied: true, conflict: false, quarantined: false }; }
    if (sameEnvelope(current, incoming)) return { applied: false, conflict: false, quarantined: false };
    if (incoming.revision > current.revision) {
      await this.snapshot("remote-apply");
      await this.store.putConflict(`${sourceId}:superseded:${current.itemId}:${current.revision}:${randomUuid()}`, current, Date.now());
      await this.store.putEnvelope(incoming);
      return { applied: true, conflict: true, quarantined: false };
    }
    // Equal revisions with different authenticated ciphertexts, and stale
    // branches, never overwrite local state. They remain recoverable encrypted
    // conflict artifacts for a future user-directed resolver.
    await this.store.putConflict(`${sourceId}:${incoming.itemId}:${incoming.revision}:${randomUuid()}`, incoming, Date.now());
    return { applied: false, conflict: true, quarantined: false };
  }

  private async snapshot(reason: EncryptedSafetySnapshot["reason"]): Promise<void> {
    const snapshot: EncryptedSafetySnapshot = { snapshotId: randomUuid(), createdAt: Date.now(), reason, header: await this.store.getHeader(), items: await this.store.listItems(), tombstones: await this.store.listTombstones() };
    await this.store.createSnapshot(snapshot);
  }
  private async quarantine(sourceId: string, reason: string, bytes: Uint8Array): Promise<void> {
    await ready();
    const entry: QuarantinedRemoteObject = { quarantineId: `${sourceId}:${randomUuid()}`, receivedAt: Date.now(), reason, digest: sha256(bytes) };
    await this.store.quarantine(entry);
  }
}

function sameEnvelope(a: EncryptedItemEnvelope, b: EncryptedItemEnvelope): boolean {
  return a.itemId === b.itemId && a.itemType === b.itemType && a.revision === b.revision && a.contentHash === b.contentHash && a.ciphertext === b.ciphertext && a.nonce === b.nonce;
}
