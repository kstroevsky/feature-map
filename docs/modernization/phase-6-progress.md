# Phase 6 progress — product-management views

Updated 2026-12-16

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
- Migrated Roadmap columns and feature cards into the `FeatureRoadmap` React island while retaining filtering, sorting, phase grouping, projection assembly, translations, navigation, persistence and commands in the legacy host.
- Preserved selected-feature state, inferred and moved phase metadata, statuses, platform indicators, design navigation through FeatureBind, priorities, flags, empty phases and feature-drawer activation.
- Kept pointer drag-and-drop and keyboard phase movement, including accessible announcements and read-only permission checks, in the React presentation layer. The host still validates and executes every move through `feature.moveToPhase`.
- Added the opt-in `FEATURE_MAP_DEV_REACT_ROADMAP=1` development-preview flag and component/browser coverage for pointer and keyboard moves, design delegation, drawer behavior, read-only access, localized labels, island teardown and legacy fallback.
- Verified that direct Roadmap navigation retains the historical card order and that the generated panel matches its source.

## Verification

- Browser verification passed 128 UI tests, 4 development-host tests, 24 development-preview tests and 4 historical-parity tests. One chained `pnpm test:browser` run had a transient failure in the existing Workspace asynchronous-availability test. Its targeted rerun and the complete development-preview suite both passed.
- `pnpm test:unit` passed 623 tests across 113 files.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (337 modules, 907 dependencies, zero violations), `pnpm build`, `pnpm check:template`, `pnpm check:budget` (480,587 raw / 142,131 gzip bytes), `pnpm check:reproducibility` (14 deterministic fixtures), `pnpm check:legacy-types` and `git diff --check` passed.

## Remaining work

- Migrate Graph to React while preserving its existing SVG drawing and interaction behavior.
- Migrate the KPI strip, facets, queue, recent-visit feed and copy actions.
- Complete the Phase 6 browser and golden-file parity gates, then release the updated panel in Psyght.
