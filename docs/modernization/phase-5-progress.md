# Phase 5 progress — first React islands

Updated 2026-12-15

## Completed

- The Boards, Decisions and User Flows surfaces already use React islands inside the legacy shell.
- Migrated the feature drawer's Priority and Phase controls into `FeaturePlanControls`.
- Migrated the feature drawer's relationship list into `FeatureRelationships`. The island receives prepared rows and the render-time translator, while navigation, relationship removal and workspace commands remain owned by the legacy host.
- Migrated the Decisions drawer's variant list and actions into `FeatureVariants`. The island receives prepared variant state and the render-time translator, while preview, comparison, choose, rejection and clear commands remain owned by the legacy host.
- Preserved directed `needs` and `related` relationships, including their existing persistence and undo/redo behavior. The drawer now tracks multiple island cleanup callbacks and releases them on rerender, tab changes and close.
- Kept command creation and persistence in the legacy host through `wsFeatureCommand`. The island receives prepared values, choices and the render-time translator, and preserves the existing `data-fkey` hooks.
- Preserved the variant controls' read-only and write-access gates and their existing `data-fkey` hooks. Preview and comparison remain available in read-only mode. Choose, reject and clear remain available only with write access.
- Unmount variant roots before replacing the Decisions section. Added browser coverage for preview delegation, variant rejection and selection, clearing choices, read-only/write transitions, comparison availability, rerender cleanup and the legacy fallback.
- The island host carries `data-i18n-skip`. The legacy Priority and Phase controls are created only when the React mount is unavailable, so the two renderers never produce duplicate controls.
- Added drawer preview coverage for relationship localization in Russian, translated accessibility labels, removal actions, tab changes, close and reopen. The legacy fallback is also tested with relationship data and remains localized when React is disabled.
- Kept the Note editor in the legacy renderer for now. Its cached textarea owns dirty input and a debounce timer across full drawer rerenders. Moving it safely requires an explicit draft-state lifecycle.

## Verification

- Current slice — `pnpm test:unit` passed 606 tests, and `node --test tool/test/dev-preview.test.mjs` passed all 13 tests.
- Current slice — `pnpm typecheck`, `pnpm lint`, `pnpm build`, Prettier checks for the touched source and test files, and `git diff --check` passed.
- Current rerun — the complete UI browser suite passed all 124 tests. The earlier combined browser run's single Roadmap grouping failure passed both in isolation and in this full UI rerun, so the failure was not reproduced.
- Previous broader checkpoint — `pnpm test:cli` passed 119 tests with 1 skipped, `pnpm test:cdp` passed 1 test, and `pnpm test:browser` passed 124 UI, 4 development-host, 11 development-preview and 4 historical-parity tests.
- Previous broader checkpoint — `pnpm check:legacy-types`, `pnpm format:check`, `pnpm check:architecture` (322 modules and 855 dependencies), `pnpm check:template`, `pnpm check:budget` and all 14 `pnpm check:reproducibility` fixtures passed.
- `git diff --check` passed.

## Remaining work

Phase 5 remains in progress. The drawer's details and side-by-side comparison view, and feature workspace sections for ideas and Claude handoff still need migration. Phase 5 exit criteria are therefore open. The project-owned Reference markup remains build-time HTML and keeps its compatibility tests.
