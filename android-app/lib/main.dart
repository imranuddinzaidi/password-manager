import 'package:flutter/material.dart';

import 'schema/vault_envelope_validator.dart';
import 'settings/settings_repository.dart';
import 'crypto/vault_crypto.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Fail at launch rather than silently falling back to a weaker crypto provider.
  await initializeVaultCrypto();
  runApp(const BackendFreeVaultApp());
}

class BackendFreeVaultApp extends StatefulWidget {
  const BackendFreeVaultApp({super.key});

  @override
  State<BackendFreeVaultApp> createState() => _BackendFreeVaultAppState();
}

class _BackendFreeVaultAppState extends State<BackendFreeVaultApp> {
  final SettingsRepository _settingsRepository = SharedPreferencesSettingsRepository();
  LocalSettings _settings = const LocalSettings();
  var _selectedIndex = 0;

  @override
  void initState() {
    super.initState();
    _loadSettings();
  }

  Future<void> _loadSettings() async {
    final settings = await _settingsRepository.load();
    if (mounted) setState(() => _settings = settings);
  }

  Future<void> _updateSettings(LocalSettings value) async {
    setState(() => _settings = value);
    await _settingsRepository.save(value);
  }

  @override
  Widget build(BuildContext context) {
    final pages = <Widget>[
      const _WelcomePage(),
      const _ItemsPage(),
      const _GeneratorPage(),
      _SettingsPage(settings: _settings, onChanged: _updateSettings),
      const _TestRunnerPage(),
    ];
    return MaterialApp(
      title: 'Backend-Free Vault',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(colorScheme: ColorScheme.fromSeed(seedColor: Colors.indigo), useMaterial3: true),
      home: Scaffold(
        appBar: AppBar(title: const Text('Backend-Free Vault')),
        body: SafeArea(child: pages[_selectedIndex]),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _selectedIndex,
          onDestinationSelected: (index) => setState(() => _selectedIndex = index),
          destinations: const [
            NavigationDestination(icon: Icon(Icons.warning_amber_outlined), label: 'Welcome'),
            NavigationDestination(icon: Icon(Icons.list_alt), label: 'Items'),
            NavigationDestination(icon: Icon(Icons.password), label: 'Generator'),
            NavigationDestination(icon: Icon(Icons.settings), label: 'Settings'),
            NavigationDestination(icon: Icon(Icons.rule), label: 'Tests'),
          ],
        ),
      ),
    );
  }
}

class _Page extends StatelessWidget {
  const _Page({required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(20),
    children: children.map((child) => Padding(padding: const EdgeInsets.only(bottom: 16), child: child)).toList(),
  );
}

class _WelcomePage extends StatelessWidget {
  const _WelcomePage();
  @override
  Widget build(BuildContext context) => _Page(children: [
    Semantics(
      label: 'Experimental security warning',
      child: Card(child: Padding(padding: EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Experimental — do not store real credentials', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
        SizedBox(height: 8),
        Text('This build has not received independent cryptographic, Android, or penetration-testing review. It is not production-ready.'),
      ]))),
    ),
    Text('Local-first password manager skeleton', style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
    Text('Vault creation, encryption, recovery, import/export, Google Drive sync, biometric unlock, and autofill are not implemented yet.'),
  ]);
}

class _ItemsPage extends StatelessWidget {
  const _ItemsPage();
  @override
  Widget build(BuildContext context) => _Page(children: const [
    Text('All items', style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
    Text('Vault is locked. No encrypted local vault implementation exists in this skeleton.'),
    Divider(),
    Text('Future navigation: Logins · Secure notes · Favorites · Tags · Search · Import/Export · Sync status'),
  ]);
}

class _GeneratorPage extends StatelessWidget {
  const _GeneratorPage();
  @override
  Widget build(BuildContext context) => _Page(children: const [
    Text('Password and passphrase generator', style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
    Text('Unavailable until it uses cryptographically secure OS randomness and encrypted local history storage.'),
  ]);
}

class _SettingsPage extends StatelessWidget {
  const _SettingsPage({required this.settings, required this.onChanged});
  final LocalSettings settings;
  final ValueChanged<LocalSettings> onChanged;
  @override
  Widget build(BuildContext context) => _Page(children: [
    const Text('Local settings', style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
    const Text('Only non-sensitive preferences are stored. Vault data must never be stored in SharedPreferences.'),
    SwitchListTile(
      title: const Text('Lock when app enters background'),
      subtitle: const Text('Selected by default; enforcement awaits vault implementation.'),
      value: settings.lockOnBackground,
      onChanged: (value) => onChanged(settings.copyWith(lockOnBackground: value)),
    ),
    SwitchListTile(
      title: const Text('Clear copied secrets'),
      subtitle: const Text('Selected by default; clipboard support is pending.'),
      value: settings.clearClipboard,
      onChanged: (value) => onChanged(settings.copyWith(clearClipboard: value)),
    ),
  ]);
}

class _TestRunnerPage extends StatelessWidget {
  const _TestRunnerPage();
  @override
  Widget build(BuildContext context) {
    const metadata = EncryptedItemEnvelopeMetadata(
      formatVersion: 1, vaultId: 'test-vault', itemId: 'test-item', itemType: 'login',
      revision: 1, deviceId: 'test-device', nonceBase64: 'bm9uY2U', ciphertextBase64: 'Y2lwaGVydGV4dA',
    );
    final result = VaultEnvelopeValidator.validate(metadata);
    final status = switch (result) {
      ValidEnvelope() => 'PASS — Version 1 envelope metadata is accepted',
      InvalidEnvelope(:final safeReason) => 'FAIL — $safeReason',
    };
    return _Page(children: [
      const Text('Local test runner', style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
      const Text('Runs safe metadata checks only. It does not decrypt data or claim interoperability.'),
      Card(child: Padding(padding: const EdgeInsets.all(16), child: Text(status))),
      const Text('Run the complete unit test suite with: flutter test'),
    ]);
  }
}
