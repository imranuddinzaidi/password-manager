import 'dart:convert';
import 'dart:typed_data';

import '../crypto/vault_crypto.dart';
import '../storage/encrypted_vault_store.dart';
import 'package:sodium/sodium.dart';
import 'canonical.dart';
import 'sync_engine.dart';
import 'uuid.dart';
import 'vault_models.dart';

/// Local-only vault workflow boundary. Network, OAuth and Autofill are absent.
/// Callers must retain keys only while unlocked and call [lock] on lifecycle exit.
final class LocalVaultService {
  LocalVaultService(this.crypto, this.store);
  final VaultCrypto crypto;
  final EncryptedVaultStore store;

  Future<void> persistEncryptedEnvelope({
    required String itemId,
    required Uint8List vaultKey,
    required Uint8List nonce,
    required Map<String, Object> aadFields,
    required Map<String, Object?> plaintext,
    required int updatedAt,
  }) async {
    final key = crypto.sodium.secureCopy(vaultKey);
    try {
      final clear = Uint8List.fromList(utf8.encode(jsonEncode(plaintext)));
      final cipher = crypto.encrypt(
        plaintext: clear,
        nonce: nonce,
        key: key,
        aad: crypto.aad(aadFields),
      );
      final hash = await crypto.hash(clear);
      await store.putEnvelope(itemId, {
        ...aadFields,
        'updatedAt': updatedAt,
        'nonce': base64UrlEncode(nonce).replaceAll('=', ''),
        'ciphertext': base64UrlEncode(cipher).replaceAll('=', ''),
        'contentHash': base64UrlEncode(hash).replaceAll('=', ''),
      }, updatedAt);
    } finally {
      key.dispose();
    }
  }

  /// A search index is deliberately returned only to the caller and must be
  /// cleared by [lock]; no persistent plaintext index is ever created.
  void lock(List<Object> inMemorySearchIndex) => inMemorySearchIndex.clear();

  Future<bool> hasVault() async => await store.readHeader() != null;

  /// Builds an encrypted header in memory. The caller must reveal and confirm
  /// the recovery material before it calls [commitSetup].
  Future<VaultSetup> prepareCreate({
    required String masterPassword,
    String? username,
    required String vaultId,
  }) async {
    if (await hasVault()) throw StateError('A local vault already exists.');
    final loginUsername = username == null || username.trim().isEmpty
        ? null
        : _normalizeLoginUsername(username);
    final salt = crypto.random(16);
    final vaultKey = crypto.sodium.secureRandom(32);
    final recovery = crypto.random(32);
    final passwordKey = crypto.derivePasswordKey(
      password: masterPassword,
      salt: salt,
    );
    final recoveryKey = await crypto.deriveRecoveryKey(
      recoveryKey: recovery,
      vaultId: vaultId,
    );
    try {
      final vaultBytes = vaultKey.extractBytes();
      final passwordNonce = crypto.random(24);
      final recoveryNonce = crypto.random(24);
      final passwordCipher = crypto.encrypt(
        plaintext: vaultBytes,
        nonce: passwordNonce,
        key: passwordKey,
        aad: crypto.aad(_passwordWrapAad(vaultId)),
      );
      final recoveryCipher = crypto.encrypt(
        plaintext: vaultBytes,
        nonce: recoveryNonce,
        key: recoveryKey,
        aad: crypto.aad({
          'formatVersion': 1,
          'purpose': 'recovery-wrap',
          'vaultId': vaultId,
        }),
      );
      final now = DateTime.now().millisecondsSinceEpoch;
      final header = <String, Object?>{
        'format': 'xoovault',
        'version': 1,
        'vaultId': vaultId,
        // A username identifies the optional sync profile. It is not an
        // unlock credential; the master password remains the sole secret.
        'createdAt': now,
        'kdf': {
          'algorithm': 'argon2id',
          'salt': base64UrlEncode(salt).replaceAll('=', ''),
          'memoryKiB': 65536,
          'iterations': 3,
          'parallelism': 1,
          'outputBytes': 32,
        },
        'passwordWrappedVaultKey': {
          'algorithm': 'xchacha20-poly1305',
          'nonce': base64UrlEncode(passwordNonce).replaceAll('=', ''),
          'ciphertext': base64UrlEncode(passwordCipher).replaceAll('=', ''),
        },
        'recoveryWrappedVaultKey': {
          'algorithm': 'xchacha20-poly1305',
          'nonce': base64UrlEncode(recoveryNonce).replaceAll('=', ''),
          'ciphertext': base64UrlEncode(recoveryCipher).replaceAll('=', ''),
        },
        'encryption': 'xchacha20-poly1305',
      };
      if (loginUsername != null) header['loginUsername'] = loginUsername;
      header['headerMac'] = _headerConfirmation(vaultKey, vaultId);
      return VaultSetup(
        header: header,
        recoveryKey: recovery,
        vaultKey: vaultKey,
      );
    } finally {
      passwordKey.dispose();
      recoveryKey.dispose();
    }
  }

