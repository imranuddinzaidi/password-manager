/// Integration boundary for shared-core/schemas/encrypted-item-envelope.schema.json.
/// Full JSON-schema validation is intentionally deferred until that shared contract
/// has completed the required coordinator/security review.
abstract final class VaultFormat {
  static const formatIdentifier = 'backend-free-vault';
  static const version1 = 1;
  static const xchacha20Poly1305NonceBytes = 24;
}

final class EncryptedItemEnvelopeMetadata {
  const EncryptedItemEnvelopeMetadata({
    required this.formatVersion,
    required this.vaultId,
    required this.itemId,
    required this.itemType,
    required this.revision,
    required this.deviceId,
    required this.nonceBase64,
    required this.ciphertextBase64,
  });
  final int formatVersion;
  final String vaultId;
  final String itemId;
  final String itemType;
  final int revision;
  final String deviceId;
  final String nonceBase64;
  final String ciphertextBase64;
}

sealed class ValidationResult { const ValidationResult(); }
final class ValidEnvelope extends ValidationResult { const ValidEnvelope(); }
final class InvalidEnvelope extends ValidationResult {
  const InvalidEnvelope(this.safeReason);
  final String safeReason;
}

abstract final class VaultEnvelopeValidator {
  static ValidationResult validate(EncryptedItemEnvelopeMetadata metadata) {
    if (metadata.formatVersion != VaultFormat.version1) return const InvalidEnvelope('Unsupported vault format');
    if (metadata.vaultId.isEmpty || metadata.itemId.isEmpty || metadata.deviceId.isEmpty) {
      return const InvalidEnvelope('Required metadata is missing');
    }
    if (!{'login', 'secureNote', 'tombstone'}.contains(metadata.itemType)) {
      return const InvalidEnvelope('Unknown item type');
    }
    if (metadata.revision < 1) return const InvalidEnvelope('Revision must be positive');
    if (metadata.nonceBase64.isEmpty || metadata.ciphertextBase64.isEmpty) {
      return const InvalidEnvelope('Encrypted payload is missing');
    }
    return const ValidEnvelope();
  }
}
