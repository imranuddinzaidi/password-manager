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

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
