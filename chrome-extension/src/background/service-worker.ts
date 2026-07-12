import { isSameOrigin, originFromUrl } from "../shared/domain.js";
import { parsePageContext, type FillResult, type PageContextResponse } from "../shared/messages.js";
import { loadSettings } from "../services/settings.js";
import { LocalVaultService } from "../services/vault-service.js";
import { asLoginInput, exportCsv, previewCsv } from "../services/csv.js";
import { generatePassphrase, generatePassword } from "../services/generator.js";

const vault = new LocalVaultService();
const AUTO_LOCK_ALARM = "vault-auto-lock";
let lastAuthenticationAt = 0;

function isExtensionSender(sender: chrome.runtime.MessageSender): boolean { return sender.id === chrome.runtime.id; }
function record(value: unknown): Record<string, unknown> | null { return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null; }
function string(value: unknown): string | null { return typeof value === "string" ? value : null; }
function strings(value: unknown): string[] | null { return Array.isArray(value) && value.every((entry) => typeof entry === "string") ? value as string[] : null; }

async function touchUnlock(): Promise<void> {
  if (!vault.isUnlocked()) return;
  const settings = await loadSettings();
  await chrome.alarms.create(AUTO_LOCK_ALARM, { delayInMinutes: settings.autoLockMinutes });
}

async function requestActivePage(): Promise<PageContextResponse | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !tab.url || originFromUrl(tab.url) === null) return null;
  try { const response = await chrome.tabs.sendMessage(tab.id, { type: "page-context-request" }); const parsed = parsePageContext(response); return parsed && parsed.topLevel && isSameOrigin(tab.url, parsed.origin) ? parsed : null; } catch { return null; }
}

async function fillSelected(id: string): Promise<FillResult> {
  const item = vault.getItem(id); if (!item || item.type !== "login") return { type: "fill-result", ok: false, reason: "Selected login is unavailable." };
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const context = await requestActivePage();
  if (tab?.id === undefined || !tab.url || !context || !isSameOrigin(tab.url, context.origin)) return { type: "fill-result", ok: false, reason: "Origin validation failed." };
  const approved = item.urls.some((url) => isSameOrigin(url, context.origin));
  if (!approved) return { type: "fill-result", ok: false, reason: "The selected login does not exactly match this origin." };
  try { const result = await chrome.tabs.sendMessage(tab.id, { type: "fill-selected-credential", origin: context.origin, credential: { username: item.username, password: item.password } }); await touchUnlock(); return result as FillResult; } catch { return { type: "fill-result", ok: false, reason: "No eligible top-level frame." }; }
}

