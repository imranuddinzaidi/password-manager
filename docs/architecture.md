# Architecture

Vaultbridge is local-first and backend-free. The Android Flutter client, Chrome, and Firefox each keep encrypted local objects, device state, an encrypted pending-operation queue, and a local safety snapshot. They share Vault Format V1 and deterministic vectors; platform adapters must not change serialized bytes.

```text
Client -> local encrypted vault -> direct OAuth -> Google Drive encrypted objects
```

The Google identity authorizes storage only. It is separate from the vault identity and does not derive or recover encryption keys. The vault header has password- and recovery-wrapped copies of one random 256-bit vault key. Item envelopes expose only protocol metadata authenticated as AAD; all item content is encrypted.

Local vault functionality precedes OAuth and sync. Future Drive synchronization operates as immutable encrypted operations plus a protected manifest, with device counters, parent hashes, tombstones, conflict preservation, corruption quarantine, and rollback warnings. No service controlled by the developer is permitted.
