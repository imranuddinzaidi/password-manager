import 'package:sodium/sodium.dart';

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
