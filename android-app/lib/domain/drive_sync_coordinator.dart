import 'package:sodium/sodium.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'dart:typed_data';

import 'google_drive_provider.dart';
import 'local_vault_service.dart';
import 'sync_engine.dart';

/// Ties Google Sign-In, the Drive REST client, and the sync engine together
/// behind a small surface the UI can drive: connect once (skippable), then
/// sync after every change.
final class DriveSyncCoordinator {
  DriveSyncCoordinator({required String serverClientId})
    : _auth = serverClientId.isEmpty
          ? null
          : GoogleAuthController(serverClientId: serverClientId);
  final GoogleAuthController? _auth;
  GoogleDriveRestClient? _client;

  GoogleSignInAccount? get account => _auth?.account;

  bool get isConfigured => _auth != null;

  Future<bool> isConnected() async {
    final auth = _auth;
    if (auth == null) return false;
    return auth.isAuthorized();
  }

  /// Must be called from a user interaction (a button press).
  Future<void> connect() async {
    final auth = _auth;
    if (auth == null) {
      throw StateError('Add a Google OAuth client ID in Settings first.');
    }
    await auth.connect();
    _client = GoogleDriveRestClient(auth);
  }

  Future<void> disconnect() async {
    await _auth?.disconnect();
    _client = null;
  }

  Future<void> uploadBootstrap(String firebaseUid, Uint8List bytes) async {
    final auth = _auth;
    if (auth == null || auth.account == null) {
      throw StateError('Google Drive is not connected.');
    }
    await (_client ??= GoogleDriveRestClient(auth)).upload(
      'xoovault-bootstrap-$firebaseUid',
      bytes,
    );
  }

  Future<Uint8List?> downloadBootstrap(String firebaseUid) async {
    final auth = _auth;
    if (auth == null || auth.account == null) {
      throw StateError('Google Drive is not connected.');
    }
    return (_client ??= GoogleDriveRestClient(auth)).downloadNamed(
      'xoovault-bootstrap-$firebaseUid',
    );
  }

  Future<SyncReport> sync({
    required LocalVaultService service,
    required SecureKey vaultKey,
    required String vaultId,
  }) async {
    final auth = _auth;
    if (auth == null || auth.account == null) {
      throw StateError('Google Drive is not connected.');
    }
    final client = _client ??= GoogleDriveRestClient(auth);
    return service.sync(vaultKey: vaultKey, vaultId: vaultId, provider: client);
  }
}