  /// Persists only encrypted material. The plaintext recovery key is never
  /// written to the database.
  Future<void> commitSetup(VaultSetup setup) async {
    if (await hasVault()) throw StateError('A local vault already exists.');
    await store.writeHeader(setup.header);
  }

  /// Installs an authenticated header fetched from a user's private sync
  /// location before the master password is requested on a new device.
  Future<void> installSyncedHeader(Map<String, Object?> header) async {
    if (await hasVault()) throw StateError('A local vault already exists.');
    if (header['format'] != 'xoovault' ||
        header['version'] != 1 ||
        header['vaultId'] is! String) {
      throw StateError('Synced vault header is invalid.');
    }
    await store.writeHeader(header);
  }

  /// Compatibility helper for non-UI callers. The UI must use the two-step
  /// setup flow above so recovery confirmation cannot be skipped.
  Future<VaultSetup> create({
    required String masterPassword,
    String? username,
    required String vaultId,
  }) async {
    final setup = await prepareCreate(
      masterPassword: masterPassword,
      username: username,
      vaultId: vaultId,
    );
    try {
      await commitSetup(setup);
      return setup;
    } catch (_) {
      setup.clearRecoveryKey();
      setup.vaultKey.dispose();
      rethrow;
    }
  }

  Future<String> vaultId() async {
    final header = await store.readHeader();
    if (header == null) throw StateError('No local vault exists.');
    return header['vaultId']! as String;
  }

  Future<SecureKey> unlockWithPassword(String masterPassword) async {
    final header = await store.readHeader();
    if (header == null) throw StateError('No local vault exists.');
    final kdf = Map<String, Object?>.from(header['kdf']! as Map);
    final wrap = Map<String, Object?>.from(
      header['passwordWrappedVaultKey']! as Map,
    );
    final key = crypto.derivePasswordKey(
      password: masterPassword,
      salt: _decode(kdf['salt']! as String),
    );
    try {
      final vaultKey = crypto.sodium.secureCopy(
        crypto.decrypt(
          ciphertext: _decode(wrap['ciphertext']! as String),
          nonce: _decode(wrap['nonce']! as String),
          key: key,
          aad: crypto.aad(
            _passwordWrapAad(header['vaultId']! as String),
          ),
        ),
      );
      try {
        _verifyHeaderConfirmation(vaultKey, header);
        return vaultKey;
      } catch (_) {
        vaultKey.dispose();
        rethrow;
      }
    } finally {
      key.dispose();
    }
  }

