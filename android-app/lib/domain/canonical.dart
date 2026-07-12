import 'dart:convert';

/// V1 canonical JSON: recursively sorted keys, no whitespace, safe-integer
/// numbers only. Must match the browser clients' `canonicalJson` byte for
/// byte so cross-client content hashes agree on identical decoded data.
String canonicalJson(Object? value) {
  if (value == null) return 'null';
  if (value is String) return jsonEncode(value);
  if (value is bool) return value ? 'true' : 'false';
  if (value is int) return value.toString();
  if (value is List) return '[${value.map(canonicalJson).join(',')}]';
  if (value is Map) {
    final map = Map<String, Object?>.from(value);
    final keys = map.keys.toList()..sort();
    return '{${keys.map((key) => '${jsonEncode(key)}:${canonicalJson(map[key])}').join(',')}}';
  }
  throw ArgumentError('Unsupported canonical JSON value.');
}
