type View = "items" | "logins" | "notes" | "favorites" | "generator" | "transfer" | "settings";
type Filter = "login" | "secure-note" | "favorites" | undefined;
type Summary = { id: string; type: "login" | "secure-note"; title: string; username?: string; urls?: string[]; tags: string[]; favorite: boolean; updatedAt: number };
type VaultItem = Summary & ({ type: "login"; username: string; password: string; urls: string[]; notes: string } | { type: "secure-note"; content: string; format: "plain" | "markdown" });
type VaultStatus = { unlocked: boolean; hasVault: boolean; driveConnected: boolean; syncStatus: "idle" | "syncing" | "error"; lastSyncedAt: number | null; lastSyncError: string | null; settings: { autoLockMinutes: number; googleOAuthClientId: string } };

const navButtons = Array.from(document.querySelectorAll<HTMLButtonElement>(".view-nav button"));
const lockButton = required<HTMLButtonElement>("#lock-vault");
const view = required<HTMLElement>("#view");
const liveStatus = required<HTMLElement>("#live-status");
let current: View = "items";
let fieldCounter = 0;

for (const button of navButtons) {
  button.addEventListener("click", () => void showView(button.dataset.view as View));
}
lockButton.addEventListener("click", () => void lockVault());

void (async () => {
  const stored = await browser.storage.local.get("onboardingComplete");
  if (stored.onboardingComplete === true) await showView("items");
  else renderOnboarding();
})();

async function showView(next: View): Promise<void> {
  current = next;
  setNavigation(next);
  setBusy(true);
  try {
    const status = await message<VaultStatus>({ type: "GET_STATUS" });
    lockButton.hidden = !status.unlocked;
    if (!status.unlocked && next !== "generator") {
      renderUnlock(status.hasVault);
      return;
    }
    switch (next) {
      case "items": await renderItems(); return;
      case "logins": await renderItems("login", "Logins"); return;
      case "notes": await renderItems("secure-note", "Secure notes"); return;
      case "favorites": await renderItems("favorites", "Favorites"); return;
      case "generator": renderGenerator(); return;
      case "transfer": renderTransfer(); return;
      case "settings": renderSettings(status); return;
    }
  } catch {
    mount([errorPanel("We could not open this view. Lock the vault and try again if the problem continues.")]);
  }
}

async function renderItems(filter?: Filter, title = "Your vault"): Promise<void> {
  const items = await message<Summary[]>({ type: "LIST_ITEMS", ...(filter ? { filter } : {}) });
  const heading = headingFor(title);
  const description = element("p", filter === "favorites" ? "Your marked items. Passwords stay hidden until you deliberately reveal one." : "Encrypted on this device. Passwords are never shown in this list.");
  description.className = "lead";
  const addLogin = button("Add login", "primary-button");
  const addNote = button("Add note", "secondary-button");
  addLogin.addEventListener("click", () => renderEditor());
  addNote.addEventListener("click", () => renderEditor(undefined, "secure-note"));
  const toolbar = element("div"); toolbar.className = "toolbar";
  const actions = element("div"); actions.append(addLogin, addNote); toolbar.append(element("span", `${items.length} item${items.length === 1 ? "" : "s"}`), actions);
  if (!items.length) {
    const empty = element("div"); empty.className = "empty-state";
    empty.append(element("h3", filter ? `No ${title.toLocaleLowerCase()} yet` : "Your vault is ready"), element("p", "Start with a login or a secure note. Nothing is sent to a server by this extension."), addLogin);
    mount([heading, description, empty]);
    return;
  }
  const list = element("ul"); list.className = "item-list";
  for (const item of items) list.append(itemCard(item));
  mount([heading, description, toolbar, list]);
}

function itemCard(item: Summary): HTMLLIElement {
  const row = element("li") as HTMLLIElement;
  const open = button("", "item-card");
  open.setAttribute("aria-label", `Open ${item.title}, ${item.type === "login" ? "login" : "secure note"}`);
  const top = element("span"); top.className = "item-card__top";
  const title = element("strong", item.title);
  const meta = element("span"); meta.className = "meta-row";
  if (item.favorite) { const favorite = element("span", "Favorite"); favorite.className = "pill pill--favorite"; meta.append(favorite); }
  const kind = element("span", item.type === "login" ? "Login" : "Note"); kind.className = "pill"; meta.append(kind);
  top.append(title, meta);
  const subtitle = item.type === "login" ? (item.urls?.[0] ?? item.username ?? "No website added") : "Secure note";
  open.append(top, element("p", subtitle));
  open.addEventListener("click", () => void renderDetail(item.id));
  row.append(open);
  return row;
}

