# Platform compatibility

Android (Flutter/Dart), Chrome (TypeScript/MV3), Firefox (TypeScript/WebExtensions), and future iOS/macOS/Windows use the same V1 canonical bytes, JSON schemas, crypto/AAD construction, and test vectors. Platform adapters may differ only at storage, secure-device-unlock, OAuth, UI, and browser API boundaries.

iOS plans: Swift, Keychain/Secure Enclave, App Group encrypted storage, Credential Provider, direct Drive. macOS: Swift/Tauri, Keychain, native messaging. Windows: Tauri/native, DPAPI/Windows Hello, native messaging. None require a format change or a developer backend.