  Future<SecureKey> unlockWithRecovery(Uint8List recoveryMaterial) async {
    final header = await store.readHeader();
    if (header == null) throw StateError('No local vault exists.');
    final key = await crypto.deriveRecoveryKey(
      recoveryKey: recoveryMaterial,
      vaultId: header['vaultId']! as String,
    );
    try {
      final wrap = Map<String, Object?>.from(
        header['recoveryWrappedVaultKey']! as Map,
      );
      final vaultKey = crypto.sodium.secureCopy(
        crypto.decrypt(
          ciphertext: _decode(wrap['ciphertext']! as String),
          nonce: _decode(wrap['nonce']! as String),
          key: key,
          aad: crypto.aad({
            'formatVersion': 1,
            'purpose': 'recovery-wrap',
            'vaultId': header['vaultId']! as String,
          }),
        ),
      );
      try {
        _verifyHeaderConfirmation(vaultKey, header);
        return vaultKey;
      } catch (_) {
        vaultKey.dispose();
        rethrow;
      }
    } finally {
      key.dispose();
    }
  }

  Future<void> changeMasterPassword({
    required String oldPassword,
    required String newPassword,
  }) async {
    final header = await store.readHeader();
    if (header == null) throw StateError('No local vault exists.');
    final vaultKey = await unlockWithPassword(oldPassword);
    try {
      final salt = crypto.random(16);
      final key = crypto.derivePasswordKey(password: newPassword, salt: salt);
      try {
        final nonce = crypto.random(24);
        final cipher = crypto.encrypt(
          plaintext: vaultKey.extractBytes(),
          nonce: nonce,
          key: key,
          aad: crypto.aad(
            _passwordWrapAad(header['vaultId']! as String),
          ),
        );
        final kdf = Map<String, Object?>.from(header['kdf']! as Map)
          ..['salt'] = base64UrlEncode(salt).replaceAll('=', '');
        header['kdf'] = kdf;
        header['passwordWrappedVaultKey'] = {
          'algorithm': 'xchacha20-poly1305',
          'nonce': base64UrlEncode(nonce).replaceAll('=', ''),
          'ciphertext': base64UrlEncode(cipher).replaceAll('=', ''),
        };
        await store.writeHeader(header);
      } finally {
        key.dispose();
      }
    } finally {
      vaultKey.dispose();
    }
  }

  Future<String> _ensureDeviceId() async {
    final existing = await store.getDeviceId();
    if (existing != null) return existing;
    final id = generateUuidV4(crypto.random);
    await store.putDeviceId(id);
    return id;
  }

  Future<int> _nextDeviceCounter() async {
    final next = (await store.getDeviceCounter() ?? 0) + 1;
    await store.putDeviceCounter(next);
    return next;
  }

  Future<List<VaultItem>> listItems(SecureKey vaultKey) async {
    final envelopes = await store.allEnvelopes();
    final items = <VaultItem>[];
    for (final envelope in envelopes) {
      final item = await _decryptEnvelope(vaultKey, envelope);
      if (item != null) items.add(item);
    }
    items.sort((a, b) => a.title.toLowerCase().compareTo(b.title.toLowerCase()));
    return items;
  }

  Future<VaultItem?> getItem(SecureKey vaultKey, String itemId) async {
    final envelope = await store.getEnvelope(itemId);
    if (envelope == null) return null;
    return _decryptEnvelope(vaultKey, envelope);
  }

  Future<VaultItem> addLogin({
    required SecureKey vaultKey,
    required String vaultId,
    required String title,
    String username = '',
    String password = '',
    List<String> urls = const [],
    String notes = '',
    List<String> tags = const [],
    bool favorite = false,
  }) async {
    final deviceId = await _ensureDeviceId();
    final now = DateTime.now().millisecondsSinceEpoch;
    final item = VaultItem(
      id: generateUuidV4(crypto.random),
      type: 'login',
      title: title,
      tags: tags,
      favorite: favorite,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      lastWriterDeviceId: deviceId,
      username: username,
      password: password,
      urls: urls,
      notes: notes,
    );
    await _writeItem(
      vaultKey: vaultKey,
      vaultId: vaultId,
      deviceId: deviceId,
      item: item,
      operationType: 'create',
      parentRevisionHash: null,
    );
    return item;
  }

