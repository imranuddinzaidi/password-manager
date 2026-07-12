# XooVault (experimental)

XooVault is a local-first, end-to-end encrypted password manager for Android, Chrome, and Firefox. It has no developer-operated backend: devices retain an encrypted local vault and may directly sync encrypted objects with the user's Google Drive.

> **Security warning:** this is an experimental bootstrap implementation, not a production-ready password manager. Do not store important credentials in it. Independent cryptographic, Android, browser-extension, and penetration reviews are required before any release.

## Repository layout

- `android-app/` — Flutter Android client
- `chrome-extension/`, `firefox-extension/` — TypeScript browser clients
- `shared-spec/` — versioned, platform-neutral protocol specifications
- `shared-core/` — schemas, browser-neutral interfaces, fixtures, and generated artifacts
- `test-vectors/` — deterministic interoperability inputs and expected outcomes

## Architecture

Each client encrypts and decrypts locally. A master password is processed with Argon2id to unwrap a random vault key; a separate recovery key independently wraps that same vault key. Vault objects use XChaCha20-Poly1305 with fresh 24-byte nonces and authenticated public envelope metadata. Google OAuth only authorizes Drive ciphertext access; it never supplies encryption material.

## Setup and checks

Run the shared vector check with `node scripts/verify-test-vectors.mjs`. Platform-specific build and test commands are documented in [docs/setup.md](docs/setup.md) and their platform READMEs. No cloud sync is implemented at this bootstrap milestone.

## Current limitations

The repository intentionally stops at the reviewed first-deliverable boundary: platform skeletons, specs, schemas, fixtures, and tests. Local encrypted-vault behavior, import/export execution, OAuth, Drive probe/sync, and autofill integration remain future milestones. See [docs/known-limitations.md](docs/known-limitations.md) and [docs/roadmap.md](docs/roadmap.md).

## Design

The shared interaction, safety, and accessibility standards are in [docs/design-system.md](docs/design-system.md). Platform clients implement the same locked, empty, error, and sync-disabled states while retaining their platform conventions.

## Contributing

Do not add a backend, telemetry containing vault data, secrets, or custom cryptographic primitives. Treat imported content, content-script messages, and Drive objects as untrusted. Changes to the versioned vault contract require coordinated specification and vector updates.
# password-manager
