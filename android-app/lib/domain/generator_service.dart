import 'package:sodium/sodium_sumo.dart';

final class GeneratorService {
  GeneratorService(this.sodium);
  final SodiumSumo sodium;
  static const _upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  static const _lower = 'abcdefghijkmnopqrstuvwxyz';
  static const _digits = '23456789';
  static const _symbols = '!@#%+=?';
  String password({int length = 20, bool symbols = true}) {
    if (length < 12) throw ArgumentError.value(length, 'length', 'must be at least 12');
    final alphabet = _upper + _lower + _digits + (symbols ? _symbols : '');
    final bytes = sodium.randombytes.buf(length);
    return String.fromCharCodes(bytes.map((b) => alphabet.codeUnitAt(b % alphabet.length)));
  }
  String passphrase({int words = 4, String separator = '-'}) {
    const list = ['amber','bamboo','cobalt','dawn','ember','forest','glacier','harbor','indigo','juniper','kindle','lantern'];
    final random = sodium.randombytes.buf(words);
    return random.map((b) => list[b % list.length]).join(separator);
  }
}