  Future<VaultItem> addNote({
    required SecureKey vaultKey,
    required String vaultId,
    required String title,
    String content = '',
    String noteFormat = 'plain',
    List<String> tags = const [],
    bool favorite = false,
  }) async {
    final deviceId = await _ensureDeviceId();
    final now = DateTime.now().millisecondsSinceEpoch;
    final item = VaultItem(
      id: generateUuidV4(crypto.random),
      type: 'secure-note',
      title: title,
      tags: tags,
      favorite: favorite,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      lastWriterDeviceId: deviceId,
      content: content,
      noteFormat: noteFormat,
    );
    await _writeItem(
      vaultKey: vaultKey,
      vaultId: vaultId,
      deviceId: deviceId,
      item: item,
      operationType: 'create',
      parentRevisionHash: null,
    );
    return item;
  }

  Future<VaultItem> updateItem({
    required SecureKey vaultKey,
    required String vaultId,
    required VaultItem current,
    String? title,
    String? username,
    String? password,
    List<String>? urls,
    String? notes,
    String? content,
    String? noteFormat,
    List<String>? tags,
    bool? favorite,
  }) async {
    final deviceId = await _ensureDeviceId();
    final parentHash = base64UrlEncode(
      await crypto.hash(utf8.encode(canonicalJson(_itemPayload(current)))),
    ).replaceAll('=', '');
    final next = VaultItem(
      id: current.id,
      type: current.type,
      title: title ?? current.title,
      tags: tags ?? current.tags,
      favorite: favorite ?? current.favorite,
      createdAt: current.createdAt,
      updatedAt: DateTime.now().millisecondsSinceEpoch,
      revision: current.revision + 1,
      lastWriterDeviceId: deviceId,
      username: username ?? current.username,
      password: password ?? current.password,
      urls: urls ?? current.urls,
      notes: notes ?? current.notes,
      content: content ?? current.content,
      noteFormat: noteFormat ?? current.noteFormat,
    );
    await _writeItem(
      vaultKey: vaultKey,
      vaultId: vaultId,
      deviceId: deviceId,
      item: next,
      operationType: 'update',
      parentRevisionHash: parentHash,
    );
    return next;
  }

  Future<void> deleteItem({
    required SecureKey vaultKey,
    required String vaultId,
    required VaultItem current,
  }) async {
    final deviceId = await _ensureDeviceId();
    final now = DateTime.now().millisecondsSinceEpoch;
    final revision = current.revision + 1;
    final parentHash = base64UrlEncode(
      await crypto.hash(utf8.encode(canonicalJson(_itemPayload(current)))),
    ).replaceAll('=', '');
    final tombstonePayload = <String, Object?>{
      'id': current.id,
      'type': 'tombstone',
      'deletedItemType': current.type,
      'revision': revision,
      'parentRevisionHash': parentHash,
      'deletionOperationId': generateUuidV4(crypto.random),
      'deviceId': deviceId,
      'deviceCounter': revision,
      'deletedAt': now,
    };
    final aadFields = <String, Object>{
      'deviceId': deviceId,
      'formatVersion': 1,
      'itemId': current.id,
      'itemType': 'tombstone',
      'operationType': 'delete',
      'revision': revision,
      'vaultId': vaultId,
    };
    final envelope = await _encryptItemEnvelope(
      vaultKey: vaultKey,
      aadFields: aadFields,
      payload: tombstonePayload,
      updatedAt: now,
    );
    await store.putEnvelope(current.id, envelope, now);
    await _queueOperation(
      vaultKey: vaultKey,
      vaultId: vaultId,
      itemId: current.id,
      deviceId: deviceId,
      operationType: 'delete',
      parentRevision: current.revision,
      parentRevisionHash: parentHash,
      newRevision: revision,
      timestamp: now,
      envelope: envelope,
    );
  }