async function handlePopup(message: Record<string, unknown>): Promise<unknown> {
  switch (message.type) {
    case "popup-get-active-page": return requestActivePage();
    case "vault-state": return { unlocked: vault.isUnlocked() };
    case "vault-create": { const password = string(message.masterPassword); if (password === null) throw new Error("Invalid create-vault request."); const result = await vault.createVault(password); lastAuthenticationAt = Date.now(); await touchUnlock(); return result; }
    case "vault-unlock": { const password = string(message.masterPassword); if (password === null) throw new Error("Invalid unlock request."); await vault.unlock(password); lastAuthenticationAt = Date.now(); await touchUnlock(); return { unlocked: true }; }
    case "vault-recover": { const recoveryKey = string(message.recoveryKey); if (recoveryKey === null) throw new Error("Invalid recovery request."); await vault.unlockWithRecoveryKey(recoveryKey); lastAuthenticationAt = Date.now(); await touchUnlock(); return { unlocked: true }; }
    case "vault-lock": vault.lock(); lastAuthenticationAt = 0; await chrome.alarms.clear(AUTO_LOCK_ALARM); return { unlocked: false };
    case "vault-list": await touchUnlock(); return vault.listItems().map(({ id, type, title, tags, favorite, updatedAt }) => ({ id, type, title, tags, favorite, updatedAt }));
    case "vault-search": { const query = string(message.query); if (query === null) throw new Error("Invalid search request."); await touchUnlock(); return vault.search(query); }
    case "vault-add-login": { const value = record(message.item); const title = string(value?.title); const username = string(value?.username); const password = string(value?.password); const urls = strings(value?.urls); const notes = string(value?.notes); const tags = strings(value?.tags); if (!value || title === null || username === null || password === null || urls === null || notes === null || tags === null || typeof value.favorite !== "boolean") throw new Error("Invalid login request."); const item = await vault.addLogin({ title, username, password, urls, notes, tags, favorite: value.favorite }); await touchUnlock(); return { id: item.id }; }
    case "vault-add-note": { const value = record(message.item); const title = string(value?.title); const content = string(value?.content); const tags = strings(value?.tags); if (!value || title === null || content === null || tags === null || (value.format !== "plain" && value.format !== "markdown") || typeof value.favorite !== "boolean") throw new Error("Invalid note request."); const item = await vault.addSecureNote({ title, content, format: value.format, tags, favorite: value.favorite }); await touchUnlock(); return { id: item.id }; }
    case "vault-delete": { const id = string(message.id); if (!id) throw new Error("Invalid delete request."); await vault.deleteItem(id); await touchUnlock(); return { ok: true }; }
    case "vault-fill": { const id = string(message.id); if (!id) throw new Error("Invalid fill request."); return fillSelected(id); }
    case "vault-change-password": { const currentPassword = string(message.currentPassword); const nextPassword = string(message.nextPassword); if (currentPassword === null || nextPassword === null) throw new Error("Invalid password-change request."); await vault.changeMasterPassword(currentPassword, nextPassword); await touchUnlock(); return { ok: true }; }
    case "vault-export-encrypted": await touchUnlock(); return vault.encryptedBackup();
    case "vault-export-csv": { if (message.confirmed !== true || Date.now() - lastAuthenticationAt > 5 * 60_000) throw new Error("Plaintext export needs recent authentication and an explicit warning confirmation."); await touchUnlock(); return exportCsv(vault.listItems()); }
    case "vault-import-csv": { const source = string(message.source); if (source === null || message.confirmed !== true) throw new Error("Import requires an explicit preview confirmation."); const preview = previewCsv(source); if (preview.errors.length) throw new Error("Import preview contains invalid rows."); for (const row of preview.rows) await vault.addLogin(asLoginInput(row)); await touchUnlock(); return { imported: preview.rows.length }; }
    case "generator-password": { const options = record(message.options); if (!options || typeof options.length !== "number" || typeof options.uppercase !== "boolean" || typeof options.lowercase !== "boolean" || typeof options.numbers !== "boolean" || typeof options.symbols !== "boolean" || typeof options.minimumDigits !== "number" || typeof options.minimumSymbols !== "number") throw new Error("Invalid generator request."); return generatePassword(options as Parameters<typeof generatePassword>[0]); }
    case "generator-passphrase": { const options = record(message.options); if (!options || typeof options.words !== "number" || typeof options.separator !== "string" || typeof options.capitalize !== "boolean" || typeof options.includeDigit !== "boolean" || typeof options.includeSymbol !== "boolean") throw new Error("Invalid generator request."); return generatePassphrase(options as Parameters<typeof generatePassphrase>[0]); }
    case "vault-restore-encrypted": { const backup = string(message.backup); if (backup === null || message.confirmed !== true) throw new Error("Restore requires a confirmed encrypted backup."); await vault.restoreEncryptedBackup(backup, true); return { restored: true }; }
    default: throw new Error("Unsupported extension request.");
  }
}

chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === AUTO_LOCK_ALARM) { vault.lock(); lastAuthenticationAt = 0; } });
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!isExtensionSender(sender)) return;
  const input = record(message); if (!input || typeof input.type !== "string") return;
  void handlePopup(input).then((result) => sendResponse({ ok: true, result })).catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Operation failed." }));
  return true;
});
