# Security notes

Use maintained Argon2id and XChaCha20-Poly1305 implementations; do not implement primitives. Nonces are 24 random bytes and must never repeat under a vault key. Canonical UTF-8 serialization plus AAD binds every envelope to its vault, item, revision, operation, and device metadata.

Keep only encrypted persistent browser data in IndexedDB and encrypted Android item blobs in Room/SQLite. Clear in-memory keys and decrypted search indexes when locking. Never log secrets or tokens. Plaintext CSV/JSON exports need recent authentication, warning, confirmation, safe destination, and formula-injection mitigation.
