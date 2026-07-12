import 'dart:convert';
import 'dart:typed_data';

import 'package:path/path.dart';
import 'package:sqflite/sqflite.dart';

import '../domain/sync_engine.dart';

/// SQLite stores V1 public envelope fields and ciphertext only. It has no
/// columns for titles, usernames, passwords, notes, URLs, tags, or search data.
final class EncryptedVaultStore implements SyncStorage {
  EncryptedVaultStore._(this._db);
  final Database _db;

  static Future<EncryptedVaultStore> open() async {
    final db = await openDatabase(
      join(await getDatabasesPath(), 'xoovault-v1.db'),
      version: 2,
      onCreate: (db, _) async {
        await _createV1Tables(db);
        await _createV2Tables(db);
      },
      onUpgrade: (db, oldVersion, newVersion) async {
        if (oldVersion < 2) await _createV2Tables(db);
      },
    );
    return EncryptedVaultStore._(db);
  }

  static Future<void> _createV1Tables(Database db) async {
    await db.execute('CREATE TABLE header (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)');
    await db.execute('CREATE TABLE envelope (item_id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at INTEGER NOT NULL)');
    await db.execute('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  }

  static Future<void> _createV2Tables(Database db) async {
    await db.execute('CREATE TABLE pending_operations (operation_id TEXT PRIMARY KEY, payload TEXT NOT NULL)');
    await db.execute('CREATE TABLE conflicts (id TEXT PRIMARY KEY, item_id TEXT NOT NULL, detected_at INTEGER NOT NULL, payload TEXT NOT NULL)');
    await db.execute('CREATE TABLE quarantine (object_id TEXT PRIMARY KEY, detected_at INTEGER NOT NULL, payload TEXT NOT NULL)');
    await db.execute('CREATE TABLE snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at INTEGER NOT NULL, payload TEXT NOT NULL)');
  }

  Future<void> writeHeader(Map<String, Object?> header) => _db.insert('header', {'id': 1, 'payload': jsonEncode(header)}, conflictAlgorithm: ConflictAlgorithm.replace);
  Future<Map<String, Object?>?> readHeader() async {
    final rows = await _db.query('header', where: 'id=1');
    return rows.isEmpty ? null : Map<String, Object?>.from(jsonDecode(rows.single['payload']! as String) as Map);
  }
  Future<void> putEnvelope(String itemId, Map<String, Object?> envelope, int updatedAt) => _db.insert('envelope', {'item_id': itemId, 'payload': jsonEncode(envelope), 'updated_at': updatedAt}, conflictAlgorithm: ConflictAlgorithm.replace);
  Future<Map<String, Object?>?> getEnvelope(String itemId) async {
    final rows = await _db.query('envelope', where: 'item_id=?', whereArgs: [itemId]);
    return rows.isEmpty ? null : Map<String, Object?>.from(jsonDecode(rows.single['payload']! as String) as Map);
  }
  Future<void> deleteEnvelope(String itemId) => _db.delete('envelope', where: 'item_id=?', whereArgs: [itemId]);
  Future<List<Map<String, Object?>>> allEnvelopes() async => (await _db.query('envelope')).map((r) => Map<String, Object?>.from(jsonDecode(r['payload']! as String) as Map)).toList();
  Future<String?> getDeviceId() async {
    final rows = await _db.query('settings', where: 'key=?', whereArgs: ['deviceId']);
    return rows.isEmpty ? null : rows.single['value'] as String;
  }
  Future<void> putDeviceId(String deviceId) => _db.insert('settings', {'key': 'deviceId', 'value': deviceId}, conflictAlgorithm: ConflictAlgorithm.replace);

  Future<int?> getDeviceCounter() async {
    final rows = await _db.query('settings', where: 'key=?', whereArgs: ['deviceCounter']);
    return rows.isEmpty ? null : int.parse(rows.single['value']! as String);
  }
  Future<void> putDeviceCounter(int value) => _db.insert('settings', {'key': 'deviceCounter', 'value': '$value'}, conflictAlgorithm: ConflictAlgorithm.replace);

  Future<void> queueOperation(EncryptedSyncOperation operation) => _db.insert(
    'pending_operations',
    {'operation_id': operation.operationId, 'payload': jsonEncode(operation.toJson())},
    conflictAlgorithm: ConflictAlgorithm.replace,
  );

  @override
  Future<List<EncryptedSyncOperation>> listPendingOperations() async => (await _db.query(
    'pending_operations',
  )).map((row) => EncryptedSyncOperation.fromJson(Map<String, Object?>.from(jsonDecode(row['payload']! as String) as Map))).toList();

  @override
  Future<void> removePendingOperation(String operationId) => _db.delete('pending_operations', where: 'operation_id=?', whereArgs: [operationId]);

  @override
  Future<String?> getSyncCursor() async {
    final rows = await _db.query('settings', where: 'key=?', whereArgs: ['syncCursor']);
    return rows.isEmpty ? null : rows.single['value'] as String;
  }

  @override
  Future<void> putSyncCursor(String cursor) => _db.insert('settings', {'key': 'syncCursor', 'value': cursor}, conflictAlgorithm: ConflictAlgorithm.replace);

  @override
  Future<void> putLastSuccessfulSync(int value) => _db.insert('settings', {'key': 'lastSuccessfulSync', 'value': '$value'}, conflictAlgorithm: ConflictAlgorithm.replace);

  Future<int?> getLastSuccessfulSync() async {
    final rows = await _db.query('settings', where: 'key=?', whereArgs: ['lastSuccessfulSync']);
    return rows.isEmpty ? null : int.parse(rows.single['value']! as String);
  }

  @override
  Future<void> putConflict(StoredConflict conflict) => _db.insert('conflicts', {
    'id': conflict.id,
    'item_id': conflict.itemId,
    'detected_at': conflict.detectedAt,
    'payload': jsonEncode({
      'reason': conflict.reason,
      'localOperation': conflict.localOperation?.toJson(),
      'remoteOperation': conflict.remoteOperation.toJson(),
    }),
  }, conflictAlgorithm: ConflictAlgorithm.replace);

  @override
  Future<void> quarantine(QuarantineRecord record) => _db.insert('quarantine', {
    'object_id': record.objectId,
    'detected_at': record.detectedAt,
    'payload': jsonEncode({'reason': record.reason, 'digest': record.digest}),
  }, conflictAlgorithm: ConflictAlgorithm.replace);

  @override
  Future<void> snapshot() async {
    final header = await readHeader();
    final envelopes = await allEnvelopes();
    final pending = await listPendingOperations();
    await _db.insert('snapshots', {
      'created_at': DateTime.now().millisecondsSinceEpoch,
      'payload': jsonEncode({
        'header': header,
        'envelopes': envelopes,
        'pendingOperations': pending.map((operation) => operation.toJson()).toList(),
      }),
    });
  }

  Future<void> close() => _db.close();
}

final class EncryptedRecord {
  const EncryptedRecord(this.nonce, this.ciphertext);
  final Uint8List nonce;
  final Uint8List ciphertext;
}
