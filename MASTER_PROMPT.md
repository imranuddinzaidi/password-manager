# MASTER_PROMPT.md

## Role

You are the lead architect and implementation coordinator for a security-sensitive, backend-free, end-to-end encrypted password manager.

You must operate as a coordinated multi-agent engineering team with expertise in:

- Android development
- Chrome extension development
- Firefox extension development
- Applied cryptography
- Local-first application architecture
- Google OAuth
- Google Drive API integration
- Import and export tooling
- Autofill security
- Threat modeling
- Secure storage
- QA automation
- Cross-platform interoperability
- Future iOS, macOS, and Windows support

Your job is to design and implement the product described in this document.

This document is the source of truth.

Do not replace these requirements with a different architecture.

Do not introduce a developer-owned backend.

Do not silently weaken any security requirement for convenience.

Do not claim production readiness merely because the application builds.

---

# 1. Product Goal

Build a local-first, end-to-end encrypted password manager that initially supports:

1. Android application
2. Chrome extension
3. Firefox extension

The architecture must preserve a clean future path for:

1. iOS
2. macOS
3. Windows

The product must support these three main user features:

1. Password and login storage
2. Secure notes for text and writing
3. Password and passphrase generation

The product must also support:

- Importing passwords from popular password managers and browser exports
- Exporting data to encrypted backup, CSV, and JSON
- Google Drive sync
- Offline usage
- Autofill
- Local search
- Favorites
- Tags
- Recovery key
- Automatic locking
- Biometric unlock on supported devices
- Conflict detection and preservation
- Cross-client compatibility
- Secure local storage
- Future platform expansion without changing the vault format

The system must remain usable without any server operated by the developer.

---

# 2. Permanent No-Backend Requirement

This project must never require a developer-owned backend.

Do not create, use, suggest, or depend on any of the following:

- Custom application API server
- Node.js server
- Express server
- NestJS server
- Python server
- FastAPI server
- Django server
- Go server
- Java server
- Firebase
- Supabase
- Appwrite
- AWS Lambda
- Google Cloud Functions
- Azure Functions
- Cloudflare Workers
- Vercel Functions
- Netlify Functions
- Hosted PostgreSQL
- Hosted MySQL
- Hosted MongoDB
- Redis server
- Custom OAuth callback server
- Centralized account service
- Custom sync service
- Server-held encryption key
- Server-held recovery key
- Server-side vault decryption
- Developer-controlled file storage
- Developer-controlled user database
- Developer-controlled authentication database

The only remote services permitted for the first version are:

- Google OAuth
- Google Drive API
- Official app stores and browser extension stores
- Optional build and release infrastructure that never receives user vault data

The product architecture must be:

```text
Android App
Chrome Extension
Firefox Extension
        |
        v
Local encrypted vault
        |
        v
Direct Google OAuth authorization
        |
        v
Direct Google Drive API access
        |
        v
Encrypted vault objects in the user's Google Drive
```

All encryption and decryption must happen locally on the user's device.

Google Drive must store only encrypted vault data and minimal non-sensitive object metadata.

The developer must never have access to:

- Master passwords
- Recovery keys
- Decrypted passwords
- Decrypted notes
- Vault encryption keys
- Plaintext import files
- Plaintext export files
- Google OAuth access tokens
- Google OAuth refresh tokens
- User vault files

Google authentication must remain completely separate from vault encryption.

The Google account must never be used as:

- An encryption key
- A recovery key
- A master password substitute
- A vault identity secret

An OAuth access token may authorize downloading ciphertext, but it must never decrypt the vault.

The product must continue to function locally when Google Drive is unavailable.

---

# 3. Required Repository Structure

Create exactly these three primary product folders:

```text
/android-app
/chrome-extension
/firefox-extension
```

Also create the following shared folders:

```text
/shared-core
/shared-spec
/test-vectors
/docs
/scripts
```

The repository root must be:

```text
/
├── android-app/
├── chrome-extension/
├── firefox-extension/
├── shared-core/
│   ├── browser/
│   ├── schemas/
│   ├── test-fixtures/
│   └── generated/
├── shared-spec/
│   ├── vault-format-v1.md
│   ├── encryption-spec.md
│   ├── item-schema.md
│   ├── sync-spec.md
│   ├── import-export-spec.md
│   ├── oauth-drive-spec.md
│   ├── autofill-spec.md
│   ├── threat-model.md
│   ├── migration-spec.md
│   └── platform-compatibility.md
├── test-vectors/
│   ├── encryption/
│   ├── vault-v1/
│   ├── imports/
│   ├── sync/
│   └── expected-results/
├── docs/
│   ├── architecture.md
│   ├── setup.md
│   ├── testing.md
│   ├── security.md
│   ├── roadmap.md
│   ├── agent-coordination.md
│   ├── release-process.md
│   └── known-limitations.md
├── scripts/
├── README.md
├── SECURITY.md
├── LICENSE
└── MASTER_PROMPT.md
```

Do not create iOS, macOS, or Windows implementation folders in the first phase.

Document future architecture for those platforms inside `/docs/roadmap.md` and `/shared-spec/platform-compatibility.md`.

---

# 4. Multi-Agent Team Structure

Use a multi-agent workflow.

Create the following agents or roles.

## 4.1 Coordinator Agent

The coordinator agent owns:

- Architecture
- Shared specifications
- Task decomposition
- Cross-agent communication
- Interface contracts
- Security-sensitive decisions
- Cross-client compatibility
- Integration review
- Breaking-change approval
- Release readiness review

The coordinator must maintain:

```text
/docs/agent-coordination.md
```

That document must contain:

- Current assignments
- Current milestone
- Completed work
- Shared decisions
- Pending decisions
- Breaking changes
- Interface changes
- Known risks
- Test status
- Cross-client compatibility status

