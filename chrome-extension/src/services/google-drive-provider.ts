/** Direct Google Drive adapter. A release build must inject a public OAuth client ID into manifest.oauth2; no secret is permitted. */
export interface DriveClientConfiguration { readonly clientId: string | null; }
export interface RemoteObjectStore { authorize(): Promise<void>; listChanges(cursor?: string): Promise<{ cursor: string; objectIds: readonly string[] }>; download(objectId: string): Promise<Uint8Array>; upload(objectId: string, encryptedObject: Uint8Array): Promise<void>; }

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
export class GoogleDriveProvider implements RemoteObjectStore {
  private token: string | null = null;
  constructor(private readonly config: DriveClientConfiguration) {}
  isConfigured(): boolean { return typeof this.config.clientId === "string" && this.config.clientId.length > 0; }
  async authorize(): Promise<void> { if (!this.isConfigured()) throw new Error("Google Drive is disabled until a release build supplies a public OAuth client ID."); this.token = await chrome.identity.getAuthToken({ interactive: true, scopes: [DRIVE_SCOPE] }); }
  private async request(path: string, init: RequestInit = {}): Promise<Response> { return this.requestUrl(`https://www.googleapis.com/drive/v3/${path}`, init); }
  private async requestUrl(url: string, init: RequestInit = {}): Promise<Response> { if (!this.token) throw new Error("Google Drive is not authorized."); const response = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${this.token}` } }); if (response.status === 401) { await chrome.identity.removeCachedAuthToken({ token: this.token }); this.token = null; } if (!response.ok) throw new Error("Google Drive request failed without changing local data."); return response; }
  async listChanges(_cursor?: string): Promise<{ cursor: string; objectIds: readonly string[] }> {
    // Drive's Files API page tokens are pagination tokens, not durable change
    // cursors. Reusing one across sync cycles can skip an operation, so this
    // release intentionally performs a complete, duplicate-safe scan instead.
    // The engine still records its cursor seam for a future validated Changes-API
    // implementation.
    let pageToken: string | undefined; const objectIds: string[] = [];
    do {
      const query = new URLSearchParams({ spaces: "appDataFolder", q: "trashed = false", fields: "files(id),nextPageToken", pageSize: "1000" });
      if (pageToken) query.set("pageToken", pageToken);
      const payload = await (await this.request(`files?${query}`)).json() as { files?: Array<{ id?: string }>; nextPageToken?: string };
      objectIds.push(...(payload.files ?? []).flatMap((file) => typeof file.id === "string" ? [file.id] : []));
      pageToken = payload.nextPageToken;
    } while (pageToken);
    return { cursor: "full-scan-v1", objectIds };
  }
  async download(objectId: string): Promise<Uint8Array> { return new Uint8Array(await (await this.request(`files/${encodeURIComponent(objectId)}?alt=media`)).arrayBuffer()); }
  async upload(objectId: string, encryptedObject: Uint8Array): Promise<void> {
    // Stable opaque operation names make a retry an update, not another logical
    // operation. Names contain only random UUID material, never vault data.
    const escaped = objectId.replace(/'/g, "\\'");
    const query = new URLSearchParams({ spaces: "appDataFolder", q: `name = '${escaped}' and trashed = false`, fields: "files(id)" });
    const existing = await (await this.request(`files?${query}`)).json() as { files?: Array<{ id?: string }> };
    const fileId = existing.files?.find((file) => typeof file.id === "string")?.id;
    const boundary = `xoovault-${crypto.randomUUID()}`;
    const prefix = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(fileId ? {} : { name: objectId, parents: ["appDataFolder"] })}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`;
    const suffix = `\r\n--${boundary}--\r\n`;
    const bytes = new Uint8Array(new TextEncoder().encode(prefix).length + encryptedObject.length + new TextEncoder().encode(suffix).length);
    const prefixBytes = new TextEncoder().encode(prefix); const suffixBytes = new TextEncoder().encode(suffix);
    bytes.set(prefixBytes); bytes.set(encryptedObject, prefixBytes.length); bytes.set(suffixBytes, prefixBytes.length + encryptedObject.length);
    const path = fileId ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=multipart` : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";
    await this.requestUrl(path, { method: fileId ? "PATCH" : "POST", body: bytes, headers: { "Content-Type": `multipart/related; boundary=${boundary}` } });
  }
}
