import 'package:shared_preferences/shared_preferences.dart';

/// Non-sensitive preferences only. Never place vault content, passwords, OAuth
/// tokens, recovery keys, or a persistent plaintext search index here.
final class LocalSettings {
  const LocalSettings({this.lockOnBackground = true, this.clearClipboard = true});
  final bool lockOnBackground;
  final bool clearClipboard;

  LocalSettings copyWith({bool? lockOnBackground, bool? clearClipboard}) => LocalSettings(
    lockOnBackground: lockOnBackground ?? this.lockOnBackground,
    clearClipboard: clearClipboard ?? this.clearClipboard,
  );
}

abstract interface class SettingsRepository {
  Future<LocalSettings> load();
  Future<void> save(LocalSettings settings);
}

final class SharedPreferencesSettingsRepository implements SettingsRepository {
  static const _backgroundKey = 'lock_on_background';
  static const _clipboardKey = 'clear_clipboard';

  @override
  Future<LocalSettings> load() async {
    final prefs = await SharedPreferences.getInstance();
    return LocalSettings(
      lockOnBackground: prefs.getBool(_backgroundKey) ?? true,
      clearClipboard: prefs.getBool(_clipboardKey) ?? true,
    );
  }

  @override
  Future<void> save(LocalSettings settings) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_backgroundKey, settings.lockOnBackground);
    await prefs.setBool(_clipboardKey, settings.clearClipboard);
  }
}
