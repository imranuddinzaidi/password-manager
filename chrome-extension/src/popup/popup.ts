import { loadSettings, saveSettings } from "../services/settings.js";
import type { PageContextResponse } from "../shared/messages.js";

type Response<T> = { ok: true; result: T } | { ok: false; error: string };
const $ = <T extends Element>(selector: string): T => document.querySelector<T>(selector)!;
const status = $<HTMLParagraphElement>("#status");
const lockedView = $<HTMLElement>("#locked-view"); const unlockedView = $<HTMLElement>("#unlocked-view"); const items = $<HTMLUListElement>("#items");
const pageStatus = $<HTMLParagraphElement>("#page-status"); const recoveryOutput = $<HTMLParagraphElement>("#recovery-output");

async function request<T>(type: string, extra: Record<string, unknown> = {}): Promise<T> {
  const response = await chrome.runtime.sendMessage({ type, ...extra }) as Response<T>;
  if (!response.ok) throw new Error(response.error);
  return response.result;
}
function message(value: string): void { status.textContent = value; }
function tags(value: FormDataEntryValue | null): string[] { return typeof value === "string" ? value.split(",").map((tag) => tag.trim()).filter(Boolean) : []; }
function setUnlocked(unlocked: boolean): void { lockedView.hidden = unlocked; unlockedView.hidden = !unlocked; }

type ItemSummary = { id: string; type: "login" | "secure-note"; title: string; tags: string[]; favorite: boolean; updatedAt: number };
async function refreshItems(query = ""): Promise<void> {
  const listed = query ? await request<Array<{ id: string; title: string; type: "login" | "secure-note" }>>("vault-search", { query }) : await request<ItemSummary[]>("vault-list");
  items.replaceChildren();
  for (const item of listed) {
    const row = document.createElement("li"); const title = document.createElement("span"); title.textContent = `${item.title} (${item.type})`;
    const remove = document.createElement("button"); remove.textContent = "Delete"; remove.addEventListener("click", async () => { await request("vault-delete", { id: item.id }); await refreshItems(); message("Item deleted as an encrypted tombstone."); });
    row.append(title, remove);
    if (item.type === "login") { const fill = document.createElement("button"); fill.textContent = "Autofill"; fill.addEventListener("click", async () => { const result = await request<{ ok: boolean; reason?: string }>("vault-fill", { id: item.id }); pageStatus.textContent = result.ok ? "Selected login filled. The form was not submitted." : (result.reason ?? "Autofill was blocked."); }); row.append(fill); }
    items.append(row);
  }
}

async function inspectPage(): Promise<void> { const context = await request<PageContextResponse | null>("popup-get-active-page"); pageStatus.textContent = context?.topLevel && context.hasPasswordField ? `Eligible page: ${context.origin}` : "No eligible top-level password form found."; }

