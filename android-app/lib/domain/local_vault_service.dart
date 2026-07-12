import 'dart:convert';
import 'dart:typed_data';

import '../crypto/vault_crypto.dart';
import '../storage/encrypted_vault_store.dart';
import 'package:sodium/sodium.dart';

/// Local-only vault workflow boundary. Network, OAuth and Autofill are absent.
/// Callers must retain keys only while unlocked and call [lock] on lifecycle exit.
final class LocalVaultService {
  LocalVaultService(this.crypto, this.store);
  final VaultCrypto crypto;
  final EncryptedVaultStore store;

  Future<void> persistEncryptedEnvelope({required String itemId, required Uint8List vaultKey, required Uint8List nonce, required Map<String, Object> aadFields, required Map<String, Object?> plaintext, required int updatedAt}) async {
    final key = crypto.sodium.secureCopy(vaultKey);
    try {
      final clear = Uint8List.fromList(utf8.encode(jsonEncode(plaintext)));
      final cipher = crypto.encrypt(plaintext: clear, nonce: nonce, key: key, aad: crypto.aad(aadFields));
      final hash = await crypto.hash(clear);
      await store.putEnvelope(itemId, {
        ...aadFields, 'nonce': base64UrlEncode(nonce).replaceAll('=', ''),
        'ciphertext': base64UrlEncode(cipher).replaceAll('=', ''),
        'contentHash': base64UrlEncode(hash).replaceAll('=', ''),
      }, updatedAt);
    } finally { key.dispose(); }
  }

  /// A search index is deliberately returned only to the caller and must be
  /// cleared by [lock]; no persistent plaintext index is ever created.
  void lock(List<Object> inMemorySearchIndex) => inMemorySearchIndex.clear();

  Future<VaultSetup> create({required String masterPassword, required String vaultId}) async {
    final salt = crypto.random(16);
    final vaultKey = crypto.sodium.secureRandom(32);
    final recovery = crypto.random(32);
    final passwordKey = crypto.derivePasswordKey(password: masterPassword, salt: salt);
    final recoveryKey = await crypto.deriveRecoveryKey(recoveryKey: recovery, vaultId: vaultId);
    try {
      final vaultBytes = vaultKey.extractBytes();
      final passwordNonce = crypto.random(24); final recoveryNonce = crypto.random(24);
      final passwordCipher = crypto.encrypt(plaintext: vaultBytes, nonce: passwordNonce, key: passwordKey, aad: crypto.aad({'formatVersion': 1, 'purpose': 'password-wrap', 'vaultId': vaultId}));
      final recoveryCipher = crypto.encrypt(plaintext: vaultBytes, nonce: recoveryNonce, key: recoveryKey, aad: crypto.aad({'formatVersion': 1, 'purpose': 'recovery-wrap', 'vaultId': vaultId}));
      final now = DateTime.now().millisecondsSinceEpoch;
      final header = <String,Object?>{'format':'backend-free-vault','version':1,'vaultId':vaultId,'createdAt':now,'kdf':{'algorithm':'argon2id','salt':base64UrlEncode(salt).replaceAll('=', ''),'memoryKiB':65536,'iterations':3,'parallelism':1,'outputBytes':32},'passwordWrappedVaultKey':{'algorithm':'xchacha20-poly1305','nonce':base64UrlEncode(passwordNonce).replaceAll('=', ''),'ciphertext':base64UrlEncode(passwordCipher).replaceAll('=', '')},'recoveryWrappedVaultKey':{'algorithm':'xchacha20-poly1305','nonce':base64UrlEncode(recoveryNonce).replaceAll('=', ''),'ciphertext':base64UrlEncode(recoveryCipher).replaceAll('=', '')},'encryption':'xchacha20-poly1305'};
      header['headerMac'] = _headerConfirmation(vaultKey, vaultId);
      await store.writeHeader(header);
      return VaultSetup(recoveryKey: recovery, vaultKey: vaultKey);
    } finally { passwordKey.dispose(); recoveryKey.dispose(); }
  }