  /// The exact plaintext fields the browser clients serialize for this item
  /// type, used both for encryption and for recomputing a comparable
  /// canonical content hash (e.g. for a parent-revision chain).
  Map<String, Object?> _itemPayload(VaultItem item) => item.type == 'login'
      ? {
          'id': item.id,
          'type': 'login',
          'title': item.title,
          'username': item.username ?? '',
          'password': item.password ?? '',
          'urls': item.urls,
          'notes': item.notes ?? '',
          'tags': item.tags,
          'favorite': item.favorite,
          'createdAt': item.createdAt,
          'updatedAt': item.updatedAt,
          'revision': item.revision,
          'parentRevisionHash': item.parentRevisionHash,
          'lastWriterDeviceId': item.lastWriterDeviceId,
        }
      : {
          'id': item.id,
          'type': 'secure-note',
          'title': item.title,
          'content': item.content ?? '',
          'format': item.noteFormat ?? 'plain',
          'tags': item.tags,
          'favorite': item.favorite,
          'createdAt': item.createdAt,
          'updatedAt': item.updatedAt,
          'revision': item.revision,
          'parentRevisionHash': item.parentRevisionHash,
          'lastWriterDeviceId': item.lastWriterDeviceId,
        };

  Future<void> _writeItem({
    required SecureKey vaultKey,
    required String vaultId,
    required String deviceId,
    required VaultItem item,
    required String operationType,
    required String? parentRevisionHash,
  }) async {
    final payload = {..._itemPayload(item), 'parentRevisionHash': parentRevisionHash};
    final aadFields = <String, Object>{
      'deviceId': deviceId,
      'formatVersion': 1,
      'itemId': item.id,
      'itemType': item.type,
      'operationType': operationType,
      'revision': item.revision,
      'vaultId': vaultId,
    };
    final envelope = await _encryptItemEnvelope(
      vaultKey: vaultKey,
      aadFields: aadFields,
      payload: payload,
      updatedAt: item.updatedAt,
    );
    await store.putEnvelope(item.id, envelope, item.updatedAt);
    await _queueOperation(
      vaultKey: vaultKey,
      vaultId: vaultId,
      itemId: item.id,
      deviceId: deviceId,
      operationType: operationType,
      parentRevision: item.revision > 1 ? item.revision - 1 : null,
      parentRevisionHash: parentRevisionHash,
      newRevision: item.revision,
      timestamp: item.updatedAt,
      envelope: envelope,
    );
  }

  Future<Map<String, Object?>> _encryptItemEnvelope({
    required SecureKey vaultKey,
    required Map<String, Object> aadFields,
    required Map<String, Object?> payload,
    required int updatedAt,
  }) async {
    final nonce = crypto.random(24);
    final clear = Uint8List.fromList(utf8.encode(canonicalJson(payload)));
    final cipher = crypto.encrypt(
      plaintext: clear,
      nonce: nonce,
      key: vaultKey,
      aad: crypto.aad(aadFields),
    );
    final hash = await crypto.hash(clear);
    return {
      ...aadFields,
      'updatedAt': updatedAt,
      'nonce': base64UrlEncode(nonce).replaceAll('=', ''),
      'ciphertext': base64UrlEncode(cipher).replaceAll('=', ''),
      'contentHash': base64UrlEncode(hash).replaceAll('=', ''),
    };
  }

