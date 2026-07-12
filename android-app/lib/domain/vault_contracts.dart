/// Platform-neutral vault contract. Its implementation must follow the approved
/// shared Vault Format v1 and never log, persist, or expose plaintext secrets.
abstract interface class VaultService {
  Future<VaultResult<VaultSummary>> createVault(CreateVaultRequest request);
  Future<VaultResult<VaultSummary>> unlock(UnlockRequest request);
  Future<void> lock();
  Future<VaultResult<List<VaultItemSummary>>> search(String query);
}

final class CreateVaultRequest {
  const CreateVaultRequest(this.masterPassword);
  final String masterPassword;
}

final class UnlockRequest {
  const UnlockRequest(this.masterPassword);
  final String masterPassword;
}

final class VaultSummary {
  const VaultSummary(this.vaultId);
  final String vaultId;
}

final class VaultItemSummary {
  const VaultItemSummary(this.itemId, this.itemType);
  final String itemId;
  final VaultItemType itemType;
}

enum VaultItemType { login, secureNote }
enum VaultFailure { notImplemented, locked, invalidInput, authenticationFailed, unsupportedFormat }

sealed class VaultResult<T> {
  const VaultResult();
}
final class VaultSuccess<T> extends VaultResult<T> {
  const VaultSuccess(this.value);
  final T value;
}
final class VaultFailureResult<T> extends VaultResult<T> {
  const VaultFailureResult(this.reason);
  final VaultFailure reason;
}

/// Fails closed; it never simulates a vault or accepts a password.
final class UnconfiguredVaultService implements VaultService {
  @override
  Future<VaultResult<VaultSummary>> createVault(CreateVaultRequest request) async =>
      const VaultFailureResult(VaultFailure.notImplemented);
  @override
  Future<VaultResult<VaultSummary>> unlock(UnlockRequest request) async =>
      const VaultFailureResult(VaultFailure.notImplemented);
  @override
  Future<void> lock() async {}
  @override
  Future<VaultResult<List<VaultItemSummary>>> search(String query) async =>
      const VaultFailureResult(VaultFailure.notImplemented);
}
