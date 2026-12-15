# Phase 5 progress — first React islands

Updated 2026-12-15

## Completed

- The Boards, Decisions and User Flows surfaces already use React islands inside the legacy shell.
- Migrated the feature drawer's Priority and Phase controls into `FeaturePlanControls`.
- Kept command creation and persistence in the legacy host through `wsFeatureCommand`. The island receives prepared values, choices and the render-time translator, and preserves the existing `data-fkey` hooks.
- The island host carries `data-i18n-skip`. The legacy Priority and Phase controls are created only when the React mount is unavailable, so the two renderers never produce duplicate controls.
- Added cleanup coverage for drawer tab changes, close, and reopen. The preview also checks that the React-owned controls render once and that the legacy fallback remains localized.
- Kept the Note editor in the legacy renderer for now. Its cached textarea owns dirty input and a debounce timer across full drawer rerenders. Moving it safely requires an explicit draft-state lifecycle.

## Verification

- `pnpm build`
- `pnpm test:unit` — 600 passed.
- `pnpm test:cli` — 119 passed, 1 skipped.
- `pnpm test:cdp` — 1 passed.
- `pnpm test:browser` — 124 UI, 4 development-host, 10 development-preview and 4 historical-parity tests passed.
- `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` — 320 modules and 849 dependencies, `pnpm check:template`, `pnpm check:budget` and all 14 `pnpm check:reproducibility` fixtures passed.
- `git diff --check` passed.

## Remaining work

Phase 5 remains in progress. The drawer's details, relationships, variants and side-by-side comparison, and feature workspace sections for ideas and Claude handoff still need migration. Phase 5 exit criteria are therefore open. The project-owned Reference markup remains build-time HTML and keeps its compatibility tests.
