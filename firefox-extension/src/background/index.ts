import { firefoxAdapter } from "../platform/firefox-adapter.js";
import { isSafeExactHostMatch, parseContentMessage, parseHttpOrigin, parsePageContextResult, parsePopupMessage } from "../security/messaging.js";
import { generatePassphrase, generatePassword } from "../services/generator.js";
import { GoogleDriveAppDataStore, isPublicOAuthConfig } from "../services/google-drive.js";
import { FirefoxVaultService, type ItemInput } from "../services/vault-service.js";
import { getSettings, setAutoLockMinutes, setGoogleOAuthClientId } from "../storage/settings-store.js";
import { runSelfChecks } from "../tests/self-checks.js";
import { signInAccount, signUpAccount } from "../services/firebase-account.js";

const vault = new FirefoxVaultService();
let lockTimer: ReturnType<typeof setTimeout> | undefined;
let syncStatus: "idle" | "syncing" | "error" = "idle";
let lastSyncError: string | null = null;
let driveStore: GoogleDriveAppDataStore | undefined;
let driveStoreClientId: string | undefined;

async function getDriveStore(): Promise<GoogleDriveAppDataStore> {
  const settings = await getSettings();
  if (!isPublicOAuthConfig({ clientId: settings.googleOAuthClientId })) throw new Error("Set a Google OAuth client ID in Settings before connecting Drive.");
  if (!driveStore || driveStoreClientId !== settings.googleOAuthClientId) { driveStore = new GoogleDriveAppDataStore({ clientId: settings.googleOAuthClientId }); driveStoreClientId = settings.googleOAuthClientId; }
  return driveStore;
}
async function isDriveConnected(): Promise<boolean> { const result = await browser.storage.local.get("driveConnected"); return result.driveConnected === true; }
async function setDriveConnected(value: boolean): Promise<void> { await browser.storage.local.set({ driveConnected: value }); }
async function runSync(): Promise<void> {
  syncStatus = "syncing";
  try {
    const store = await getDriveStore();
    await vault.synchronize(store);
    syncStatus = "idle"; lastSyncError = null;
    await browser.storage.local.set({ driveLastSyncedAt: Date.now() });
  } catch (error) {
    syncStatus = "error"; lastSyncError = error instanceof Error ? error.message : "Sync failed.";
    throw error;
  }
}
/** Fire-and-forget: item mutations must not block on a network sync. */
function autoSyncIfConnected(): void { void isDriveConnected().then((connected) => { if (connected) void runSync().catch(() => undefined); }); }

browser.runtime.onMessage.addListener((message, sender) => handleMessage(message, sender));

async function handleMessage(message: unknown, sender: browser.runtime.MessageSender): Promise<unknown> {
  if (sender.tab) return handleContentMessage(message, sender);
  if (firefoxAdapter.isExtensionPage(sender)) return handlePopupMessage(message);
  throw new Error("Rejected message from an untrusted sender.");
}

function handleContentMessage(message: unknown, sender: browser.runtime.MessageSender): { accepted: true } {
  const parsed = parseContentMessage(message);
  const senderOrigin = sender.url ? parseHttpOrigin(sender.url) : undefined;
  // Content scripts only report their own current origin. They can never request vault data.
  if (!parsed || !senderOrigin || parsed.origin !== senderOrigin) {
    throw new Error("Rejected malformed or mismatched content-script message.");
  }
  return { accepted: true };
}

