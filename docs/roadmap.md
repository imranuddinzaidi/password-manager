# Roadmap

1. Review and approve the current shared contract and deterministic vectors.
2. Implement local encrypted vault operations, generators, search, imports, exports, and locking on all three clients.
3. Implement direct OAuth and prove one encrypted Drive object across Android, Chrome, and Firefox before sync.
4. Implement operation sync, conflict preservation, autofill, hardening, and independent review.

Future platforms are not implementation targets in this repository phase. iOS will use Swift, Keychain/Secure Enclave, App Groups, and Credential Provider Extension. macOS will use Swift or Tauri with Keychain and native messaging. Windows will use Tauri/native code with DPAPI or Windows Hello and native messaging. All consume Vault Format V1 unchanged.
