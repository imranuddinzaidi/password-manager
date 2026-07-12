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
  async listChanges(cursor?: string): Promise<{ cursor: string; objectIds: readonly string[] }> { const query = new URLSearchParams({ spaces: "appDataFolder", q: "trashed = false", fields: "files(id),nextPageToken" }); if (cursor) query.set("pageToken", cursor); const payload = await (await this.request(`files?${query}`)).json() as { files?: Array<{ id?: string }>; nextPageToken?: string }; return { cursor: payload.nextPageToken ?? "", objectIds: (payload.files ?? []).flatMap((file) => typeof file.id === "string" ? [file.id] : []) }; }
  async download(objectId: string): Promise<Uint8Array> { return new Uint8Array(await (await this.request(`files/${encodeURIComponent(objectId)}?alt=media`)).arrayBuffer()); }
  async upload(objectId: string, encryptedObject: Uint8Array): Promise<void> { const metadata = new Blob([JSON.stringify({ name: objectId, parents: ["appDataFolder"] })], { type: "application/json" }); const payload = new Blob([metadata, new Blob([encryptedObject], { type: "application/octet-stream" })]); await this.requestUrl("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", { method: "POST", body: payload, headers: { "Content-Type": "multipart/related" } }); }
}
