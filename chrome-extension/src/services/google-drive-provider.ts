import { createCodeChallenge, createRandomVerifier, createState } from "../security/pkce.js";

/**
 * Direct Google Drive adapter using a public-client PKCE authorization-code
 * flow via chrome.identity.launchWebAuthFlow. chrome.identity.getAuthToken
 * relies on Google-proprietary account infrastructure that only official
 * Google Chrome builds ship (not Brave, Vivaldi, or other Chromium forks),
 * so this standard redirect-based flow is used instead — the same approach
 * the Firefox build already uses.
 *
 * Google still requires a client_secret at the token-exchange step for
 * "Web application"-type OAuth clients even with PKCE. Per Google's own
 * guidance for installed/native apps (developers.google.com/identity/
 * protocols/oauth2/native-app), this secret is "not treated as a secret in
 * the traditional sense" for apps like this with no backend — the real
 * security boundary is the redirect URI (unique per extension ID, delivered
 * only to that extension by the browser) plus PKCE protecting the
 * authorization code itself. It is deliberately injected at build time
 * (see chrome-extension/src/background/service-worker.ts) rather than
 * proxied through a server this backend-free app doesn't otherwise have.
 */
export interface DriveClientConfiguration { readonly clientId: string | null; readonly clientSecret: string | null; }
export interface RemoteObjectStore { authorize(): Promise<void>; listChanges(cursor?: string): Promise<{ cursor: string; objectIds: readonly string[] }>; download(objectId: string): Promise<Uint8Array>; upload(objectId: string, encryptedObject: Uint8Array): Promise<void>; }

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
export class GoogleDriveProvider implements RemoteObjectStore {
  private token: string | null = null;
  private expiresAt = 0;
  constructor(private readonly config: DriveClientConfiguration) {}
  isConfigured(): boolean { return typeof this.config.clientId === "string" && this.config.clientId.length > 0 && typeof this.config.clientSecret === "string" && this.config.clientSecret.length > 0; }
  async authorize(): Promise<void> {
    if (!this.isConfigured()) throw new Error("Google Drive is disabled until a release build supplies a public OAuth client ID.");
    const clientId = this.config.clientId!;
    const clientSecret = this.config.clientSecret!;
    const verifier = createRandomVerifier();
    const state = createState();
    const redirectUri = chrome.identity.getRedirectURL();
    const authorization = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authorization.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: DRIVE_SCOPE,
      code_challenge: await createCodeChallenge(verifier),
      code_challenge_method: "S256",
      state,
      access_type: "online",
      prompt: "consent"
    }).toString();
    const responseUrl = await chrome.identity.launchWebAuthFlow({ url: authorization.toString(), interactive: true });
    if (!responseUrl) throw new Error("Google authorization was cancelled.");
    const parsed = new URL(responseUrl);
    if (parsed.searchParams.get("state") !== state) throw new Error("OAuth state validation failed.");
    const code = parsed.searchParams.get("code");
    if (!code) throw new Error("Google authorization did not return a code.");
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, code_verifier: verifier, grant_type: "authorization_code", redirect_uri: redirectUri })
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Google authorization failed; reauthorize and try again.${detail ? ` (${detail})` : ""}`);
    }
    const token = await response.json() as { access_token?: string; expires_in?: number; token_type?: string };
    if (!token.access_token || token.token_type?.toLowerCase() !== "bearer") throw new Error("Google authorization returned an invalid token response.");
    this.token = token.access_token;
    this.expiresAt = Date.now() + Math.max(1, (token.expires_in ?? 3600) - 60) * 1000;
  }
  private async request(path: string, init: RequestInit = {}): Promise<Response> { return this.requestUrl(`https://www.googleapis.com/drive/v3/${path}`, init); }
  private async requestUrl(url: string, init: RequestInit = {}): Promise<Response> { if (!this.token || Date.now() >= this.expiresAt) throw new Error("Google Drive is not authorized."); const response = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${this.token}` } }); if (response.status === 401) { this.token = null; this.expiresAt = 0; } if (!response.ok) throw new Error("Google Drive request failed without changing local data."); return response; }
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
