import { firefoxAdapter } from "../platform/firefox-adapter.js";
import { isSafeExactHostMatch, parseContentMessage, parseHttpOrigin, parsePopupMessage } from "../security/messaging.js";
import { generatePassword } from "../services/generator.js";
import { FirefoxVaultService, type ItemInput } from "../services/vault-service.js";
import { getSettings, setAutoLockMinutes, setGoogleOAuthClientId } from "../storage/settings-store.js";
import { runSelfChecks } from "../tests/self-checks.js";

const vault = new FirefoxVaultService();
let lockTimer: ReturnType<typeof setTimeout> | undefined;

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
    case "GET_STATUS":
      return { unlocked: vault.isUnlocked(), hasVault: await vault.hasVault(), sync: "needs-authorization", settings: await getSettings() };
    case "CREATE_VAULT": {
      const recoveryKey = await vault.createVault(parsed.masterPassword); await armLock(); return { recoveryKey };
    }
    case "UNLOCK": await vault.unlock(parsed.masterPassword); await armLock(); return { unlocked: true };
    case "RECOVER": await vault.recover(parsed.recoveryKey); await armLock(); return { unlocked: true };
    case "LOCK":
      vault.lock(); if (lockTimer) clearTimeout(lockTimer);
      return { locked: true };
    case "LIST_ITEMS": return vault.list(parsed.filter === "favorites" ? { favorite: true } : parsed.filter ? { type: parsed.filter } : undefined);
    case "CREATE_ITEM": return vault.add(validateItemInput(parsed.item));
    case "DELETE_ITEM": await vault.delete(parsed.itemId); return { deleted: true };
    case "GENERATE_PASSWORD": return { password: generatePassword(parsed.length) };
    case "AUTOFILL_SELECTED": {
      const target = (await browser.tabs.get(parsed.tabId)).url; if (!target) throw new Error("Unable to determine the selected tab origin.");
      const item = vault.get(parsed.itemId); if (item.type !== "login" || !item.urls.some((savedUrl) => isSafeExactHostMatch(savedUrl, target))) throw new Error("The selected credential does not exactly match this HTTPS host.");
      const origin = parseHttpOrigin(target); if (!origin) throw new Error("Autofill requires an HTTPS target origin.");
      await browser.tabs.sendMessage(parsed.tabId, { type: "FILL_SELECTED", origin, username: item.username, password: item.password }); return { filled: true };
    }
    case "SET_AUTO_LOCK_MINUTES":
      return { settings: await setAutoLockMinutes(parsed.minutes) };
    case "SET_GOOGLE_OAUTH_CLIENT_ID": return { settings: await setGoogleOAuthClientId(parsed.clientId) };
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