async function renderDetail(itemId: string): Promise<void> {
  setBusy(true);
  try {
    const item = await message<VaultItem>({ type: "GET_ITEM", itemId });
    const back = button("← Back to vault", "text-button"); back.addEventListener("click", () => void showView(current === "generator" ? "items" : current));
    const edit = button("Edit", "secondary-button"); edit.addEventListener("click", () => renderEditor(item));
    const remove = button("Delete", "danger-button");
    remove.addEventListener("click", () => void deleteItem(item));
    const actions = element("div"); actions.className = "row-actions"; actions.append(edit, remove);
    const toolbar = element("div"); toolbar.className = "toolbar"; toolbar.append(back, actions);
    const intro = element("p", item.type === "login" ? "Sensitive values are concealed until you choose to reveal or copy them." : "This note is decrypted only while your local vault is unlocked."); intro.className = "lead";
    const details = element("dl"); details.className = "detail-grid";
    details.append(detailRow("Type", item.type === "login" ? "Login" : "Secure note"), detailRow("Tags", item.tags.length ? item.tags.join(", ") : "None"));
    if (item.type === "login") {
      details.append(detailRow("Username", item.username || "Not set"));
      details.append(secretDetail(item.password));
      details.append(detailRow("Website", item.urls.join("\n") || "Not set"));
      if (item.notes) details.append(detailRow("Notes", item.notes));
      const fill = button("Fill this page", "primary-button");
      fill.addEventListener("click", () => void autofill(item.id, fill));
      const fillNote = element("p", "Fills only after this explicit action and only on an exactly matching HTTPS host."); fillNote.className = "muted";
      const fillArea = element("div"); fillArea.append(fill, fillNote);
      mount([toolbar, headingFor(item.title), intro, details, fillArea]);
    } else {
      details.append(detailRow("Format", item.format === "markdown" ? "Markdown" : "Plain text"), detailRow("Content", item.content));
      mount([toolbar, headingFor(item.title), intro, details]);
    }
  } catch {
    mount([errorPanel("This item is no longer available. Return to your vault and try again.")]);
  }
}

function secretDetail(password: string): HTMLDivElement {
  const row = detailRow("Password", "") as HTMLDivElement;
  const value = document.createElement("input");
  value.type = "password"; value.value = password; value.readOnly = true; value.className = "secret-value"; value.setAttribute("aria-label", "Stored password, hidden");
  const reveal = button("Reveal", "secondary-button");
  const copy = button("Copy", "secondary-button");
  reveal.addEventListener("click", () => {
    const visible = value.type === "text";
    value.type = visible ? "password" : "text";
    reveal.textContent = visible ? "Reveal" : "Hide";
    value.setAttribute("aria-label", visible ? "Stored password, hidden" : "Stored password, visible");
    announce(visible ? "Password hidden." : "Password revealed.");
  });
  copy.addEventListener("click", () => void copyText(password, "Password copied to your clipboard."));
  const action = element("div"); action.className = "field-action"; action.append(value, reveal, copy);
  row.querySelector("dd")?.replaceChildren(action);
  return row;
}

