# Cross-client cryptography verification plan

This plan is a release gate. Passing a client-local unit test or matching a
hand-written fixture is not interoperability certification. All tests use only
the synthetic V1 material in `test-vectors/`.

## Preconditions

1. Run `node scripts/verify-test-vectors.mjs` and
   `node scripts/verify-crypto-vectors.mjs` from the repository root.
2. Run each client against the same checked-in `crypto-v1.json` and
   `canonical-item.json`; no implementation may copy expected ciphertext into
   production code.
3. Record the client version, operating system, test-vector SHA-256, and only
   pass/fail/checksum results. Never record a password, recovery key, vault
   key, plaintext item, OAuth token, or ciphertext in CI logs.

## Deterministic vector gate

Each Android, Chrome, and Firefox adapter must independently verify:

- Argon2id password-key output with the declared 64 MiB, three-pass V1
  parameters.
- HKDF-SHA-256 recovery wrapping-key output.
- Password and recovery XChaCha20-Poly1305 wrappers with the fixed vector
  nonce and canonical AAD.
- Header key-confirmation decryption.
- Canonical login plaintext SHA-256 and encrypted item output.
- Rejection of a wrong password/recovery key, tampered ciphertext, tampered
  AAD, malformed base64url, future vector version, and unsupported algorithm.

The deterministic fixed nonce exists solely inside the test. Production paths
must generate a fresh random 24-byte nonce and must never accept a caller
supplied production nonce.

## Round-trip interoperability matrix

For every ordered pair of clients, execute these tests using a temporary vault
and delete it when the test ends:

| Producer | Consumer | Required assertion |
| --- | --- | --- |
| Android | Chrome, Firefox | Consumer unlocks Android header with both master password and recovery key. |
| Chrome | Android, Firefox | Consumer authenticates/decrypts Chrome item and verifies content hash. |
| Firefox | Android, Chrome | Consumer authenticates/decrypts Firefox item and verifies content hash. |
| Android | Chrome, Firefox | Consumer decrypts Android revision update and preserves item ID, revision, and AAD. |
| Chrome | Android, Firefox | Consumer rejects Chrome malformed/tampered envelope without returning plaintext. |
| Firefox | Android, Chrome | Consumer accepts encrypted tombstone and does not resurrect the deleted revision. |

For every successful decrypt, assert byte-for-byte equality of canonical
plaintext and the exact public envelope fields. For every failure, assert that
no partial plaintext is returned and the existing local vault state remains
unchanged.

## Android execution

Run the Android vector suite on an emulator and one physical supported device
after installing the pinned sodium native-build prerequisites. The suite must
use the real `SodiumSumo` adapter and a disposable sqflite database; fake
cryptography adapters are not acceptable. It must cover create, password
unlock, recovery unlock, master-password rewrap, lock disposal, and failed
header confirmation in addition to the shared vectors.

## Exit criteria

The compatibility claim remains **not certified** until all three clients pass
the deterministic gate and the full ordered-pair matrix in CI. Any format,
canonicalization, KDF, or encryption change requires new versioned vectors and
a complete rerun of this plan.
