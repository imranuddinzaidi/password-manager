/// Safety gates used by future UI/file-picker adapters. Plaintext export is
/// unavailable until recent authentication and explicit confirmation are true.
final class PlaintextExportGate {
  static void requireApproval({required bool recentlyAuthenticated, required bool warningAcknowledged}) {
    if (!recentlyAuthenticated || !warningAcknowledged) {
      throw StateError('Plaintext export requires recent authentication and a warning acknowledgement.');
    }
  }
  static String csvCell(String value) => value.startsWith(RegExp(r'[=+\-@]')) ? "'$value" : value;
}

final class ImportLimits {
  static const maxBytes = 10 * 1024 * 1024;
  static void validateSize(int bytes) { if (bytes > maxBytes) throw ArgumentError('Import exceeds 10 MiB limit.'); }
}