function renderEditor(existing?: VaultItem, requestedType: "login" | "secure-note" = "login", generatedPassword = ""): void {
  const type = existing?.type ?? requestedType;
  const back = button("← Cancel", "text-button"); back.addEventListener("click", () => void (existing ? renderDetail(existing.id) : showView(current)));
  const heading = headingFor(existing ? `Edit ${type === "login" ? "login" : "note"}` : `Add ${type === "login" ? "login" : "secure note"}`);
  const form = document.createElement("form"); form.className = "form-grid"; form.noValidate = true;
  const title = inputField("Title", "text", existing?.title ?? "", "A recognizable name", true);
  form.append(title.field);
  let username: HTMLInputElement | undefined; let password: HTMLInputElement | undefined; let urls: HTMLTextAreaElement | undefined; let notes: HTMLTextAreaElement | undefined; let content: HTMLTextAreaElement | undefined; let format: HTMLSelectElement | undefined;
  if (type === "login") {
    username = inputField("Username or email", "text", existing?.type === "login" ? existing.username : "", "name@example.com").input;
    const passwordField = inputField("Password", "password", existing?.type === "login" ? existing.password : generatedPassword, "Leave blank only if this login has no password", true);
    password = passwordField.input;
    const generate = button("Generate", "secondary-button"); generate.type = "button";
    generate.addEventListener("click", async () => { const generated = await message<{ password: string }>({ type: "GENERATE_PASSWORD", length: 20 }); password!.value = generated.password; announce("A 20-character password was generated."); });
    const passwordAction = element("div"); passwordAction.className = "field-action"; passwordAction.append(passwordField.input, generate); passwordField.field.replaceChildren(passwordField.label, passwordAction);
    const urlsField = textAreaField("Website addresses", existing?.type === "login" ? existing.urls.join("\n") : "", "https://example.com\nOne address per line"); urls = urlsField.input;
    const notesField = textAreaField("Notes", existing?.type === "login" ? existing.notes : "", "Optional; avoid putting recovery secrets here"); notes = notesField.input;
    form.append(passwordField.field, formField("Username or email", username), urlsField.field, notesField.field);
  } else {
    const contentField = textAreaField("Note content", existing?.type === "secure-note" ? existing.content : "", "Write a secure note", true); content = contentField.input;
    const select = document.createElement("select"); select.id = nextId("format");
    select.append(option("plain", "Plain text"), option("markdown", "Markdown")); select.value = existing?.type === "secure-note" ? existing.format : "plain"; format = select;
    form.append(formField("Note format", select), contentField.field);
  }
  const tags = inputField("Tags", "text", existing?.tags.join(", ") ?? "", "work, personal").input;
  const favorite = document.createElement("input"); favorite.type = "checkbox"; favorite.checked = existing?.favorite ?? false; favorite.id = nextId("favorite");
  const favoriteLabel = document.createElement("label"); favoriteLabel.className = "form-field checkbox-field"; favoriteLabel.htmlFor = favorite.id; favoriteLabel.append(favorite, document.createTextNode("Mark as favorite"));
  const save = button(existing ? "Save changes" : `Save ${type === "login" ? "login" : "note"}`, "primary-button"); save.type = "submit";
  form.append(formField("Tags", tags), favoriteLabel, formActions(save));
  const status = statusBox();
  form.addEventListener("submit", (event) => void saveEditor(event, { existing, type, title: title.input, username, password, urls, notes, content, format, tags, favorite, status }));
  mount([back, heading, element("p", "Fields are encrypted when saved. Passwords remain hidden in the vault list."), form, status]);
}

async function saveEditor(event: SubmitEvent, state: { existing?: VaultItem; type: "login" | "secure-note"; title: HTMLInputElement; username?: HTMLInputElement; password?: HTMLInputElement; urls?: HTMLTextAreaElement; notes?: HTMLTextAreaElement; content?: HTMLTextAreaElement; format?: HTMLSelectElement; tags: HTMLInputElement; favorite: HTMLInputElement; status: HTMLElement }): Promise<void> {
  event.preventDefault();
  const title = state.title.value.trim();
  if (!title) { showStatus(state.status, "Enter a title so you can find this item later.", "error"); state.title.focus(); return; }
  const tags = state.tags.value.split(",").map((tag) => tag.trim()).filter(Boolean);
  const item = state.type === "login"
    ? { type: "login", title, username: state.username!.value.trim(), password: state.password!.value, urls: state.urls!.value.split("\n").map((url) => url.trim()).filter(Boolean), notes: state.notes!.value, tags, favorite: state.favorite.checked }
    : { type: "secure-note", title, content: state.content!.value, format: state.format!.value, tags, favorite: state.favorite.checked };
  try {
    if (state.existing) await message({ type: "UPDATE_ITEM", itemId: state.existing.id, item });
    else await message({ type: "CREATE_ITEM", item });
    announce(state.existing ? "Item updated." : "Item saved.");
    await showView(current);
  } catch {
    showStatus(state.status, "This item could not be saved. Ensure website addresses start with http:// or https://.", "error");
  }
}