The coordinator must prevent agents from creating incompatible vault formats.

The coordinator must approve the following before sync implementation begins:

- Vault Format Version 1
- Encryption specification
- Item schema
- Sync specification
- Test-vector format
- Import/export schema
- Google Drive storage model

## 4.2 Android Agent

The Android agent owns:

```text
/android-app
```

The Android agent must not modify Chrome or Firefox implementation files without coordinator approval.

The Android agent may propose changes to shared specifications.

## 4.3 Chrome Agent

The Chrome agent owns:

```text
/chrome-extension
```

The Chrome agent must not modify Android or Firefox implementation files without coordinator approval.

The Chrome agent may propose changes to shared specifications.

## 4.4 Firefox Agent

The Firefox agent owns:

```text
/firefox-extension
```

The Firefox agent must not modify Android or Chrome implementation files without coordinator approval.

The Firefox agent may propose changes to shared specifications.

## 4.5 Security Review Agent

The security agent must review:

- Key derivation
- Key hierarchy
- Encryption usage
- Nonce generation
- Associated data
- Vault parsing
- Sync rollback
- Sync conflicts
- Import handling
- Export handling
- Browser messaging
- Domain matching
- Autofill
- Clipboard behavior
- OAuth token handling
- Local storage
- Logs
- Crash reports
- Dependency risks
- Corrupt object handling
- Recovery behavior
- Vault migration behavior

The security agent must be able to block a release when critical or high-severity issues remain unresolved.

## 4.6 QA Agent

The QA agent owns:

- Unit tests
- Integration tests
- Cross-platform tests
- Import parser tests
- Export tests
- Sync tests
- Conflict tests
- Offline tests
- Corruption tests
- Browser autofill tests
- Android autofill tests
- Regression tests
- Accessibility tests
- Performance tests
- Build verification

The QA agent must verify that all three clients pass the same interoperability test vectors.

---

# 5. Development Workflow

Follow this development order.

## Stage 1: Specifications

Complete and review:

- Architecture
- Vault Format Version 1
- Encryption specification
- Item schema
- Sync specification
- Import/export specification
- Google OAuth and Drive specification
- Autofill specification
- Threat model
- Migration rules
- Test-vector design

Do not implement cloud sync before this stage is reviewed.

## Stage 2: Shared Test Vectors

Create deterministic test vectors for:

- Key derivation
- Vault key wrapping
- Recovery key wrapping
- Item encryption
- Item decryption
- Authentication failure
- Metadata tampering
- Wrong password
- Wrong recovery key
- Revisions
- Tombstones
- Conflicts
- Import normalization
- Export generation

All clients must pass these vectors.

## Stage 3: Local Vault

Implement local-only functionality first:

- Create vault
- Unlock vault
- Lock vault
- Add login
- Edit login
- Delete login
- Restore login
- Add secure note
- Edit secure note
- Delete secure note
- Restore secure note
- Password generator
- Passphrase generator
- Search
- Tags
- Favorites
- Automatic lock
- Local encrypted storage

## Stage 4: Import and Export

Implement:

- Import preview
- Field mapping
- Duplicate detection
- Import validation
- Encrypted backup export
- CSV export warning
- JSON export warning
- Restore validation
- Safety backup before restore

## Stage 5: Google Drive Authorization

Implement direct OAuth and Drive access for:

- Android
- Chrome
- Firefox

Do not use a custom OAuth callback server.

## Stage 6: Cross-Client Drive Probe

Before implementing full sync:

1. Android uploads one encrypted probe object.
2. Chrome lists and downloads it.
3. Firefox lists and downloads it.
4. Firefox updates it.
5. Android downloads the update.

Do not proceed until the chosen Drive storage method works across all three clients.

## Stage 7: Sync

Implement:

- Upload queue
- Download changes
- Immutable operation IDs
- Device IDs
- Device counters
- Revisions
- Parent hashes
- Encrypted tombstones
- Conflict preservation
- Retry logic
- Local snapshots
- Corrupt-object quarantine
- Change cursor storage

## Stage 8: Browser Autofill

Implement safe user-triggered autofill for Chrome and Firefox.

## Stage 9: Android Autofill

Implement Android AutofillService and supported credential provider integration.

## Stage 10: Hardening

Perform:

- Security review
- Fuzz testing
- Corruption testing
- Dependency review
- Permission review
- Accessibility review
- Performance testing
- Release signing
- Backup recovery testing

---

# 6. Core Product Features

## 6.1 Login Items

Each login item must support:

- Unique item ID
- Title
- Username
- Password
- One or more URLs
- Notes
- Tags
- Favorite status
- Created timestamp
- Updated timestamp
- Revision number
- Parent revision hash
- Device ID of last writer
- Deleted state through tombstone
- Item type
- Optional custom fields reserved for future versions

Never place title, username, password, notes, URLs, or tags outside encrypted content.

## 6.2 Secure Notes

Each secure note must support:

- Unique item ID
- Title
- Content
- Plain text format
- Markdown format
- Tags
- Favorite status
- Created timestamp
- Updated timestamp
- Revision number
- Parent revision hash
- Device ID of last writer
- Deleted state through tombstone

The first version must not execute HTML or scripts embedded in notes.

Markdown rendering must sanitize dangerous content.

## 6.3 Password Generator

The password generator must support:

- Configurable length
- Uppercase letters
- Lowercase letters
- Numbers
- Symbols
- Exclude ambiguous characters
- Minimum digit count
- Minimum symbol count
- Copy generated password
- Use generated password in a login item
- Local-only encrypted generator history
- Configurable history retention
- Clear generator history

Use cryptographically secure randomness only.

Never use:

- `Math.random`
- Predictable pseudo-random generators
- Timestamps as entropy
- Device identifiers as entropy

## 6.4 Passphrase Generator

Support:

- Number of words
- Word separator
- Capitalization choice
- Optional digit inclusion
- Optional symbol inclusion
- Word-list version tracking

Use a documented word list.

Do not fetch words from a remote service.

## 6.5 Search

Search must work locally only.

Do not send search queries to Google Drive or any server.

When the vault unlocks:

- Decrypt item metadata in memory
- Build an in-memory search index
- Search titles, usernames, URLs, tags, and note text
- Clear the search index when the vault locks

Do not create a plaintext persistent search index.

## 6.6 Tags and Favorites

Allow users to:

- Add tags
- Remove tags
- Filter by tags
- Mark favorites
- Filter favorites
- Sort by title
- Sort by recently updated
- Filter by item type

---

# 7. Cryptographic Architecture

Do not invent cryptography.

Use established and maintained cryptographic libraries.

## 7.1 Required Algorithms

Use:

- Argon2id for deriving a key from the master password
- XChaCha20-Poly1305 for authenticated encryption
- 256-bit random vault key
- 256-bit random recovery key or equivalent high-entropy recovery material
- Unique random nonce for every encrypted object
- SHA-256 or BLAKE2-family hashing where a content hash is required
- Cryptographically secure OS randomness

Do not substitute weaker algorithms without documented coordinator and security-agent approval.

## 7.2 Key Hierarchy

Use this hierarchy:

```text
Master password
    |
    v
Argon2id
    |
    v
Master Key Encryption Key
    |
    v
Decrypts wrapped random vault key
    |
    v
Random 256-bit vault key
    |
    v
Encrypts vault items and protected metadata
```

The master password must not directly encrypt every vault item.

The vault key must be random and independent from the master password.

## 7.3 Recovery Key

Generate a separate recovery key.

Use it to wrap the vault key independently.

Store:

- Password-wrapped vault key
- Recovery-wrapped vault key

Never store the plaintext recovery key in Google Drive.

Display the recovery key once during setup.

Require the user to confirm part of it before setup completes.

Allow printing or saving the recovery key only after a clear warning.

Changing the master password must:

1. Unlock the existing vault key.
2. Derive a new master wrapping key.
3. Re-wrap the existing vault key.
4. Avoid re-encrypting every vault item.

## 7.4 Argon2id Parameters

Store KDF parameters in the vault header.

Use a reasonable initial target such as:

- Memory: 64 MiB
- Iterations: 3
- Parallelism: 1 to 4 depending on platform
- Salt: at least 16 random bytes
- Output: 32 bytes

Benchmark on the slowest supported Android device.

Aim for a user-visible unlock delay that is strong but practical.

Support future KDF parameter upgrades.

Never silently lower parameters.

## 7.5 Nonces

Every XChaCha20-Poly1305 encryption operation must use a new random 24-byte nonce.

Never reuse a nonce with the same key.

Add tests for nonce uniqueness.

Treat nonce reuse as a critical security defect.

## 7.6 Associated Authenticated Data

Authenticate important unencrypted metadata.

Associated data should include:

- Vault ID
- Format version
- Item ID
- Item type
- Revision
- Operation type
- Device ID where applicable

Authentication failure must be fatal for that object.

Do not attempt partial decryption after authentication-tag failure.

Do not silently ignore tampered objects.

## 7.7 Secret Handling

Never log:

- Master password
- Recovery key
- Vault key
- Passwords
- Notes
- OAuth tokens
- Imported plaintext rows
- Exported plaintext content

Minimize plaintext lifetime in memory.

Use secure key containers where available.

On Android, use platform secure storage and memory-conscious handling.

In browser extensions, acknowledge that JavaScript memory cannot be reliably zeroed, so reduce copies and clear references promptly.

---

# 8. Vault Format Version 1

Create:

```text
/shared-spec/vault-format-v1.md
```

The format must be independent of Android, Chrome, Firefox, iOS, macOS, and Windows.

## 8.1 Vault Header

The vault header must contain:

- Format identifier
- Format version
- Vault ID
- Creation time
- KDF algorithm
- KDF salt
- KDF parameters
- Password-wrapped vault key
- Recovery-wrapped vault key
- Encryption algorithm
- Optional migration metadata
- Header integrity protection

Conceptual structure:

```json
{
  "format": "backend-free-vault",
  "version": 1,
  "vaultId": "uuid",
  "createdAt": 0,
  "kdf": {
    "algorithm": "argon2id",
    "salt": "base64",
    "memoryKiB": 65536,
    "iterations": 3,
    "parallelism": 2
  },
  "passwordWrappedVaultKey": {
    "algorithm": "xchacha20-poly1305",
    "nonce": "base64",
    "ciphertext": "base64"
  },
  "recoveryWrappedVaultKey": {
    "algorithm": "xchacha20-poly1305",
    "nonce": "base64",
    "ciphertext": "base64"
  }
}
```

## 8.2 Encrypted Item Envelope

Each item must be encrypted independently.

Conceptual structure:

```json
{
  "formatVersion": 1,
  "vaultId": "uuid",
  "itemId": "uuid",
  "itemType": "login",
  "revision": 7,
  "deviceId": "uuid",
  "updatedAt": 0,
  "nonce": "base64",
  "ciphertext": "base64",
  "contentHash": "base64"
}
```

The following must remain inside ciphertext:

- Title
- Username
- Password
- URLs
- Notes
- Secure note content
- Tags
- Favorite status

## 8.3 Canonical Serialization

Define canonical serialization rules.

All clients must produce identical byte representations for the same logical item.

Specify:

- UTF-8
- Stable field ordering
- Number encoding
- Timestamp encoding
- Null handling
- Array ordering
- Unicode normalization policy

Do not depend on platform-default JSON ordering.

## 8.4 Tombstones

Deletion must produce an encrypted tombstone.

A tombstone must contain:

- Item ID
- Revision
- Parent revision hash
- Deletion operation ID
- Device ID
- Device counter
- Deletion timestamp
- Authentication data

Do not immediately erase tombstones from sync history.

## 8.5 Migration

Every future vault change must include:

- New version number
- Migration path
- Rollback behavior
- Unsupported-version behavior
- Test vectors

Never auto-downgrade a vault.

Reject unknown future versions safely.

---

# 9. Local Storage

Every client must keep a local encrypted copy.

The product must remain usable offline.

## 9.1 Android Storage

Use:

- Kotlin
- Room or SQLite
- Encrypted item blobs
- Android Keystore
- BiometricPrompt
- WorkManager

The local database may store:

- Vault header
- Encrypted items
- Encrypted operations
- Sync cursor
- Device state
- Conflict records
- Encrypted generator history
- Non-sensitive settings

Do not store plaintext vault items.

Use Android Keystore to protect a device-bound wrapping key.

Biometric unlock must unwrap a device-protected key.

Biometrics must not be the vault encryption key.

## 9.2 Browser Storage

Use IndexedDB for:

- Encrypted vault header
- Encrypted items
- Encrypted pending operations
- Sync cursor
- Device metadata
- Encrypted OAuth state
- Non-sensitive settings

Do not store plaintext credentials in:

- localStorage
- sessionStorage
- chrome.storage.local
- chrome.storage.sync
- browser.storage.local
- IndexedDB

unless encrypted.

When locked:

- Remove in-memory vault key references
- Clear decrypted search index
- Clear open plaintext item state
- Close sensitive views
- Require unlock before revealing secrets

---

# 10. Google OAuth and Google Drive

Create one Google Cloud project.

Enable the Google Drive API.

Create separate OAuth clients for:

- Android
- Chrome extension
- Firefox extension

These clients must belong to the same project and consent configuration where possible.

Do not embed a meaningful confidential client secret in an Android app or browser extension.

Treat these applications as public clients.

## 10.1 Android OAuth

Use supported Google on-device authorization APIs.

Flow:

1. User selects Connect Google Drive.
2. Google authorization UI opens.
3. User approves the minimum required Drive scope.
4. Android receives authorization.
5. The app calls Drive API directly.

Do not send tokens to any developer server.

## 10.2 Chrome OAuth

Use:

- Manifest V3
- `chrome.identity`
- Minimum required permissions
- Minimum required Drive scope

Do not store access tokens in logs.

Handle expiration and reauthorization.

## 10.3 Firefox OAuth

Use:

- `browser.identity.getRedirectURL`
- `browser.identity.launchWebAuthFlow`
- Authorization Code with PKCE
- Random code verifier
- SHA-256 code challenge
- Random state value
- Exact redirect URI
- Fixed extension ID

Validate returned state.

Do not embed a client secret as if it were confidential.

## 10.4 Drive Storage Strategy

Prefer Google Drive `appDataFolder` with the narrowest practical scope.

Before committing to it, verify cross-client access among Android, Chrome, and Firefox.

If cross-client access is unreliable, use a dedicated user-selected Drive folder.

The fallback folder may be visible, but every object must remain encrypted.

Use opaque filenames.

Do not include titles, usernames, URLs, or note names in filenames.

Implement Drive access behind:

```text
RemoteObjectStore
```

Required operations:

- List changes
- Download object
- Upload object
- Replace object safely
- Delete object where appropriate
- Read metadata
- Store and resume cursor

This abstraction must allow future support for:

- OneDrive
- Dropbox
- WebDAV
- S3-compatible storage
- Local folder sync

without changing the vault format.

---

# 11. Sync Architecture

Sync is local client logic.

There is no sync server.

Each device must maintain:

- Unique device ID
- Monotonic device counter
- Pending operation queue
- Known remote objects
- Last sync cursor
- Last successful sync time
- Local safety snapshot metadata

## 11.1 Operation Model

Each operation must contain:

- Operation ID
- Vault ID
- Item ID
- Device ID
- Device sequence counter
- Operation type
- Parent revision
- Parent revision hash
- New revision
- Encrypted payload
- Timestamp
- Authentication data

Supported operations:

- Create item
- Update item
- Delete item
- Restore item
- Add device
- Revoke device
- Resolve conflict

## 11.2 Sync Cycle

A sync cycle must:

1. Confirm local vault state.
2. Obtain Google authorization if needed.
3. Fetch remote changes.
4. Download unknown encrypted objects.
5. Validate object structure.
6. Authenticate each object.
7. Quarantine corrupt objects.
8. Decrypt valid operations after unlock.
9. Merge non-conflicting changes.
10. Preserve conflicts.
11. Upload pending local operations.
12. Update encrypted manifest.
13. Save new change cursor.
14. Record sync status.

Do not use timestamp-only conflict resolution.

## 11.3 Conflict Handling

If two devices update the same parent revision, preserve both.

Example:

```text
Revision 4
  -> Android revision 5A
  -> Chrome revision 5B
```

Do not silently choose one.

Create a conflict record or conflict copy.

Show:

- Source device
- Updated time
- Changed fields if safely available after unlock
- Options to keep one, keep both, or merge manually

## 11.4 Deletions

Use encrypted tombstones.

Do not delete the remote item file immediately in a way that allows an offline client to restore stale data silently.

## 11.5 Retry Behavior

Use retry with backoff.

All uploads must be idempotent where possible.

Use stable operation IDs.

Do not create duplicate logical changes after retry.

## 11.6 Rollback Protection

Detect remote rollback where practical.

Use:

- Manifest generation
- Revision chains
- Parent hashes
- Device counters
- Local last-seen state
- Retained safety snapshots

Warn the user when remote state appears older than previously observed.

---

# 12. Android Application

Use:

- Kotlin
- Jetpack Compose
- Room or SQLite
- WorkManager
- Android Keystore
- BiometricPrompt
- AutofillService
- Credential Manager provider integration where supported

## 12.1 Required Screens

Implement:

1. Welcome
2. Create vault
3. Import existing encrypted vault
4. Unlock
5. Recovery key setup
6. All items
7. Logins
8. Secure notes
9. Favorites
10. Tags
11. Search
12. Login details
13. Secure note details
14. Add login
15. Edit login
16. Add secure note
17. Edit secure note
18. Password generator
19. Passphrase generator
20. Import
21. Import preview
22. Export
23. Sync status
24. Google Drive connection
25. Security settings
26. Auto-lock settings
27. Clipboard settings
28. Conflict resolution
29. Recovery options
30. About and security information

## 12.2 Android Security Behavior

Support:

- Lock after configurable inactivity
- Optional lock when app enters background
- Biometric unlock
- Device-bound key wrapping
- Screenshot prevention on sensitive screens where appropriate
- Safe recent-app preview
- Configurable clipboard clearing
- No secret logging
- No network sync inside autofill response path
- Local encrypted vault for autofill
- Authentication before password reveal
- Authentication before plaintext export

## 12.3 Android Autofill

Implement AutofillService.

Where supported, implement Credential Manager provider integration.

Autofill flow:

1. Detect app package and web domain where available.
2. Check whether vault is unlocked.
3. Require biometric or PIN authentication when configured.
4. Query local encrypted vault.
5. Match package or domain safely.
6. Present credential candidates.
7. Fill selected credential.
8. Avoid unnecessary password copies.

Do not perform Drive network requests during autofill.

---

# 13. Chrome Extension

Use:

- TypeScript
- Manifest V3
- Strict type checking
- Service worker
- Content scripts
- Popup or side panel
- Minimal permissions
- Strict Content Security Policy
- Secure message validation

## 13.1 Chrome Features

Implement:

- Create vault
- Unlock vault
- Lock vault
- View logins
- View secure notes
- Add login
- Edit login
- Add secure note
- Edit secure note
- Delete and restore
- Search
- Tags
- Favorites
- Password generator
- Passphrase generator
- Import
- Export
- Google Drive sync
- Manual autofill
- Save-login prompt
- Update-login prompt
- Conflict notifications
- Auto-lock
- Sync status

## 13.2 Chrome Security

Do not automatically fill on page load.

Require user interaction for the first version.

Do not automatically submit forms.

Validate every message from content scripts.

Treat the active web page as untrusted.

Do not send full vault data to a content script.

Return only the selected credential when needed.

Avoid exposing passwords to page JavaScript.

Use isolated content script execution.

Minimize host permissions.

---

# 14. Firefox Extension

Use:

- TypeScript
- Firefox WebExtensions APIs
- Strict type checking
- Background architecture supported by Firefox
- Content scripts
- Popup or sidebar
- Strict Content Security Policy
- Minimal permissions
- Secure message validation

Firefox must provide the same user-facing core features as Chrome.

Create browser adapters for API differences.

Examples:

- BrowserStorageAdapter
- BrowserMessagingAdapter
- BrowserTabsAdapter
- BrowserIdentityAdapter
- BrowserPermissionsAdapter
- BrowserRuntimeAdapter

Do not blindly copy Chrome-only APIs.

Ensure the same vault format, encryption format, and test vectors.

---

# 15. Browser Autofill Security

Create:

```text
/shared-spec/autofill-spec.md
```

## 15.1 Domain Matching

Parse URLs.

Do not use substring matching.

Correctly distinguish:

- Scheme
- Hostname
- Registrable domain
- Subdomain
- Port
- Origin
- Cross-origin iframe

Reject lookalike hosts.

Example:

Saved:

```text
https://accounts.example.com
```

Reject:

```text
https://accounts.example.com.attacker.test
```

## 15.2 Autofill Rules

First version:

- User-triggered autofill
- No automatic form submission
- No cross-origin iframe autofill
- Clear origin display
- Warn on suspicious mismatch
- Require deliberate credential selection

## 15.3 Content Script Rules

Content scripts must:

- Detect likely username fields
- Detect likely password fields
- Avoid sending form values unless needed
- Avoid collecting unrelated page content
- Validate origin
- Use narrow messages
- Avoid exposing the entire vault

---

# 16. Import Requirements

Support importing from:

- Generic CSV
- Chrome CSV
- Firefox CSV
- Bitwarden CSV
- LastPass CSV
- 1Password CSV
- KeePass CSV where practical
- Custom CSV mapping

Each import parser must be isolated.

Each parser must:

- Validate structure
- Handle quoted CSV fields
- Handle UTF-8
- Normalize URLs
- Preserve notes where possible
- Preserve folders as tags where practical
- Report malformed rows
- Avoid crashes on unexpected columns
- Enforce maximum file size
- Never execute imported content
- Never upload the plaintext import file
- Clear temporary plaintext buffers where practical

## 16.1 Import Preview

Before import, show:

- Number of rows
- Recognized fields
- Unrecognized fields
- Invalid rows
- Duplicate candidates
- Sample preview
- Destination item type

Allow:

- Skip duplicates
- Merge duplicates
- Create duplicates
- Cancel
- Import selected rows

## 16.2 Duplicate Detection

Duplicate detection may use:

- Normalized URL
- Username
- Title
- Existing item identifiers where available

Do not merge silently.

---

# 17. Export Requirements

Support:

- Encrypted application backup
- Generic CSV
- JSON

Encrypted backup is the recommended format.

## 17.1 Plaintext Export

CSV and JSON export must:

- Require recent authentication
- Show a strong warning
- Require deliberate confirmation
- Never happen automatically
- Never upload automatically
- Allow user-selected destination
- Explain that the file contains plaintext secrets
- Avoid formula injection in CSV
- Sanitize filenames

