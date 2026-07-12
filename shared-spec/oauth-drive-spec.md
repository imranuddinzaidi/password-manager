# OAuth and Google Drive specification

Create one Google Cloud project with separate public OAuth clients for Android, Chrome, and Firefox. No meaningful confidential client secret may be embedded. Tokens are retained encrypted locally where retained and are never logged or sent to a developer service.

Android uses supported on-device Google authorization. Chrome uses Manifest V3 `chrome.identity`. Firefox uses `browser.identity.launchWebAuthFlow` with authorization code + PKCE: random verifier/state, SHA-256 challenge, exact redirect URI, fixed extension ID, and state validation. All use minimum Drive scope.

Prefer `appDataFolder` after an Android/Chrome/Firefox cross-client probe. If it is not interoperable, use a user-selected Drive folder with opaque names. Drive receives encrypted objects and minimal object metadata only. `RemoteObjectStore` exposes authorization, list changes, download, idempotent upload, safe replace, deletion where allowed, metadata, and cursor support.
