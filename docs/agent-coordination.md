# Agent coordination

## Milestone

Bootstrap first deliverable: shared contract, schemas, deterministic fixtures, and buildable platform skeletons. Full Drive sync is explicitly blocked pending review and cross-client Drive probe.

## Assignments

- Coordinator: repository structure, shared specifications, schemas, vectors, CI, integration review.
- Android: Flutter/Dart `android-app/` skeleton and local interfaces (user-directed exception to the original Kotlin choice).
- Chrome: `chrome-extension/` MV3 skeleton and browser interfaces.
- Firefox: `firefox-extension/` WebExtensions skeleton and adapters.

## Completed work

Repository structure, protocol specifications, JSON schemas, shared interfaces, fixtures, vector verifier, root documentation, CI skeleton, and minimal Flutter/Chrome/Firefox client shells are created in this milestone.

## Shared decisions

- Vault Format V1 is platform neutral, canonical UTF-8 JSON, and uses base64url without padding.
- Argon2id derives a 32-byte wrapping key; XChaCha20-Poly1305 wraps/encrypts with 24-byte random nonces.
- Public envelope metadata is AAD; secret item fields are ciphertext only.
- Direct Google OAuth/Drive only; no developer backend.
- Android implementation language is Flutter/Dart; this changes only the client shell, not the shared security contract.

## Pending decisions

Benchmark Argon2id on supported Android hardware, validate Google `appDataFolder` cross-client behavior, choose audited crypto libraries per client, and approve exact Drive manifest transaction rules.

## Breaking/interface changes

None. Any V1 schema/serialization change requires new vectors and coordinated approval.

## Risks and test status

Crypto adapter interoperability and browser OAuth redirect configuration remain risks. Passed locally: shared vector/secret/license/dependency checks; Flutter analysis and 3 tests; Chrome typecheck, 4 tests, and production build; Firefox typecheck, 7 tests, and package build. Full crypto, Drive, and UI integration tests are pending.

## Cross-client status

All clients are required to consume the same V1 schemas and vectors. Actual cross-client encrypt/decrypt and Drive probe are not yet implemented; therefore compatibility is specified, not certified.