  Future<VaultItem?> _decryptEnvelope(
    SecureKey vaultKey,
    Map<String, Object?> envelope,
  ) async {
    final itemType = envelope['itemType']! as String;
    if (itemType == 'tombstone') return null;
    final plaintext = await _decryptEnvelopePayload(vaultKey, envelope);
    if (plaintext == null) return null;
    return VaultItem(
      id: plaintext['id']! as String,
      type: plaintext['type']! as String,
      title: plaintext['title']! as String,
      tags: List<String>.from(plaintext['tags'] as List? ?? const []),
      favorite: plaintext['favorite'] as bool? ?? false,
      createdAt: plaintext['createdAt']! as int,
      updatedAt: plaintext['updatedAt']! as int,
      revision: envelope['revision']! as int,
      lastWriterDeviceId: plaintext['lastWriterDeviceId'] as String? ?? '',
      parentRevisionHash: plaintext['parentRevisionHash'] as String?,
      username: plaintext['username'] as String?,
      password: plaintext['password'] as String?,
      urls: List<String>.from(plaintext['urls'] as List? ?? const []),
      notes: plaintext['notes'] as String?,
      content: plaintext['content'] as String?,
      noteFormat: plaintext['format'] as String?,
    );
  }

  Future<Map<String, Object?>?> _decryptEnvelopePayload(
    SecureKey vaultKey,
    Map<String, Object?> envelope,
  ) async {
    try {
      final aad = crypto.aad({
        'deviceId': envelope['deviceId']! as String,
        'formatVersion': envelope['formatVersion']! as int,
        'itemId': envelope['itemId']! as String,
        'itemType': envelope['itemType']! as String,
        'operationType': envelope['operationType']! as String,
        'revision': envelope['revision']! as int,
        'vaultId': envelope['vaultId']! as String,
      });
      final clear = crypto.decrypt(
        ciphertext: _decode(envelope['ciphertext']! as String),
        nonce: _decode(envelope['nonce']! as String),
        key: vaultKey,
        aad: aad,
      );
      final hash = await crypto.hash(clear);
      if (base64UrlEncode(hash).replaceAll('=', '') != envelope['contentHash']) {
        return null;
      }
      return Map<String, Object?>.from(jsonDecode(utf8.decode(clear)) as Map);
    } catch (_) {
      return null;
    }
  }

  Uint8List _decode(String value) =>
      Uint8List.fromList(base64Url.decode(base64Url.normalize(value)));

  String _normalizeLoginUsername(String username) {
    final normalized = username.trim().toLowerCase();
    if (!RegExp(r'^[a-z0-9][a-z0-9_.-]{2,31}$').hasMatch(normalized)) {
      throw ArgumentError(
        'Username must be 3–32 characters: letters, numbers, dot, dash, or underscore.',
      );
    }
    return normalized;
  }

  Map<String, Object> _passwordWrapAad(String vaultId) {
    final aad = <String, Object>{
      'formatVersion': 1,
      'purpose': 'password-wrap',
      'vaultId': vaultId,
    };
    return aad;
  }

  String _headerConfirmation(SecureKey vaultKey, String vaultId) {
    final nonce = crypto.random(24);
    final cipher = crypto.encrypt(
      plaintext: Uint8List.fromList(utf8.encode('xoovault/header/v1')),
      nonce: nonce,
      key: vaultKey,
      aad: Uint8List.fromList(utf8.encode('header|$vaultId|1')),
    );
    return base64UrlEncode([...nonce, ...cipher]).replaceAll('=', '');
  }

  void _verifyHeaderConfirmation(
    SecureKey vaultKey,
    Map<String, Object?> header,
  ) {
    final raw = _decode(header['headerMac']! as String);
    if (raw.length <= 24) throw StateError('Invalid header confirmation.');
    final clear = crypto.decrypt(
      ciphertext: Uint8List.sublistView(raw, 24),
      nonce: Uint8List.sublistView(raw, 0, 24),
      key: vaultKey,
      aad: Uint8List.fromList(utf8.encode('header|${header['vaultId']}|1')),
    );
    if (utf8.decode(clear, allowMalformed: false) != 'xoovault/header/v1') {
      throw StateError('Invalid header confirmation.');
    }
  }

  Uint8List _syncAad(String vaultId, String operationId) => crypto.aad({
    'formatVersion': 1,
    'operationId': operationId,
    'purpose': 'sync-operation',
    'vaultId': vaultId,
  });

