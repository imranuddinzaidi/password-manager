import { isRecord } from "../shared/schema-contract.js";

export type ContentMessage = {
  type: "PAGE_CONTEXT";
  origin: string;
  isTopFrame: boolean;
};

export type PopupMessage =
  | { type: "GET_STATUS" }
  | { type: "CREATE_VAULT"; masterPassword: string }
  | { type: "UNLOCK"; masterPassword: string }
  | { type: "RECOVER"; recoveryKey: string }
  | { type: "LOCK" }
  | { type: "LIST_ITEMS"; filter?: "login" | "secure-note" | "favorites" }
  | { type: "GET_ITEM"; itemId: string }
  | { type: "CREATE_ITEM"; item: unknown }
  | { type: "UPDATE_ITEM"; itemId: string; item: unknown }
  | { type: "DELETE_ITEM"; itemId: string }
  | { type: "GENERATE_PASSWORD"; options: { length: number; uppercase: boolean; lowercase: boolean; numbers: boolean; symbols: boolean; minimumDigits: number; minimumSymbols: number } }
  | { type: "GENERATE_PASSPHRASE"; options: { words: number; separator: string; capitalize: boolean; includeDigit: boolean; includeSymbol: boolean } }
  | { type: "GET_ACTIVE_PAGE" }
  | { type: "PREVIEW_CSV_IMPORT"; csv: string }
  | { type: "IMPORT_CSV"; csv: string; selectedRows: number[]; duplicateAction: "skip" | "create" }
  | { type: "EXPORT_ENCRYPTED_BACKUP" }
  | { type: "EXPORT_PLAINTEXT"; kind: "csv" | "json"; confirmed: true }
  | { type: "AUTOFILL_SELECTED"; tabId: number; itemId: string }
  | { type: "SET_AUTO_LOCK_MINUTES"; minutes: number }
  | { type: "SET_GOOGLE_OAUTH_CLIENT_ID"; clientId: string }
  | { type: "RUN_SELF_CHECKS" }
  | { type: "PREPARE_AUTOFILL"; tabId: number }
  | { type: "CONNECT_DRIVE" }
  | { type: "SYNC_NOW" }
  | { type: "SIGN_UP"; username: string; email: string; password: string }
  | { type: "SIGN_IN"; email: string; password: string };

export type ExtensionMessage = ContentMessage | PopupMessage;

export function parseContentMessage(value: unknown): ContentMessage | undefined {
  if (!isRecord(value) || value.type !== "PAGE_CONTEXT" || typeof value.origin !== "string" ||
      typeof value.isTopFrame !== "boolean") return undefined;
  const origin = parseHttpOrigin(value.origin);
  return origin ? { type: "PAGE_CONTEXT", origin, isTopFrame: value.isTopFrame } : undefined;
}

