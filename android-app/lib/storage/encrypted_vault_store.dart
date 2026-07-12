import 'dart:convert';
import 'dart:typed_data';

import 'package:path/path.dart';
import 'package:sqflite/sqflite.dart';

/// SQLite stores V1 public envelope fields and ciphertext only. It has no
/// columns for titles, usernames, passwords, notes, URLs, tags, or search data.
final class EncryptedVaultStore {
  EncryptedVaultStore._(this._db);
  final Database _db;

  static Future<EncryptedVaultStore> open() async {
    final db = await openDatabase(join(await getDatabasesPath(), 'vaultbridge-v1.db'), version: 1,
      onCreate: (db, _) async {
        await db.execute('CREATE TABLE header (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)');
        await db.execute('CREATE TABLE envelope (item_id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at INTEGER NOT NULL)');
        await db.execute('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
      });
    return EncryptedVaultStore._(db);
  }

  Future<void> writeHeader(Map<String, Object?> header) => _db.insert('header', {'id': 1, 'payload': jsonEncode(header)}, conflictAlgorithm: ConflictAlgorithm.replace);
  Future<Map<String, Object?>?> readHeader() async {
    final rows = await _db.query('header', where: 'id=1');
    return rows.isEmpty ? null : Map<String, Object?>.from(jsonDecode(rows.single['payload']! as String) as Map);
  }
  Future<void> putEnvelope(String itemId, Map<String, Object?> envelope, int updatedAt) => _db.insert('envelope', {'item_id': itemId, 'payload': jsonEncode(envelope), 'updated_at': updatedAt}, conflictAlgorithm: ConflictAlgorithm.replace);
  Future<List<Map<String, Object?>>> allEnvelopes() async => (await _db.query('envelope')).map((r) => Map<String, Object?>.from(jsonDecode(r['payload']! as String) as Map)).toList();
  Future<void> close() => _db.close();
}

final class EncryptedRecord {
  const EncryptedRecord(this.nonce, this.ciphertext);
  final Uint8List nonce;
  final Uint8List ciphertext;
}