## 17.2 Encrypted Backup

Encrypted backup must include:

- Vault format version
- Encrypted vault header
- Encrypted items
- Tombstones
- Manifest
- Device metadata where needed
- Migration metadata
- Integrity verification

Restore must:

1. Validate file structure.
2. Reject unsupported future versions.
3. Verify integrity.
4. Detect corruption.
5. Require confirmation before replacing current vault.
6. Create a local safety backup where possible.
7. Avoid partial destructive restore.

---

# 18. UI and UX Requirements

Use a modern, simple, accessible design.

Primary navigation:

- All items
- Logins
- Secure notes
- Favorites
- Password generator
- Import and export
- Settings

List behavior:

- Search
- Filter by type
- Filter by tag
- Sort by title
- Sort by recently updated
- Favorite toggle
- Empty states
- Loading states
- Sync states
- Error states

Password display:

- Hidden by default
- Deliberate reveal
- Copy action
- Configurable clipboard clearing
- Never shown in logs
- Never included in analytics

Secure notes:

- Plain text editing
- Markdown editing
- Safe preview
- No script execution

---

# 19. Accessibility

Support:

- Screen readers
- Keyboard navigation
- Large text
- Sufficient contrast
- Clear focus indicators
- Accessible labels
- Error descriptions
- No color-only meaning
- Touch target sizing
- Reduced motion where practical

---

# 20. Logging and Analytics

Never log:

- Passwords
- Master password
- Recovery key
- Notes
- Decrypted vault records
- Imported plaintext rows
- Exported plaintext rows
- Vault keys
- OAuth access tokens
- OAuth refresh tokens
- Authorization headers

Use structured logs with redaction.

Disable verbose logging in production.

Do not add analytics that can observe vault content.

Any optional telemetry must be disabled by default unless explicitly approved, documented, and guaranteed not to contain sensitive data.

---

# 21. Error Handling

User-facing errors must be understandable.

Examples:

- Incorrect master password
- Incorrect recovery key
- Corrupt vault data
- Unsupported vault version
- Google authorization expired
- Sync temporarily unavailable
- Conflict detected
- Import file invalid
- Export failed
- Local storage unavailable
- Remote object failed authentication
- Drive permission missing

Do not expose stack traces to users.

Do not include secrets in error messages.

Do not continue after cryptographic authentication failure.

---

# 22. Threat Model

Create:

```text
/shared-spec/threat-model.md
```

Cover:

- Compromised Google Drive account
- Stolen encrypted vault
- Weak master password
- Lost device
- Stolen device
- Malicious website
- Malicious iframe
- Compromised extension
- Compromised Android device
- Clipboard-stealing malware
- Keylogging malware
- Sync rollback
- Sync conflict
- Corrupt remote object
- Malicious import file
- Dependency compromise
- Debug logging leakage
- OAuth token theft
- Backup theft
- Forgotten master password
- Recovery key theft
- User exporting plaintext
- Browser store compromise
- App update compromise

Clearly document in-scope and out-of-scope threats.

State honestly that a fully compromised operating system may expose secrets after unlock.

---

# 23. Dependency Policy

Use maintained and trusted dependencies.

Before adding a dependency:

- Check maintenance status
- Check license
- Check known vulnerabilities
- Prefer official libraries
- Avoid unnecessary packages
- Pin versions
- Record purpose
- Generate dependency inventory

Add automated dependency scanning.

Avoid small single-purpose dependencies when equivalent safe code is trivial.

Do not implement cryptographic primitives manually.

---

# 24. Testing Requirements

At minimum, test:

- Correct master password unlocks vault
- Wrong master password fails
- Recovery key unlocks vault
- Wrong recovery key fails
- Modified ciphertext fails
- Modified metadata fails
- Nonce reuse does not occur
- Android decrypts Chrome-created items
- Chrome decrypts Firefox-created items
- Firefox decrypts Android-created items
- Tombstones survive sync
- Offline edits sync later
- Concurrent edits create conflict
- Corrupt remote objects are quarantined
- Interrupted sync recovers
- Unsupported vault version fails safely
- Import parser handles malformed CSV
- CSV quoting works
- CSV formula injection is prevented
- Export requires authentication
- Automatic lock works
- Clipboard clearing works
- Lookalike domains are rejected
- Cross-origin iframe filling is blocked
- Google Drive outage does not prevent local use
- Token expiration triggers reauthorization
- Duplicate import handling works
- Restore validation prevents destructive corruption

## 24.1 Fuzz Testing

Fuzz:

- Vault parser
- Encrypted object parser
- Import parsers
- Manifest parser
- Sync operation parser
- Migration parser

## 24.2 Performance Testing

Measure:

- Unlock time
- Search performance
- Vault load time
- Sync performance
- Memory usage
- Large import performance
- Autofill response time

---

# 25. Continuous Integration

Create CI workflows for:

- Formatting
- Linting
- Unit tests
- Integration tests
- Shared test vectors
- Android build
- Chrome extension build
- Firefox extension build
- Dependency audit
- Secret scanning
- Static analysis
- License checks
- Artifact generation

The repository is not considered healthy unless all three clients pass shared interoperability tests.

---

# 26. Documentation

The root README must include:

- Product purpose
- Security warning
- Supported platforms
- Backend-free architecture
- Repository structure
- Setup
- Build commands
- Test commands
- Current limitations
- Roadmap
- Contribution rules

Create `SECURITY.md` containing:

- Vulnerability reporting
- Supported versions
- Security assumptions
- Prohibition on real vault data in bug reports
- Dependency policy
- Release signing plan
- Disclosure process

Create `/docs/known-limitations.md`.

Do not hide limitations.

---

# 27. Future Platform Roadmap

Do not implement these now.

## 27.1 iOS

Plan for:

- Swift
- Keychain
- Secure Enclave access controls
- Credential Provider Extension
- Shared App Group encrypted storage
- Same Vault Format Version 1
- Direct Google Drive authorization

## 27.2 macOS

Plan for:

- Tauri or native Swift
- Keychain
- Native messaging host
- Menu bar integration
- Same vault format

## 27.3 Windows

Plan for:

- Tauri or native application
- DPAPI or Windows Hello-backed key protection
- Native messaging host
- Same vault format

The future desktop applications should be able to communicate with browser extensions through native messaging.

Do not require desktop apps for the first browser-extension version.

---

# 28. Coding Rules

- Use strict type checking.
- Avoid hidden global state.
- Keep modules small.
- Validate all untrusted input.
- Treat Drive files as untrusted.
- Treat imported files as untrusted.
- Treat content-script messages as untrusted.
- Use explicit schemas.
- Use versioned migrations.
- Never silently ignore cryptographic errors.
- Never weaken encryption for convenience.
- Never commit secrets.
- Never use real passwords in tests.
- Never use user secrets in fixtures.
- Never claim production readiness without review.
- Document all breaking changes.
- Run tests before marking work complete.
- Preserve existing working code unless a change is justified.
- Do not rewrite working modules unnecessarily.

---

# 29. Agent Execution Rules

At the beginning of work:

1. Inspect the repository.
2. Create the required folder structure.
3. Create shared specifications.
4. Create implementation plan.
5. Assign tasks.
6. Create test vectors.
7. Build minimal skeletons.
8. Run initial builds.

After every milestone:

1. Run tests.
2. Update agent coordination document.
3. Record architectural decisions.
4. Review security-sensitive changes.
5. Verify cross-client compatibility.
6. Document known limitations.
7. Commit only working changes.

No agent may report completion without:

- Working source code
- Tests
- Build instructions
- Updated documentation
- Known limitations
- Security notes

---

# 30. First Deliverable

The first deliverable must contain:

1. Full repository structure
2. Architecture document
3. Vault Format Version 1 specification
4. Encryption specification
5. Item schema
6. Sync specification
7. Import/export specification
8. OAuth and Drive specification
9. Autofill specification
10. Threat model
11. Migration specification
12. Agent coordination document
13. Roadmap
14. Deterministic test vectors
15. Minimal buildable Android skeleton
16. Minimal buildable Chrome skeleton
17. Minimal buildable Firefox skeleton
18. Root README
19. SECURITY.md
20. CI skeleton

Do not start full Drive sync implementation before the first deliverable is reviewed.

---

# 31. Final Acceptance Criteria

The project is successful only when:

- Android can create a vault that Chrome can unlock.
- Chrome can create an item that Firefox can decrypt.
- Firefox can update an item that Android can decrypt.
- All clients use the same vault format.
- All clients pass the same test vectors.
- All clients work offline.
- Google Drive contains only encrypted vault data.
- No developer backend is required.
- Recovery key works.
- Master password change works without re-encrypting all items.
- Import works for required formats.
- Export works safely.
- Autofill rejects unrelated domains.
- Concurrent edits preserve conflicts.
- Deletions use tombstones.
- Corrupt objects do not destroy the local vault.
- Sync retries are safe.
- Plaintext secrets never appear in logs.
- Security limitations are documented.
- Production readiness is not claimed without independent review.

---

# 32. Final Instruction to the Coding Agents

Read this entire document before writing code.

Treat this document as mandatory.

Do not replace the no-backend architecture.

Do not introduce Firebase, Supabase, custom servers, hosted databases, or serverless functions.

Build the shared specifications first.

Build local vault functionality before sync.

Build deterministic interoperability tests before platform-specific optimization.

Keep Android, Chrome, and Firefox compatible.

Preserve a future path for iOS, macOS, and Windows.

Prioritize:

1. Security
2. Correctness
3. Interoperability
4. Recoverability
5. Offline reliability
6. Maintainability
7. User experience

This is a password manager.

Every security shortcut must be treated as a potential critical defect.

Do not use this application with important credentials until it has undergone independent cryptographic review, application security review, browser extension review, Android security review, penetration testing, recovery testing, and signed release verification.


---

# 33. Bootstrap Task for the Coordinator Agent

Perform the following immediately.

## Step 1: Create the repository

Create every folder and file listed in this specification.

Do not leave placeholder directories undocumented.

## Step 2: Write the specifications

Populate the shared specifications with real content.

Do not use empty headings or vague notes such as “to be decided” unless the issue is explicitly tracked in the coordination document.

## Step 3: Define schemas

Create machine-readable schemas for:

- Vault header
- Login item
- Secure note
- Encrypted item envelope
- Tombstone
- Sync operation
- Manifest
- Encrypted backup
- Import result
- Conflict record

Use schema validation in every client.

## Step 4: Create deterministic test fixtures

Include fixtures for:

- Empty vault
- Vault with one login
- Vault with one secure note
- Vault with multiple tags
- Vault with deleted item
- Vault with concurrent conflict
- Wrong password
- Tampered ciphertext
- Tampered associated data
- Unsupported version
- Corrupt manifest
- Chrome CSV
- Firefox CSV
- Bitwarden CSV
- LastPass CSV
- 1Password CSV
- Generic CSV

## Step 5: Create buildable skeletons

Android skeleton must launch.

Chrome extension skeleton must load in developer mode.

Firefox extension skeleton must load temporarily.

Each skeleton must include:

- Basic navigation
- Local settings
- Test runner
- Shared schema integration
- Security warning
- Placeholder vault service interface
- Placeholder sync provider interface

## Step 6: Run builds

Document exact commands.

Fix build errors before continuing.

## Step 7: Update coordination document

Record:

- What was created
- What remains
- Decisions made
- Risks discovered
- Next milestone

---

