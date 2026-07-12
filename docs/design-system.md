# Product design system

XooVault uses a calm, high-contrast security aesthetic rather than imitating a banking dashboard. Layout inspiration (compact card-based popups, generous spacing, a clear up-front auth chooser) draws from Proton Pass, but the brand identity stays XooVault's own deep-space ink with sapphire and teal accents.

## Color tokens

This is the single source of truth for color. The Chrome and Firefox extensions each define these as CSS custom properties (there is no shared CSS build between the two packages, so the values are copied verbatim into both stylesheets); the Flutter app's `_vaultTheme()` in `android-app/lib/main.dart` uses the same hex values for `ink`/`sapphire`/`teal`.

| Token | Value | Use |
| --- | --- | --- |
| `--xv-bg` | `#07111F` | Page background (deep ink) |
| `--xv-bg-elevated` | `#0C192B` | Elevated background / gradient base |
| `--xv-surface` | `#101C31` | Cards, inputs |
| `--xv-surface-hover` | `#17263F` | Hover/pressed surfaces |
| `--xv-border` | `#24354F` | Default borders |
| `--xv-border-strong` | `#34496B` | Emphasized borders, dividers |
| `--xv-primary` | `#78A7FF` | Sapphire — primary actions, focus |
| `--xv-primary-hover` | `#5C8BEF` | Primary hover/pressed |
| `--xv-on-primary` | `#07111F` | Text/icons on primary surfaces |
| `--xv-accent` | `#58D7C3` | Teal — secondary accent, eyebrows |
| `--xv-text` | `#E7EEF9` | Primary text |
| `--xv-text-muted` | `#B5C5DB` | Secondary text |
| `--xv-text-faint` | `#7E90AB` | Placeholder / disabled text |
| `--xv-success` | `#34D399` | Success states |
| `--xv-warning` | `#FBBF24` | Warnings, experimental notices |
| `--xv-danger` | `#FFB4AB` | Errors, destructive actions |

## Shape and spacing tokens

| Token | Value |
| --- | --- |
| `--xv-radius-sm` | `8px` |
| `--xv-radius-md` | `12px` |
| `--xv-radius-lg` | `18px` |
| `--xv-radius-pill` | `999px` |
| `--xv-space-1` … `--xv-space-6` | `4 / 8 / 12 / 16 / 20 / 32px` |

## Layout

- Browser popup: a fixed 400×600 shell (matches Proton Pass) with a sticky brand header and internally scrolling content, rather than an unconstrained min-height card.
- Mobile: bottom navigation with All items, Generator, and Settings; context actions appear in an accessible bottom sheet or page.
- Wide Android layouts: navigation rail and two-column list/detail view.
- Every state is designed: locked, loading, empty, populated, conflict, offline, error, and sync-disabled.

## Onboarding → auth flow

First run always goes **onboarding → auth-choice → create vault**. The
auth-choice screen offers three equally-valid paths — Continue with Google,
Continue with email (sign in or create an account), and "Use without an
account" — before the master-password vault-creation step. Returning users
with a vault already on the device skip straight to the unlock screen; the
auth-choice screen never reappears once a local vault exists. The account
password (Google/email) and the vault's master password are always distinct
secrets — the account layer never touches vault encryption.

## Interaction and safety

Passwords are masked by default. Reveal and copy use labelled, deliberate controls and show non-secret confirmation. Unlock/export/import forms explain risk in plain language and retain paste support. Unconfigured Drive sync is visibly disabled with an explanatory path, never a fake connected state. Autofill always presents the target origin and requires user selection.

## Accessibility

Meet 4.5:1 normal-text contrast and 48 dp Android / 44 px browser pointer targets. Keep visible keyboard focus, keyboard-operable controls, programmatic labels, logical heading order, status live regions, and motion reduction support. Layouts reflow at large text sizes rather than clipping.
