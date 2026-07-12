type ItemType = "login" | "secure-note";
type ItemSummary = { id: string; type: ItemType; title: string; tags: string[]; favorite: boolean; updatedAt: number; username?: string };
type LoginItem = ItemSummary & { type: "login"; username: string; password: string; urls: string[]; notes: string };
type NoteItem = ItemSummary & { type: "secure-note"; content: string; format: "plain" | "markdown" };
type VaultItem = LoginItem | NoteItem;

const $ = <T extends Element>(selector: string): T => {
  const result = document.querySelector<T>(selector);
  if (!result) throw new Error(`Missing required interface element: ${selector}`);
  return result;
};
const status = $<HTMLParagraphElement>("#status");
const lockedView = $<HTMLElement>("#locked-view");
const unlockedView = $<HTMLElement>("#unlocked-view");
const items = $<HTMLUListElement>("#items");
const emptyState = $<HTMLElement>("#empty-state");
const pageHeading = $<HTMLElement>("#page-heading");
const pageStatus = $<HTMLParagraphElement>("#page-status");
const recoveryOutput = $<HTMLParagraphElement>("#recovery-output");
const vaultState = $<HTMLElement>("#vault-state");
const editor = $<HTMLDialogElement>("#editor-dialog");
const detail = $<HTMLDialogElement>("#detail-dialog");
let selectedItem: VaultItem | null = null;
let generatedValue = "";
let syncIntent = false;
let driveAlreadyConnected = false;

const SCREENS = ["onboarding-view", "auth-choice-view", "email-auth-view", "app-content"];
function showScreen(id: string): void {
  for (const screenId of SCREENS) $<HTMLElement>(`#${screenId}`).hidden = screenId !== id;
}

async function request<T>(type: string, extra: Record<string, unknown> = {}): Promise<T> {
  return (await browser.runtime.sendMessage({ type, ...extra })) as T;
}
function announce(value: string, error = false): void { status.textContent = value; status.classList.toggle("error", error); }
function tags(value: FormDataEntryValue | null): string[] { return typeof value === "string" ? value.split(",").map((tag) => tag.trim()).filter(Boolean) : []; }
function setUnlocked(unlocked: boolean): void {
  lockedView.hidden = unlocked; unlockedView.hidden = !unlocked;
  vaultState.textContent = unlocked ? "Unlocked" : "Locked";
  vaultState.className = `state-pill ${unlocked ? "state-unlocked" : "state-locked"}`;
  if (!unlocked) $<HTMLInputElement>("#unlock-password").focus();
}
type SyncState = { driveConnected: boolean; syncStatus: "idle" | "syncing" | "error"; lastSyncedAt: number | null; lastSyncError: string | null };
function setSyncState(state: SyncState): void {
  const dot = $<HTMLElement>("#sync-dot");
  const summary = $<HTMLElement>("#sync-summary-text");
  const connectButton = $<HTMLButtonElement>("#drive-connect-button");
  const syncButton = $<HTMLButtonElement>("#drive-sync-button");
  const errorText = $<HTMLElement>("#sync-error");
  const utilityBarStatus = document.querySelector<HTMLElement>("#sync-status");
  connectButton.hidden = state.driveConnected;
  syncButton.hidden = !state.driveConnected;
  dot.className = `state-dot ${state.driveConnected && state.syncStatus !== "error" ? "" : "neutral"}`.trim();
  errorText.hidden = state.syncStatus !== "error" || !state.lastSyncError;
  errorText.textContent = state.lastSyncError ?? "";
  const lastSynced = state.lastSyncedAt ? new Date(state.lastSyncedAt).toLocaleTimeString() : null;
  if (!state.driveConnected) summary.textContent = "Not connected — your vault stays on this device only.";
  else if (state.syncStatus === "syncing") summary.textContent = "Syncing…";
  else if (state.syncStatus === "error") summary.textContent = "Last sync failed. Your local vault is unaffected.";
  else summary.textContent = lastSynced ? `Connected · last synced ${lastSynced}` : "Connected · not yet synced";
  if (utilityBarStatus) utilityBarStatus.textContent = state.driveConnected ? ` · ${state.syncStatus === "syncing" ? "Syncing…" : "Drive connected"}` : " · Local-only mode";
}
async function refreshSyncState(): Promise<void> {
  try { setSyncState(await request<SyncState>("GET_STATUS")); } catch { /* best-effort status refresh */ }
}
$<HTMLButtonElement>("#drive-connect-button").addEventListener("click", async () => {
  try { await request("CONNECT_DRIVE"); announce("Google Drive connected."); } catch (error) { announce(error instanceof Error ? error.message : "Could not connect Google Drive.", true); }
  await refreshSyncState();
});
$<HTMLButtonElement>("#drive-sync-button").addEventListener("click", async () => {
  try { await request("SYNC_NOW"); announce("Vault synced."); } catch (error) { announce(error instanceof Error ? error.message : "Sync failed.", true); }
  await refreshSyncState();
});

