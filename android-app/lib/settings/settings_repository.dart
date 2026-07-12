import 'package:shared_preferences/shared_preferences.dart';

/// Non-sensitive preferences only. Never place vault content, passwords, OAuth
/// tokens, recovery keys, or a persistent plaintext search index here.
final class LocalSettings {
  const LocalSettings({
    this.lockOnBackground = true,
    this.clearClipboard = true,
    this.googleServerClientId = '',
    this.onboardingComplete = false,
  });
  final bool lockOnBackground;
  final bool clearClipboard;

  /// A Web-application-type OAuth client ID. Required by Android's
  /// Credential Manager sign-in flow even though the client Google actually
  /// authenticates is identified by package name + signing certificate.
  final String googleServerClientId;
  final bool onboardingComplete;

  LocalSettings copyWith({
    bool? lockOnBackground,
    bool? clearClipboard,
    String? googleServerClientId,
    bool? onboardingComplete,
  }) => LocalSettings(
    lockOnBackground: lockOnBackground ?? this.lockOnBackground,
    clearClipboard: clearClipboard ?? this.clearClipboard,
    googleServerClientId: googleServerClientId ?? this.googleServerClientId,
    onboardingComplete: onboardingComplete ?? this.onboardingComplete,
  );
}

abstract interface class SettingsRepository {
  Future<LocalSettings> load();
  Future<void> save(LocalSettings settings);
}

final class SharedPreferencesSettingsRepository implements SettingsRepository {
  static const _backgroundKey = 'lock_on_background';
  static const _clipboardKey = 'clear_clipboard';
  static const _clientIdKey = 'google_server_client_id';
  static const _onboardingKey = 'onboarding_complete';

  @override
  Future<LocalSettings> load() async {
    final prefs = await SharedPreferences.getInstance();
    return LocalSettings(
      lockOnBackground: prefs.getBool(_backgroundKey) ?? true,
      clearClipboard: prefs.getBool(_clipboardKey) ?? true,
      googleServerClientId: prefs.getString(_clientIdKey) ?? '',
      onboardingComplete: prefs.getBool(_onboardingKey) ?? false,
    );
  }

  @override
  Future<void> save(LocalSettings settings) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_backgroundKey, settings.lockOnBackground);
    await prefs.setBool(_clipboardKey, settings.clearClipboard);
    await prefs.setString(_clientIdKey, settings.googleServerClientId);
    await prefs.setBool(_onboardingKey, settings.onboardingComplete);
  }
}
