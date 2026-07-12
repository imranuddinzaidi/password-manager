/** Platform-neutral interfaces; implementations must validate schemas at each boundary. */
export interface VaultService {
  createVault(masterPassword: string): Promise<void>;
  unlock(masterPassword: string): Promise<void>;
  lock(): Promise<void>;
  search(query: string): Promise<readonly { id: string; title: string; type: "login" | "secure-note" }[]>;
}

export interface SyncProvider {
  authorize(): Promise<void>;
  listChanges(cursor?: string): Promise<{ cursor: string; objectIds: readonly string[] }>;
  download(objectId: string): Promise<Uint8Array>;
  upload(objectId: string, encryptedObject: Uint8Array): Promise<void>;
}

export type ContentScriptRequest =
  | { kind: "detect-fields"; origin: string }
  | { kind: "fill-selected"; origin: string; credentialId: string };

export function isContentScriptRequest(value: unknown): value is ContentScriptRequest {
  if (!value || typeof value !== "object") return false;
  const request = value as Record<string, unknown>;
  return typeof request.origin === "string" &&
    ((request.kind === "detect-fields") ||
      (request.kind === "fill-selected" && typeof request.credentialId === "string"));
}
