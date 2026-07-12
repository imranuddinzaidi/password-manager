# Test-vector format

All interoperability vectors are JSON and use only synthetic data. Binary values are unpadded base64url. Each vector declares `vectorVersion: 1`, algorithm identifiers, exact byte inputs, and exact expected byte outputs. Clients must reject a vector whose declared version/algorithm differs from the implementation.

The baseline `crypto-v1.json` uses `libsodium` semantics: Argon2id version 1.3, 32-byte output, the stated 16-byte salt, and `crypto_aead_xchacha20poly1305_ietf_encrypt` with a stated 24-byte nonce and canonical AAD. It verifies derived wrapping keys, password/recovery wrappers, item encryption, content hash, and both wrong-key and tampered-AAD authentication failures.

Implementations must not regenerate a nonce from a vector. Production encryptions use fresh CSPRNG nonces; the vector’s fixed nonce exists only to make the result reproducible. Fixture secrets are not real credentials.
