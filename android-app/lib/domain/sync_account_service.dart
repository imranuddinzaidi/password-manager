import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';

/// Firebase identity and non-secret sync-profile metadata.
///
/// This service never receives a vault master password or vault key. Drive
/// contents remain encrypted and are accessed separately through Google OAuth.
final class SyncAccountService {
  SyncAccountService({FirebaseAuth? auth, FirebaseFirestore? firestore})
    : _auth = auth ?? FirebaseAuth.instance,
      _firestore = firestore ?? FirebaseFirestore.instance;

  final FirebaseAuth _auth;
  final FirebaseFirestore _firestore;

  User? get currentUser => _auth.currentUser;

  Future<SyncProfile> signUp({
    required String username,
    required String email,
    required String accountPassword,
  }) async {
    final normalizedUsername = normalizeUsername(username);
    final credential = await _auth.createUserWithEmailAndPassword(
      email: email.trim(),
      password: accountPassword,
    );
    final user = credential.user;
    if (user == null) throw StateError('Firebase did not create an account.');

    try {
      return await _reserveUsername(
        uid: user.uid,
        username: normalizedUsername,
        email: user.email ?? email.trim(),
      );
    } catch (_) {
      // Do not leave an account that cannot own its requested username.
      await user.delete();
      rethrow;
    }
  }

  Future<SyncProfile> signIn({
    required String email,
    required String accountPassword,
  }) async {
    final credential = await _auth.signInWithEmailAndPassword(
      email: email.trim(),
      password: accountPassword,
    );
    final user = credential.user;
    if (user == null) throw StateError('Firebase did not sign in the account.');
    return _readProfile(user.uid);
  }

  Future<SyncProfile> currentProfile() {
    final user = currentUser;
    if (user == null) throw StateError('No sync account is signed in.');
    return _readProfile(user.uid);
  }

  Future<SyncProfile> linkDriveAccount({
    required String driveAccountId,
    required String driveEmail,
    required String vaultId,
  }) async {
    final user = currentUser;
    if (user == null) throw StateError('No sync account is signed in.');
    final profileRef = _firestore.collection('profiles').doc(user.uid);
    return _firestore.runTransaction((transaction) async {
      final snapshot = await transaction.get(profileRef);
      if (!snapshot.exists) throw StateError('Sync profile does not exist.');
      final profile = SyncProfile.fromJson(snapshot.data()!);
      if (profile.driveAccountId != null &&
          profile.driveAccountId != driveAccountId) {
        throw StateError('A different Google Drive account is already linked.');
      }
      final linked = profile.copyWith(
        driveAccountId: driveAccountId,
        driveEmail: driveEmail,
        vaultId: vaultId,
      );
      transaction.set(profileRef, linked.toJson(), SetOptions(merge: true));
      return linked;
    });
  }

  Future<void> signOut() => _auth.signOut();

  Future<SyncProfile> _reserveUsername({
    required String uid,
    required String username,
    required String email,
  }) async {
    final usernameRef = _firestore.collection('usernames').doc(username);
    final profileRef = _firestore.collection('profiles').doc(uid);
    final profile = SyncProfile(uid: uid, username: username, email: email);
    return _firestore.runTransaction((transaction) async {
      if ((await transaction.get(usernameRef)).exists) {
        throw StateError('That username is already in use.');
      }
      transaction.set(usernameRef, {
        'uid': uid,
        'createdAt': FieldValue.serverTimestamp(),
      });
      transaction.set(profileRef, profile.toJson());
      return profile;
    });
  }

  Future<SyncProfile> _readProfile(String uid) async {
    final snapshot = await _firestore.collection('profiles').doc(uid).get();
    if (!snapshot.exists) throw StateError('Sync profile does not exist.');
    return SyncProfile.fromJson(snapshot.data()!);
  }

  static String normalizeUsername(String value) {
    final username = value.trim().toLowerCase();
    if (!RegExp(r'^[a-z0-9][a-z0-9_.-]{2,31}$').hasMatch(username)) {
      throw ArgumentError(
        'Username must be 3–32 characters: letters, numbers, dot, dash, or underscore.',
      );
    }
    return username;
  }
}

final class SyncProfile {
  const SyncProfile({
    required this.uid,
    required this.username,
    required this.email,
    this.driveAccountId,
    this.driveEmail,
    this.vaultId,
  });

  final String uid;
  final String username;
  final String email;
  final String? driveAccountId;
  final String? driveEmail;
  final String? vaultId;

  SyncProfile copyWith({
    String? driveAccountId,
    String? driveEmail,
    String? vaultId,
  }) => SyncProfile(
    uid: uid,
    username: username,
    email: email,
    driveAccountId: driveAccountId ?? this.driveAccountId,
    driveEmail: driveEmail ?? this.driveEmail,
    vaultId: vaultId ?? this.vaultId,
  );

  Map<String, Object?> toJson() => {
    'uid': uid,
    'username': username,
    'email': email,
    if (driveAccountId != null) 'driveAccountId': driveAccountId,
    if (driveEmail != null) 'driveEmail': driveEmail,
    if (vaultId != null) 'vaultId': vaultId,
  };

  factory SyncProfile.fromJson(Map<String, dynamic> json) => SyncProfile(
    uid: json['uid']! as String,
    username: json['username']! as String,
    email: json['email']! as String,
    driveAccountId: json['driveAccountId'] as String?,
    driveEmail: json['driveEmail'] as String?,
    vaultId: json['vaultId'] as String?,
  );
}
