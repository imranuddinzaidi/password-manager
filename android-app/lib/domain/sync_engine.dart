import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

/// Wire-compatible with the browser extensions' `EncryptedSyncOperation`.
/// The outer object contains only random identifiers and an encrypted
/// operation; it is safe to persist locally or on Drive.
final class EncryptedSyncOperation {
  const EncryptedSyncOperation({
    required this.formatVersion,
    required this.operationId,
    required this.vaultId,
    required this.nonce,
    required this.ciphertext,
  });
  final int formatVersion;
  final String operationId, vaultId, nonce, ciphertext;

  Map<String, Object?> toJson() => {
    'formatVersion': formatVersion,
    'operationId': operationId,
    'vaultId': vaultId,
    'nonce': nonce,
    'ciphertext': ciphertext,
  };

  static EncryptedSyncOperation fromJson(Map<String, Object?> json) =>
      EncryptedSyncOperation(
        formatVersion: json['formatVersion']! as int,
        operationId: json['operationId']! as String,
        vaultId: json['vaultId']! as String,
        nonce: json['nonce']! as String,
        ciphertext: json['ciphertext']! as String,
      );
}

final class StoredConflict {
  const StoredConflict({
    required this.id,
    required this.itemId,
    required this.detectedAt,
    required this.remoteOperation,
    required this.reason,
    this.localOperation,
  });
  final String id, itemId, reason;
  final int detectedAt;
  final EncryptedSyncOperation? localOperation;
  final EncryptedSyncOperation remoteOperation;
}

final class QuarantineRecord {
  const QuarantineRecord({
    required this.objectId,
    required this.detectedAt,
    required this.reason,
    required this.digest,
  });
  final String objectId, reason, digest;
  final int detectedAt;
}

sealed class MergeResult {
  const MergeResult();
}

final class MergeApplied extends MergeResult {
  const MergeApplied();
}

final class MergeDuplicate extends MergeResult {
  const MergeDuplicate();
}

final class MergeConflict extends MergeResult {
  const MergeConflict({required this.itemId, required this.reason});
  final String itemId, reason;
}

/// Storage boundary the engine needs. Implemented by [EncryptedVaultStore].
abstract interface class SyncStorage {
  Future<void> snapshot();
  Future<List<EncryptedSyncOperation>> listPendingOperations();
  Future<void> removePendingOperation(String operationId);
  Future<String?> getSyncCursor();
  Future<void> putSyncCursor(String cursor);
  Future<void> putLastSuccessfulSync(int value);
  Future<void> putConflict(StoredConflict conflict);
  Future<void> quarantine(QuarantineRecord record);
}

/// Cryptographic/merge boundary the engine needs. Implemented by
/// [LocalVaultService]; the engine itself never receives the vault key.
abstract interface class SyncVaultAdapter {
  bool isUnlocked();
  Future<EncryptedSyncOperation> decryptRemoteOperation(Uint8List bytes);
  Future<MergeResult> mergeRemoteOperation(EncryptedSyncOperation operation);
  Future<String> digest(Uint8List bytes);
}

/// Direct Google Drive `appDataFolder` access. Implemented by
/// [GoogleDriveRestClient].
abstract interface class RemoteObjectStore {
  Future<List<String>> listChanges();
  Future<Uint8List> download(String objectId);
  Future<void> upload(String name, Uint8List object);
}

enum SyncStatus { offline, idle, syncing, error }

final class SyncReport {
  const SyncReport({
    required this.status,
    required this.downloaded,
    required this.uploaded,
    required this.quarantined,
    required this.conflicts,
  });
  final SyncStatus status;
  final int downloaded, uploaded, quarantined, conflicts;
}

const _maxRemoteObjectBytes = 1024 * 1024;
String opaqueRemoteObjectId(String operationId) => 'op-$operationId';

String _randomId() {
  final random = Random.secure();
  final bytes = List<int>.generate(16, (_) => random.nextInt(256));
  return bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
}

/// Coordinates a pull-before-push, fail-closed sync cycle. Ported from
/// `chrome-extension/src/services/sync-engine.ts` to keep identical
/// semantics (snapshot before merge, quarantine on invalid remote objects,
/// pending uploads and cursor untouched on failure) across all three
/// XooVault clients. A null [provider] means local-only mode.
final class AndroidSyncEngine {
  AndroidSyncEngine(this.storage, this.vault, this.provider);
  final SyncStorage storage;
  final SyncVaultAdapter vault;
  final RemoteObjectStore? provider;
  var _status = SyncStatus.offline;

  SyncStatus get status => _status;

  Future<SyncReport> sync() async {
    final provider = this.provider;
    if (provider == null) {
      _status = SyncStatus.offline;
      return const SyncReport(
        status: SyncStatus.offline,
        downloaded: 0,
        uploaded: 0,
        quarantined: 0,
        conflicts: 0,
      );
    }
    if (!vault.isUnlocked()) {
      throw StateError('Unlock the vault before synchronizing.');
    }
    _status = SyncStatus.syncing;
    var downloaded = 0, uploaded = 0, quarantined = 0, conflicts = 0;
    try {
      // A snapshot is deliberately taken before an untrusted remote merge.
      await storage.snapshot();
      for (final objectId in await provider.listChanges()) {
        final bytes = await provider.download(objectId);
        if (bytes.length > _maxRemoteObjectBytes) {
          await _quarantine(
            objectId,
            bytes,
            'Remote object exceeds the 1 MiB safety limit.',
          );
          quarantined++;
          continue;
        }
        try {
          final encrypted = await vault.decryptRemoteOperation(bytes);
          final result = await vault.mergeRemoteOperation(encrypted);
          downloaded++;
          if (result is MergeConflict) {
            conflicts++;
            await storage.putConflict(
              StoredConflict(
                id: _randomId(),
                itemId: result.itemId,
                detectedAt: DateTime.now().millisecondsSinceEpoch,
                remoteOperation: encrypted,
                reason: result.reason,
              ),
            );
          }
        } catch (error) {
          await _quarantine(objectId, bytes, error.toString());
          quarantined++;
        }
      }
      // Do not advance the cursor before every downloaded object was handled.
      for (final operation in await storage.listPendingOperations()) {
        await provider.upload(
          opaqueRemoteObjectId(operation.operationId),
          Uint8List.fromList(utf8.encode(jsonEncode(operation.toJson()))),
        );
        await storage.removePendingOperation(operation.operationId);
        uploaded++;
      }
      await storage.putSyncCursor('full-scan-v1');
      await storage.putLastSuccessfulSync(DateTime.now().millisecondsSinceEpoch);
      _status = SyncStatus.idle;
      return SyncReport(
        status: _status,
        downloaded: downloaded,
        uploaded: uploaded,
        quarantined: quarantined,
        conflicts: conflicts,
      );
    } catch (error) {
      // Pending uploads and the prior cursor remain intact, making retry safe.
      _status = SyncStatus.error;
      rethrow;
    }
  }

  Future<void> _quarantine(String objectId, Uint8List bytes, String reason) async {
    await storage.quarantine(
      QuarantineRecord(
        objectId: objectId,
        detectedAt: DateTime.now().millisecondsSinceEpoch,
        reason: reason.length > 240 ? reason.substring(0, 240) : reason,
        digest: await vault.digest(bytes),
      ),
    );
  }
}