const ONBOARDING_STEPS = [
  { icon: "⌑", eyebrow: "STEP 1 OF 3", title: "Your vault stays on this device", body: "Everything you save is encrypted locally with a key only you hold. Nothing is readable without your master password." },
  { icon: "🔑", eyebrow: "STEP 2 OF 3", title: "Create a master password to unlock it", body: "Your master password never leaves this device. Choose a long, unique passphrase — it's the only way to unlock your vault." },
  { icon: "☁", eyebrow: "STEP 3 OF 3", title: "Connect Google Drive to use it everywhere", body: "Connecting Google Drive lets this vault follow you to your other devices. Only encrypted data is ever stored there — you can also skip this and stay local-only." }
] as const;
let onboardingStep = 0;
function renderOnboardingStep(): void {
  const step = ONBOARDING_STEPS[onboardingStep]!;
  $<HTMLElement>("#onboarding-icon").textContent = step.icon;
  $<HTMLElement>("#onboarding-eyebrow").textContent = step.eyebrow;
  $<HTMLElement>("#onboarding-title").textContent = step.title;
  $<HTMLElement>("#onboarding-body").textContent = step.body;
  document.querySelectorAll<HTMLElement>(".onboarding-dots .dot").forEach((dot, index) => dot.classList.toggle("active", index === onboardingStep));
  $<HTMLButtonElement>("#onboarding-next").textContent = onboardingStep === ONBOARDING_STEPS.length - 1 ? "Get started" : "Next";
}
async function completeOnboarding(): Promise<void> {
  await browser.storage.local.set({ onboardingComplete: true });
  let hasVault = false;
  try { hasVault = (await request<{ hasVault: boolean }>("GET_STATUS")).hasVault; } catch { /* fall back to auth-choice if status is unavailable */ }
  showScreen(hasVault ? "app-content" : "auth-choice-view");
}
$<HTMLButtonElement>("#onboarding-next").addEventListener("click", () => { if (onboardingStep === ONBOARDING_STEPS.length - 1) { void completeOnboarding(); return; } onboardingStep++; renderOnboardingStep(); });
$<HTMLButtonElement>("#onboarding-skip").addEventListener("click", () => void completeOnboarding());

$<HTMLButtonElement>("#auth-google").addEventListener("click", async () => {
  const trigger = $<HTMLButtonElement>("#auth-google");
  const authStatus = $<HTMLElement>("#auth-status");
  trigger.disabled = true;
  authStatus.textContent = "";
  authStatus.classList.remove("error");
  try {
    await request("CONNECT_DRIVE");
    syncIntent = true;
    driveAlreadyConnected = true;
    showScreen("app-content");
  } catch (error) {
    authStatus.textContent = error instanceof Error ? error.message : "Could not connect Google. Try again or choose another option.";
    authStatus.classList.add("error");
  } finally {
    trigger.disabled = false;
  }
});
$<HTMLButtonElement>("#auth-email").addEventListener("click", () => { setEmailAuthMode("signin"); showScreen("email-auth-view"); });
$<HTMLButtonElement>("#auth-local").addEventListener("click", () => { syncIntent = false; showScreen("app-content"); });
$<HTMLButtonElement>("#email-auth-back").addEventListener("click", () => showScreen("auth-choice-view"));

