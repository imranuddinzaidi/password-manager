# Firefox extension — experimental skeleton

This is the Firefox WebExtensions client for XooVault, a backend-free, local-first password manager. It is an **experimental skeleton**, not a usable password manager. Do not store real or important credentials in it.

## What is included

- Firefox Manifest V3 extension with a fixed development extension ID and strict extension-page CSP.
- Popup navigation, security warning, local non-sensitive auto-lock setting, and an in-popup self-check runner.
- TypeScript with strict checking, Firefox API adapter boundary, background worker, and content script.
- Validated, capability-limited runtime messaging. Content scripts may report their page origin but cannot request vault data; the skeleton never sends credentials to a webpage.
- A conservative exact-HTTPS-host autofill boundary. A user-selected login may be filled only into a verified top-level HTTPS tab; cross-origin iframes, automatic form submission, and full-vault page access are prohibited.
- Platform-neutral `VaultService` and `SyncProvider` contracts with explicitly unavailable implementations.
- An IndexedDB local vault that stores only V1 headers and independently encrypted item/tombstone envelopes. It uses the audited `libsodium-wrappers-sumo` adapter for Argon2id and XChaCha20-Poly1305, with the shared V1 canonical AAD, content hash, and key-wrapping rules.
- Create, unlock, recovery-key unlock, master-password rewrap, login/note CRUD, encrypted tombstones, local in-memory title/tag/favorite search, password/passphrase generation, auto-lock, encrypted-backup creation, and confirmation-gated plaintext CSV/JSON export APIs.
- PKCE public-client and direct `appDataFolder` Drive adapter seams. They use no developer backend and retain no OAuth token outside memory. Drive remains disabled until the user supplies a valid public OAuth client ID; no dummy ID or confidential secret is shipped.

## Build and test

From this directory:

```text
npm install
npm run check
npm test
npm run build
```

For a temporary Firefox load, first run `npm run build`, then open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `dist/manifest.json`. For an unsigned package, run `npm run package` after installing dependencies.

## Security decisions

- Argon2id, recovery HKDF, XChaCha20 wrappers, canonical AAD, content hashes, and the shared crypto vectors are checked locally. The browser bundle embeds the audited libsodium adapter rather than implementing primitives.
- Only non-sensitive settings are stored in `browser.storage.local`. No vault data, credential, token, key, or plaintext search index is stored.
- Content-script messages are parsed as untrusted input and must match the sender's HTTP(S) origin. Messages from non-extension pages are rejected.
- No automatic fill, form submission, cross-origin iframe fill, suffix/substring matching, or raw page-to-vault messaging is implemented.
- The host permission is temporarily broad only to demonstrate the content-script security boundary. It must be narrowed to user-approved origins before a usable release.

## Known limitations

The Google Drive adapter has no user-facing sync orchestration, operation queue, conflict handling, or cross-client probe yet. Encrypted-backup restore is deliberately disabled until local encrypted safety snapshots are implemented. The browser UI is minimal and has not received an accessibility review. Real cross-client interoperability, dependency review, and independent security review remain incomplete. Browser JavaScript cannot guarantee memory zeroization; lock clears active references but cannot promise physical memory erasure.
