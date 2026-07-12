/// Direct encrypted-object sync boundary. It must never route user data through
/// a developer backend; the first provider will be a reviewed Google Drive adapter.
abstract interface class SyncProvider {
  Future<SyncState> authorizationState();
  Future<SyncState> sync();
}

sealed class SyncState {
  const SyncState();
}
final class SyncDisabled extends SyncState { const SyncDisabled(); }
final class SyncNotAuthorized extends SyncState { const SyncNotAuthorized(); }
final class SyncReady extends SyncState { const SyncReady(); }
final class SyncFailed extends SyncState {
  const SyncFailed(this.safeMessage);
  final String safeMessage;
}

final class DisabledSyncProvider implements SyncProvider {
  @override
  Future<SyncState> authorizationState() async => const SyncDisabled();
  @override
  Future<SyncState> sync() async => const SyncDisabled();
}