$<HTMLFormElement>("#create-form").addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget as HTMLFormElement); try { const result = await request<{ recoveryKey: string }>("vault-create", { masterPassword: form.get("masterPassword") }); recoveryOutput.hidden = false; recoveryOutput.textContent = `Save this recovery key now; it will not be shown again: ${result.recoveryKey}`; setUnlocked(true); await refreshItems(); message("Vault created and unlocked."); } catch (error) { message(error instanceof Error ? error.message : "Create vault failed."); } });
$<HTMLFormElement>("#unlock-form").addEventListener("submit", async (event) => { event.preventDefault(); try { await request("vault-unlock", { masterPassword: new FormData(event.currentTarget as HTMLFormElement).get("masterPassword") }); setUnlocked(true); await refreshItems(); await inspectPage(); message("Vault unlocked."); } catch { message("Unlock failed. Check the master password or recovery key."); } });
$<HTMLFormElement>("#recovery-form").addEventListener("submit", async (event) => { event.preventDefault(); try { await request("vault-recover", { recoveryKey: new FormData(event.currentTarget as HTMLFormElement).get("recoveryKey") }); setUnlocked(true); await refreshItems(); message("Vault unlocked with recovery key."); } catch { message("Recovery unlock failed."); } });
$<HTMLButtonElement>("#lock-button").addEventListener("click", async () => { await request("vault-lock"); setUnlocked(false); items.replaceChildren(); message("Vault locked; decrypted state was cleared."); });
$<HTMLInputElement>("#search").addEventListener("input", async (event) => { await refreshItems((event.currentTarget as HTMLInputElement).value); });
$<HTMLFormElement>("#login-form").addEventListener("submit", async (event) => { event.preventDefault(); const formElement = event.currentTarget as HTMLFormElement; const form = new FormData(formElement); try { await request("vault-add-login", { item: { title: form.get("title"), username: form.get("username"), password: form.get("password"), urls: [form.get("url")], notes: form.get("notes"), tags: tags(form.get("tags")), favorite: form.get("favorite") === "on" } }); formElement.reset(); await refreshItems(); message("Login encrypted locally."); } catch (error) { message(error instanceof Error ? error.message : "Login save failed."); } });
$<HTMLFormElement>("#note-form").addEventListener("submit", async (event) => { event.preventDefault(); const formElement = event.currentTarget as HTMLFormElement; const form = new FormData(formElement); try { await request("vault-add-note", { item: { title: form.get("title"), content: form.get("content"), tags: tags(form.get("tags")), format: form.get("format"), favorite: false } }); formElement.reset(); await refreshItems(); message("Secure note encrypted locally."); } catch (error) { message(error instanceof Error ? error.message : "Note save failed."); } });
$<HTMLButtonElement>("#export-button").addEventListener("click", async () => { const backup = await request<string>("vault-export-encrypted"); const blob = new Blob([backup], { type: "application/json" }); const anchor = document.createElement("a"); anchor.href = URL.createObjectURL(blob); anchor.download = "vaultbridge-encrypted-backup.json"; anchor.click(); URL.revokeObjectURL(anchor.href); message("Encrypted backup downloaded."); });
$<HTMLButtonElement>("#generate-password").addEventListener("click", async () => { const password = await request<string>("generator-password", { options: { length: 20, uppercase: true, lowercase: true, numbers: true, symbols: true, minimumDigits: 2, minimumSymbols: 2 } }); $<HTMLOutputElement>("#generator-output").value = password; });
$<HTMLButtonElement>("#generate-passphrase").addEventListener("click", async () => { const phrase = await request<string>("generator-passphrase", { options: { words: 4, separator: "-", capitalize: false, includeDigit: true, includeSymbol: false } }); $<HTMLOutputElement>("#generator-output").value = phrase; });
$<HTMLButtonElement>("#export-csv").addEventListener("click", async () => { if (!window.confirm("This creates a plaintext CSV. Continue only if you will protect and delete it safely.")) return; try { const csv = await request<string>("vault-export-csv", { confirmed: true }); const blob = new Blob([csv], { type: "text/csv" }); const anchor = document.createElement("a"); anchor.href = URL.createObjectURL(blob); anchor.download = "vaultbridge-plaintext-export.csv"; anchor.click(); URL.revokeObjectURL(anchor.href); message("Plaintext CSV downloaded. Protect and delete it when finished."); } catch (error) { message(error instanceof Error ? error.message : "CSV export failed."); } });
$<HTMLButtonElement>("#import-csv").addEventListener("click", async () => { const source = $<HTMLTextAreaElement>("#csv-import").value; if (!$<HTMLInputElement>("#csv-confirm").checked) { message("Review the import data and explicitly confirm before importing."); return; } try { const result = await request<{ imported: number }>("vault-import-csv", { source, confirmed: true }); await refreshItems(); message(`Imported ${result.imported} login item(s).`); } catch (error) { message(error instanceof Error ? error.message : "CSV import failed."); } });
$<HTMLButtonElement>("#save-settings").addEventListener("click", async () => { try { await saveSettings({ autoLockMinutes: Number($<HTMLInputElement>("#auto-lock").value) }); $<HTMLParagraphElement>("#settings-status").textContent = "Saved locally; this setting is non-sensitive."; } catch { $<HTMLParagraphElement>("#settings-status").textContent = "Choose 1–60 minutes."; } });

void (async () => { const state = await request<{ unlocked: boolean }>("vault-state"); setUnlocked(state.unlocked); const settings = await loadSettings(); $<HTMLInputElement>("#auto-lock").value = String(settings.autoLockMinutes); if (state.unlocked) { await refreshItems(); await inspectPage(); } })();
