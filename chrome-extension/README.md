# Chrome extension (experimental)

This Manifest V3 client is a local-first, encrypted password-manager implementation. It is experimental and **must not be used with important credentials**. It has not received independent cryptographic, browser-extension, or penetration-test review.

## Build and load

```powershell
cd chrome-extension
npm install
npm run verify
```

Open `chrome://extensions`, enable Developer mode, select **Load unpacked**, and choose `chrome-extension/dist`.

## Implemented local scope

- Encrypted IndexedDB vault header and item envelopes.
- Argon2id (64 MiB, 3 iterations, parallelism 1) via pinned `libsodium-wrappers-sumo` 0.8.2; XChaCha20-Poly1305 for wrappers/items.
- Random vault/recovery keys, password and recovery wrapping, header sentinel verification, unlock, lock, and master-password rewrap without item re-encryption.
- Encrypted login/note creation, update service support, encrypted tombstones, local in-memory search, tags, favorites, and auto-lock alarm.
- CSPRNG password and passphrase generators.
- Quote-aware CSV preview/import, encrypted backup export/restore, and plaintext CSV export gated by recent unlock plus an explicit warning. Formula-leading CSV cells are escaped.
- User-triggered same-origin, top-frame-only autofill. A content script reports only field metadata and receives only one selected credential; it never receives a full vault or submits a form.

## Google Drive seam

`GoogleDriveProvider` implements direct `appDataFolder` request plumbing through a public-client PKCE authorization-code flow (`chrome.identity.launchWebAuthFlow`) and the Drive API — the same approach the Firefox build uses, chosen because `chrome.identity.getAuthToken` only works in official Google Chrome builds (not Brave, Vivaldi, or other Chromium forks). It is disabled by default: a release build must supply a "Web application"-type OAuth client ID and secret in `GOOGLE_DRIVE_CLIENT_ID`/`GOOGLE_DRIVE_CLIENT_SECRET` (`src/background/service-worker.ts`), authorized for the redirect URI `chrome.identity.getRedirectURL()` returns (`https://<extension-id>.chromiumapp.org/`). Google requires a client_secret at the token-exchange step for this client type even with PKCE; per [Google's own guidance for installed apps](https://developers.google.com/identity/protocols/oauth2/native-app), that secret isn't a meaningful security boundary for a backend-free app like this one — the redirect URI (unique per extension ID) and PKCE protect the flow instead. No access token persistence or developer backend is included. Do not enable sync until the required Android/Chrome/Firefox Drive probe and sync review are complete.

## Security boundaries and limitations

- Vault plaintext is not written to `chrome.storage`, `localStorage`, or IndexedDB; only settings are stored in `chrome.storage.local`.
- Browser JavaScript cannot reliably zero all memory. Locking overwrites the held vault-key bytes and drops decrypted references, but this is best effort.
- The service worker is the only vault owner. Page/content-script messages cannot invoke vault APIs.
- Exact-origin matching is deliberately conservative. It rejects lookalike hosts and ports; registrable-domain matching has not been enabled.
- No full sync engine, sync conflict handling, generator history, password reveal/edit UI, OAuth client configuration UI, or production-grade import field mapping exists yet.
- The generic CSV importer requires a title and password and aborts when the preview has malformed rows. It does not silently merge duplicates.

## Shared V1 integration

The code follows `shared-spec` V1 envelope/AAD fields and the V1 crypto vector. The header integrity encoding is `base64url(nonce24 || XChaCha ciphertext+tag)` of UTF-8 `xoovault/header/v1`, with AAD `header|<vaultId>|1`. `src/shared/schema-adapter.ts` remains a fail-closed structural boundary pending direct generated schema-validator integration.

## Commands

- `npm run typecheck` — strict TypeScript validation.
- `npm test` — unit checks and V1 Argon2id/HKDF/XChaCha vector verification.
- `npm run build` — production unpacked extension in `dist/`.
- `npm run verify` — typecheck, tests, and build.
