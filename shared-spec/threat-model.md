# Threat model

## In scope

The design mitigates theft of encrypted Drive data, malicious/invalid remote objects, rollback attempts, ordinary device loss, accidental data loss, import parser abuse, lookalike domains, cross-origin frames, token leakage in logs, unsafe export, and conflict overwrites. It uses local encryption, authenticated envelopes, recovery wrapping, snapshots, tombstones, origin checks, explicit export gates, and immutable operations.

## Limits

A weak master password reduces protection. A compromised OS/device/browser/extension, keylogger, clipboard-stealing malware, or malicious update can expose secrets after unlock. A stolen recovery key can recover a vault. Google account compromise can delete, replay, or obtain ciphertext but cannot decrypt without vault secrets. No architecture prevents a user from leaking a plaintext export.

## Required operational controls

No secrets/tokens in logs, analytics, crash reports, or fixtures; dependency review and pinned versions; signatures and supply-chain review; explicit malformed-object quarantine; no custom backend; browser permission minimization; independent security review before release.
