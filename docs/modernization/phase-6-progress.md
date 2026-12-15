# Phase 6 progress — product-management views

Updated 2026-12-15

## Completed

- Migrated the Overview matrix into the `FeatureOverview` React island while retaining the legacy shell and the existing core projection.
- Kept projection assembly, translations, tooltip data, filtering, navigation, persistence and feature actions in the legacy host. React owns matrix rendering, tooltip positioning, category controls and keyboard focus navigation through explicit callbacks.
- Preserved existing Overview CSS classes, `data-fkey` hooks, selected-feature behavior, category highlighting, phase and area navigation, feature drawer activation, localized labels and the legacy fallback.
- Added an opt-in `FEATURE_MAP_DEV_REACT_OVERVIEW=1` development-preview flag so the migration can be tested independently.
- Added browser coverage for category filtering, highlighted-feature navigation, keyboard movement, feature activation, view changes, island unmount/remount, legacy fallback and Russian labels.
- Migrated the feature table rows and group headers into the `FeatureTableBody` React island while retaining projection assembly, translations, filters, sorting, selection, persistence and commands in the legacy host.
- Preserved status and platform indicators, inferred phases, design navigation, priority editing and read-only permissions, suggestion and quality rows, issue and question counts, visit flags, notes, collapsed groups and feature-drawer activation.
- Added an opt-in `FEATURE_MAP_DEV_REACT_TABLE=1` development-preview flag. The default development preview and production template continue to use the legacy renderer.
- Added component and browser coverage for grouped rows, row actions, priority writes, read-only permissions, fallback and remount behavior, and the default-off configuration.
- Verified that `tool/panel/fm-panel.js` is current with `apps/panel/legacy/panel.js`.

## Verification

- Browser suites passed 128 UI, 4 development-host, 22 development-preview and 4 historical-parity tests. The full `pnpm test:browser` run passed before the default-off preview regression was added, and the updated 22-test preview suite passed afterward.
- `pnpm test:unit` passed 620 tests across 112 files.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (335 modules, 900 dependencies, zero violations), `pnpm build`, `pnpm check:template`, `pnpm check:budget` (479,358 raw / 141,784 gzip bytes), `pnpm check:reproducibility` (14 deterministic fixtures), `node scripts/build-panel.mjs --check`, `pnpm check:legacy-types` and `git diff --check` passed.

## Remaining work

- Migrate Roadmap to React.
- Migrate Graph to React while preserving its existing SVG drawing and interaction behavior.
- Migrate the KPI strip, facets, queue, recent-visit feed and copy actions.
- Complete the Phase 6 browser and golden-file parity gates, then release the updated panel in Psyght.
