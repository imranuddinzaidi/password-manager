# Sync specification

Sync is client-to-Google-Drive ciphertext transfer, never a developer service. A device maintains a UUID, monotonic counter, pending operation queue, remote-object inventory, cursor, last successful generation, and local encrypted safety snapshots.

An operation is an encrypted `SyncOperation` with a stable UUID, vault/item/device IDs, positive device counter, type, parent revision/hash, new revision, timestamp, and protected payload. Stable operation IDs make retries idempotent. The manifest identifies immutable operation objects and monotonically increasing generations, but titles and secrets remain encrypted.

Cycle: validate local state; authorize; list changes; parse and validate ciphertext objects; quarantine malformed/authentication-failing objects; after unlock decrypt and merge; preserve divergent updates sharing a parent as conflicts; upload local immutable operations; publish a new protected manifest without replacing the last valid manifest prematurely; store cursor only after success. Timestamp-only resolution is forbidden. Tombstones survive until safe compaction is specified. A lower manifest generation, invalid parent chain, counter regression, or missing previously seen objects triggers a rollback warning and preserves local data.
