import 'dart:convert';
import 'dart:typed_data';
import 'package:backend_free_vault_android/crypto/vault_crypto.dart';
import 'package:flutter_test/flutter_test.dart';

Uint8List decode(String value) => Uint8List.fromList(base64Url.decode(base64Url.normalize(value)));
String encode(List<int> value) => base64Url.encode(value).replaceAll('=', '');

void main() {
  test('matches V1 Argon2id, HKDF and XChaCha wrapper vector', () async {
    final crypto = await initializeVaultCrypto();
    const vaultId = '11111111-1111-4111-8111-111111111111';
    final passwordKey = crypto.derivePasswordKey(password: 'correct horse battery staple', salt: decode('MDEyMzQ1Njc4OWFiY2RlZg'));
    expect(encode(passwordKey.extractBytes()), 'lMhvVBq9s9mqv-pZqgOWNUlIPpwLGnkzbna1TO5skX4');
    final recoveryKey = await crypto.deriveRecoveryKey(recoveryKey: decode('ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8'), vaultId: vaultId);
    expect(encode(recoveryKey.extractBytes()), 'h1QIKo8VEdcrejkzshY769exgSYOjB4aOEmr93d5MW0');
    final vaultKey = crypto.sodium.secureCopy(decode('AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8'));
    final encrypted = crypto.encrypt(
      plaintext: vaultKey.extractBytes(), key: passwordKey,
      nonce: decode('MDEyMzQ1Njc4OWFiY2RlZmdoaWprbG1u'),
      aad: crypto.aad({'formatVersion': 1, 'purpose': 'password-wrap', 'vaultId': vaultId}),
    );
    expect(encode(encrypted), 'UiSKgxwdIhtEYIQLZcBoGOqV28HQu3O6R-TqZ2KUP978hbS0Lnfkvft2WS9us4Fu');
    passwordKey.dispose(); recoveryKey.dispose(); vaultKey.dispose();
  }, skip: 'Requires the Android sodium_libs native binary; run as an Android instrumentation/vector test.');
}
