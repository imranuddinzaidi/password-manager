# Android app — Flutter experimental skeleton

This Flutter Android application is the first-deliverable scaffold for the backend-free password manager. It is deliberately not a usable password manager; do not store real credentials in it.

## Included

- Flutter Material navigation for welcome, items, generator, settings, and test-runner views.
- Explicit experimental security warning and Android `FLAG_SECURE` presentation default.
- `shared_preferences`-backed **non-sensitive** local settings only.
- Platform-neutral `VaultService` and `SyncProvider` contracts that fail closed until a reviewed implementation exists.
- A metadata validation boundary for the future shared Vault Format v1 schema and unit tests.
- SQLite encrypted-record storage boundary: headers and independently encrypted envelopes only; no plaintext vault columns or persistent search index.
- Local import/export safety gates for import size limits and CSV formula escaping. Plaintext export remains unavailable without an explicit recent-authentication and warning-confirmation flow.
- No Android Internet permission, OAuth, Drive sync, plaintext vault storage, analytics, or functional autofill.

## Phase 2 cryptography boundary

The local vault adapter uses pinned `sodium` 4.0.2+1 (BSD-3-Clause/ISC), whose build-hook release bundles libsodium native assets for supported targets, for Argon2id, XChaCha20-Poly1305-IETF and CSPRNG. Pinned `cryptography` 2.9.0 (Apache-2.0) is used only for V1-required HKDF-SHA256 and SHA-256. It does not implement cryptographic primitives. `sqflite` stores only encrypted blobs when the persistence implementation is connected.

## Build and test

Requires Flutter 3.44+ with Android SDK and JDK 17 configured. From this folder:

```powershell
flutter pub get
flutter analyze
flutter test
flutter build apk --debug
```

### Windows native-build prerequisite

`sodium` 4 uses Dart build hooks to build the bundled libsodium native asset. On Windows, Flutter/Dart invokes the Visual C++ build environment during `flutter test` and dependency asset preparation. Install **Visual Studio Build Tools** with the **Desktop development with C++** workload (including `vswhere.exe`, MSVC, Windows SDK, and CMake), then rerun `flutter clean` and the commands above. Android cross-builds on Windows also require the package's documented usable Bash environment. Do not replace sodium with a pure-Dart or weaker fallback when this prerequisite is absent.

## Security notes and limitations

The cryptographic adapter, encrypted-record store boundary, and local safety gates are present, but they cannot be compiled or exercised in this environment until the Windows native-build prerequisite is installed. Full cross-client V1 vector validation, complete create/unlock/recovery/master-password workflows, UI CRUD wiring, Android Keystore integration, BiometricPrompt, WorkManager, file-picker import/export, direct Google Drive sync, and autofill remain pending. Drive/OAuth and autofill are intentionally unavailable: this Flutter-only scaffold has no reviewed native Android authorization or AutofillService bridge, and adding one without a dedicated security review would be unsafe. A future sync provider must be direct-to-Google-Drive and must not introduce a developer backend.

`headerMac` is encoded as unpadded base64url of `nonce(24) || XChaCha20-Poly1305(ciphertext+tag)` over the fixed UTF-8 confirmation `vaultbridge/header/v1`, with AAD `header|vaultId|1`. It is a vault-key possession/authentication check; it is verified after password or recovery unwrap and any failure is fatal.
