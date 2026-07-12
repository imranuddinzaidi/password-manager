import { parseHttpOrigin } from "../security/messaging.js";

const origin = parseHttpOrigin(location.href);
if (origin) {
  void browser.runtime.sendMessage({
    type: "PAGE_CONTEXT",
    origin,
    isTopFrame: window.top === window
  }).catch(() => undefined);
}

browser.runtime.onMessage.addListener((message: unknown) => {
  if (isFillSelected(message)) { fillSelected(message); return; }
  if (isPageContextRequest(message)) return Promise.resolve(pageContextResult());
  if (!isPrepareAutofill(message)) return;
  // No field discovery or secret transfer yet. This visible event is deliberately
  // harmless until shared vault, selection, and verified-domain implementations land.
  window.dispatchEvent(new CustomEvent("xoovault:autofill-ready"));
});

function isPageContextRequest(value: unknown): value is { type: "PAGE_CONTEXT_REQUEST" } {
  return typeof value === "object" && value !== null && (value as { type?: unknown }).type === "PAGE_CONTEXT_REQUEST";
}
function detectFields(): { username: HTMLInputElement | null; password: HTMLInputElement | null } {
  const inputs = [...document.querySelectorAll<HTMLInputElement>("input")].filter((input) => !input.disabled && !input.readOnly && input.type !== "hidden");
  const password = inputs.find((input) => input.type === "password") ?? null;
  const username = inputs.find((input) => input.autocomplete === "username" || input.type === "email" || input.type === "text") ?? null;
  return { username, password };
}
function pageContextResult(): { origin: string; hasUsernameField: boolean; hasPasswordField: boolean; topLevel: boolean } {
  const fields = detectFields();
  return { origin: origin ?? "", hasUsernameField: fields.username !== null, hasPasswordField: fields.password !== null, topLevel: window.top === window };
}

function isPrepareAutofill(value: unknown): value is { type: "PREPARE_AUTOFILL" } {
  return typeof value === "object" && value !== null && (value as { type?: unknown }).type === "PREPARE_AUTOFILL";
}

function isFillSelected(value: unknown): value is { type: "FILL_SELECTED"; origin: string; username: string; password: string } { return typeof value === "object" && value !== null && (value as { type?: unknown }).type === "FILL_SELECTED" && typeof (value as { origin?: unknown }).origin === "string" && typeof (value as { username?: unknown }).username === "string" && typeof (value as { password?: unknown }).password === "string"; }
function fillSelected(message: { origin: string; username: string; password: string }): void {
  if (window.top !== window || parseHttpOrigin(location.href) !== message.origin) return;
  const username = document.querySelector<HTMLInputElement>('input[autocomplete="username"], input[type="email"], input[name*="user" i]'); const password = document.querySelector<HTMLInputElement>('input[autocomplete="current-password"], input[type="password"]'); if (!password) return;
  if (username) setValue(username, message.username); setValue(password, message.password);
}
function setValue(input: HTMLInputElement, value: string): void { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set; setter?.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); }