function setEmailAuthMode(mode: "signin" | "signup"): void {
  const signin = mode === "signin";
  const signinTab = $<HTMLButtonElement>("#tab-signin");
  const signupTab = $<HTMLButtonElement>("#tab-signup");
  signinTab.classList.toggle("active", signin);
  signinTab.setAttribute("aria-selected", String(signin));
  signupTab.classList.toggle("active", !signin);
  signupTab.setAttribute("aria-selected", String(!signin));
  $<HTMLFormElement>("#signin-form").hidden = !signin;
  $<HTMLFormElement>("#signup-form").hidden = signin;
  $<HTMLElement>("#email-auth-heading").textContent = signin ? "Sign in to XooVault" : "Create your XooVault account";
  $<HTMLElement>("#email-auth-status").textContent = "";
}
$<HTMLButtonElement>("#tab-signin").addEventListener("click", () => setEmailAuthMode("signin"));
$<HTMLButtonElement>("#tab-signup").addEventListener("click", () => setEmailAuthMode("signup"));

$<HTMLFormElement>("#signin-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget as HTMLFormElement);
  const emailStatus = $<HTMLElement>("#email-auth-status");
  emailStatus.classList.remove("error");
  try {
    await request("SIGN_IN", { email: form.get("email"), password: form.get("password") });
    syncIntent = true;
    showScreen("app-content");
  } catch (error) {
    emailStatus.textContent = error instanceof Error ? error.message : "Sign-in failed. Check your email and password.";
    emailStatus.classList.add("error");
  }
});
$<HTMLFormElement>("#signup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget as HTMLFormElement);
  const emailStatus = $<HTMLElement>("#email-auth-status");
  emailStatus.classList.remove("error");
  try {
    await request("SIGN_UP", { username: form.get("username"), email: form.get("email"), password: form.get("password") });
    syncIntent = true;
    showScreen("app-content");
  } catch (error) {
    emailStatus.textContent = error instanceof Error ? error.message : "Could not create that account.";
    emailStatus.classList.add("error");
  }
});

function setHasVault(hasVault: boolean): void {
  const unlockForm = $<HTMLFormElement>("#unlock-form");
  const recoveryDetails = $<HTMLDetailsElement>("#recovery-details");
  const createDetails = $<HTMLDetailsElement>("#create-details");
  const createSummary = $<HTMLElement>("#create-summary");
  unlockForm.hidden = !hasVault;
  recoveryDetails.hidden = !hasVault;
  createDetails.open = !hasVault;
  createSummary.hidden = !hasVault;
  $<HTMLElement>("#access-heading").textContent = hasVault ? "Unlock your vault" : "Create your vault";
  if (!hasVault) $<HTMLInputElement>("#create-password").focus();
}
function setPanel(view: string): void {
  document.querySelectorAll<HTMLButtonElement>("[role=tab]").forEach((tab) => {
    const active = tab.dataset.view === view;
    tab.classList.toggle("active", active); tab.setAttribute("aria-selected", String(active)); tab.tabIndex = active ? 0 : -1;
  });
  document.querySelectorAll<HTMLElement>("[role=tabpanel]").forEach((panel) => { panel.hidden = panel.id !== `panel-${view}`; });
  if (view === "vault") $<HTMLInputElement>("#search").focus();
}
function titleCase(type: ItemType): string { return type === "login" ? "Login" : "Secure note"; }
function displayTags(item: Pick<ItemSummary, "type" | "tags" | "favorite">): string { return [titleCase(item.type), item.favorite ? "★ Favorite" : "", ...item.tags.slice(0, 2)].filter(Boolean).join(" · "); }
function matchesQuery(item: ItemSummary, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  if (item.title.toLowerCase().includes(needle)) return true;
  if (item.tags.some((tag) => tag.toLowerCase().includes(needle))) return true;
  return typeof item.username === "string" && item.username.toLowerCase().includes(needle);
}

