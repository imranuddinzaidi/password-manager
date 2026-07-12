/**
 * Boundary for the generated `/shared-core` schemas.  This first skeleton keeps
 * a narrow structural guard here so it can build before the generated package
 * is wired into the workspace.  Replace the implementation, not its callers,
 * with the shared JSON-schema validator during integration.
 */
export const SHARED_SCHEMA_CONTRACT_VERSION = 1;

export type ItemType = "login" | "secure-note" | "tombstone";

export interface EncryptedItemEnvelope {
  formatVersion: 1;
  vaultId: string;
  itemId: string;
  itemType: ItemType;
  revision: number;
  deviceId: string;
  updatedAt: number;
  operationType: "create" | "update" | "delete" | "restore";
  nonce: string;
  ciphertext: string;
  contentHash: string;
}

/** A sync operation deliberately contains an already encrypted envelope only.
 * It must never contain a decrypted vault item or a master/recovery key. */
export interface PendingSyncOperation {
  formatVersion: 1;
  operationId: string;
  deviceId: string;
  deviceCounter: number;
  queuedAt: number;
  envelope: EncryptedItemEnvelope;
}

export interface RemoteSyncObject {
  format: "xoovault-sync-operation";
  version: 1;
  operation: PendingSyncOperation;
}

export function isEncryptedItemEnvelope(value: unknown): value is EncryptedItemEnvelope {
  if (!isRecord(value)) return false;
  const allowed = new Set(["formatVersion", "vaultId", "itemId", "itemType", "revision", "deviceId", "updatedAt", "operationType", "nonce", "ciphertext", "contentHash"]);
  if (Object.keys(value).some((key) => !allowed.has(key))) return false;
  return value.formatVersion === 1 &&
    typeof value.vaultId === "string" && value.vaultId.length > 0 &&
    typeof value.itemId === "string" && value.itemId.length > 0 &&
    (value.itemType === "login" || value.itemType === "secure-note" || value.itemType === "tombstone") &&
    typeof value.revision === "number" && Number.isSafeInteger(value.revision) && value.revision >= 1 &&
    typeof value.deviceId === "string" && value.deviceId.length > 0 &&
    typeof value.updatedAt === "number" && Number.isSafeInteger(value.updatedAt) && value.updatedAt >= 0 &&
    (value.operationType === "create" || value.operationType === "update" || value.operationType === "delete" || value.operationType === "restore") &&
    typeof value.nonce === "string" && typeof value.ciphertext === "string" &&
    typeof value.contentHash === "string";
}

export function isPendingSyncOperation(value: unknown): value is PendingSyncOperation {
  if (!isRecord(value)) return false;
  const allowed = new Set(["formatVersion", "operationId", "deviceId", "deviceCounter", "queuedAt", "envelope"]);
  if (Object.keys(value).some((key) => !allowed.has(key))) return false;
  return value.formatVersion === 1 && typeof value.operationId === "string" && value.operationId.length >= 16 &&
    typeof value.deviceId === "string" && value.deviceId.length >= 16 &&
    typeof value.deviceCounter === "number" && Number.isSafeInteger(value.deviceCounter) && value.deviceCounter >= 1 &&
    typeof value.queuedAt === "number" && Number.isSafeInteger(value.queuedAt) && value.queuedAt >= 0 &&
    isEncryptedItemEnvelope(value.envelope) && value.envelope.deviceId === value.deviceId;
}

export function isRemoteSyncObject(value: unknown): value is RemoteSyncObject {
  if (!isRecord(value) || Object.keys(value).length !== 3) return false;
  return value.format === "xoovault-sync-operation" && value.version === 1 && isPendingSyncOperation(value.operation);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