  Future<void> _queueOperation({
    required SecureKey vaultKey,
    required String vaultId,
    required String itemId,
    required String deviceId,
    required String operationType,
    required int? parentRevision,
    required String? parentRevisionHash,
    required int newRevision,
    required int timestamp,
    required Map<String, Object?> envelope,
  }) async {
    final deviceCounter = await _nextDeviceCounter();
    final operationId = generateUuidV4(crypto.random);
    final operation = <String, Object?>{
      'formatVersion': 1,
      'operationId': operationId,
      'vaultId': vaultId,
      'itemId': itemId,
      'deviceId': deviceId,
      'deviceCounter': deviceCounter,
      'operationType': operationType,
      'parentRevision': parentRevision,
      'parentRevisionHash': parentRevisionHash,
      'newRevision': newRevision,
      'timestamp': timestamp,
      'envelope': envelope,
    };
    final nonce = crypto.random(24);
    final clear = Uint8List.fromList(utf8.encode(canonicalJson(operation)));
    final cipher = crypto.encrypt(
      plaintext: clear,
      nonce: nonce,
      key: vaultKey,
      aad: _syncAad(vaultId, operationId),
    );
    await store.queueOperation(
      EncryptedSyncOperation(
        formatVersion: 1,
        operationId: operationId,
        vaultId: vaultId,
        nonce: base64UrlEncode(nonce).replaceAll('=', ''),
        ciphertext: base64UrlEncode(cipher).replaceAll('=', ''),
      ),
    );
  }

  Future<Map<String, Object?>> _decryptSyncOperationMap({
    required SecureKey vaultKey,
    required String vaultId,
    required EncryptedSyncOperation encrypted,
  }) async {
    if (encrypted.formatVersion != 1 || encrypted.vaultId != vaultId) {
      throw StateError('Remote object has an invalid encrypted envelope.');
    }
    final clear = crypto.decrypt(
      ciphertext: _decode(encrypted.ciphertext),
      nonce: _decode(encrypted.nonce),
      key: vaultKey,
      aad: _syncAad(encrypted.vaultId, encrypted.operationId),
    );
    final operation = Map<String, Object?>.from(
      jsonDecode(utf8.decode(clear)) as Map,
    );
    if (operation['operationId'] != encrypted.operationId ||
        operation['vaultId'] != encrypted.vaultId) {
      throw StateError('Remote operation failed consistency validation.');
    }
    final envelope = Map<String, Object?>.from(operation['envelope']! as Map);
    if (envelope['vaultId'] != vaultId ||
        envelope['itemId'] != operation['itemId'] ||
        envelope['deviceId'] != operation['deviceId'] ||
        envelope['revision'] != operation['newRevision'] ||
        envelope['operationType'] != operation['operationType']) {
      throw StateError('Remote operation failed consistency validation.');
    }
    return operation;
  }

  Future<EncryptedSyncOperation> _decryptRemoteOperationBytes({
    required SecureKey vaultKey,
    required String vaultId,
    required Uint8List bytes,
  }) async {
    late final Map<String, Object?> raw;
    try {
      raw = Map<String, Object?>.from(jsonDecode(utf8.decode(bytes)) as Map);
    } catch (_) {
      throw StateError('Remote object is not valid JSON.');
    }
    if (raw['formatVersion'] != 1 ||
        raw['operationId'] is! String ||
        raw['vaultId'] is! String ||
        raw['nonce'] is! String ||
        raw['ciphertext'] is! String) {
      throw StateError('Remote object has an invalid encrypted envelope.');
    }
    final encrypted = EncryptedSyncOperation.fromJson(raw);
    if (encrypted.vaultId != vaultId) {
      throw StateError('Remote object belongs to another vault.');
    }
    // Validated eagerly so an unparseable/inconsistent object is rejected
    // before it is ever queued or applied.
    await _decryptSyncOperationMap(
      vaultKey: vaultKey,
      vaultId: vaultId,
      encrypted: encrypted,
    );
    return encrypted;
  }