function renderUnlock(hasVault: boolean, recovery = false): void {
  const heading = headingFor(recovery ? "Recover vault" : hasVault ? "Unlock your vault" : "Create your local vault");
  const lead = element("p", recovery ? "Use the recovery key that was shown when you created this vault." : hasVault ? "Your encrypted vault stays on this Firefox profile until you unlock it." : "Create a master password for a vault that stays encrypted in this Firefox profile."); lead.className = "lead";
  const form = document.createElement("form"); form.className = "form-grid"; form.noValidate = true;
  const secret = inputField(recovery ? "Recovery key" : "Master password", "password", "", recovery ? "Paste your recovery key" : "Use a unique, memorable passphrase", true);
  secret.input.autocomplete = recovery ? "off" : hasVault ? "current-password" : "new-password";
  form.append(secret.field);
  let confirmation: HTMLInputElement | undefined;
  if (!hasVault && !recovery) { confirmation = inputField("Confirm master password", "password", "", "Type it again", true).input; confirmation.autocomplete = "new-password"; form.append(formField("Confirm master password", confirmation)); }
  const submit = button(recovery ? "Recover and unlock" : hasVault ? "Unlock vault" : "Create vault", "primary-button"); submit.type = "submit";
  const alternate = hasVault ? button(recovery ? "Use master password instead" : "Use recovery key instead", "text-button") : undefined;
  if (alternate) { alternate.type = "button"; alternate.addEventListener("click", () => renderUnlock(hasVault, !recovery)); }
  const status = statusBox();
  form.append(formActions(...[submit, alternate].filter((action): action is HTMLButtonElement => action !== undefined)));
  form.addEventListener("submit", (event) => void unlockOrCreate(event, { hasVault, recovery, secret: secret.input, confirmation, status }));
  mount([heading, lead, form, status]);
}

async function unlockOrCreate(event: SubmitEvent, state: { hasVault: boolean; recovery: boolean; secret: HTMLInputElement; confirmation?: HTMLInputElement; status: HTMLElement }): Promise<void> {
  event.preventDefault();
  if (!state.secret.value) { showStatus(state.status, "Enter the required secret to continue.", "error"); state.secret.focus(); return; }
  if (!state.hasVault && state.secret.value !== state.confirmation?.value) { showStatus(state.status, "The master password confirmation does not match.", "error"); state.confirmation?.focus(); return; }
  try {
    const response = await message<{ recoveryKey?: string }>(state.recovery ? { type: "RECOVER", recoveryKey: state.secret.value } : state.hasVault ? { type: "UNLOCK", masterPassword: state.secret.value } : { type: "CREATE_VAULT", masterPassword: state.secret.value });
    state.secret.value = ""; if (state.confirmation) state.confirmation.value = "";
    if (response.recoveryKey) { renderRecoveryKey(response.recoveryKey); return; }
    announce("Vault unlocked."); await showView("items");
  } catch {
    state.secret.value = ""; showStatus(state.status, "Unable to continue. Check your input without sharing it.", "error");
  }
}

function renderRecoveryKey(key: string): void {
  const heading = headingFor("Save your recovery key");
  const warning = element("p", "This key is shown once. Store it somewhere safe and separate from your master password. Anyone holding it can unlock this vault."); warning.className = "progressive-warning";
  const code = element("code", key); code.className = "recovery-key";
  const copy = button("Copy recovery key", "secondary-button"); copy.addEventListener("click", () => void copyText(key, "Recovery key copied to your clipboard."));
  const continueButton = button("I saved it — open vault", "primary-button"); continueButton.addEventListener("click", () => renderConnectDrivePrompt());
  mount([heading, warning, code, formActions(copy, continueButton)]);
}

function renderConnectDrivePrompt(): void {
  const heading = headingFor("Connect Google Drive");
  const lead = element("p", "Connect Google Drive to access this vault on your other devices. Only encrypted data is ever stored there — you can also skip this and stay local-only."); lead.className = "lead";
  const status = statusBox();
  const connect = button("Connect Google Drive", "primary-button");
  const skip = button("Skip for now", "text-button");
  connect.addEventListener("click", () => void (async () => {
    connect.disabled = true; skip.disabled = true;
    try { await message({ type: "CONNECT_DRIVE" }); announce("Google Drive connected."); } catch { showStatus(status, "Could not connect Google Drive. You can try again later in Settings.", "error"); }
    await showView("items");
  })());
  skip.addEventListener("click", () => void showView("items"));
  mount([heading, lead, formActions(skip, connect), status]);
}

