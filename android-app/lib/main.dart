import 'dart:convert';
import 'dart:typed_data';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:sodium/sodium.dart';

import 'crypto/vault_crypto.dart';
import 'domain/drive_sync_coordinator.dart';
import 'domain/local_vault_service.dart';
import 'domain/sync_account_service.dart';
import 'domain/vault_models.dart';
import 'onboarding/onboarding_carousel.dart';
import 'settings/settings_repository.dart';
import 'storage/encrypted_vault_store.dart';

const _googleDriveServerClientId =
    '209691378062-kkuc5a35imu70k2s6cngghs9tkrcc6ve.apps.googleusercontent.com';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp();
  // Fail closed if the pinned crypto provider is unavailable.
  final crypto = await initializeVaultCrypto();
  final store = await EncryptedVaultStore.open();
  runApp(XooVaultApp(vaultService: LocalVaultService(crypto, store)));
}

/// The optional service keeps widget-only tests independent from native sodium
/// assets. Production always supplies it from [main].
class XooVaultApp extends StatefulWidget {
  const XooVaultApp({super.key, this.vaultService});
  final LocalVaultService? vaultService;

  @override
  State<XooVaultApp> createState() => _XooVaultAppState();
}

class _XooVaultAppState extends State<XooVaultApp>
    with WidgetsBindingObserver {
  final SettingsRepository _settingsRepository =
      SharedPreferencesSettingsRepository();
  LocalSettings _settings = const LocalSettings();
  _VaultDestination _destination = _VaultDestination.vault;
  SecureKey? _unlockedVaultKey;
  String? _unlockedVaultId;
  DriveSyncCoordinator? _cachedDriveSync;
  String? _cachedDriveSyncClientId;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadSettings();
  }

  /// Recreated only when the configured client ID actually changes, so a
  /// live Google Sign-In session survives unrelated settings/rebuilds.
  DriveSyncCoordinator? get _driveSync {
    if (_cachedDriveSyncClientId != _googleDriveServerClientId) {
      _cachedDriveSync = DriveSyncCoordinator(
        serverClientId: _googleDriveServerClientId,
      );
      _cachedDriveSyncClientId = _googleDriveServerClientId;
    }
    return _cachedDriveSync;
  }

  Future<void> _loadSettings() async {
    final settings = await _settingsRepository.load();
    if (mounted) setState(() => _settings = settings);
  }

  Future<void> _updateSettings(LocalSettings value) async {
    setState(() => _settings = value);
    await _settingsRepository.save(value);
  }

  void _unlock(SecureKey key, String vaultId) {
    _unlockedVaultKey?.dispose();
    setState(() {
      _unlockedVaultKey = key;
      _unlockedVaultId = vaultId;
    });
  }

  void _lock() {
    _unlockedVaultKey?.dispose();
    setState(() {
      _unlockedVaultKey = null;
      _unlockedVaultId = null;
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (_settings.lockOnBackground && state != AppLifecycleState.resumed) {
      _lock();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _unlockedVaultKey?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'XooVault',
      debugShowCheckedModeBanner: false,
      theme: _vaultTheme(),
      home: _settings.onboardingComplete
          ? _VaultShell(
              destination: _destination,
              vaultService: widget.vaultService,
              unlockedVaultId: _unlockedVaultId,
              unlockedVaultKey: _unlockedVaultKey,
              driveSync: _driveSync,
              onUnlocked: _unlock,
              onLock: _lock,
              settings: _settings,
              onDestinationChanged: (value) =>
                  setState(() => _destination = value),
              onSettingsChanged: _updateSettings,
            )
          : OnboardingCarousel(
              onFinished: () =>
                  _updateSettings(_settings.copyWith(onboardingComplete: true)),
            ),
    );
  }
}

ThemeData _vaultTheme() {
  const ink = Color(0xFF07111F);
  const sapphire = Color(0xFF78A7FF);
  const teal = Color(0xFF58D7C3);
  final scheme =
      ColorScheme.fromSeed(
        seedColor: sapphire,
        brightness: Brightness.dark,
      ).copyWith(
        primary: sapphire,
        secondary: teal,
        surface: const Color(0xFF0C192B),
        surfaceContainerHighest: const Color(0xFF162841),
        onSurface: const Color(0xFFE7EEF9),
        onSurfaceVariant: const Color(0xFFB5C5DB),
        outline: const Color(0xFF6F829C),
        error: const Color(0xFFFFB4AB),
      );

  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: ink,
    appBarTheme: const AppBarThemeData(
      backgroundColor: ink,
      foregroundColor: Color(0xFFE7EEF9),
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      centerTitle: false,
    ),
    cardTheme: CardThemeData(
      color: scheme.surface,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: scheme.outlineVariant.withValues(alpha: 0.55)),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      height: 80,
      backgroundColor: const Color(0xFF0A1626),
      indicatorColor: sapphire.withValues(alpha: 0.22),
      labelTextStyle: WidgetStatePropertyAll(
        TextStyle(color: scheme.onSurfaceVariant, fontWeight: FontWeight.w600),
      ),
    ),
    navigationRailTheme: NavigationRailThemeData(
      backgroundColor: const Color(0xFF0A1626),
      indicatorColor: sapphire.withValues(alpha: 0.22),
      selectedIconTheme: IconThemeData(color: scheme.primary),
      selectedLabelTextStyle: TextStyle(
        color: scheme.onSurface,
        fontWeight: FontWeight.w700,
      ),
    ),
    inputDecorationTheme: InputDecorationThemeData(
      filled: true,
      fillColor: const Color(0xFF0A1626),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 18),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: scheme.outline),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: scheme.outline),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: scheme.primary, width: 2),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, 52),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: const TextStyle(fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, 52),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
        textStyle: const TextStyle(fontWeight: FontWeight.w700),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
    ),
    dividerTheme: DividerThemeData(
      color: scheme.outlineVariant.withValues(alpha: .6),
    ),
  );
}

enum _VaultDestination { vault, generator, transfer, settings }

extension on _VaultDestination {
  String get label => switch (this) {
    _VaultDestination.vault => 'Vault',
    _VaultDestination.generator => 'Generator',
    _VaultDestination.transfer => 'Transfer',
    _VaultDestination.settings => 'Settings',
  };