  Future<MergeResult> _mergeRemoteOperationFor({
    required SecureKey vaultKey,
    required String vaultId,
    required EncryptedSyncOperation encrypted,
  }) async {
    final operation = await _decryptSyncOperationMap(
      vaultKey: vaultKey,
      vaultId: vaultId,
      encrypted: encrypted,
    );
    final envelope = Map<String, Object?>.from(operation['envelope']! as Map);
    final itemId = operation['itemId']! as String;
    final localEnvelope = await store.getEnvelope(itemId);
    if (localEnvelope == null) {
      await store.putEnvelope(itemId, envelope, envelope['updatedAt']! as int);
      return const MergeApplied();
    }
    final localPayload = await _decryptEnvelopePayload(vaultKey, localEnvelope);
    final localHash = localPayload == null
        ? null
        : base64UrlEncode(
            await crypto.hash(utf8.encode(canonicalJson(localPayload))),
          ).replaceAll('=', '');
    if (localHash != null && localHash == envelope['contentHash']) {
      return const MergeDuplicate();
    }
    final localRevision = localEnvelope['revision']! as int;
    final localParentHash = localPayload?['parentRevisionHash'] as String?;
    final newRevision = operation['newRevision']! as int;
    final parentRevisionHash = operation['parentRevisionHash'] as String?;
    // A direct descendant is safe to apply. Everything else is preserved as
    // a conflict; timestamps are deliberately not used to pick a winner.
    if (parentRevisionHash != null &&
        parentRevisionHash == localHash &&
        newRevision > localRevision) {
      await store.putEnvelope(itemId, envelope, envelope['updatedAt']! as int);
      return const MergeApplied();
    }
    final reason = newRevision == localRevision
        ? 'same-revision'
        : parentRevisionHash == localParentHash
        ? 'divergent-parent'
        : 'stale-branch';
    return MergeConflict(itemId: itemId, reason: reason);
  }

  Future<String> _digestBytes(Uint8List bytes) async =>
      base64UrlEncode(await crypto.hash(bytes)).replaceAll('=', '');

  /// Runs a pull-before-push sync cycle. Passing a null [provider] is the
  /// safe default: it performs no Drive authorization or network I/O.
  Future<SyncReport> sync({
    required SecureKey vaultKey,
    required String vaultId,
    RemoteObjectStore? provider,
  }) {
    final adapter = _VaultSyncAdapter(this, vaultKey, vaultId);
    return AndroidSyncEngine(store, adapter, provider).sync();
  }
}

final class _VaultSyncAdapter implements SyncVaultAdapter {
  _VaultSyncAdapter(this._service, this._vaultKey, this._vaultId);
  final LocalVaultService _service;
  final SecureKey _vaultKey;
  final String _vaultId;

  @override
  bool isUnlocked() => true;

  @override
  Future<EncryptedSyncOperation> decryptRemoteOperation(Uint8List bytes) =>
      _service._decryptRemoteOperationBytes(
        vaultKey: _vaultKey,
        vaultId: _vaultId,
        bytes: bytes,
      );

  @override
  Future<MergeResult> mergeRemoteOperation(EncryptedSyncOperation operation) =>
      _service._mergeRemoteOperationFor(
        vaultKey: _vaultKey,
        vaultId: _vaultId,
        encrypted: operation,
      );

  @override
  Future<String> digest(Uint8List bytes) => _service._digestBytes(bytes);
}

final class VaultSetup {
  const VaultSetup({
    required this.header,
    required this.recoveryKey,
    required this.vaultKey,
  });
  final Map<String, Object?> header;
  final Uint8List recoveryKey;
  final SecureKey vaultKey;

  /// Best-effort cleanup for mutable recovery bytes. Do not log or persist
  /// them; Dart strings cannot provide reliable zeroization.
  void clearRecoveryKey() => recoveryKey.fillRange(0, recoveryKey.length, 0);
}
