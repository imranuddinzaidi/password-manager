import { createCodeChallenge, createRandomVerifier, createState } from "../security/pkce.js";

export interface PublicOAuthConfig { clientId: string; }
interface TokenResponse { access_token: string; expires_in: number; token_type: string; }

/** Direct public-client OAuth and appDataFolder adapter. Tokens remain memory-only. */
export class GoogleDriveAppDataStore {
  private accessToken: string | undefined;
  private expiresAt = 0;
  constructor(private readonly config: PublicOAuthConfig) { if (!isPublicOAuthConfig(config)) throw new Error("A user-supplied public OAuth client ID is required."); }
  async authorize(): Promise<void> {
    const verifier = createRandomVerifier(); const state = createState(); const redirectUri = browser.identity.getRedirectURL("oauth2");
    const authorization = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authorization.search = new URLSearchParams({ client_id: this.config.clientId, redirect_uri: redirectUri, response_type: "code", scope: "https://www.googleapis.com/auth/drive.appdata", code_challenge: await createCodeChallenge(verifier), code_challenge_method: "S256", state, access_type: "online", prompt: "consent" }).toString();
    const responseUrl = new URL(await browser.identity.launchWebAuthFlow({ url: authorization.toString(), interactive: true }));
    if (responseUrl.searchParams.get("state") !== state) throw new Error("OAuth state validation failed.");
    const code = responseUrl.searchParams.get("code"); if (!code) throw new Error("Google authorization did not return a code.");
    const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: this.config.clientId, code, code_verifier: verifier, grant_type: "authorization_code", redirect_uri: redirectUri }) });
    if (!response.ok) throw new Error("Google authorization failed; reauthorize and try again.");
    const token = await response.json() as TokenResponse;
    if (!token.access_token || token.token_type.toLowerCase() !== "bearer") throw new Error("Google authorization returned an invalid token response.");
    this.accessToken = token.access_token; this.expiresAt = Date.now() + Math.max(1, token.expires_in - 60) * 1000;
  }
  async listChanges(): Promise<{ cursor: string; objectIds: string[] }> { const response = await this.request("https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id),nextPageToken"); const json = await response.json() as { files?: Array<{ id: string }>; nextPageToken?: string }; return { cursor: json.nextPageToken ?? "", objectIds: (json.files ?? []).map((file) => file.id) }; }
  async download(objectId: string): Promise<Uint8Array> { return new Uint8Array(await (await this.request(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(objectId)}?alt=media`)).arrayBuffer()); }
  async upload(name: string, object: Uint8Array): Promise<string> {
    const boundary = `vault-${crypto.randomUUID()}`; const metadata = JSON.stringify({ name, parents: ["appDataFolder"], mimeType: "application/octet-stream" });
    const body = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`, object, `\r\n--${boundary}--\r\n`]);
    const response = await this.request("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", { method: "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body }); const json = await response.json() as { id?: string }; if (!json.id) throw new Error("Google Drive did not return an object ID."); return json.id;
  }
  private async request(url: string, init: RequestInit = {}): Promise<Response> { if (!this.accessToken || Date.now() >= this.expiresAt) throw new Error("Google authorization expired; reauthorize before syncing."); const response = await fetch(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${this.accessToken}` } }); if (!response.ok) throw new Error(response.status === 401 ? "Google authorization expired; reauthorize before syncing." : "Google Drive request failed without changing the local vault."); return response; }
}
export function isPublicOAuthConfig(value: unknown): value is PublicOAuthConfig { return typeof value === "object" && value !== null && typeof (value as { clientId?: unknown }).clientId === "string" && /^[0-9A-Za-z._-]+\.apps\.googleusercontent\.com$/.test((value as { clientId: string }).clientId); }
