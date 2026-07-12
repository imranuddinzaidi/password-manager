export const SCHEMA_VERSION = 1 as const;

export type ItemType = "login" | "secure-note";
export type EnvelopeItemType = ItemType | "tombstone";
export type OperationType = "create" | "update" | "delete" | "restore";

/** Encrypted shape only; plaintext fields must never be added here. */
export interface EncryptedItemEnvelope {
  formatVersion: typeof SCHEMA_VERSION;
  vaultId: string;
  itemId: string;
  itemType: EnvelopeItemType;
  revision: number;
  deviceId: string;
  updatedAt: number;
  operationType: OperationType;
  nonce: string;
  ciphertext: string;
  contentHash: string;
}

export interface CredentialForFill {
  readonly username: string;
  readonly password: string;
}

export interface VaultService {
  createVault(input: { masterPassword: string }): Promise<void>;
  unlock(input: { masterPassword: string }): Promise<void>;
  lock(): Promise<void>;
  listEncryptedItems(): Promise<ReadonlyArray<EncryptedItemEnvelope>>;
  addEncryptedItem(item: EncryptedItemEnvelope): Promise<void>;
  updateEncryptedItem(item: EncryptedItemEnvelope): Promise<void>;
  deleteItem(itemId: string): Promise<void>;
  restoreItem(itemId: string): Promise<void>;
  search(query: string): Promise<ReadonlyArray<string>>;
  exportEncryptedBackup(): Promise<Uint8Array>;
  importEncryptedBackup(data: Uint8Array): Promise<void>;
  changeMasterPassword(input: { currentPassword: string; nextPassword: string }): Promise<void>;
  recoverWithRecoveryKey(input: { recoveryKey: string }): Promise<void>;
}

export interface VaultHeader {
  format: "backend-free-vault";
  version: 1;
  vaultId: string;
  createdAt: number;
  kdf: { algorithm: "argon2id"; salt: string; memoryKiB: number; iterations: number; parallelism: number; outputBytes: 32 };
  passwordWrappedVaultKey: WrappedKey;
  recoveryWrappedVaultKey: WrappedKey;
  encryption: "xchacha20-poly1305";
  migration: null;
  headerMac: string;
}

export interface WrappedKey { algorithm: "xchacha20-poly1305"; nonce: string; ciphertext: string; }

export interface LoginItem {
  id: string; type: "login"; title: string; username: string; password: string; urls: string[]; notes: string;
  tags: string[]; favorite: boolean; createdAt: number; updatedAt: number; revision: number; parentRevisionHash: string | null; lastWriterDeviceId: string;
}

export interface SecureNoteItem {
  id: string; type: "secure-note"; title: string; content: string; format: "plain" | "markdown"; tags: string[];
  favorite: boolean; createdAt: number; updatedAt: number; revision: number; parentRevisionHash: string | null; lastWriterDeviceId: string;
}

export interface Tombstone {
  id: string; type: "tombstone"; deletedItemType: ItemType; revision: number; parentRevisionHash: string | null;
  deletionOperationId: string; deviceId: string; deviceCounter: number; deletedAt: number;
}

export type VaultItem = LoginItem | SecureNoteItem;

export interface SyncProvider {
  authorize(): Promise<void>;
  pull(): Promise<void>;
  push(): Promise<void>;
  getStatus(): Promise<"offline" | "idle" | "syncing" | "error">;
}
