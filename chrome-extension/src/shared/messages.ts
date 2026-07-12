export type PageContextRequest = { type: "page-context-request" };
export type PageContextResponse = {
  type: "page-context-response";
  origin: string;
  hasUsernameField: boolean;
  hasPasswordField: boolean;
  topLevel: boolean;
};
export type FillSelectedCredential = {
  type: "fill-selected-credential";
  origin: string;
  credential: { username: string; password: string };
};
export type FillResult = { type: "fill-result"; ok: boolean; reason?: string };
export type PopupGetActivePage = { type: "popup-get-active-page" };

export type RuntimeMessage = PageContextRequest | PageContextResponse | FillSelectedCredential | PopupGetActivePage;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parsePageContext(value: unknown): PageContextResponse | null {
  if (!isRecord(value) || value.type !== "page-context-response") return null;
  return typeof value.origin === "string" && typeof value.hasUsernameField === "boolean" &&
    typeof value.hasPasswordField === "boolean" && typeof value.topLevel === "boolean"
    ? { type: "page-context-response", origin: value.origin, hasUsernameField: value.hasUsernameField, hasPasswordField: value.hasPasswordField, topLevel: value.topLevel }
    : null;
}

export function parseFillRequest(value: unknown): FillSelectedCredential | null {
  if (!isRecord(value) || value.type !== "fill-selected-credential" || !isRecord(value.credential)) return null;
  const { credential } = value;
  return typeof value.origin === "string" && typeof credential.username === "string" && typeof credential.password === "string"
    ? { type: "fill-selected-credential", origin: value.origin, credential: { username: credential.username, password: credential.password } }
    : null;
}