async function refreshItems(query = ""): Promise<void> {
  const listed = (await request<ItemSummary[]>("LIST_ITEMS")).filter((item) => matchesQuery(item, query));
  items.replaceChildren(); emptyState.hidden = listed.length > 0;
  for (const item of listed) {
    const row = document.createElement("li"); row.className = "item-row";
    const open = document.createElement("button"); open.type = "button"; open.className = "item-open"; open.setAttribute("aria-label", `View ${item.title}`);
    const title = document.createElement("span"); title.className = "item-title"; title.textContent = item.title;
    const meta = document.createElement("span"); meta.className = "item-meta"; meta.textContent = displayTags(item);
    open.append(title, meta); open.addEventListener("click", () => void openDetail(item.id));
    const actions = document.createElement("div"); actions.className = "item-actions";
    if (item.type === "login") { const fill = document.createElement("button"); fill.className = "button secondary"; fill.type = "button"; fill.textContent = "Autofill"; fill.setAttribute("aria-label", `Autofill ${item.title} on this page`); fill.addEventListener("click", () => void fillItem(item.id)); actions.append(fill); }
    const more = document.createElement("button"); more.className = "button quiet"; more.type = "button"; more.textContent = "Details"; more.addEventListener("click", () => void openDetail(item.id)); actions.append(more);
    row.append(open, actions); items.append(row);
  }
}
async function inspectPage(): Promise<void> {
  const context = await request<{ origin: string; hasUsernameField: boolean; hasPasswordField: boolean; topLevel: boolean } | null>("GET_ACTIVE_PAGE");
  if (context?.topLevel && context.hasPasswordField) { pageHeading.textContent = `Ready for ${context.origin}`; pageStatus.textContent = "Select a matching login and explicitly choose Autofill. Forms are never submitted."; }
  else { pageHeading.textContent = "No eligible sign-in form"; pageStatus.textContent = "Autofill requires a top-level page with a password field."; }
}
async function fillItem(id: string): Promise<void> {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (typeof tab?.id !== "number") throw new Error("No active tab was found.");
    await request("AUTOFILL_SELECTED", { tabId: tab.id, itemId: id });
    const text = "Selected login filled. The form was not submitted.";
    pageStatus.textContent = text; announce(text);
  } catch (error) { announce(error instanceof Error ? error.message : "Autofill failed.", true); }
}
function addDetail(label: string, value: string | Node): void {
  const content = $<HTMLDListElement>("#detail-content"); const term = document.createElement("dt"); term.textContent = label; const definition = document.createElement("dd"); if (typeof value === "string") definition.textContent = value || "—"; else definition.append(value); content.append(term, definition);
}
function secretControl(secret: string, label: string): HTMLElement {
  const line = document.createElement("div"); line.className = "secret-line"; const output = document.createElement("output"); output.textContent = "••••••••••••"; output.setAttribute("aria-label", `${label} hidden`); const reveal = document.createElement("button"); reveal.type = "button"; reveal.className = "button quiet"; reveal.textContent = "Reveal"; reveal.setAttribute("aria-pressed", "false"); reveal.addEventListener("click", () => { const visible = reveal.getAttribute("aria-pressed") === "true"; output.textContent = visible ? "••••••••••••" : secret; output.setAttribute("aria-label", visible ? `${label} hidden` : `${label} revealed`); reveal.textContent = visible ? "Reveal" : "Hide"; reveal.setAttribute("aria-pressed", String(!visible)); }); const copy = document.createElement("button"); copy.type = "button"; copy.className = "button icon-button"; copy.textContent = "⧉"; copy.setAttribute("aria-label", `Copy ${label}`); copy.addEventListener("click", () => void copyText(secret, `${label} copied to clipboard.`)); line.append(output, reveal, copy); return line;
}
async function openDetail(id: string): Promise<void> {
  try { selectedItem = await request<VaultItem>("GET_ITEM", { itemId: id }); const item = selectedItem; $<HTMLElement>("#detail-kicker").textContent = titleCase(item.type).toUpperCase(); $<HTMLElement>("#detail-title").textContent = item.title; const content = $<HTMLDListElement>("#detail-content"); content.replaceChildren(); addDetail("Type", titleCase(item.type)); if (item.type === "login") { addDetail("Username", item.username); addDetail("Password", secretControl(item.password, "Password")); addDetail("Website", item.urls.join("\n")); addDetail("Notes", item.notes); } else { addDetail("Note", secretControl(item.content, "Secure note")); addDetail("Format", item.format === "markdown" ? "Markdown" : "Plain text"); } addDetail("Tags", item.tags.join(", ")); addDetail("Favorite", item.favorite ? "Yes" : "No"); detail.showModal(); $<HTMLButtonElement>("#close-detail").focus(); } catch (error) { announce(error instanceof Error ? error.message : "Unable to open item.", true); }
}
function setEditorType(type: ItemType): void {
  const login = type === "login"; $<HTMLElement>("#login-fields").hidden = !login; $<HTMLElement>("#note-fields").hidden = login; $<HTMLElement>("#notes-label").hidden = !login; $<HTMLTextAreaElement>("#item-notes").hidden = !login; $<HTMLInputElement>("#item-password").required = login; $<HTMLInputElement>("#item-url").required = login; $<HTMLTextAreaElement>("#item-content").required = !login;
}
function openEditor(item?: VaultItem): void {
  const form = $<HTMLFormElement>("#item-form"); form.reset(); $<HTMLElement>("#form-error").hidden = true; const type = item?.type ?? "login"; $<HTMLSelectElement>("#item-type").value = type; $<HTMLInputElement>("#edit-id").value = item?.id ?? ""; $<HTMLElement>("#editor-kicker").textContent = item ? "EDIT ITEM" : "NEW ITEM"; $<HTMLElement>("#editor-title").textContent = item ? `Edit ${titleCase(type).toLowerCase()}` : `Add a ${titleCase(type).toLowerCase()}`; $<HTMLInputElement>("#item-title").value = item?.title ?? ""; $<HTMLInputElement>("#item-tags").value = item?.tags.join(", ") ?? ""; $<HTMLInputElement>("#item-favorite").checked = item?.favorite ?? false;
  if (item?.type === "login") { $<HTMLInputElement>("#item-username").value = item.username; $<HTMLInputElement>("#item-password").value = item.password; $<HTMLInputElement>("#item-url").value = item.urls[0] ?? ""; $<HTMLTextAreaElement>("#item-notes").value = item.notes; }
  if (item?.type === "secure-note") { $<HTMLTextAreaElement>("#item-content").value = item.content; $<HTMLSelectElement>("#item-format").value = item.format; }
  setEditorType(type); editor.showModal(); $<HTMLInputElement>("#item-title").focus();
}
async function copyText(value: string, confirmation: string): Promise<void> { try { await navigator.clipboard.writeText(value); announce(confirmation); } catch { announce("Clipboard access was blocked. Select and copy the value manually.", true); } }
function download(contents: string, type: string, name: string): void { const blob = new Blob([contents], { type }); const anchor = document.createElement("a"); const url = URL.createObjectURL(blob); anchor.href = url; anchor.download = name; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 0); }

