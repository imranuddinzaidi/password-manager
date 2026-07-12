import { SCHEMA_VERSION, type EncryptedItemEnvelope, type EnvelopeItemType, type OperationType } from "./contracts.js";

/**
 * Versioned seam for coordinator-owned schemas in shared-core/schemas.
 * Until those schemas are published, reject anything except this narrow envelope.
 */
export interface SharedSchemaAdapter {
  parseEncryptedItemEnvelope(value: unknown): EncryptedItemEnvelope;
}

const isNonEmptyString = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const isItemType = (value: unknown): value is EnvelopeItemType => value === "login" || value === "secure-note" || value === "tombstone";
const isOperationType = (value: unknown): value is OperationType => value === "create" || value === "update" || value === "delete" || value === "restore";
const isNonNegativeSafeInteger = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export const schemaAdapter: SharedSchemaAdapter = {
  parseEncryptedItemEnvelope(value: unknown): EncryptedItemEnvelope {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Invalid encrypted item envelope.");
    }
    const input = value as Record<string, unknown>;
    const revision = input.revision;
    const updatedAt = input.updatedAt;
    if (
      input.formatVersion !== SCHEMA_VERSION ||
      !isNonEmptyString(input.vaultId) ||
      !isNonEmptyString(input.itemId) ||
      !isItemType(input.itemType) ||
      !isNonNegativeSafeInteger(revision) ||
      !isNonEmptyString(input.deviceId) ||
      !isNonNegativeSafeInteger(updatedAt) ||
      !isOperationType(input.operationType) ||
      !isNonEmptyString(input.nonce) ||
      !isNonEmptyString(input.ciphertext) ||
      !isNonEmptyString(input.contentHash)
    ) {
      throw new Error("Invalid encrypted item envelope.");
    }
    return {
      formatVersion: SCHEMA_VERSION,
      vaultId: input.vaultId,
      itemId: input.itemId,
      itemType: input.itemType,
      revision,
      deviceId: input.deviceId,
      updatedAt,
      operationType: input.operationType,
      nonce: input.nonce,
      ciphertext: input.ciphertext,
      contentHash: input.contentHash
    };
  }
};
