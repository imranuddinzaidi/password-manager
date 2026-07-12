# Security policy

## Reporting vulnerabilities

Until a reporting channel is published, do not file sensitive details or real vault data in a public issue. Provide a minimal synthetic reproduction, affected revision, impact, and safe contact method to the project maintainer privately.

## Supported versions

No production version is supported. The current bootstrap code is experimental only.

## Security assumptions

Vault encryption occurs locally; Google Drive stores ciphertext only. A fully compromised device or browser may access secrets after unlock. Master passwords, recovery keys, vault keys, OAuth tokens, and plaintext imports/exports must never appear in logs, crash reports, commits, or bug reports.

## Dependency and release policy

Dependencies must be maintained, version-pinned, license-reviewed, and scanned. Releases require signed artifacts, a dependency audit, current threat model, independent crypto/application reviews, recovery testing, and coordinated disclosure handling. Security fixes should receive a private acknowledgement, triage, remediation plan, and disclosure timeline agreed with the reporter.
