# Vault Format V1

## Scope and encoding

V1 is independent of platform and storage provider. Structured documents use RFC 8785-style canonical JSON constrained below, UTF-8 bytes, and unpadded base64url for all binary fields. UUIDs are lower-case RFC 4122 strings. Timestamps are non-negative integer Unix milliseconds. Parsers reject duplicate keys, unknown required-version values, non-finite numbers, malformed base64url, and unknown critical fields.

Canonical serialization recursively sorts object keys by Unicode code point, emits integers without exponent/leading zeroes, emits `null` only for schema-approved optional values, normalizes strings to NFC, and preserves schema-defined array order. Hashes are SHA-256 over canonical UTF-8 plaintext bytes unless otherwise stated.

## Header

`VaultHeader` is validated by `shared-core/schemas/vault-header.schema.json`. It contains `format: "backend-free-vault"`, `version: 1`, `vaultId`, `createdAt`, KDF configuration, an XChaCha20-Poly1305 password wrapper, a recovery wrapper, encryption algorithm identifier, and a `headerMac` envelope. The V1 baseline is 65536 KiB, 3 iterations, parallelism 1, and a 16-byte-or-longer salt. `headerMac` is the unpadded-base64url concatenation of a fresh 24-byte nonce and the XChaCha20-Poly1305 ciphertext+tag for UTF-8 `vaultbridge/header/v1`, encrypted by the vault key with AAD UTF-8 `header|<vaultId>|1`. It is a key-confirmation envelope despite its legacy field name. Failure is fatal. The recovery key never appears in a header or Drive object.

## Item envelope

Each independently encrypted item uses `EncryptedItemEnvelope`. Public fields are `formatVersion`, vault/item/device IDs, `itemType`, integer revision, updated timestamp, operation type, nonce, ciphertext, and content hash. It does not expose title, URL, username, notes, tags, or favorite state. AAD is exactly the canonical UTF-8 serialization of `{deviceId,formatVersion,itemId,itemType,operationType,revision,vaultId}`. `contentHash` is SHA-256 of canonical plaintext and is checked only after successful AEAD authentication.

## Tombstones and versions

Deletion makes an encrypted tombstone; remote deletion is deferred. A tombstone carries item ID, revision, parent revision hash, operation ID, device ID/counter, and deletion time inside ciphertext. Future versions require a documented migration, vectors, rollback plan, and safe rejection by V1 clients. V1 never auto-downgrades or interprets an unknown future version.