  IconData get icon => switch (this) {
    _VaultDestination.vault => Icons.shield_outlined,
    _VaultDestination.generator => Icons.key_outlined,
    _VaultDestination.transfer => Icons.swap_horiz_rounded,
    _VaultDestination.settings => Icons.tune_rounded,
  };

  IconData get selectedIcon => switch (this) {
    _VaultDestination.vault => Icons.shield,
    _VaultDestination.generator => Icons.key,
    _VaultDestination.transfer => Icons.swap_horiz,
    _VaultDestination.settings => Icons.tune,
  };
}

class _VaultShell extends StatelessWidget {
  const _VaultShell({
    required this.destination,
    required this.vaultService,
    required this.unlockedVaultId,
    required this.unlockedVaultKey,
    required this.driveSync,
    required this.onUnlocked,
    required this.onLock,
    required this.settings,
    required this.onDestinationChanged,
    required this.onSettingsChanged,
  });

  final _VaultDestination destination;
  final LocalVaultService? vaultService;
  final String? unlockedVaultId;
  final SecureKey? unlockedVaultKey;
  final DriveSyncCoordinator? driveSync;
  final void Function(SecureKey key, String vaultId) onUnlocked;
  final VoidCallback onLock;
  final LocalSettings settings;
  final ValueChanged<_VaultDestination> onDestinationChanged;
  final ValueChanged<LocalSettings> onSettingsChanged;

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 760;
    final pages = <_VaultDestination, Widget>{
      _VaultDestination.vault: _VaultPage(
        vaultService: vaultService,
        unlockedVaultId: unlockedVaultId,
        unlockedVaultKey: unlockedVaultKey,
        driveSync: driveSync,
        onUnlocked: onUnlocked,
        onLock: onLock,
      ),
      _VaultDestination.generator: const _GeneratorPage(),
      _VaultDestination.transfer: const _TransferPage(),
      _VaultDestination.settings: _SettingsPage(
        settings: settings,
        onChanged: onSettingsChanged,
        vaultService: vaultService,
        unlockedVaultId: unlockedVaultId,
        unlockedVaultKey: unlockedVaultKey,
        driveSync: driveSync,
      ),
    };

    final page = AnimatedSwitcher(
      duration: _motionDuration(context),
      switchInCurve: Curves.easeOutCubic,
      switchOutCurve: Curves.easeInCubic,
      transitionBuilder: (child, animation) => FadeTransition(
        opacity: animation,
        child: SlideTransition(
          position: animation.drive(
            Tween(begin: const Offset(.012, 0), end: Offset.zero),
          ),
          child: child,
        ),
      ),
      child: KeyedSubtree(
        key: ValueKey(destination),
        child: pages[destination]!,
      ),
    );

    return Scaffold(
      appBar: AppBar(
        titleSpacing: wide ? 28 : 20,
        title: const _BrandLockup(),
        actions: const [
          Padding(padding: EdgeInsets.only(right: 16), child: _ReviewChip()),
        ],
      ),
      body: SafeArea(
        top: false,
        child: wide
            ? Row(
                children: [
                  _DesktopRail(
                    selected: destination,
                    onSelected: onDestinationChanged,
                  ),
                  const VerticalDivider(width: 1),
                  Expanded(child: page),
                ],
              )
            : page,
      ),
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              selectedIndex: destination.index,
              onDestinationSelected: (index) =>
                  onDestinationChanged(_VaultDestination.values[index]),
              destinations: _VaultDestination.values
                  .map(
                    (value) => NavigationDestination(
                      icon: Icon(value.icon),
                      selectedIcon: Icon(value.selectedIcon),
                      label: value.label,
                    ),
                  )
                  .toList(growable: false),
            ),
    );
  }
}

Duration _motionDuration(BuildContext context) =>
    MediaQuery.of(context).accessibleNavigation
    ? Duration.zero
    : const Duration(milliseconds: 200);

class _BrandLockup extends StatelessWidget {
  const _BrandLockup();

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    label: 'XooVault password manager',
    child: ExcludeSemantics(
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10),
              gradient: const LinearGradient(
                colors: [Color(0xFF78A7FF), Color(0xFF58D7C3)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
            ),
            child: const Icon(
              Icons.shield_rounded,
              color: Color(0xFF07111F),
              size: 20,
            ),
          ),
          const SizedBox(width: 10),
          Text(
            'XooVault',
            style: Theme.of(
              context,
            ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
          ),
        ],
      ),
    ),
  );
}

class _ReviewChip extends StatelessWidget {
  const _ReviewChip();

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'Security status: experimental, review required',
    child: ExcludeSemantics(
      child: Chip(
        avatar: const Icon(Icons.info_outline_rounded, size: 18),
        label: const Text('Review required'),
        visualDensity: VisualDensity.compact,
      ),
    ),
  );
}

class _DesktopRail extends StatelessWidget {
  const _DesktopRail({required this.selected, required this.onSelected});
  final _VaultDestination selected;
  final ValueChanged<_VaultDestination> onSelected;

  @override
  Widget build(BuildContext context) => NavigationRail(
    selectedIndex: selected.index,
    labelType: NavigationRailLabelType.all,
    minWidth: 92,
    minExtendedWidth: 220,
    leading: const Padding(
      padding: EdgeInsets.only(top: 12, bottom: 18),
      child: _RailStatus(),
    ),
    destinations: _VaultDestination.values
        .map(
          (value) => NavigationRailDestination(
            icon: Tooltip(message: value.label, child: Icon(value.icon)),
            selectedIcon: Tooltip(
              message: value.label,
              child: Icon(value.selectedIcon),
            ),
            label: Text(value.label),
          ),
        )
        .toList(growable: false),
    onDestinationSelected: (index) =>
        onSelected(_VaultDestination.values[index]),
  );
}

class _RailStatus extends StatelessWidget {
  const _RailStatus();
  @override
  Widget build(BuildContext context) => Tooltip(
    message: 'No vault is unlocked',
    child: Semantics(
      label: 'Vault locked',
      child: ExcludeSemantics(
        child: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            borderRadius: BorderRadius.circular(14),
          ),
          child: const Icon(Icons.lock_outline_rounded),
        ),
      ),
    ),
  );
}