async function handlePopupMessage(message: unknown): Promise<unknown> {
  const parsed = parsePopupMessage(message);
  if (!parsed) throw new Error("Rejected malformed extension message.");
  switch (parsed.type) {
    case "GET_STATUS": {
      const driveConnected = await isDriveConnected();
      const stored = await browser.storage.local.get("driveLastSyncedAt");
      return { unlocked: vault.isUnlocked(), hasVault: await vault.hasVault(), driveConnected, syncStatus, lastSyncedAt: typeof stored.driveLastSyncedAt === "number" ? stored.driveLastSyncedAt : null, lastSyncError, settings: await getSettings() };
    }
    case "CREATE_VAULT": {
      const recoveryKey = await vault.createVault(parsed.masterPassword); await armLock(); return { recoveryKey };
    }
    case "UNLOCK": await vault.unlock(parsed.masterPassword); await armLock(); return { unlocked: true };
    case "RECOVER": await vault.recover(parsed.recoveryKey); await armLock(); return { unlocked: true };
    case "LOCK":
      vault.lock(); if (lockTimer) clearTimeout(lockTimer);
      return { locked: true };
    case "LIST_ITEMS": return vault.list(parsed.filter === "favorites" ? { favorite: true } : parsed.filter ? { type: parsed.filter } : undefined);
    case "GET_ITEM": return vault.get(parsed.itemId);
    case "CREATE_ITEM": { const item = await vault.add(validateItemInput(parsed.item)); autoSyncIfConnected(); return item; }
    case "UPDATE_ITEM": { const item = await vault.update(parsed.itemId, validateItemInput(parsed.item)); autoSyncIfConnected(); return item; }
    case "DELETE_ITEM": await vault.delete(parsed.itemId); autoSyncIfConnected(); return { deleted: true };
    case "CONNECT_DRIVE": {
      const store = await getDriveStore();
      await store.authorize();
      await setDriveConnected(true);
      try { await runSync(); } catch { /* connecting is optional and already succeeded; sync errors surface via status */ }
      return { connected: true };
    }
    case "SYNC_NOW": {
      if (!(await isDriveConnected())) throw new Error("Connect Google Drive before syncing.");
      await runSync();
      return { synced: true };
    }
    case "GENERATE_PASSWORD": {
      const { length, uppercase, lowercase, numbers, symbols, minimumDigits, minimumSymbols } = parsed.options;
      return { password: generatePassword(length, { upper: uppercase, lower: lowercase, numbers, symbols, minDigits: minimumDigits, minSymbols: minimumSymbols }) };
    }
    case "GENERATE_PASSPHRASE": return { password: generatePassphrase(parsed.options) };
    case "GET_ACTIVE_PAGE": {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (typeof tab?.id !== "number" || !tab.url || !parseHttpOrigin(tab.url)) return null;
      try {
        const response = await browser.tabs.sendMessage(tab.id, { type: "PAGE_CONTEXT_REQUEST" });
        const parsedContext = parsePageContextResult(response);
        return parsedContext && parsedContext.topLevel && parseHttpOrigin(tab.url) === parsedContext.origin ? parsedContext : null;
      } catch {
        return null;
      }
    }
    case "PREVIEW_CSV_IMPORT": return vault.previewCsv(parsed.csv);
    case "IMPORT_CSV": return { imported: await vault.importCsv(parsed.csv, parsed.selectedRows, parsed.duplicateAction) };
    case "EXPORT_ENCRYPTED_BACKUP": return vault.exportEncryptedBackup();
    case "EXPORT_PLAINTEXT": return { content: await vault.plaintextExport(parsed.kind, parsed.confirmed), kind: parsed.kind };
    case "AUTOFILL_SELECTED": {
      const target = (await browser.tabs.get(parsed.tabId)).url; if (!target) throw new Error("Unable to determine the selected tab origin.");
      const item = vault.get(parsed.itemId); if (item.type !== "login" || !item.urls.some((savedUrl) => isSafeExactHostMatch(savedUrl, target))) throw new Error("The selected credential does not exactly match this HTTPS host.");
      const origin = parseHttpOrigin(target); if (!origin) throw new Error("Autofill requires an HTTPS target origin.");
      await browser.tabs.sendMessage(parsed.tabId, { type: "FILL_SELECTED", origin, username: item.username, password: item.password }); return { filled: true };
    }
    case "SET_AUTO_LOCK_MINUTES":
      return { settings: await setAutoLockMinutes(parsed.minutes) };
    case "SET_GOOGLE_OAUTH_CLIENT_ID": return { settings: await setGoogleOAuthClientId(parsed.clientId) };
    case "SIGN_UP": await signUpAccount(parsed.username, parsed.email, parsed.password); return { signedIn: true };
    case "SIGN_IN": await signInAccount(parsed.email, parsed.password); return { signedIn: true };
    case "RUN_SELF_CHECKS":
      return runSelfChecks();
    case "PREPARE_AUTOFILL":
      // Explicit popup action only. No credential is sent to a page in this skeleton.
      await firefoxAdapter.sendSafeContentNotice(parsed.tabId, { type: "PREPARE_AUTOFILL" });
      return { prepared: true };
  }
}

async function armLock(): Promise<void> {
  if (lockTimer) clearTimeout(lockTimer);
  const settings = await getSettings();
  lockTimer = setTimeout(() => vault.lock(), settings.autoLockMinutes * 60_000);
}

function validateItemInput(value: unknown): ItemInput {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Invalid item input.");
  const item = value as Record<string, unknown>;
  if (item.type === "login" && typeof item.title === "string" && typeof item.username === "string" && typeof item.password === "string" && Array.isArray(item.urls) && item.urls.every((url) => typeof url === "string")) return { type: "login", title: item.title, username: item.username, password: item.password, urls: item.urls, ...(typeof item.notes === "string" ? { notes: item.notes } : {}), ...(Array.isArray(item.tags) && item.tags.every((tag) => typeof tag === "string") ? { tags: item.tags } : {}), ...(typeof item.favorite === "boolean" ? { favorite: item.favorite } : {}) };
  if (item.type === "secure-note" && typeof item.title === "string" && typeof item.content === "string") return { type: "secure-note", title: item.title, content: item.content, ...(item.format === "markdown" ? { format: "markdown" } : {}), ...(Array.isArray(item.tags) && item.tags.every((tag) => typeof tag === "string") ? { tags: item.tags } : {}), ...(typeof item.favorite === "boolean" ? { favorite: item.favorite } : {}) };
  throw new Error("Invalid item input.");
}
