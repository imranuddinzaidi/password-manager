type View = "items" | "logins" | "notes" | "favorites" | "generator" | "settings" | "tests";

const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("nav button"));

for (const button of buttons) {
  button.addEventListener("click", () => showView(button.dataset.view as View));
}
void showView("items");

async function showView(next: View): Promise<void> {
  for (const button of buttons) button.classList.toggle("active", button.dataset.view === next);
  switch (next) {
    case "items":
      await renderItems();
      return;
    case "logins":
    case "notes":
    case "favorites":
    case "generator":
      renderPlaceholder(next);
      return;
    case "settings":
      await renderSettings();
      return;
    case "tests":
      renderTests();
      return;
  }
}

async function renderItems(): Promise<void> {
  const status = await browser.runtime.sendMessage({ type: "GET_STATUS" }) as { unlocked: boolean; hasVault: boolean };
  if (!status.unlocked) { renderUnlock(status.hasVault); return; }
  const items = await browser.runtime.sendMessage({ type: "LIST_ITEMS" }) as Array<{ title: string; type: string; id: string }>;
  const heading = el("h2", "All items"); const add = button("Add sample login"); const lock = button("Lock vault"); const list = document.createElement("ul");
  list.replaceChildren(...items.map((item) => el("li", `${item.title} (${item.type})`)));
  add.addEventListener("click", async () => { await browser.runtime.sendMessage({ type: "CREATE_ITEM", item: { type: "login", title: "New login", username: "", password: "", urls: [] } }); await renderItems(); });
  lock.addEventListener("click", async () => { await browser.runtime.sendMessage({ type: "LOCK" }); await renderItems(); });
  currentView().replaceChildren(heading, el("p", "Encrypted local items. Passwords are never shown in this list."), add, lock, list);
}

function renderUnlock(hasVault: boolean): void {
  const heading = el("h2", hasVault ? "Unlock vault" : "Create local vault");
  const password = document.createElement("input"); password.type = "password"; password.autocomplete = hasVault ? "current-password" : "new-password"; password.setAttribute("aria-label", "Master password");
  const submit = button(hasVault ? "Unlock" : "Create vault"); const status = el("p", "No plaintext vault data is stored in browser extension storage.");
  submit.addEventListener("click", async () => { try { const response = await browser.runtime.sendMessage(hasVault ? { type: "UNLOCK", masterPassword: password.value } : { type: "CREATE_VAULT", masterPassword: password.value }) as { recoveryKey?: string }; password.value = ""; status.textContent = response.recoveryKey ? `Save this recovery key now; it is shown once: ${response.recoveryKey}` : "Vault unlocked."; if (!response.recoveryKey) await renderItems(); } catch { password.value = ""; status.textContent = "Unable to unlock or create vault. Check your input without sharing it."; } });
  currentView().replaceChildren(heading, password, submit, status);
}

function renderPlaceholder(name: string): void {
  currentView().replaceChildren(el("h2", readable(name)), el("p", "The encrypted local-vault UI is intentionally deferred until shared crypto and schemas are reviewed."));
}

async function renderSettings(): Promise<void> {
  const response = await browser.runtime.sendMessage({ type: "GET_STATUS" }) as { settings: { autoLockMinutes: number; googleOAuthClientId: string }; sync: string };
  const heading = el("h2", "Settings");
  const label = document.createElement("label");
  label.textContent = "Auto-lock minutes";
  const input = document.createElement("input");
  input.type = "number";
  input.min = "1";
  input.max = "1440";
  input.value = String(response.settings.autoLockMinutes);
  label.append(" ", input);
  const save = button("Save non-sensitive setting");
  const status = el("p", `Sync status: ${response.sync}`);
  status.className = "status";
  save.addEventListener("click", async () => {
    const minutes = Number(input.value);
    try {
      await browser.runtime.sendMessage({ type: "SET_AUTO_LOCK_MINUTES", minutes });
      status.textContent = "Auto-lock setting saved.";
    } catch {
      status.textContent = "Enter a whole number from 1 to 1440.";
    }
  });
  const clientLabel = document.createElement("label"); clientLabel.textContent = "Google public OAuth client ID (optional)";
  const clientId = document.createElement("input"); clientId.value = response.settings.googleOAuthClientId; clientId.placeholder = "…apps.googleusercontent.com"; clientLabel.append(" ", clientId);
  const saveClient = button("Save public OAuth client ID");
  saveClient.addEventListener("click", async () => { await browser.runtime.sendMessage({ type: "SET_GOOGLE_OAUTH_CLIENT_ID", clientId: clientId.value }); status.textContent = "OAuth remains disabled until a valid public client ID is configured and authorization is initiated."; });
  currentView().replaceChildren(heading, label, save, clientLabel, saveClient, status);
}

function renderTests(): void {
  const heading = el("h2", "Local security checks");
  const run = button("Run checks");
  const output = document.createElement("ul");
  run.addEventListener("click", async () => {
    run.disabled = true;
    output.replaceChildren(el("li", "Running…"));
    try {
      const results = await browser.runtime.sendMessage({ type: "RUN_SELF_CHECKS" }) as Array<{ name: string; passed: boolean }>;
      output.replaceChildren(...results.map((result) => el("li", `${result.passed ? "PASS" : "FAIL"}: ${result.name}`)));
    } catch {
      output.replaceChildren(el("li", "Unable to run checks."));
    } finally { run.disabled = false; }
  });
  currentView().replaceChildren(heading, el("p", "These checks do not validate cryptographic interoperability vectors."), run, output);
}

function el(tag: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function button(text: string): HTMLButtonElement {
  const node = document.createElement("button");
  node.textContent = text;
  return node;
}

function currentView(): HTMLElement {
  const element = document.querySelector<HTMLElement>("#view");
  if (!element) throw new Error("Popup view container is missing.");
  return element;
}

function readable(value: string): string {
  return value === "items" ? "All items" : value[0]!.toUpperCase() + value.slice(1);
}