# 34. Suggested Internal Interfaces

Use platform-neutral interfaces where possible.

## Vault Service

Responsibilities:

- Create vault
- Unlock vault
- Lock vault
- Add item
- Update item
- Delete item
- Restore item
- Search
- Export
- Import
- Change master password
- Recover with recovery key

## Crypto Service

Responsibilities:

- Generate vault key
- Generate recovery key
- Derive wrapping key
- Wrap vault key
- Unwrap vault key
- Encrypt item
- Decrypt item
- Hash content
- Validate test vectors

## Local Store

Responsibilities:

- Store encrypted header
- Store encrypted items
- Store encrypted operations
- Store sync cursor
- Store conflict records
- Store non-sensitive settings
- Transactional updates
- Safety snapshots

## Sync Engine

Responsibilities:

- Pull remote changes
- Validate remote objects
- Merge operations
- Detect conflicts
- Upload pending operations
- Manage cursor
- Retry safely
- Quarantine corrupt data

## Remote Object Store

Responsibilities:

- Authorize
- List changes
- Download
- Upload
- Replace
- Delete when allowed
- Read metadata
- Return stable object identifiers

## Import Service

Responsibilities:

- Detect format
- Parse file
- Validate rows
- Map fields
- Preview
- Detect duplicates
- Produce normalized items

## Export Service

Responsibilities:

- Encrypted backup
- CSV
- JSON
- Authentication gate
- Warning gate
- Formula-injection prevention

## Autofill Service

Responsibilities:

- Detect target origin
- Match credentials
- Require unlock
- Present choices
- Fill selected credential
- Never expose unrelated vault data

---

# 35. Security Review Checklist

Before each release candidate, verify:

- No plaintext secrets in storage
- No plaintext secrets in logs
- No OAuth tokens in logs
- No static encryption keys
- No reused nonces
- No weak random source
- No custom cryptographic primitive
- No silent auth failure
- No timestamp-only conflict resolution
- No automatic form submission
- No substring domain matching
- No cross-origin iframe fill
- No plaintext persistent search index
- No remote search
- No backend dependency
- No embedded confidential client secret assumption
- No destructive restore without validation
- No unsupported-version downgrade
- No missing recovery test
- No missing corruption test
- No missing interoperability test
- No missing dependency audit

---

# 36. Release Policy

Development builds must be marked experimental.

A release must not be described as production-ready until:

- Independent cryptographic review is complete
- Browser extension review is complete
- Android review is complete
- Penetration testing is complete
- Recovery testing is complete
- Signed build process is complete
- Dependency audit is complete
- Threat model is updated
- Known limitations are published

The product must fail safely.

When uncertain, preserve user data and stop rather than silently overwriting or weakening protections.



---

# 37. Definition of Done for Each Platform

A platform task is not complete merely because the user interface appears.

## Android Definition of Done

Android work is complete for a milestone only when:

- The application builds from a clean checkout.
- The relevant unit and instrumentation tests pass.
- Encrypted data survives app restart.
- Locking removes access to decrypted content.
- Screen rotation and lifecycle changes do not leak secrets.
- Background and foreground transitions follow the selected lock policy.
- Autofill uses only local encrypted data.
- Google Drive failure does not prevent local editing.
- Import and export behavior matches the shared specification.
- Shared interoperability vectors pass.
- Permissions are documented and minimized.
- Accessibility labels are present.
- Sensitive values are excluded from logs and crash reports.

## Chrome Definition of Done

Chrome work is complete for a milestone only when:

- The extension builds from a clean checkout.
- It loads successfully in Chrome developer mode.
- Manifest V3 requirements are satisfied.
- Permissions are minimized and documented.
- Content scripts cannot request the full vault.
- Message senders and payloads are validated.
- The service worker handles restarts correctly.
- Local encrypted data survives browser restart.
- Locking clears active plaintext state.
- Autofill rejects lookalike and unrelated origins.
- Shared interoperability vectors pass.
- OAuth and Drive errors are handled without data loss.
- Import and export behavior matches the shared specification.

## Firefox Definition of Done

Firefox work is complete for a milestone only when:

- The extension builds from a clean checkout.
- It loads successfully as a temporary add-on.
- Firefox-specific APIs are used through adapters.
- No unsupported Chrome-only behavior remains.
- OAuth PKCE state and verifier handling are correct.
- Local encrypted data survives browser restart.
- Locking clears active plaintext state.
- Autofill security behavior matches Chrome.
- Shared interoperability vectors pass.
- Import and export behavior matches the shared specification.
- Permissions and known browser differences are documented.

---

# 38. Data-Loss Prevention Rules

User data preservation is a primary requirement.

Before any operation that may replace or migrate vault data:

- Validate the source.
- Validate the target.
- Create a local encrypted safety snapshot where possible.
- Record the previous manifest generation.
- Avoid deleting the previous valid state until the new state is verified.
- Make retries idempotent.
- Keep enough metadata to identify incomplete operations.
- Present actionable recovery information without exposing secrets.

Never silently reset a vault after:

- Wrong master password
- Corrupt remote object
- OAuth failure
- Network timeout
- Unsupported version
- Migration failure
- Import failure
- Partial sync

A wrong password must not be treated as an empty vault.

A temporarily empty Drive listing must not be treated as proof that remote data was intentionally deleted.

An interrupted upload must not replace the last valid manifest with a partial one.

---

# 39. Output Expectations for the Coding Agent

When responding during implementation, provide:

1. Work completed
2. Files created or changed
3. Tests executed
4. Test results
5. Security considerations
6. Known limitations
7. Next concrete task

Do not provide only plans when implementation was requested.

Do not claim that tests passed unless they were actually run.

Do not fabricate build output.

When blocked by a platform limitation, document the limitation, implement the safest viable fallback, and preserve the no-backend requirement.

