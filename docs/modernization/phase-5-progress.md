# Phase 5 progress — first React islands

Updated 2026-12-15

## Completed

- The Boards, Decisions and User Flows surfaces already use React islands inside the legacy shell.
- Migrated the feature drawer's Priority and Phase controls into `FeaturePlanControls`.
- Migrated the feature drawer's relationship list into `FeatureRelationships`. The island receives prepared rows and the render-time translator, while navigation, relationship removal and workspace commands remain owned by the legacy host.
- Migrated the Decisions drawer's variant list and actions into `FeatureVariants`. The island receives prepared variant state and the render-time translator, while preview, comparison, choose, rejection and clear commands remain owned by the legacy host.
- Migrated the feature drawer's details header into `FeatureDrawerDetails`. The legacy host prepares phase, status, platform checks, provenance, priority, parity and issue data, and retains confirmation and undo commands through `wsFeatureCommand`.
- Preserved read-only confirmation gates, the existing feature hooks, Russian translations for composed provenance and parity text, and the legacy fallback for environments where the React island is unavailable. Suggested additions remain on the legacy renderer.
- Preserved directed `needs` and `related` relationships, including their existing persistence and undo/redo behavior. The drawer now tracks multiple island cleanup callbacks and releases them on rerender, tab changes and close.
- Kept command creation and persistence in the legacy host through `wsFeatureCommand`. The island receives prepared values, choices and the render-time translator, and preserves the existing `data-fkey` hooks.
- Preserved the variant controls' read-only and write-access gates and their existing `data-fkey` hooks. Preview and comparison remain available in read-only mode. Choose, reject and clear remain available only with write access.
- Unmount variant roots before replacing the Decisions section. Added browser coverage for preview delegation, variant rejection and selection, clearing choices, read-only/write transitions, comparison availability, rerender cleanup and the legacy fallback.
- Added browser coverage for feature confirmation and undo, localized provenance, read-only access, drawer rerender cleanup, close and reopen. Component tests cover status, platform checks, provenance, parity, issue links and translated labels.
- The island host carries `data-i18n-skip`. The legacy Priority and Phase controls are created only when the React mount is unavailable, so the two renderers never produce duplicate controls.
- Added drawer preview coverage for relationship localization in Russian, translated accessibility labels, removal actions, tab changes, close and reopen. The legacy fallback is also tested with relationship data and remains localized when React is disabled.
- Kept the Note editor in the legacy renderer for now. Its cached textarea owns dirty input and a debounce timer across full drawer rerenders. Moving it safely requires an explicit draft-state lifecycle.

## Verification

- Current slice — `pnpm test:unit` passed 611 tests, and `node --test tool/test/dev-preview.test.mjs` passed all 14 tests.
- Current slice — `pnpm typecheck`, `pnpm lint`, `pnpm check:architecture` (326 modules and 869 dependencies), `pnpm build`, Prettier checks for the touched source and test files, and `git diff --check` passed.
- Current full browser run — `pnpm test:browser` passed all 146 tests: 124 UI, 4 development-host, 14 development-preview and 4 historical-parity tests. The previously intermittent Roadmap grouping assertion also passed in the complete rerun.
- Previous broader checkpoint — `pnpm test:cli` passed 119 tests with 1 skipped, `pnpm test:cdp` passed 1 test, and `pnpm test:browser` passed 124 UI, 4 development-host, 11 development-preview and 4 historical-parity tests.
- Previous broader checkpoint — `pnpm check:legacy-types`, `pnpm format:check`, `pnpm check:architecture` (322 modules and 855 dependencies), `pnpm check:template`, `pnpm check:budget` and all 14 `pnpm check:reproducibility` fixtures passed.
- `git diff --check` passed.

## Remaining work

Phase 5 remains in progress. The drawer's side-by-side comparison view and feature workspace sections for ideas and Claude handoff still need migration. Phase 5 exit criteria are therefore open. The Note editor remains in the legacy renderer pending an explicit draft-state lifecycle. The project-owned Reference markup remains build-time HTML and keeps its compatibility tests.
