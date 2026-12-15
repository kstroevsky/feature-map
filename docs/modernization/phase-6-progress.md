# Phase 6 progress — product-management views

Updated 2026-12-15

## Completed

- Migrated the Overview matrix into the `FeatureOverview` React island while retaining the legacy shell and the existing core projection.
- Kept projection assembly, translations, tooltip data, filtering, navigation, persistence and feature actions in the legacy host. React owns matrix rendering, tooltip positioning, category controls and keyboard focus navigation through explicit callbacks.
- Preserved existing Overview CSS classes, `data-fkey` hooks, selected-feature behavior, category highlighting, phase and area navigation, feature drawer activation, localized labels and the legacy fallback.
- Added an opt-in `FEATURE_MAP_DEV_REACT_OVERVIEW=1` development-preview flag so the migration can be tested independently.
- Added browser coverage for category filtering, highlighted-feature navigation, keyboard movement, feature activation, view changes, island unmount/remount, legacy fallback and Russian labels.
- Regenerated `tool/panel/fm-panel.js` from `apps/panel/legacy/panel.js` and verified that the generated file is current.

## Verification

- `pnpm test:browser` passed all 155 tests — 128 UI, 4 development-host, 19 development-preview and 4 historical-parity tests.
- `pnpm test:unit` passed 617 tests across 111 files.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (333 modules, 893 dependencies, zero violations), `pnpm build`, `pnpm check:template`, `pnpm check:budget` (474,867 raw / 140,763 gzip bytes), `pnpm check:reproducibility` (14 deterministic fixtures), `node scripts/build-panel.mjs --check` and `git diff --check` passed.

## Remaining work

- Migrate Table and Roadmap to React.
- Migrate Graph to React while preserving its existing SVG drawing and interaction behavior.
- Migrate the KPI strip, facets, queue, recent-visit feed and copy actions.
- Complete the Phase 6 browser and golden-file parity gates, then release the updated panel in Psyght.