const ONBOARDING_STEPS = [
  { title: "Your vault stays on this device", body: "Everything you save is encrypted locally with a key only you hold. Nothing is readable without your master password." },
  { title: "Create a master password to unlock it", body: "Your master password never leaves this device. Choose a long, unique passphrase — it's the only way to unlock your vault." },
  { title: "Connect Google Drive to use it everywhere", body: "Connecting Google Drive lets this vault follow you to your other devices. Only encrypted data is ever stored there — you can also skip this and stay local-only." }
] as const;
let onboardingStep = 0;
function renderOnboarding(): void {
  const step = ONBOARDING_STEPS[onboardingStep]!;
  const heading = headingFor(step.title);
  const lead = element("p", step.body); lead.className = "lead";
  const dots = element("div"); dots.className = "onboarding-dots";
  ONBOARDING_STEPS.forEach((_, index) => { const dot = element("span"); dot.className = index === onboardingStep ? "dot active" : "dot"; dots.append(dot); });
  const next = button(onboardingStep === ONBOARDING_STEPS.length - 1 ? "Get started" : "Next", "primary-button");
  const skip = button("Skip", "text-button");
  next.addEventListener("click", () => { if (onboardingStep === ONBOARDING_STEPS.length - 1) { void finishOnboarding(); return; } onboardingStep++; renderOnboarding(); });
  skip.addEventListener("click", () => void finishOnboarding());
  lockButton.hidden = true;
  const nav = document.querySelector<HTMLElement>(".view-nav"); if (nav) nav.hidden = true;
  mount([heading, lead, dots, formActions(skip, next)]);
}
async function finishOnboarding(): Promise<void> {
  await browser.storage.local.set({ onboardingComplete: true });
  const nav = document.querySelector<HTMLElement>(".view-nav"); if (nav) nav.hidden = false;
  await showView("items");
}

function renderGenerator(): void {
  const heading = headingFor("Password generator");
  const lead = element("p", "Generate a strong password locally. It is not saved unless you add it to a login."); lead.className = "lead";
  const length = document.createElement("input"); length.type = "range"; length.min = "8"; length.max = "128"; length.value = "20"; length.id = nextId("length");
  const lengthValue = document.createElement("output"); lengthValue.textContent = "20 characters"; lengthValue.setAttribute("for", length.id);
  length.addEventListener("input", () => { lengthValue.textContent = `${length.value} characters`; });
  const generate = button("Generate password", "primary-button");
  const result = document.createElement("input"); result.type = "password"; result.readOnly = true; result.placeholder = "Your generated password will appear here"; result.setAttribute("aria-label", "Generated password, hidden");
  const reveal = button("Reveal", "secondary-button"); reveal.disabled = true;
  const copy = button("Copy", "secondary-button"); copy.disabled = true;
  const use = button("Use in a new login", "secondary-button"); use.disabled = true;
  generate.addEventListener("click", async () => {
    const response = await message<{ password: string }>({ type: "GENERATE_PASSWORD", length: Number(length.value) });
    result.value = response.password; reveal.disabled = false; copy.disabled = false; use.disabled = false; announce("New password generated and hidden.");
  });
  reveal.addEventListener("click", () => { const hidden = result.type === "password"; result.type = hidden ? "text" : "password"; reveal.textContent = hidden ? "Hide" : "Reveal"; });
  copy.addEventListener("click", () => void copyText(result.value, "Generated password copied to your clipboard."));
  use.addEventListener("click", () => renderEditor(undefined, "login", result.value));
  const output = element("div"); output.className = "form-grid"; output.append(formField("Length", length), lengthValue, generate, formField("Generated password", result), formActions(reveal, copy, use));
  mount([heading, lead, output]);
}

function renderTransfer(): void {
  const heading = headingFor("Import & export");
  const lead = element("p", "Transfer data deliberately. Imports are reviewed before saving; exports never leave this extension unless you download them."); lead.className = "lead";
  const importButton = button("Import CSV", "primary-button"); importButton.addEventListener("click", renderImport);
  const backupButton = button("Download encrypted backup", "secondary-button"); backupButton.addEventListener("click", () => void exportEncryptedBackup(backupButton));
  const plaintextButton = button("Export plaintext with safeguards", "text-button"); plaintextButton.addEventListener("click", renderPlaintextExport);
  const backupNote = element("p", "Encrypted backup is safe to store as a file, but restore is not enabled yet. It does not contain readable passwords."); backupNote.className = "muted";
  const divider = document.createElement("hr"); divider.className = "section-divider";
  mount([heading, lead, formActions(importButton, backupButton), backupNote, divider, plaintextButton]);
}

