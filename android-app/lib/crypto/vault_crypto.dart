import 'dart:convert';
import 'dart:typed_data';

import 'package:sodium_libs/sodium_libs_sumo.dart';
import 'package:cryptography/cryptography.dart' as crypto;

/// Audited libsodium adapter. It owns no persistent state and never logs data.
final class VaultCrypto {
  VaultCrypto(this.sodium);
  final SodiumSumo sodium;
  static const _keyBytes = 32;

  Uint8List random(int length) => sodium.randombytes.buf(length);

  SecureKey derivePasswordKey({required String password, required Uint8List salt}) {
    // 64 MiB / 3 passes as required by V1. libsodium's Argon2id API does not
    // expose parallelism; the V1 header records 1 for this adapter.
    return sodium.crypto.pwhash(
      outLen: _keyBytes,
      password: Int8List.fromList(utf8.encode(password)),
      salt: salt,
      opsLimit: 3,
      memLimit: 64 * 1024 * 1024,
      alg: CryptoPwhashAlgorithm.argon2id13,
    );
  }

  Future<SecureKey> deriveRecoveryKey({required Uint8List recoveryKey, required String vaultId}) async {
    final hkdf = crypto.Hkdf(hmac: crypto.Hmac.sha256(), outputLength: _keyBytes);
    final key = await hkdf.deriveKey(
      secretKey: crypto.SecretKey(recoveryKey),
      nonce: utf8.encode(vaultId),
      info: utf8.encode('xoovault/v1/recovery-wrap'),
    );
    return sodium.secureCopy(Uint8List.fromList(await key.extractBytes()));
  }

  Uint8List encrypt({required Uint8List plaintext, required Uint8List nonce, required SecureKey key, required Uint8List aad}) =>
      sodium.crypto.aeadXChaCha20Poly1305IETF.encrypt(message: plaintext, nonce: nonce, key: key, additionalData: aad);

  Uint8List decrypt({required Uint8List ciphertext, required Uint8List nonce, required SecureKey key, required Uint8List aad}) =>
      sodium.crypto.aeadXChaCha20Poly1305IETF.decrypt(cipherText: ciphertext, nonce: nonce, key: key, additionalData: aad);

  Future<Uint8List> hash(Uint8List canonicalPlaintext) async =>
      Uint8List.fromList((await crypto.Sha256().hash(canonicalPlaintext)).bytes);

  Uint8List aad(Map<String, Object> fields) => Uint8List.fromList(utf8.encode(_canonical(fields)));

  String _canonical(Map<String, Object> value) {
    final keys = value.keys.toList()..sort();
    return '{${keys.map((key) => '${jsonEncode(key)}:${jsonEncode(value[key])}').join(',')}}';
  }
}

/// Initializes pinned sodium/sodium_libs 3.4.6 once before vault operations.
Future<VaultCrypto> initializeVaultCrypto() async => VaultCrypto(await SodiumSumoInit.init());
