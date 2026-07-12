# Chrome security boundaries

The active page and every content-script message are untrusted. Only extension-origin messages can access the worker's vault commands. The content script cannot request vault records; it reports field metadata and receives one selected credential only after worker-side selected-login, active-tab, exact-origin, and top-frame checks. Autofill never submits a form.

Secrets use Argon2id/XChaCha20-Poly1305 from pinned libsodium and OS/browser CSPRNG. Recovery wrapping uses WebCrypto HKDF-SHA-256. IndexedDB keeps encrypted headers/envelopes, while `chrome.storage.local` holds only non-sensitive settings. No token, credential, recovery key, plaintext row, or decrypted item is logged.

This implementation is experimental. Its Drive adapter is deliberately disabled without a release-injected public client ID; it stores no OAuth token. Full sync and independent security review remain required before any release claim.