function renderImport(): void {
  const back = button("← Back to transfer", "text-button"); back.addEventListener("click", renderTransfer);
  const heading = headingFor("Import CSV");
  const lead = element("p", "Choose a CSV export from a password manager. The file is parsed locally and you choose exactly what to import."); lead.className = "lead";
  const file = document.createElement("input"); file.type = "file"; file.accept = ".csv,text/csv"; file.className = "file-input"; file.id = nextId("import-file");
  const field = formField("CSV file", file);
  const status = statusBox();
  file.addEventListener("change", () => void previewImport(file, status));
  mount([back, heading, lead, field, status]);
}

async function previewImport(fileInput: HTMLInputElement, status: HTMLElement): Promise<void> {
  const file = fileInput.files?.[0]; if (!file) return;
  if (file.size > 5_000_000) { showStatus(status, "Choose a CSV file smaller than 5 MB.", "error"); return; }
  try {
    const csv = await file.text();
    const preview = await message<{ rows: Array<{ title: string; username: string; urls: string[] }>; invalidRows: number[]; duplicates: number[] }>({ type: "PREVIEW_CSV_IMPORT", csv });
    renderImportPreview(csv, preview);
  } catch {
    showStatus(status, "We could not read that CSV. It needs title/name, username, and password columns.", "error");
  }
}

function renderImportPreview(csv: string, preview: { rows: Array<{ title: string; username: string; urls: string[] }>; invalidRows: number[]; duplicates: number[] }): void {
  const back = button("← Choose another file", "text-button"); back.addEventListener("click", renderImport);
  const heading = headingFor("Review import");
  const summary = element("p", `${preview.rows.length} valid login${preview.rows.length === 1 ? "" : "s"} found. ${preview.duplicates.length} may duplicate an existing item. ${preview.invalidRows.length} row${preview.invalidRows.length === 1 ? " was" : "s were"} skipped as invalid.`); summary.className = "lead";
  const list = element("div"); list.className = "check-list";
  const selected: HTMLInputElement[] = [];
  preview.rows.forEach((row, index) => {
    const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = true; checkbox.id = nextId("import-row"); selected.push(checkbox);
    const label = document.createElement("label"); label.htmlFor = checkbox.id; label.append(checkbox, document.createTextNode(`${row.title} — ${row.username || "no username"}${row.urls[0] ? ` (${row.urls[0]})` : ""}`)); list.append(label);
  });
  const duplicate = document.createElement("select"); duplicate.append(option("skip", "Skip duplicates"), option("create", "Import duplicates too"));
  const importButton = button("Import selected", "primary-button");
  const status = statusBox();
  importButton.addEventListener("click", async () => {
    const rows = selected.flatMap((checkbox, index) => checkbox.checked ? [index] : []);
    if (!rows.length) { showStatus(status, "Select at least one login to import.", "error"); return; }
    importButton.disabled = true;
    try { const result = await message<{ imported: number }>({ type: "IMPORT_CSV", csv, selectedRows: rows, duplicateAction: duplicate.value as "skip" | "create" }); announce(`${result.imported} login${result.imported === 1 ? "" : "s"} imported.`); await showView("items"); } catch { showStatus(status, "Import could not complete. Your existing vault items were left unchanged.", "error"); importButton.disabled = false; }
  });
  mount([back, heading, summary, list, formField("Duplicate handling", duplicate), formActions(importButton), status]);
}

function renderPlaintextExport(): void {
  const back = button("← Back to transfer", "text-button"); back.addEventListener("click", renderTransfer);
  const heading = headingFor("Plaintext export");
  const warning = element("p", "Plaintext exports can expose every stored secret. Only continue if you understand where the downloaded file will be stored and who can access it."); warning.className = "progressive-warning";
  const format = document.createElement("select"); format.append(option("csv", "CSV"), option("json", "JSON"));
  const confirm = document.createElement("input"); confirm.type = "checkbox"; confirm.id = nextId("plaintext-confirm");
  const confirmLabel = document.createElement("label"); confirmLabel.className = "form-field checkbox-field"; confirmLabel.htmlFor = confirm.id; confirmLabel.append(confirm, document.createTextNode("I understand this file will contain readable passwords."));
  const download = button("Download plaintext export", "danger-button"); download.disabled = true;
  confirm.addEventListener("change", () => { download.disabled = !confirm.checked; });
  const status = statusBox();
  download.addEventListener("click", async () => { try { const exported = await message<{ content: string; kind: "csv" | "json" }>({ type: "EXPORT_PLAINTEXT", kind: format.value as "csv" | "json", confirmed: true }); downloadText(exported.content, `xoovault-plaintext-export.${exported.kind}`, exported.kind === "csv" ? "text/csv" : "application/json"); showStatus(status, "Plaintext export downloaded. Delete it when you no longer need it.", "success"); } catch { showStatus(status, "Plaintext export requires a recent vault unlock. Lock and unlock the vault, then try again.", "error"); } });
  mount([back, heading, warning, formField("Format", format), confirmLabel, formActions(download), status]);
}

