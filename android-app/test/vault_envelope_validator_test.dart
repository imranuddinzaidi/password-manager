import 'package:backend_free_vault_android/schema/vault_envelope_validator.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const valid = EncryptedItemEnvelopeMetadata(
    formatVersion: 1, vaultId: 'vault-test', itemId: 'item-test', itemType: 'login',
    revision: 1, deviceId: 'device-test', nonceBase64: 'bm9uY2U', ciphertextBase64: 'Y2lwaGVydGV4dA',
  );

  test('version one envelope metadata is accepted', () {
    expect(VaultEnvelopeValidator.validate(valid), isA<ValidEnvelope>());
  });

  test('future version is rejected safely', () {
    final result = VaultEnvelopeValidator.validate(
      const EncryptedItemEnvelopeMetadata(
        formatVersion: 2, vaultId: 'vault-test', itemId: 'item-test', itemType: 'login',
        revision: 1, deviceId: 'device-test', nonceBase64: 'bm9uY2U', ciphertextBase64: 'Y2lwaGVydGV4dA',
      ),
    );
    expect(result, isA<InvalidEnvelope>());
    expect((result as InvalidEnvelope).safeReason, 'Unsupported vault format');
  });

  test('missing encrypted payload is rejected', () {
    expect(VaultEnvelopeValidator.validate(
      const EncryptedItemEnvelopeMetadata(
        formatVersion: 1, vaultId: 'vault-test', itemId: 'item-test', itemType: 'login',
        revision: 1, deviceId: 'device-test', nonceBase64: 'bm9uY2U', ciphertextBase64: '',
      ),
    ), isA<InvalidEnvelope>());
  });
}
