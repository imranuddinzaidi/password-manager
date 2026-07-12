import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:google_sign_in/google_sign_in.dart';
import 'package:http/http.dart' as http;

import 'sync_engine.dart';

const driveAppDataScope = 'https://www.googleapis.com/auth/drive.appdata';

/// Wraps Google Sign-In lifecycle for the single scope this app ever
/// requests. Holds no long-lived token itself; every call re-derives a fresh
/// authorization header from the signed-in account.
final class GoogleAuthController {
  GoogleAuthController({required this.serverClientId});

  /// A Web-application-type OAuth client ID. Android's Credential Manager
  /// sign-in flow requires this even though the actual client presented to
  /// Google is identified by package name + signing certificate.
  final String serverClientId;

  GoogleSignInAccount? _account;
  var _initialized = false;

  GoogleSignInAccount? get account => _account;

  Future<void> _ensureInitialized() async {
    if (_initialized) return;
    await GoogleSignIn.instance.initialize(serverClientId: serverClientId);
    _initialized = true;
  }

  /// True once an account is authorized for [driveAppDataScope] without
  /// prompting.
  Future<bool> isAuthorized() async {
    await _ensureInitialized();
    final account = _account ?? await _lightweightSignIn();
    if (account == null) return false;
    final authorization = await account.authorizationClient
        .authorizationForScopes([driveAppDataScope]);
    return authorization != null;
  }

  Future<GoogleSignInAccount?> _lightweightSignIn() async {
    try {
      final account = await GoogleSignIn.instance
          .attemptLightweightAuthentication();
      _account = account;
      return account;
    } catch (_) {
      return null;
    }
  }

  /// Prompts sign-in and scope authorization if needed. Must be called from
  /// a user interaction.
  Future<void> connect() async {
    await _ensureInitialized();
    var account = _account ?? await _lightweightSignIn();
    account ??= await GoogleSignIn.instance.authenticate();
    _account = account;
    await account.authorizationClient.authorizeScopes([driveAppDataScope]);
  }

  Future<void> disconnect() async {
    await _ensureInitialized();
    await GoogleSignIn.instance.disconnect();
    _account = null;
  }
}

/// Direct Google Drive `appDataFolder` adapter. Mirrors the browser
/// extensions' list/download/upload shape so the ported sync engine behaves
/// identically across all three XooVault clients. Only encrypted objects are
/// ever sent; this class has no access to the vault key.
final class GoogleDriveRestClient implements RemoteObjectStore {
  GoogleDriveRestClient(this._auth);
  final GoogleAuthController _auth;

  Future<Map<String, String>> _headers() async {
    final account = _auth.account;
    if (account == null) throw StateError('Google Drive is not connected.');
    final headers = await account.authorizationClient.authorizationHeaders([
      driveAppDataScope,
    ]);
    if (headers == null) {
      throw StateError('Google Drive authorization is missing or expired.');
    }
    return headers;
  }

  @override
  Future<List<String>> listChanges() async {
    final objectIds = <String>[];
    String? pageToken;
    do {
      final query = {
        'spaces': 'appDataFolder',
        'q': 'trashed = false',
        'fields': 'files(id),nextPageToken',
        'pageSize': '1000',
        'pageToken': ?pageToken,
      };
      final response = await http.get(
        Uri.https('www.googleapis.com', '/drive/v3/files', query),
        headers: await _headers(),
      );
      if (response.statusCode != 200) throw _requestFailed();
      final body = jsonDecode(response.body) as Map<String, Object?>;
      for (final file in (body['files'] as List<Object?>?) ?? const []) {
        final id = (file as Map<String, Object?>)['id'];
        if (id is String) objectIds.add(id);
      }
      pageToken = body['nextPageToken'] as String?;
    } while (pageToken != null);
    return objectIds;
  }

  @override
  Future<Uint8List> download(String objectId) async {
    final response = await http.get(
      Uri.https('www.googleapis.com', '/drive/v3/files/$objectId', {
        'alt': 'media',
      }),
      headers: await _headers(),
    );
    if (response.statusCode != 200) throw _requestFailed();
    return response.bodyBytes;
  }

  @override
  Future<void> upload(String name, Uint8List object) async {
    final existingId = await _findExisting(name);
    final boundary = _randomBoundary();
    final metadata = existingId == null
        ? jsonEncode({
            'name': name,
            'parents': ['appDataFolder'],
          })
        : '{}';
    final prefix = utf8.encode(
      '--$boundary\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n$metadata\r\n--$boundary\r\nContent-Type: application/octet-stream\r\n\r\n',
    );
    final suffix = utf8.encode('\r\n--$boundary--\r\n');
    final body = Uint8List(prefix.length + object.length + suffix.length)
      ..setRange(0, prefix.length, prefix)
      ..setRange(prefix.length, prefix.length + object.length, object)
      ..setRange(
        prefix.length + object.length,
        prefix.length + object.length + suffix.length,
        suffix,
      );
    final path = existingId == null
        ? '/upload/drive/v3/files'
        : '/upload/drive/v3/files/$existingId';
    final uri = Uri.https('www.googleapis.com', path, {
      'uploadType': 'multipart',
    });
    final headers = await _headers();
    headers['Content-Type'] = 'multipart/related; boundary=$boundary';
    final response = existingId == null
        ? await http.post(uri, headers: headers, body: body)
        : await http.patch(uri, headers: headers, body: body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw _requestFailed();
    }
  }

  /// Reads a named object from the private Drive app-data folder. Bootstrap
  /// records contain only the authenticated encrypted-vault header.
  Future<Uint8List?> downloadNamed(String name) async {
    final fileId = await _findExisting(name);
    return fileId == null ? null : download(fileId);
  }

  Future<String?> _findExisting(String name) async {
    final escaped = name.replaceAll("'", "\\'");
    final response = await http.get(
      Uri.https('www.googleapis.com', '/drive/v3/files', {
        'spaces': 'appDataFolder',
        'q': "name = '$escaped' and trashed = false",
        'fields': 'files(id)',
      }),
      headers: await _headers(),
    );
    if (response.statusCode != 200) throw _requestFailed();
    final body = jsonDecode(response.body) as Map<String, Object?>;
    final files = (body['files'] as List<Object?>?) ?? const [];
    if (files.isEmpty) return null;
    return (files.first as Map<String, Object?>)['id'] as String?;
  }

  StateError _requestFailed() =>
      StateError('Google Drive request failed without changing local data.');

  String _randomBoundary() {
    final random = Random.secure();
    final bytes = List<int>.generate(16, (_) => random.nextInt(256));
    return 'xoovault-${bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join()}';
  }
}
