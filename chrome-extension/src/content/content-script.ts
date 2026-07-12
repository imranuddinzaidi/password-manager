import { originFromUrl } from "../shared/domain.js";
import { type FillResult } from "../shared/messages.js";

function isVisibleEditable(element: HTMLInputElement): boolean {
  return !element.disabled && !element.readOnly && element.type !== "hidden";
}

function candidates(): { username: HTMLInputElement | null; password: HTMLInputElement | null } {
  const inputs = [...document.querySelectorAll<HTMLInputElement>("input")].filter(isVisibleEditable);
  const password = inputs.find((input) => input.type === "password") ?? null;
  const username = inputs.find((input) => input.autocomplete === "username" || input.type === "email" || input.type === "text") ?? null;
  return { username, password };
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (typeof message !== "object" || message === null) return;
  const type = (message as Record<string, unknown>).type;
  const origin = originFromUrl(window.location.href);

  if (type === "page-context-request") {
    const fields = candidates();
    sendResponse({ type: "page-context-response", origin: origin ?? "", hasUsernameField: fields.username !== null, hasPasswordField: fields.password !== null, topLevel: window.top === window });
    return;
  }
  if (type !== "fill-selected-credential" || !origin || window.top !== window) return;
  const request = message as { origin?: unknown; credential?: { username?: unknown; password?: unknown } };
  if (request.origin !== origin || typeof request.credential?.username !== "string" || typeof request.credential.password !== "string") return;
  const fields = candidates();
  if (!fields.password) {
    sendResponse({ type: "fill-result", ok: false, reason: "No password field found." } satisfies FillResult);
    return;
  }
  if (fields.username) setInputValue(fields.username, request.credential.username);
  setInputValue(fields.password, request.credential.password);
  const result: FillResult = { type: "fill-result", ok: true };
  sendResponse(result);
});
