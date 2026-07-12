# Testing

Run `node scripts/verify-test-vectors.mjs` and `node scripts/verify-crypto-vectors.mjs` first. The latter independently verifies the fixed V1 Argon2id, HKDF, XChaCha20-Poly1305, hash, and authentication-failure vectors through libsodium. Browser and Android clients must run their own unit tests and consume the same files under `test-vectors/`.

The bootstrap CI runs shared checks and browser builds/tests. Android CI runs when the required JDK/SDK dependencies are available. Future milestones must add crypto vectors executed by real Argon2id/XChaCha20-Poly1305 adapters, fuzz parser tests, import tests, conflict tests, corruption tests, and actual cross-client interoperability tests.
