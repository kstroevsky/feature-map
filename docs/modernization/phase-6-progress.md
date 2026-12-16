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
- Migrated the graph's SVG presentation into the `FeatureGraph` React island. The legacy host retains graph projection, geometry, filtering, translations, tooltips, selection, navigation, queue state and pointer/keyboard interactions.
- Preserved area progress, connection bundles and hit targets, directed edges, node conditions, selected and peek states, queue badges, lasso and area selection, hover focus and accessible labels.
- Added the opt-in `FEATURE_MAP_DEV_REACT_GRAPH=1` development-preview flag. The default preview and production template continue to use the legacy SVG renderer.
- Added component and browser coverage for node activation, directional keyboard navigation, layer changes, clean React remounts, legacy fallback and exact SVG `innerHTML` parity between the two renderers.
- Verified that `tool/panel/fm-panel.js` is current with `apps/panel/legacy/panel.js`.
- Migrated the KPI strip into the `FeatureKpis` React island. The legacy host retains KPI projection, phase selection, readiness indicators and blocker filtering.
- Added the opt-in `FEATURE_MAP_DEV_REACT_KPIS=1` flag and component/browser coverage for KPI rendering, filters, navigation, fallback and remount behavior.
- Migrated facet controls into the `FeatureFacets` React island while keeping facet values, filter state and feature selection in the legacy host.
- Added the opt-in `FEATURE_MAP_DEV_REACT_FACETS=1` flag and component/browser coverage for facet selection, counts, reset behavior, localized labels and legacy fallback.
- Migrated queue rendering into the `FeatureQueue` React island. The legacy host retains queue projection, commands, selection, persistence and drag-state coordination.
- Preserved queue order, open/peek behavior, move-up/down and remove actions, drag-and-drop ordering, read-only behavior, empty state and the legacy fallback.
- Added the opt-in `FEATURE_MAP_DEV_REACT_QUEUE=1` flag, component tests and differential browser tests covering legacy/React ordering, dragging, removal, navigation, island teardown and read-only permissions.
- Regenerated `tool/panel/fm-panel.js` from the legacy source as part of the production build.
- Migrated the last-visit activity feed and new-since-last-visit feature badge into the `FeatureNews` React island. The legacy host retains the news projection, seen-state persistence, feature navigation, filtering and mark-as-seen actions.
- Preserved feature, board, removal and activity summaries, localized labels, the feature-count badge, delegated actions and the legacy fallback. Added component coverage for feed content, truncation and badge counts, plus browser coverage for delegated actions and cleanup of both React roots.
- Migrated the table's Markdown and TSV copy-menu controls into the `FeatureTableCopyMenu` React island. The legacy host retains row selection, serialization, clipboard access and the fallback menu.
- Added component and browser coverage for both export formats, delegated copy actions, default-off behavior and island lifecycle.

## Verification

- `pnpm test:browser` passed all 172 tests — 128 UI, 4 development-host, 36 development-preview and 4 historical-parity tests.
- `pnpm test:unit` passed 636 tests across 119 files. `pnpm test:cli` passed 119 of 120 tests, with one skipped.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture`, `pnpm check:legacy-types`, `pnpm build`, `pnpm check:template`, `pnpm check:budget` (487,562 raw / 144,370 gzip bytes), and `pnpm check:reproducibility` passed.
- The build confirmed that the generated panel matches its source. All 14 reproducibility fixtures produced deterministic output.

## Remaining work

- Phase 6 code migration and automated parity gates are complete. The production template still defaults to the legacy renderers while the React islands remain opt-in in the development preview.
- Release the updated panel in Psyght after the outstanding Phase 0 review and release checks. No publish was performed in this work session.