export function parsePopupMessage(value: unknown): PopupMessage | undefined {
  if (!isRecord(value) || typeof value.type !== "string") return undefined;
  switch (value.type) {
    case "GET_STATUS":
    case "LOCK":
    case "RUN_SELF_CHECKS":
    case "CONNECT_DRIVE":
    case "SYNC_NOW":
    case "GET_ACTIVE_PAGE":
      return { type: value.type };
    case "CREATE_VAULT":
    case "UNLOCK": return typeof value.masterPassword === "string" && value.masterPassword.length > 0 ? { type: value.type, masterPassword: value.masterPassword } : undefined;
    case "RECOVER": return typeof value.recoveryKey === "string" && value.recoveryKey.length > 0 ? { type: value.type, recoveryKey: value.recoveryKey } : undefined;
    case "LIST_ITEMS": return value.filter === undefined || value.filter === "login" || value.filter === "secure-note" || value.filter === "favorites" ? { type: value.type, ...(value.filter ? { filter: value.filter } : {}) } : undefined;
    case "GET_ITEM": return typeof value.itemId === "string" && value.itemId.length > 0 ? { type: value.type, itemId: value.itemId } : undefined;
    case "CREATE_ITEM": return "item" in value ? { type: value.type, item: value.item } : undefined;
    case "UPDATE_ITEM": return typeof value.itemId === "string" && value.itemId.length > 0 && "item" in value ? { type: value.type, itemId: value.itemId, item: value.item } : undefined;
    case "DELETE_ITEM": return typeof value.itemId === "string" && value.itemId.length > 0 ? { type: value.type, itemId: value.itemId } : undefined;
    case "GENERATE_PASSWORD": {
      const options = value.options;
      if (!isRecord(options) || typeof options.length !== "number" || typeof options.uppercase !== "boolean" || typeof options.lowercase !== "boolean" || typeof options.numbers !== "boolean" || typeof options.symbols !== "boolean" || typeof options.minimumDigits !== "number" || typeof options.minimumSymbols !== "number") return undefined;
      return { type: value.type, options: { length: options.length, uppercase: options.uppercase, lowercase: options.lowercase, numbers: options.numbers, symbols: options.symbols, minimumDigits: options.minimumDigits, minimumSymbols: options.minimumSymbols } };
    }
    case "GENERATE_PASSPHRASE": {
      const options = value.options;
      if (!isRecord(options) || typeof options.words !== "number" || typeof options.separator !== "string" || typeof options.capitalize !== "boolean" || typeof options.includeDigit !== "boolean" || typeof options.includeSymbol !== "boolean") return undefined;
      return { type: value.type, options: { words: options.words, separator: options.separator, capitalize: options.capitalize, includeDigit: options.includeDigit, includeSymbol: options.includeSymbol } };
    }
    case "PREVIEW_CSV_IMPORT": return typeof value.csv === "string" && value.csv.length <= 5_000_000 ? { type: value.type, csv: value.csv } : undefined;
    case "IMPORT_CSV": return typeof value.csv === "string" && value.csv.length <= 5_000_000 && Array.isArray(value.selectedRows) && value.selectedRows.every((row) => typeof row === "number" && Number.isInteger(row) && row >= 0) && (value.duplicateAction === "skip" || value.duplicateAction === "create") ? { type: value.type, csv: value.csv, selectedRows: value.selectedRows, duplicateAction: value.duplicateAction } : undefined;
    case "EXPORT_ENCRYPTED_BACKUP": return { type: value.type };
    case "EXPORT_PLAINTEXT": return (value.kind === "csv" || value.kind === "json") && value.confirmed === true ? { type: value.type, kind: value.kind, confirmed: true } : undefined;
    case "AUTOFILL_SELECTED": return typeof value.tabId === "number" && Number.isInteger(value.tabId) && value.tabId >= 0 && typeof value.itemId === "string" && value.itemId.length > 0 ? { type: value.type, tabId: value.tabId, itemId: value.itemId } : undefined;
    case "SET_AUTO_LOCK_MINUTES":
      return typeof value.minutes === "number" && Number.isInteger(value.minutes) && value.minutes >= 1 && value.minutes <= 1440
        ? { type: value.type, minutes: value.minutes }
        : undefined;
    case "SET_GOOGLE_OAUTH_CLIENT_ID": return typeof value.clientId === "string" && value.clientId.length <= 256 ? { type: value.type, clientId: value.clientId } : undefined;
    case "SIGN_UP": return typeof value.username === "string" && value.username.length > 0 && typeof value.email === "string" && value.email.length > 0 && typeof value.password === "string" && value.password.length > 0 ? { type: value.type, username: value.username, email: value.email, password: value.password } : undefined;
    case "SIGN_IN": return typeof value.email === "string" && value.email.length > 0 && typeof value.password === "string" && value.password.length > 0 ? { type: value.type, email: value.email, password: value.password } : undefined;
    case "PREPARE_AUTOFILL":
      return typeof value.tabId === "number" && Number.isInteger(value.tabId) && value.tabId >= 0
        ? { type: value.type, tabId: value.tabId }
        : undefined;
    default:
      return undefined;
  }
}

export type PageContextResult = { origin: string; hasUsernameField: boolean; hasPasswordField: boolean; topLevel: boolean };

/** Validates the content script's direct reply to a background-initiated PAGE_CONTEXT_REQUEST. */
export function parsePageContextResult(value: unknown): PageContextResult | undefined {
  if (!isRecord(value) || typeof value.hasUsernameField !== "boolean" || typeof value.hasPasswordField !== "boolean" || typeof value.topLevel !== "boolean") return undefined;
  const origin = typeof value.origin === "string" ? parseHttpOrigin(value.origin) : undefined;
  return origin ? { origin, hasUsernameField: value.hasUsernameField, hasPasswordField: value.hasPasswordField, topLevel: value.topLevel } : undefined;
}

export function parseHttpOrigin(value: string): string | undefined {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

/** Safe skeleton fallback: only exact normalized host names may match. */
export function isSafeExactHostMatch(savedUrl: string, targetOrigin: string): boolean {
  try {
    const saved = new URL(savedUrl);
    const target = new URL(targetOrigin);
    if (saved.protocol !== "https:" || target.protocol !== "https:") return false;
    return saved.hostname.toLowerCase() === target.hostname.toLowerCase();
  } catch {
    return false;
  }
}