async function exportEncryptedBackup(source: HTMLButtonElement): Promise<void> {
  source.disabled = true;
  try { const backup = await message<unknown>({ type: "EXPORT_ENCRYPTED_BACKUP" }); downloadText(JSON.stringify(backup, null, 2), "xoovault-encrypted-backup.json", "application/json"); announce("Encrypted backup downloaded."); } catch { announce("Unable to create encrypted backup."); } finally { source.disabled = false; }
}

function renderSettings(status: VaultStatus): void {
  const heading = headingFor("Settings");
  const lead = element("p", "Adjust local behavior. Sync requires separate authorization and remains disabled until you initiate it."); lead.className = "lead";
  const form = document.createElement("form"); form.className = "form-grid";
  const minutes = inputField("Auto-lock after minutes", "number", String(status.settings.autoLockMinutes), "1–1440", true); minutes.input.min = "1"; minutes.input.max = "1440"; minutes.input.inputMode = "numeric";
  const client = inputField("Google public OAuth client ID (optional)", "text", status.settings.googleOAuthClientId, "…apps.googleusercontent.com");
  const save = button("Save settings", "primary-button"); save.type = "submit";
  const result = statusBox();
  form.append(minutes.field, client.field, formActions(save));
  form.addEventListener("submit", (event) => void saveSettings(event, minutes.input, client.input, result));
  mount([heading, lead, form, result, ...renderSyncSection(status)]);
}

function renderSyncSection(status: VaultStatus): Node[] {
  const heading = headingFor("Google Drive sync");
  const lastSynced = status.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleTimeString() : null;
  const summaryText = !status.driveConnected
    ? "Not connected — your vault stays on this device only."
    : status.syncStatus === "syncing" ? "Syncing…"
    : status.syncStatus === "error" ? "Last sync failed. Your local vault is unaffected."
    : lastSynced ? `Connected · last synced ${lastSynced}` : "Connected · not yet synced";
  const summary = element("p", summaryText); summary.className = "status";
  const syncStatusBox = statusBox();
  const action = status.driveConnected ? button("Sync now", "secondary-button") : button("Connect Google Drive", "primary-button");
  action.addEventListener("click", () => void (async () => {
    action.disabled = true;
    try { await message({ type: status.driveConnected ? "SYNC_NOW" : "CONNECT_DRIVE" }); announce(status.driveConnected ? "Vault synced." : "Google Drive connected."); await showView("settings"); }
    catch { showStatus(syncStatusBox, status.driveConnected ? "Sync failed." : "Could not connect Google Drive.", "error"); action.disabled = false; }
  })());
  return [heading, summary, formActions(action), syncStatusBox];
}

async function saveSettings(event: SubmitEvent, minutes: HTMLInputElement, client: HTMLInputElement, status: HTMLElement): Promise<void> {
  event.preventDefault(); const value = Number(minutes.value);
  if (!Number.isInteger(value) || value < 1 || value > 1440) { showStatus(status, "Enter a whole number from 1 to 1440 minutes.", "error"); minutes.focus(); return; }
  try { await message({ type: "SET_AUTO_LOCK_MINUTES", minutes: value }); await message({ type: "SET_GOOGLE_OAUTH_CLIENT_ID", clientId: client.value.trim() }); showStatus(status, "Settings saved. OAuth is not enabled until authorization is deliberately started.", "success"); } catch { showStatus(status, "Settings could not be saved.", "error"); }
}

async function autofill(itemId: string, source: HTMLButtonElement): Promise<void> {
  source.disabled = true;
  try { const [tab] = await browser.tabs.query({ active: true, currentWindow: true }); if (typeof tab?.id !== "number") throw new Error("No active tab"); await message({ type: "AUTOFILL_SELECTED", tabId: tab.id, itemId }); announce("Autofill requested for this page."); } catch { announce("Autofill was not performed. This login must match the active HTTPS host exactly."); } finally { source.disabled = false; }
}