class _Screen extends StatelessWidget {
  const _Screen({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) => Scrollbar(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(
          20,
          20,
          20,
          32 + MediaQuery.paddingOf(context).bottom,
        ),
        child: Center(
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: constraints.maxWidth >= 1100 ? 980 : 720,
            ),
            child: child,
          ),
        ),
      ),
    ),
  );
}

class _PageHeading extends StatelessWidget {
  const _PageHeading({
    required this.eyebrow,
    required this.title,
    required this.description,
  });
  final String eyebrow;
  final String title;
  final String description;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          eyebrow.toUpperCase(),
          style: Theme.of(context).textTheme.labelMedium?.copyWith(
            color: Theme.of(context).colorScheme.secondary,
            fontWeight: FontWeight.w800,
            letterSpacing: 1.1,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          title,
          style: Theme.of(
            context,
          ).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        Text(
          description,
          style: Theme.of(context).textTheme.bodyLarge?.copyWith(
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
        ),
      ],
    ),
  );
}

class _SecurityNotice extends StatelessWidget {
  const _SecurityNotice({this.compact = false});
  final bool compact;

  @override
  Widget build(BuildContext context) => Semantics(
    label:
        'Experimental security notice. This build is not ready for real credentials.',
    child: Card(
      color: const Color(0xFF1A263D),
      child: Padding(
        padding: EdgeInsets.all(compact ? 14 : 18),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              Icons.shield_outlined,
              color: Theme.of(context).colorScheme.secondary,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Experimental build',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Do not enter real credentials or recovery material. Encryption, import/export, sync and autofill remain review-gated.',
                    style: Theme.of(context).textTheme.bodyMedium,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

class _VaultPage extends StatelessWidget {
  const _VaultPage({
    required this.vaultService,
    required this.unlockedVaultId,
    required this.unlockedVaultKey,
    required this.driveSync,
    required this.onUnlocked,
    required this.onLock,
  });
  final LocalVaultService? vaultService;
  final String? unlockedVaultId;
  final SecureKey? unlockedVaultKey;
  final DriveSyncCoordinator? driveSync;
  final void Function(SecureKey key, String vaultId) onUnlocked;
  final VoidCallback onLock;

  @override
  Widget build(BuildContext context) {
    final unlocked = unlockedVaultId != null;
    return _Screen(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _PageHeading(
            eyebrow: 'Your private space',
            title: unlocked ? 'Vault unlocked' : 'Vault is locked',
            description: unlocked
                ? 'Local encryption is active. Add, edit, or remove items below.'
                : 'Your entries stay hidden until you unlock the local vault.',
          ),
          const SizedBox(height: 20),
          const _SecurityNotice(),
          const SizedBox(height: 24),
          _VaultWorkspace(
            unlocked: unlocked,
            vaultService: vaultService,
            vaultId: unlockedVaultId,
            vaultKey: unlockedVaultKey,
            driveSync: driveSync,
          ),
          const SizedBox(height: 24),
          _AccessPanel(
            vaultService: vaultService,
            unlocked: unlocked,
            driveSync: driveSync,
            onUnlocked: onUnlocked,
            onLock: onLock,
          ),
        ],
      ),
    );
  }
}

class _VaultWorkspace extends StatefulWidget {
  const _VaultWorkspace({
    required this.unlocked,
    required this.vaultService,
    required this.vaultId,
    required this.vaultKey,
    required this.driveSync,
  });
  final bool unlocked;
  final LocalVaultService? vaultService;
  final String? vaultId;
  final SecureKey? vaultKey;
  final DriveSyncCoordinator? driveSync;

  @override
  State<_VaultWorkspace> createState() => _VaultWorkspaceState();
}

class _VaultWorkspaceState extends State<_VaultWorkspace> {
  var _filter = 0;
  List<VaultItem> _items = const [];
  var _loading = false;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  @override
  void didUpdateWidget(covariant _VaultWorkspace oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.unlocked != widget.unlocked ||
        oldWidget.vaultKey != widget.vaultKey) {
      _reload();
    }
  }

  Future<void> _reload() async {
    final service = widget.vaultService;
    final key = widget.vaultKey;
    if (!widget.unlocked || service == null || key == null) {
      setState(() => _items = const []);
      return;
    }
    setState(() => _loading = true);
    try {
      final items = await service.listItems(key);
      if (mounted) setState(() { _items = items; _loading = false; });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<VaultItem> get _filtered => switch (_filter) {
    1 => _items.where((item) => item.type == 'login').toList(),
    2 => _items.where((item) => item.type == 'secure-note').toList(),
    _ => _items,
  };

  Future<void> _openEditor({VaultItem? existing}) async {
    final service = widget.vaultService;
    final vaultId = widget.vaultId;
    final vaultKey = widget.vaultKey;
    if (service == null || vaultId == null || vaultKey == null) return;
    final result = await showDialog<bool>(
      context: context,
      builder: (context) => _ItemEditorDialog(
        service: service,
        vaultId: vaultId,
        vaultKey: vaultKey,
        existing: existing,
      ),
    );
    if (result == true) {
      await _reload();
      _autoSyncIfConnected();
    }
  }

  /// Fire-and-forget: item mutations must not block on a network sync.
  void _autoSyncIfConnected() {
    final driveSync = widget.driveSync;
    final service = widget.vaultService;
    final vaultId = widget.vaultId;
    final vaultKey = widget.vaultKey;
    if (driveSync == null || service == null || vaultId == null || vaultKey == null) {
      return;
    }
    () async {
      try {
        if (!await driveSync.isConnected()) return;
        await driveSync.sync(service: service, vaultKey: vaultKey, vaultId: vaultId);
      } catch (_) {
        // Best-effort background sync; failures surface via Settings status.
      }
    }();
  }

  Future<void> _delete(VaultItem item) async {
    final service = widget.vaultService;
    final vaultId = widget.vaultId;
    final vaultKey = widget.vaultKey;
    if (service == null || vaultId == null || vaultKey == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete item?'),
        content: Text(
          '“${item.title}” will be permanently removed from this vault.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton.tonal(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await service.deleteItem(vaultKey: vaultKey, vaultId: vaultId, current: item);
    await _reload();
    _autoSyncIfConnected();
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _filtered;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Items',
                    style: Theme.of(context).textTheme.titleLarge
                        ?.copyWith(fontWeight: FontWeight.w800),
                  ),
                ),
                IconButton(
                  onPressed: widget.unlocked ? () => _openEditor() : null,
                  icon: const Icon(Icons.add_rounded),
                  tooltip: widget.unlocked
                      ? 'Add item'
                      : 'Unlock the vault to add items',
                ),
              ],
            ),
            const SizedBox(height: 14),
            SegmentedButton<int>(
              segments: const [
                ButtonSegment(
                  value: 0,
                  label: Text('All'),
                  icon: Icon(Icons.grid_view_rounded),
                ),
                ButtonSegment(
                  value: 1,
                  label: Text('Logins'),
                  icon: Icon(Icons.login_rounded),
                ),
                ButtonSegment(
                  value: 2,
                  label: Text('Notes'),
                  icon: Icon(Icons.note_outlined),
                ),
              ],
              selected: {_filter},
              onSelectionChanged: (value) =>
                  setState(() => _filter = value.first),
            ),
            const SizedBox(height: 20),
            if (!widget.unlocked || _loading || filtered.isEmpty)
              _LockedEmptyState(
                unlocked: widget.unlocked,
                loading: _loading,
                hasItems: _items.isNotEmpty,
              )
            else
              ...filtered.map(
                (item) => _ItemRow(
                  item: item,
                  onTap: () => _openEditor(existing: item),
                  onDelete: () => _delete(item),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _ItemRow extends StatelessWidget {
  const _ItemRow({
    required this.item,
    required this.onTap,
    required this.onDelete,
  });
  final VaultItem item;
  final VoidCallback onTap;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: ListTile(
      contentPadding: EdgeInsets.zero,
      leading: CircleAvatar(
        backgroundColor: Theme.of(
          context,
        ).colorScheme.secondary.withValues(alpha: .14),
        child: Icon(
          item.type == 'login' ? Icons.login_rounded : Icons.note_outlined,
          color: Theme.of(context).colorScheme.secondary,
          size: 20,
        ),
      ),
      title: Text(item.title, style: const TextStyle(fontWeight: FontWeight.w700)),
      subtitle: Text(
        item.type == 'login'
            ? ((item.username?.isNotEmpty ?? false)
                  ? item.username!
                  : 'No username')
            : 'Secure note',
      ),
      trailing: IconButton(
        icon: const Icon(Icons.delete_outline_rounded),
        onPressed: onDelete,
        tooltip: 'Delete',
      ),
      onTap: onTap,
    ),
  );
}

class _ItemEditorDialog extends StatefulWidget {
  const _ItemEditorDialog({
    required this.service,
    required this.vaultId,
    required this.vaultKey,
    this.existing,
  });
  final LocalVaultService service;
  final String vaultId;
  final SecureKey vaultKey;
  final VaultItem? existing;

  @override
  State<_ItemEditorDialog> createState() => _ItemEditorDialogState();
}

class _ItemEditorDialogState extends State<_ItemEditorDialog> {
  final _formKey = GlobalKey<FormState>();
  late var _type = widget.existing?.type ?? 'login';
  late final _title = TextEditingController(text: widget.existing?.title ?? '');
  late final _username = TextEditingController(
    text: widget.existing?.username ?? '',
  );
  late final _password = TextEditingController(
    text: widget.existing?.password ?? '',
  );
  late final _url = TextEditingController(
    text: (widget.existing?.urls.isNotEmpty ?? false)
        ? widget.existing!.urls.first
        : '',
  );
  late final _notes = TextEditingController(text: widget.existing?.notes ?? '');
  late final _content = TextEditingController(
    text: widget.existing?.content ?? '',
  );
  late final _tags = TextEditingController(
    text: widget.existing?.tags.join(', ') ?? '',
  );
  var _favorite = false;
  var _busy = false;

  @override
  void initState() {
    super.initState();
    _favorite = widget.existing?.favorite ?? false;
  }

  @override
  void dispose() {
    _title.dispose();
    _username.dispose();
    _password.dispose();
    _url.dispose();
    _notes.dispose();
    _content.dispose();
    _tags.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy || !(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    try {
      final tags = _tags.text
          .split(',')
          .map((tag) => tag.trim())
          .where((tag) => tag.isNotEmpty)
          .toList();
      final urls = _url.text.trim().isEmpty ? <String>[] : [_url.text.trim()];
      if (widget.existing == null) {
        if (_type == 'login') {
          await widget.service.addLogin(
            vaultKey: widget.vaultKey,
            vaultId: widget.vaultId,
            title: _title.text.trim(),
            username: _username.text.trim(),
            password: _password.text,
            urls: urls,
            notes: _notes.text.trim(),
            tags: tags,
            favorite: _favorite,
          );
        } else {
          await widget.service.addNote(
            vaultKey: widget.vaultKey,
            vaultId: widget.vaultId,
            title: _title.text.trim(),
            content: _content.text,
            tags: tags,
            favorite: _favorite,
          );
        }
      } else {
        await widget.service.updateItem(
          vaultKey: widget.vaultKey,
          vaultId: widget.vaultId,
          current: widget.existing!,
          title: _title.text.trim(),
          tags: tags,
          favorite: _favorite,
          username: _type == 'login' ? _username.text.trim() : null,
          password: _type == 'login' ? _password.text : null,
          urls: _type == 'login' ? urls : null,
          notes: _type == 'login' ? _notes.text.trim() : null,
          content: _type == 'secure-note' ? _content.text : null,
        );
      }
      if (mounted) Navigator.pop(context, true);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not save this item. Try again.')),
        );
        setState(() => _busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final isNew = widget.existing == null;
    return AlertDialog(
      title: Text(isNew ? 'Add item' : 'Edit item'),
      content: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (isNew)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(
                        value: 'login',
                        label: Text('Login'),
                        icon: Icon(Icons.login_rounded),
                      ),
                      ButtonSegment(
                        value: 'secure-note',
                        label: Text('Note'),
                        icon: Icon(Icons.note_outlined),
                      ),
                    ],
                    selected: {_type},
                    onSelectionChanged: (value) =>
                        setState(() => _type = value.first),
                  ),
                ),
              TextFormField(
                controller: _title,
                decoration: const InputDecoration(labelText: 'Title'),
                validator: (value) =>
                    (value == null || value.trim().isEmpty) ? 'Required' : null,
              ),
              const SizedBox(height: 10),
              if (_type == 'login') ...[
                TextFormField(
                  controller: _username,
                  decoration: const InputDecoration(
                    labelText: 'Username or email',
                  ),
                ),
                const SizedBox(height: 10),
                TextFormField(
                  controller: _password,
                  decoration: const InputDecoration(labelText: 'Password'),
                  obscureText: true,
                ),
                const SizedBox(height: 10),
                TextFormField(
                  controller: _url,
                  decoration: const InputDecoration(
                    labelText: 'Website address',
                  ),
                  keyboardType: TextInputType.url,
                ),
                const SizedBox(height: 10),
                TextFormField(
                  controller: _notes,
                  decoration: const InputDecoration(labelText: 'Notes'),
                  maxLines: 2,
                ),
              ] else
                TextFormField(
                  controller: _content,
                  decoration: const InputDecoration(labelText: 'Note'),
                  maxLines: 5,
                ),
              const SizedBox(height: 10),
              TextFormField(
                controller: _tags,
                decoration: const InputDecoration(
                  labelText: 'Tags (comma-separated)',
                ),
              ),
              const SizedBox(height: 4),
              CheckboxListTile(
                value: _favorite,
                onChanged: (value) => setState(() => _favorite = value ?? false),
                title: const Text('Favorite'),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context, false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _busy ? null : _submit,
          child: Text(isNew ? 'Add' : 'Save'),
        ),
      ],
    );
  }
}

class _LockedEmptyState extends StatelessWidget {
  const _LockedEmptyState({
    required this.unlocked,
    this.loading = false,
    this.hasItems = false,
  });
  final bool unlocked;
  final bool loading;
  final bool hasItems;

  @override
  Widget build(BuildContext context) {
    if (unlocked && loading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 24),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    final title = !unlocked
        ? 'Nothing is revealed while locked'
        : hasItems
        ? 'No items match this filter'
        : 'Your vault has no items yet';
    final description = !unlocked
        ? 'Unlock your vault to access encrypted items.'
        : hasItems
        ? 'Try a different filter.'
        : 'Tap + above to add your first login or secure note.';
    return Semantics(
      label: unlocked
          ? 'No items shown. Vault is unlocked.'
          : 'No items shown. Vault is locked.',
      child: ExcludeSemantics(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 24),
            child: Column(
              children: [
                Container(
                  width: 64,
                  height: 64,
                  decoration: BoxDecoration(
                    color: Theme.of(
                      context,
                    ).colorScheme.secondary.withValues(alpha: .12),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    unlocked
                        ? Icons.shield_outlined
                        : Icons.lock_outline_rounded,
                    color: Theme.of(context).colorScheme.secondary,
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  title,
                  style: Theme.of(context).textTheme.titleMedium
                      ?.copyWith(fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 6),
                Text(
                  description,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _AccessPanel extends StatefulWidget {
  const _AccessPanel({
    required this.vaultService,
    required this.unlocked,
    required this.driveSync,
    required this.onUnlocked,
    required this.onLock,
  });
  final LocalVaultService? vaultService;
  final bool unlocked;
  final DriveSyncCoordinator? driveSync;
  final void Function(SecureKey key, String vaultId) onUnlocked;
  final VoidCallback onLock;

  @override
  State<_AccessPanel> createState() => _AccessPanelState();
}

class _AccessPanelState extends State<_AccessPanel> {
  final _formKey = GlobalKey<FormState>();
  final _syncAccount = SyncAccountService();
  final _username = TextEditingController();
  final _email = TextEditingController();
  final _accountPassword = TextEditingController();
  final _password = TextEditingController();
  final _confirmation = TextEditingController();
  final _recovery = TextEditingController();
  var _createMode = false;
  bool? _syncMode;
  var _recoveryMode = false;
  var _busy = false;

  @override
  void initState() {
    super.initState();
    _detectVaultState();
  }

  Future<void> _detectVaultState() async {
    final service = widget.vaultService;
    if (service == null) return;
    final hasVault = await service.hasVault();
    if (mounted) setState(() => _createMode = !hasVault);
  }

  @override
  void dispose() {
    _username.dispose();
    _email.dispose();
    _accountPassword.dispose();
    _password.dispose();
    _confirmation.dispose();
    _recovery.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final service = widget.vaultService;
    if (service == null ||
        _busy ||
        !(_formKey.currentState?.validate() ?? false)) {
      return;
    }
    setState(() => _busy = true);
    try {
      if (_createMode) {
        if (_syncMode == true) {
          await _syncAccount.signUp(
            username: _username.text,
            email: _email.text,
            accountPassword: _accountPassword.text,
          );
          final driveSync = widget.driveSync;
          if (driveSync == null) throw StateError('Drive sync is unavailable.');
          await driveSync.connect();
        }
        final setup = await service.prepareCreate(
          masterPassword: _password.text,
          username: _syncMode == true ? _username.text : null,
          vaultId: _newVaultId(service),
        );
        final recoveryText = base64UrlEncode(
          setup.recoveryKey,
        ).replaceAll('=', '');
        if (!mounted) {
          setup.clearRecoveryKey();
          setup.vaultKey.dispose();
          return;
        }
        final confirmed = await _confirmRecovery(context, recoveryText);
        if (confirmed == true) {
          await service.commitSetup(setup);
          final vaultId = await service.vaultId();
          if (_syncMode == true) {
            final account = widget.driveSync?.account;
            if (account == null) throw StateError('Google Drive is not connected.');
            await _syncAccount.linkDriveAccount(
              driveAccountId: account.id,
              driveEmail: account.email,
              vaultId: vaultId,
            );
            final header = await service.store.readHeader();
            if (header == null) throw StateError('Vault header was not saved.');
            await widget.driveSync!.uploadBootstrap(
              _syncAccount.currentUser!.uid,
              Uint8List.fromList(utf8.encode(jsonEncode(header))),
            );
          }
          if (mounted) {
            widget.onUnlocked(setup.vaultKey, vaultId);
            await _offerDriveConnect();
          } else {
            setup.vaultKey.dispose();
          }
        } else {
          setup.vaultKey.dispose();
        }
        setup.clearRecoveryKey();
      } else {
        final SecureKey key;
        if (_recoveryMode) {
          final material = Uint8List.fromList(
            base64Url.decode(base64Url.normalize(_recovery.text.trim())),
          );
          try {
            key = await service.unlockWithRecovery(material);
          } finally {
            material.fillRange(0, material.length, 0);
          }
        } else {
          key = await service.unlockWithPassword(_password.text);
        }
        if (mounted) widget.onUnlocked(key, await service.vaultId());
      }
      _password.clear();
      _username.clear();
      _email.clear();
      _accountPassword.clear();
      _confirmation.clear();
      _recovery.clear();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Unable to complete that vault action. Check the supplied secret and try again.',
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String _newVaultId(LocalVaultService service) {
    final bytes = service.crypto.random(16);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final hex = bytes
        .map((value) => value.toRadixString(16).padLeft(2, '0'))
        .join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }

  /// Auto-prompted right after vault creation, but always skippable: the
  /// vault is already usable locally regardless of the outcome here.
  Future<void> _offerDriveConnect() async {
    final driveSync = widget.driveSync;
    if (driveSync == null) return;
    try {
      await driveSync.connect();
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Google Drive connected.')));
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('You can connect Google Drive later from Settings.'),
          ),
        );
      }
    }
  }

  Future<bool?> _confirmRecovery(
    BuildContext context,
    String recoveryText,
  ) async {
    final confirmation = TextEditingController();
    final suffix = recoveryText.substring(recoveryText.length - 6);
    try {
      return await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (context) => StatefulBuilder(
          builder: (context, setDialogState) => AlertDialog(
            title: const Text('Save your recovery key'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Store this key offline. It is shown once and can unlock the vault if you forget your master password.',
                ),
                const SizedBox(height: 16),
                SelectableText(recoveryText),
                const SizedBox(height: 16),
                TextField(
                  controller: confirmation,
                  autocorrect: false,
                  enableSuggestions: false,
                  onChanged: (_) => setDialogState(() {}),
                  decoration: const InputDecoration(
                    labelText: 'Type the final 6 characters to confirm',
                  ),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Cancel setup'),
              ),
              FilledButton(
                onPressed: confirmation.text == suffix
                    ? () => Navigator.pop(context, true)
                    : null,
                child: const Text('I saved it'),
              ),
            ],
          ),
        ),
      );
    } finally {
      confirmation.dispose();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.unlocked) {
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Row(
            children: [
              const Expanded(
                child: Text('Vault is unlocked for this app session.'),
              ),
              FilledButton.icon(
                onPressed: widget.onLock,
                icon: const Icon(Icons.lock_rounded),
                label: const Text('Lock vault'),
              ),
            ],
          ),
        ),
      );
    }
    if (_createMode && _syncMode == null) {
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('How would you like to use XooVault?', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              const Text('Local-only vaults never show Drive sync. Synced vaults require an account and Google Drive permission.'),
              const SizedBox(height: 16),
              FilledButton.icon(onPressed: () => setState(() => _syncMode = false), icon: const Icon(Icons.phone_android_outlined), label: const Text('Use this device only')),
              const SizedBox(height: 10),
              OutlinedButton.icon(onPressed: () => setState(() => _syncMode = true), icon: const Icon(Icons.cloud_sync_outlined), label: const Text('Sync across devices')),
            ],
          ),
        ),
      );
    }
    final title = _createMode ? 'Create a vault' : 'Unlock a vault';
    final description = _createMode
        ? 'Choose a username for optional sync and a strong master password. You will then save and confirm a one-time recovery key.'
        : _recoveryMode
        ? 'Enter the recovery key you saved during setup.'
        : 'Unlock the encrypted local vault with its master password.';
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: Theme.of(
                  context,
                ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 4),
              Text(
                description,
                style: TextStyle(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 16),
              if (_createMode && _syncMode == true && !_recoveryMode) ...[
                TextFormField(
                  controller: _username,
                  enabled: widget.vaultService != null && !_busy,
                  autocorrect: false,
                  enableSuggestions: false,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.next,
                  decoration: InputDecoration(
                    labelText: 'Choose a username',
                    hintText: 'e.g. imran_01',
                    prefixIcon: const Icon(Icons.person_outline_rounded),
                  ),
                  validator: (value) {
                    final username = value?.trim().toLowerCase() ?? '';
                    if (!RegExp(r'^[a-z0-9][a-z0-9_.-]{2,31}$')
                        .hasMatch(username)) {
                      return 'Use 3–32 letters, numbers, dots, dashes, or underscores.';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _email,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: 'Account email', prefixIcon: Icon(Icons.email_outlined)),
                  validator: (value) => value != null && value.contains('@') ? null : 'Enter a valid email address.',
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _accountPassword,
                  obscureText: true,
                  enableSuggestions: false,
                  autocorrect: false,
                  decoration: const InputDecoration(labelText: 'Account password', prefixIcon: Icon(Icons.lock_outline_rounded)),
                  validator: (value) => value != null && value.length >= 8 ? null : 'Use at least 8 characters.',
                ),
                const SizedBox(height: 12),
              ],
              TextFormField(
                controller: _recoveryMode ? _recovery : _password,
                enabled: widget.vaultService != null && !_busy,
                obscureText: true,
                enableSuggestions: false,
                autocorrect: false,
                decoration: InputDecoration(
                  labelText: _createMode
                      ? 'Choose a master password'
                      : _recoveryMode
                      ? 'Recovery key'
                      : 'Master password',
                  hintText: _recoveryMode
                      ? 'Paste the saved recovery key'
                      : 'Enter your secret',
                  prefixIcon: const Icon(Icons.key_outlined),
                ),
                validator: (value) {
                  if (value == null || value.isEmpty) {
                    return 'This field is required.';
                  }
                  if (!_recoveryMode && value.length < 12) {
                    return 'Use at least 12 characters.';
                  }
                  return null;
                },
              ),
              if (_createMode && !_recoveryMode) ...[
                const SizedBox(height: 12),
                TextFormField(
                  controller: _confirmation,
                  enabled: widget.vaultService != null && !_busy,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Confirm master password',
                    hintText: 'Repeat your master password',
                    prefixIcon: Icon(Icons.verified_user_outlined),
                  ),
                  validator: (value) => value != _password.text
                      ? 'Passwords do not match.'
                      : null,
                ),
              ],
              const SizedBox(height: 16),
              Wrap(
                spacing: 12,
                runSpacing: 10,
                children: [
                  FilledButton.icon(
                    onPressed: widget.vaultService == null || _busy
                        ? null
                        : _submit,
                    icon: Icon(
                      _createMode
                          ? Icons.lock_rounded
                          : Icons.lock_open_rounded,
                    ),
                    label: Text(
                      _createMode
                          ? 'Create vault'
                          : _recoveryMode
                          ? 'Unlock with recovery key'
                          : 'Unlock vault',
                    ),
                  ),
                  TextButton.icon(
                    onPressed: _busy
                        ? null
                        : () => setState(() {
                            _createMode = !_createMode;
                            _recoveryMode = false;
                          }),
                    icon: Icon(
                      _createMode
                          ? Icons.login_rounded
                          : Icons.add_circle_outline_rounded,
                    ),
                    label: Text(
                      _createMode
                          ? 'I already have a vault'
                          : 'Create a new vault',
                    ),
                  ),
                  if (!_createMode)
                    TextButton.icon(
                      onPressed: _busy
                          ? null
                          : () =>
                                setState(() => _recoveryMode = !_recoveryMode),
                      icon: const Icon(Icons.key_outlined),
                      label: Text(
                        _recoveryMode
                            ? 'Use master password'
                            : 'Use recovery key',
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _GeneratorPage extends StatefulWidget {
  const _GeneratorPage();

  @override
  State<_GeneratorPage> createState() => _GeneratorPageState();
}

class _GeneratorPageState extends State<_GeneratorPage> {
  var _passphrase = false;
  var _length = 20.0;

  @override
  Widget build(BuildContext context) => _Screen(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const _PageHeading(
          eyebrow: 'Generate safely',
          title: 'Password generator',
          description:
              'Tune a proposed format without creating or copying a secret in this experimental build.',
        ),
        const SizedBox(height: 20),
        const _SecurityNotice(compact: true),
        const SizedBox(height: 24),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SegmentedButton<bool>(
                  segments: const [
                    ButtonSegment(
                      value: false,
                      label: Text('Password'),
                      icon: Icon(Icons.key_outlined),
                    ),
                    ButtonSegment(
                      value: true,
                      label: Text('Passphrase'),
                      icon: Icon(Icons.short_text_rounded),
                    ),
                  ],
                  selected: {_passphrase},
                  onSelectionChanged: (value) =>
                      setState(() => _passphrase = value.first),
                ),
                const SizedBox(height: 26),
                Text(
                  _passphrase
                      ? 'Four memorable words'
                      : '${_length.round()} characters',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  _passphrase
                      ? 'Separated by hyphens, with a word list pending review.'
                      : 'Length preference only; no password has been generated.',
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                ),
                if (!_passphrase)
                  Slider(
                    value: _length,
                    min: 12,
                    max: 40,
                    divisions: 28,
                    label: _length.round().toString(),
                    onChanged: (value) => setState(() => _length = value),
                  ),
                if (!_passphrase) const _OptionRows(),
                const SizedBox(height: 16),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(14),
                    color: Theme.of(
                      context,
                    ).colorScheme.surfaceContainerHighest,
                  ),
                  child: Text(
                    'Generation is disabled pending cryptographic review.',
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: null,
                  icon: const Icon(Icons.refresh_rounded),
                  label: const Text('Generate unavailable'),
                ),
              ],
            ),
          ),
        ),
      ],
    ),
  );
}

class _OptionRows extends StatelessWidget {
  const _OptionRows();
  @override
  Widget build(BuildContext context) => const Column(
    children: [
      SwitchListTile(
        value: true,
        onChanged: null,
        title: Text('Include symbols'),
        subtitle: Text('Preview setting'),
      ),
      SwitchListTile(
        value: true,
        onChanged: null,
        title: Text('Avoid ambiguous characters'),
        subtitle: Text('Preview setting'),
      ),
    ],
  );
}

class _TransferPage extends StatelessWidget {
  const _TransferPage();

  @override
  Widget build(BuildContext context) => _Screen(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: const [
        _PageHeading(
          eyebrow: 'Bring data carefully',
          title: 'Import & export',
          description:
              'Transfer tools are designed to be explicit and safe. They are not active in this build.',
        ),
        SizedBox(height: 20),
        _SecurityNotice(),
        SizedBox(height: 24),
        _TransferCard(
          icon: Icons.file_upload_outlined,
          title: 'Import into XooVault',
          detail:
              'CSV and encrypted-vault import will validate file size and fields before any reviewed import process begins.',
          action: 'Choose file unavailable',
        ),
        SizedBox(height: 14),
        _TransferCard(
          icon: Icons.file_download_outlined,
          title: 'Export a copy',
          detail:
              'Plaintext export will require recent authentication and a clear confirmation. It must never run silently.',
          action: 'Export unavailable',
          warning: true,
        ),
      ],
    ),
  );
}

class _TransferCard extends StatelessWidget {
  const _TransferCard({
    required this.icon,
    required this.title,
    required this.detail,
    required this.action,
    this.warning = false,
  });
  final IconData icon;
  final String title;
  final String detail;
  final String action;
  final bool warning;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(20),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              color:
                  (warning
                          ? Theme.of(context).colorScheme.error
                          : Theme.of(context).colorScheme.secondary)
                      .withValues(alpha: .12),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Icon(
              icon,
              color: warning
                  ? Theme.of(context).colorScheme.error
                  : Theme.of(context).colorScheme.secondary,
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  detail,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 16),
                OutlinedButton.icon(
                  onPressed: null,
                  icon: Icon(icon),
                  label: Text(action),
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

class _SettingsPage extends StatefulWidget {
  const _SettingsPage({
    required this.settings,
    required this.onChanged,
    required this.vaultService,
    required this.unlockedVaultId,
    required this.unlockedVaultKey,
    required this.driveSync,
  });
  final LocalSettings settings;
  final ValueChanged<LocalSettings> onChanged;
  final LocalVaultService? vaultService;
  final String? unlockedVaultId;
  final SecureKey? unlockedVaultKey;
  final DriveSyncCoordinator? driveSync;

  @override
  State<_SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<_SettingsPage> {
  late final _clientId = TextEditingController(
    text: widget.settings.googleServerClientId,
  );
  var _connected = false;
  var _busy = false;
  String? _statusMessage;

  @override
  void initState() {
    super.initState();
    _refreshConnectionStatus();
  }

  @override
  void didUpdateWidget(covariant _SettingsPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.driveSync != widget.driveSync) _refreshConnectionStatus();
  }

  @override
  void dispose() {
    _clientId.dispose();
    super.dispose();
  }

  Future<void> _refreshConnectionStatus() async {
    final connected = await widget.driveSync?.isConnected() ?? false;
    if (mounted) setState(() => _connected = connected);
  }

  void _saveClientId() {
    widget.onChanged(
      widget.settings.copyWith(googleServerClientId: _clientId.text.trim()),
    );
  }

  Future<void> _connect() async {
    setState(() {
      _busy = true;
      _statusMessage = null;
    });
    try {
      await widget.driveSync?.connect();
      await _refreshConnectionStatus();
      if (mounted) setState(() => _statusMessage = 'Google Drive connected.');
    } catch (error) {
      if (mounted) {
        setState(() => _statusMessage = 'Could not connect Google Drive.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _syncNow() async {
    final service = widget.vaultService;
    final vaultId = widget.unlockedVaultId;
    final vaultKey = widget.unlockedVaultKey;
    final driveSync = widget.driveSync;
    if (service == null || vaultId == null || vaultKey == null || driveSync == null) {
      return;
    }
    setState(() {
      _busy = true;
      _statusMessage = null;
    });
    try {
      await driveSync.sync(service: service, vaultKey: vaultKey, vaultId: vaultId);
      if (mounted) setState(() => _statusMessage = 'Vault synced.');
    } catch (error) {
      if (mounted) setState(() => _statusMessage = 'Sync failed.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final unlocked = widget.unlockedVaultId != null;
    return _Screen(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _PageHeading(
            eyebrow: 'Preferences',
            title: 'Settings',
            description:
                'These non-sensitive preferences are stored locally. Vault contents and credentials never belong in app preferences.',
          ),
          const SizedBox(height: 20),
          Card(
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(
                children: [
                  SwitchListTile(
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 6,
                    ),
                    title: const Text('Lock in the background'),
                    subtitle: const Text(
                      'Keeps the intended lock behavior enabled when the app leaves view.',
                    ),
                    value: widget.settings.lockOnBackground,
                    onChanged: (value) => widget.onChanged(
                      widget.settings.copyWith(lockOnBackground: value),
                    ),
                  ),
                  const Divider(height: 1),
                  SwitchListTile(
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 6,
                    ),
                    title: const Text('Clear copied secrets'),
                    subtitle: const Text(
                      'Keeps the intended clipboard-clearing preference enabled.',
                    ),
                    value: widget.settings.clearClipboard,
                    onChanged: (value) => widget.onChanged(
                      widget.settings.copyWith(clearClipboard: value),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),
          Text(
            'Google Drive sync',
            style: Theme.of(
              context,
            ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 10),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'A Web-application OAuth client ID (required by Android sign-in).',
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _clientId,
                    decoration: const InputDecoration(
                      labelText: 'Google OAuth client ID',
                      hintText: '…apps.googleusercontent.com',
                    ),
                    onSubmitted: (_) => _saveClientId(),
                  ),
                  const SizedBox(height: 10),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      onPressed: _saveClientId,
                      child: const Text('Save client ID'),
                    ),
                  ),
                  const Divider(height: 1),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          _connected
                              ? 'Connected to Google Drive.'
                              : 'Not connected — your vault stays on this device only.',
                        ),
                      ),
                    ],
                  ),
                  if (_statusMessage != null) ...[
                    const SizedBox(height: 6),
                    Text(
                      _statusMessage!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    children: [
                      if (!_connected)
                        FilledButton(
                          onPressed:
                              _busy || widget.settings.googleServerClientId.isEmpty
                              ? null
                              : _connect,
                          child: const Text('Connect Google Drive'),
                        )
                      else
                        FilledButton.tonal(
                          onPressed: _busy || !unlocked ? null : _syncNow,
                          child: const Text('Sync now'),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),
          Text(
            'Security status',
            style: Theme.of(
              context,
            ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 10),
          _StatusRow(
            icon: Icons.lock_outline_rounded,
            title: 'Local vault',
            value: unlocked ? 'Unlocked' : 'No vault unlocked',
          ),
          const SizedBox(height: 10),
          _StatusRow(
            icon: _connected ? Icons.cloud_done_outlined : Icons.cloud_off_outlined,
            title: 'Sync',
            value: _connected ? 'Connected' : 'Not connected',
          ),
          const SizedBox(height: 10),
          const _StatusRow(
            icon: Icons.phonelink_lock_outlined,
            title: 'Autofill',
            value: 'Not configured',
          ),
          const SizedBox(height: 24),
          const _SecurityNotice(compact: true),
        ],
      ),
    );
  }
}

class _StatusRow extends StatelessWidget {
  const _StatusRow({
    required this.icon,
    required this.title,
    required this.value,
  });
  final IconData icon;
  final String title;
  final String value;

  @override
  Widget build(BuildContext context) => Semantics(
    label: '$title: $value',
    child: Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            Icon(icon, color: Theme.of(context).colorScheme.secondary),
            const SizedBox(width: 14),
            Expanded(
              child: Text(
                title,
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
            Text(
              value,
              style: TextStyle(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
