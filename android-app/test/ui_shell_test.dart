import 'package:xoovault_android/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(
    () => SharedPreferences.setMockInitialValues({'onboarding_complete': true}),
  );

  testWidgets('keeps vault access disabled without the native vault service', (
    tester,
  ) async {
    await tester.pumpWidget(const XooVaultApp());
    await tester.pump();

    expect(find.text('Vault is locked'), findsOneWidget);
    expect(find.text('Unlock vault'), findsOneWidget);
    expect(
      tester
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Unlock vault'),
          )
          .onPressed,
      isNull,
    );

    await tester.tap(find.text('Generator'));
    await tester.pumpAndSettle();
    expect(find.text('Password generator'), findsOneWidget);
    expect(find.text('Generate unavailable'), findsOneWidget);
    expect(
      tester
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Generate unavailable'),
          )
          .onPressed,
      isNull,
    );

    await tester.tap(find.text('Transfer'));
    await tester.pumpAndSettle();
    expect(find.text('Import & export'), findsOneWidget);
    expect(find.text('Export unavailable'), findsOneWidget);
  });

  testWidgets('shows a skippable first-run onboarding carousel', (
    tester,
  ) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const XooVaultApp());
    await tester.pump();

    expect(find.text('Your vault stays on this device'), findsOneWidget);
    expect(find.text('Vault is locked'), findsNothing);

    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();

    expect(find.text('Vault is locked'), findsOneWidget);
    expect(find.text('Your vault stays on this device'), findsNothing);
  });
}