async function deleteItem(item: VaultItem): Promise<void> {
  if (!confirm(`Delete “${item.title}”? This removes it from this local vault.`)) return;
  try { await message({ type: "DELETE_ITEM", itemId: item.id }); announce("Item deleted."); await showView(current); } catch { announce("This item could not be deleted."); }
}

async function lockVault(): Promise<void> { await message({ type: "LOCK" }); announce("Vault locked."); await showView("items"); }
async function copyText(value: string, success: string): Promise<void> { try { await navigator.clipboard.writeText(value); announce(success); } catch { announce("Clipboard access was unavailable. Select the value and copy it manually."); } }
async function message<T = unknown>(payload: unknown): Promise<T> { return browser.runtime.sendMessage(payload) as Promise<T>; }
function downloadText(content: string, filename: string, type: string): void { const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` })); const link = document.createElement("a"); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 0); }

function mount(children: Node[]): void { view.replaceChildren(...children); setBusy(false); }
function setBusy(value: boolean): void { view.setAttribute("aria-busy", String(value)); }
function setNavigation(next: View): void { for (const button of navButtons) { const active = button.dataset.view === next; button.toggleAttribute("aria-current", active); } }
function announce(text: string): void { liveStatus.textContent = ""; queueMicrotask(() => { liveStatus.textContent = text; }); }
function headingFor(text: string): HTMLHeadingElement { const heading = document.createElement("h2"); heading.textContent = text; return heading; }
function element(tag: string, text?: string): HTMLElement { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; }
function button(text: string, className = "secondary-button"): HTMLButtonElement { const node = document.createElement("button"); node.type = "button"; node.textContent = text; node.className = className; return node; }
function nextId(prefix: string): string { fieldCounter += 1; return `${prefix}-${fieldCounter}`; }
function inputField(labelText: string, type: string, value: string, placeholder = "", requiredField = false): { field: HTMLLabelElement; input: HTMLInputElement; label: HTMLSpanElement } { const input = document.createElement("input"); input.type = type; input.value = value; input.placeholder = placeholder; input.required = requiredField; input.id = nextId(labelText.toLocaleLowerCase().replaceAll(/[^a-z]+/g, "-")); const field = formField(labelText, input); const label = field.querySelector("span")!; return { field, input, label }; }
function textAreaField(labelText: string, value: string, placeholder = "", requiredField = false): { field: HTMLLabelElement; input: HTMLTextAreaElement } { const input = document.createElement("textarea"); input.value = value; input.placeholder = placeholder; input.required = requiredField; input.id = nextId(labelText.toLocaleLowerCase().replaceAll(/[^a-z]+/g, "-")); return { field: formField(labelText, input), input }; }
function formField(labelText: string, control: HTMLElement): HTMLLabelElement { const label = document.createElement("label"); label.className = "form-field"; const text = document.createElement("span"); text.textContent = labelText; if (control.id) label.htmlFor = control.id; label.append(text, control); return label; }
function formActions(...actions: HTMLButtonElement[]): HTMLDivElement { const row = element("div") as HTMLDivElement; row.className = "form-actions"; row.append(...actions); return row; }
function detailRow(label: string, value: string): HTMLDivElement { const row = element("div") as HTMLDivElement; row.className = "detail-row"; const term = element("dt", label); const description = element("dd", value); row.append(term, description); return row; }
function statusBox(): HTMLParagraphElement { const status = element("p") as HTMLParagraphElement; status.className = "status"; status.hidden = true; status.setAttribute("role", "status"); return status; }
function showStatus(status: HTMLElement, text: string, tone: "error" | "success" = "error"): void { status.hidden = false; status.textContent = text; status.dataset.tone = tone; }
function errorPanel(text: string): HTMLDivElement { const panel = element("div") as HTMLDivElement; panel.className = "status"; panel.dataset.tone = "error"; panel.setAttribute("role", "alert"); panel.textContent = text; return panel; }
function option(value: string, text: string): HTMLOptionElement { const node = document.createElement("option"); node.value = value; node.textContent = text; return node; }
function required<T extends HTMLElement>(selector: string): T { const value = document.querySelector<T>(selector); if (!value) throw new Error(`Missing ${selector}`); return value; }