$<HTMLFormElement>("#create-form").addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget as HTMLFormElement); try { const result = await request<{ recoveryKey: string }>("CREATE_VAULT", { masterPassword: form.get("masterPassword") }); recoveryOutput.hidden = false; recoveryOutput.textContent = `Save this recovery key in a secure place now. It will not be shown again: ${result.recoveryKey}`; setHasVault(true); setUnlocked(true); await refreshItems(); await inspectPage(); announce("Vault created and unlocked."); if (syncIntent && !driveAlreadyConnected) { try { await request("CONNECT_DRIVE"); driveAlreadyConnected = true; } catch { /* connecting Drive is optional; the vault stays fully usable locally */ } } await refreshSyncState(); } catch (error) { announce(error instanceof Error ? error.message : "Create vault failed.", true); } });
$<HTMLFormElement>("#unlock-form").addEventListener("submit", async (event) => { event.preventDefault(); try { await request("UNLOCK", { masterPassword: new FormData(event.currentTarget as HTMLFormElement).get("masterPassword") }); setUnlocked(true); await refreshItems(); await inspectPage(); announce("Vault unlocked."); } catch { announce("Unlock failed. Check the master password or recovery key.", true); } });
$<HTMLFormElement>("#recovery-form").addEventListener("submit", async (event) => { event.preventDefault(); try { await request("RECOVER", { recoveryKey: new FormData(event.currentTarget as HTMLFormElement).get("recoveryKey") }); setUnlocked(true); await refreshItems(); await inspectPage(); announce("Vault unlocked with recovery key."); } catch { announce("Recovery unlock failed.", true); } });
$<HTMLButtonElement>("#lock-button").addEventListener("click", async () => { await request("LOCK"); setUnlocked(false); items.replaceChildren(); announce("Vault locked; decrypted state was cleared."); });
document.querySelectorAll<HTMLButtonElement>("[role=tab]").forEach((tab) => { tab.addEventListener("click", () => setPanel(tab.dataset.view ?? "vault")); tab.addEventListener("keydown", (event) => { if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return; const tabs = [...document.querySelectorAll<HTMLButtonElement>("[role=tab]")]; const index = tabs.indexOf(tab); const next = tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; if (next) { next.focus(); next.click(); } }); });
$<HTMLInputElement>("#search").addEventListener("input", (event) => void refreshItems((event.currentTarget as HTMLInputElement).value));
$<HTMLButtonElement>("#new-login").addEventListener("click", () => openEditor()); $<HTMLButtonElement>("#empty-new-login").addEventListener("click", () => openEditor());
$<HTMLSelectElement>("#item-type").addEventListener("change", (event) => setEditorType((event.currentTarget as HTMLSelectElement).value as ItemType));
$<HTMLButtonElement>("#close-editor").addEventListener("click", () => editor.close()); $<HTMLButtonElement>("#cancel-editor").addEventListener("click", () => editor.close()); $<HTMLButtonElement>("#close-detail").addEventListener("click", () => detail.close());
$<HTMLButtonElement>("#reveal-editor-password").addEventListener("click", () => { const input = $<HTMLInputElement>("#item-password"); const visible = input.type === "text"; input.type = visible ? "password" : "text"; $<HTMLButtonElement>("#reveal-editor-password").textContent = visible ? "Reveal" : "Hide"; });
$<HTMLFormElement>("#item-form").addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget as HTMLFormElement); const type = form.get("type") as ItemType; const id = $<HTMLInputElement>("#edit-id").value; const common = { title: form.get("title"), tags: tags(form.get("tags")), favorite: form.get("favorite") === "on" }; const error = $<HTMLElement>("#form-error"); try { const item = type === "login" ? { type, ...common, username: form.get("username"), password: form.get("password"), urls: [form.get("url")], notes: form.get("notes") } : { type, ...common, content: form.get("content"), format: form.get("format") }; if (id) await request("UPDATE_ITEM", { itemId: id, item }); else await request("CREATE_ITEM", { item }); editor.close(); await refreshItems($<HTMLInputElement>("#search").value); announce(id ? "Item updated and encrypted locally." : "Item encrypted locally."); } catch (cause) { error.hidden = false; error.textContent = cause instanceof Error ? cause.message : "Unable to save this item."; } });
$<HTMLButtonElement>("#detail-edit").addEventListener("click", () => { if (!selectedItem) return; detail.close(); openEditor(selectedItem); });
$<HTMLButtonElement>("#detail-delete").addEventListener("click", async () => { if (!selectedItem || !window.confirm(`Delete ${selectedItem.title}? This creates an encrypted tombstone.`)) return; try { await request("DELETE_ITEM", { itemId: selectedItem.id }); detail.close(); await refreshItems($<HTMLInputElement>("#search").value); announce("Item deleted as an encrypted tombstone."); } catch (error) { announce(error instanceof Error ? error.message : "Delete failed.", true); } });
$<HTMLInputElement>("#generator-length").addEventListener("input", (event) => { $<HTMLOutputElement>("#generator-length-output").value = (event.currentTarget as HTMLInputElement).value; });
document.querySelectorAll<HTMLInputElement>("input[name=generator-type]").forEach((radio) => radio.addEventListener("change", () => { const phrase = $<HTMLInputElement>("input[name=generator-type]:checked").value === "passphrase"; $<HTMLElement>("#password-options").hidden = phrase; $<HTMLInputElement>("#generator-length").min = phrase ? "3" : "4"; $<HTMLInputElement>("#generator-length").max = phrase ? "8" : "32"; $<HTMLInputElement>("#generator-length").value = phrase ? "4" : "20"; $<HTMLOutputElement>("#generator-length-output").value = $<HTMLInputElement>("#generator-length").value; }));
$<HTMLButtonElement>("#generate-value").addEventListener("click", async () => { try { const length = Number($<HTMLInputElement>("#generator-length").value); const phrase = $<HTMLInputElement>("input[name=generator-type]:checked").value === "passphrase"; generatedValue = phrase ? (await request<{ password: string }>("GENERATE_PASSPHRASE", { options: { words: length, separator: "-", capitalize: false, includeDigit: true, includeSymbol: false } })).password : (await request<{ password: string }>("GENERATE_PASSWORD", { options: { length, uppercase: $<HTMLInputElement>("#option-uppercase").checked, lowercase: $<HTMLInputElement>("#option-lowercase").checked, numbers: $<HTMLInputElement>("#option-numbers").checked, symbols: $<HTMLInputElement>("#option-symbols").checked, minimumDigits: 2, minimumSymbols: 2 } })).password; $<HTMLOutputElement>("#generator-output").value = generatedValue; $<HTMLButtonElement>("#copy-generated").disabled = false; $<HTMLButtonElement>("#use-generated").disabled = false; announce("New value generated locally."); } catch (error) { announce(error instanceof Error ? error.message : "Generation failed.", true); } });
$<HTMLButtonElement>("#copy-generated").addEventListener("click", () => void copyText(generatedValue, "Generated value copied to clipboard."));
$<HTMLButtonElement>("#use-generated").addEventListener("click", () => { openEditor(); $<HTMLInputElement>("#item-password").value = generatedValue; });
$<HTMLButtonElement>("#export-button").addEventListener("click", async () => { try { const backup = await request<unknown>("EXPORT_ENCRYPTED_BACKUP"); download(JSON.stringify(backup), "application/json", "xoovault-encrypted-backup.json"); announce("Encrypted backup downloaded."); } catch (error) { announce(error instanceof Error ? error.message : "Backup export failed.", true); } });
$<HTMLButtonElement>("#export-csv").addEventListener("click", async () => { if (!window.confirm("This creates a plaintext CSV. Continue only if you will protect and delete it safely.")) return; try { const result = await request<{ content: string }>("EXPORT_PLAINTEXT", { kind: "csv", confirmed: true }); download(result.content, "text/csv", "xoovault-plaintext-export.csv"); announce("Plaintext CSV downloaded. Protect and delete it when finished."); } catch (error) { announce(error instanceof Error ? error.message : "CSV export failed.", true); } });
$<HTMLButtonElement>("#import-csv").addEventListener("click", async () => { const source = $<HTMLTextAreaElement>("#csv-import").value; if (!$<HTMLInputElement>("#csv-confirm").checked) { announce("Review the import data and explicitly confirm before importing.", true); return; } try { const preview = await request<{ rows: unknown[] }>("PREVIEW_CSV_IMPORT", { csv: source }); const selectedRows = preview.rows.map((_, index) => index); const result = await request<{ imported: number }>("IMPORT_CSV", { csv: source, selectedRows, duplicateAction: "skip" }); await refreshItems(); announce(`Imported ${result.imported} login item(s).`); } catch (error) { announce(error instanceof Error ? error.message : "CSV import failed.", true); } });
$<HTMLButtonElement>("#save-settings").addEventListener("click", async () => { const settingStatus = $<HTMLParagraphElement>("#settings-status"); try { await request("SET_AUTO_LOCK_MINUTES", { minutes: Number($<HTMLInputElement>("#auto-lock").value) }); settingStatus.textContent = "Saved locally; this setting is non-sensitive."; } catch { settingStatus.textContent = "Choose a whole number from 1 to 60 minutes."; } });

void (async () => {
  try {
    const onboarding = await browser.storage.local.get("onboardingComplete");
    const state = await request<{ unlocked: boolean; hasVault: boolean; settings: { autoLockMinutes: number } } & SyncState>("GET_STATUS");
    setUnlocked(state.unlocked); setHasVault(state.hasVault); setSyncState(state);
    if (onboarding.onboardingComplete !== true) { showScreen("onboarding-view"); renderOnboardingStep(); }
    else showScreen(state.hasVault ? "app-content" : "auth-choice-view");
    $<HTMLInputElement>("#auto-lock").value = String(state.settings.autoLockMinutes);
    if (state.unlocked) { await refreshItems(); await inspectPage(); }
  } catch (error) { announce(error instanceof Error ? error.message : "Extension initialization failed.", true); }
})();