  Future<SecureKey> unlockWithPassword(String masterPassword) async {
    final header = await store.readHeader(); if (header == null) throw StateError('No local vault exists.');
    final kdf = Map<String, Object?>.from(header['kdf']! as Map); final wrap = Map<String, Object?>.from(header['passwordWrappedVaultKey']! as Map);
    final key = crypto.derivePasswordKey(password: masterPassword, salt: _decode(kdf['salt']! as String));
    try { final vaultKey = crypto.sodium.secureCopy(crypto.decrypt(ciphertext: _decode(wrap['ciphertext']! as String), nonce: _decode(wrap['nonce']! as String), key: key, aad: crypto.aad({'formatVersion':1,'purpose':'password-wrap','vaultId':header['vaultId']! as String}))); try { _verifyHeaderConfirmation(vaultKey, header); return vaultKey; } catch (_) { vaultKey.dispose(); rethrow; } } finally { key.dispose(); }
  }

  Future<SecureKey> unlockWithRecovery(Uint8List recoveryMaterial) async {
    final header = await store.readHeader(); if (header == null) throw StateError('No local vault exists.');
    final key = await crypto.deriveRecoveryKey(recoveryKey: recoveryMaterial, vaultId: header['vaultId']! as String);
    try { final wrap = Map<String,Object?>.from(header['recoveryWrappedVaultKey']! as Map); final vaultKey = crypto.sodium.secureCopy(crypto.decrypt(ciphertext:_decode(wrap['ciphertext']! as String),nonce:_decode(wrap['nonce']! as String),key:key,aad:crypto.aad({'formatVersion':1,'purpose':'recovery-wrap','vaultId':header['vaultId']! as String}))); try { _verifyHeaderConfirmation(vaultKey, header); return vaultKey; } catch (_) { vaultKey.dispose(); rethrow; } } finally { key.dispose(); }
  }

  Future<void> changeMasterPassword({required String oldPassword, required String newPassword}) async {
    final vaultKey = await unlockWithPassword(oldPassword); final header = await store.readHeader();
    try { final salt = crypto.random(16); final key = crypto.derivePasswordKey(password: newPassword, salt: salt); try { final nonce = crypto.random(24); final cipher = crypto.encrypt(plaintext:vaultKey.extractBytes(),nonce:nonce,key:key,aad:crypto.aad({'formatVersion':1,'purpose':'password-wrap','vaultId':header!['vaultId']! as String})); final kdf=Map<String,Object?>.from(header['kdf']! as Map)..['salt']=base64UrlEncode(salt).replaceAll('=', ''); header['kdf']=kdf; header['passwordWrappedVaultKey']={'algorithm':'xchacha20-poly1305','nonce':base64UrlEncode(nonce).replaceAll('=', ''),'ciphertext':base64UrlEncode(cipher).replaceAll('=', '')}; await store.writeHeader(header); } finally { key.dispose(); } } finally { vaultKey.dispose(); }
  }

  Uint8List _decode(String value) => Uint8List.fromList(base64Url.decode(base64Url.normalize(value)));
  String _headerConfirmation(SecureKey vaultKey, String vaultId) { final nonce=crypto.random(24); final cipher=crypto.encrypt(plaintext:Uint8List.fromList(utf8.encode('vaultbridge/header/v1')),nonce:nonce,key:vaultKey,aad:Uint8List.fromList(utf8.encode('header|$vaultId|1'))); return base64UrlEncode([...nonce,...cipher]).replaceAll('=', ''); }
  void _verifyHeaderConfirmation(SecureKey vaultKey, Map<String,Object?> header) { final raw=_decode(header['headerMac']! as String); if(raw.length<=24) throw StateError('Invalid header confirmation.'); final clear=crypto.decrypt(ciphertext:Uint8List.sublistView(raw,24),nonce:Uint8List.sublistView(raw,0,24),key:vaultKey,aad:Uint8List.fromList(utf8.encode('header|${header['vaultId']}|1'))); if(utf8.decode(clear,allowMalformed:false)!='vaultbridge/header/v1') throw StateError('Invalid header confirmation.'); }
}

final class VaultSetup { const VaultSetup({required this.recoveryKey, required this.vaultKey}); final Uint8List recoveryKey; final SecureKey vaultKey; }
