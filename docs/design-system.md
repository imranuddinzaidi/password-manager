# Product design system

XooVault uses a calm, high-contrast security aesthetic rather than imitating a banking dashboard. The visual anchor is deep ink (`#071525`), sapphire (`#1D4ED8`), teal (`#0F766E`), and a warm recovery accent (`#C2410C`). Screens use opaque surfaces for secrets and restrained translucent decorative surfaces only where they cannot affect readability.

## Layout

- Mobile: bottom navigation with All items, Generator, and Settings; context actions appear in an accessible bottom sheet or page.
- Wide Android layouts: navigation rail and two-column list/detail view.
- Browser popup: a compact single-column shell with sticky search/action header; desktop side-panel expansion is a future enhancement.
- Every state is designed: locked, loading, empty, populated, conflict, offline, error, and sync-disabled.

## Interaction and safety

Passwords are masked by default. Reveal and copy use labelled, deliberate controls and show non-secret confirmation. Unlock/export/import forms explain risk in plain language and retain paste support. Unconfigured Drive sync is visibly disabled with an explanatory path, never a fake connected state. Autofill always presents the target origin and requires user selection.

## Accessibility

Meet 4.5:1 normal-text contrast and 48 dp Android / 44 px browser pointer targets. Keep visible keyboard focus, keyboard-operable controls, programmatic labels, logical heading order, status live regions, and motion reduction support. Layouts reflow at large text sizes rather than clipping.
