/** Firefox-only adapter boundary. Keep browser API differences out of product logic. */
export interface FirefoxAdapter {
  getRedirectUrl(path?: string): string;
  sendSafeContentNotice(tabId: number, message: { type: "PREPARE_AUTOFILL" }): Promise<void>;
  isExtensionPage(sender: browser.runtime.MessageSender): boolean;
}

export const firefoxAdapter: FirefoxAdapter = {
  getRedirectUrl(path = "oauth2") {
    return browser.identity.getRedirectURL(path);
  },
  async sendSafeContentNotice(tabId, message) {
    await browser.tabs.sendMessage(tabId, message);
  },
  isExtensionPage(sender) {
    const url = sender.url;
    return sender.id === browser.runtime.id && typeof url === "string" && url.startsWith(browser.runtime.getURL(""));
  }
};
