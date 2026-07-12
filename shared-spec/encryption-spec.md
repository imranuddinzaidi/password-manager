# Encryption specification

## Algorithms

Use an audited Argon2id implementation and an audited XChaCha20-Poly1305 implementation. Use CSPRNG bytes from the operating system; never `Math.random`, timestamps, or device identifiers. Vault, recovery, and wrapping keys are 32 bytes. XChaCha nonces are new random 24-byte values for every encryption under a key. Nonce reuse is a critical failure and must stop the operation.

## Key hierarchy

`masterPassword` (NFC UTF-8) + header salt -> Argon2id -> 32-byte password wrapping key -> decrypts password-wrapped random vault key. A 32-byte recovery key independently derives a recovery wrapping key with HKDF-SHA-256 salt `vaultId` and info `vaultbridge/v1/recovery-wrap`, then decrypts the recovery wrapper. The random vault key encrypts item/tombstone/operation payloads and authenticates the header.

Argon2id parameters are stored in the header. V1 interoperability baseline: memory 65536 KiB, iterations 3, parallelism 1, salt at least 16 bytes, output 32 bytes. Clients benchmark supported hardware and may only increase parameters through a migration. Changing a master password rewraps the existing vault key; it never re-encrypts all items.

## Wrapping and item encryption

For a password wrapper, derive a password wrapping key then AEAD-encrypt the 32-byte vault key with AAD canonical `{formatVersion:1,purpose:"password-wrap",vaultId}`. For recovery wrapper use `purpose:"recovery-wrap"`. After unwrapping, verify the header key-confirmation envelope exactly as defined by Vault Format V1. For items use AAD defined in Vault Format V1. Authentication failure, malformed input, nonce-length failure, or hash mismatch is fatal for that object; no partial plaintext is returned.

Minimize secret lifetimes. Android uses Keystore-protected device wrapping only as a convenience unlock layer; biometrics are never the vault key. Browser implementations clear references on lock, recognizing JavaScript cannot guarantee zeroization.
