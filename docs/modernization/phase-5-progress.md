# Phase 5 progress — first React islands

Updated 2026-12-15

## Completed

- The Boards, Decisions and User Flows surfaces already use React islands inside the legacy shell.
- Migrated the feature drawer's Priority and Phase controls into `FeaturePlanControls`.
- Migrated the feature drawer's relationship list into `FeatureRelationships`. The island receives prepared rows and the render-time translator, while navigation, relationship removal and workspace commands remain owned by the legacy host.
- Migrated the Decisions drawer's variant list and actions into `FeatureVariants`. The island receives prepared variant state and the render-time translator, while preview, comparison, choose, rejection and clear commands remain owned by the legacy host.
- Migrated the feature drawer's details header into `FeatureDrawerDetails`. The legacy host prepares phase, status, platform checks, provenance, priority, parity and issue data, and retains confirmation and undo commands through `wsFeatureCommand`.
- Migrated the side-by-side comparison pane chrome into `FeatureComparison`. React owns pane labels, status indicators, play controls and the frame/error hosts. The legacy viewer retains iframe creation, board rendering, highlighting, zooming, panning and frame lifecycle.
- The comparison mount validates both pane hosts, provides idempotent cleanup, restores the exact previous `data-i18n-skip` attribute and preserves the legacy renderer as a fallback if React mounting fails.
- Added component and browser coverage for both panes, legacy frame rendering, play/variant transitions, close, board-render errors and restoration of a pre-existing host attribute. The production viewer tests continue to exercise the legacy comparison renderer.
- Preserved read-only confirmation gates, the existing feature hooks, Russian translations for composed provenance and parity text, and the legacy fallback for environments where the React island is unavailable. Suggested additions remain on the legacy renderer.
- Preserved directed `needs` and `related` relationships, including their existing persistence and undo/redo behavior. The drawer now tracks multiple island cleanup callbacks and releases them on rerender, tab changes and close.
- Kept command creation and persistence in the legacy host through `wsFeatureCommand`. The island receives prepared values, choices and the render-time translator, and preserves the existing `data-fkey` hooks.
- Preserved the variant controls' read-only and write-access gates and their existing `data-fkey` hooks. Preview and comparison remain available in read-only mode. Choose, reject and clear remain available only with write access.
- Unmount variant roots before replacing the Decisions section. Added browser coverage for preview delegation, variant rejection and selection, clearing choices, read-only/write transitions, comparison availability, rerender cleanup and the legacy fallback.
- Added browser coverage for feature confirmation and undo, localized provenance, read-only access, drawer rerender cleanup, close and reopen. Component tests cover status, platform checks, provenance, parity, issue links and translated labels.
- The island host carries `data-i18n-skip`. The legacy Priority and Phase controls are created only when the React mount is unavailable, so the two renderers never produce duplicate controls.
- Added drawer preview coverage for relationship localization in Russian, translated accessibility labels, removal actions, tab changes, close and reopen. The legacy fallback is also tested with relationship data and remains localized when React is disabled.
- Migrated the feature detail's Note editor into `FeatureNoteEditor`. The legacy host owns the per-feature draft, dirty flag, 900 ms debounce and `wsFeatureCommand` save. This preserves pending input across drawer rerenders, tab changes, close/reopen and React unmounts. The legacy `noteArea` remains as the fallback when the React island is unavailable.
- Added component coverage for the note field's accessible label, placeholder, feature hook and read-only state, plus a browser integration test for debounce timing, draft restoration, pending-save behavior and persisted-value restoration.
- Migrated the feature Workspace's ideas, Claude questions and agent-task handoff into `FeatureWorkspace`. The legacy host retains command execution, persistence, asynchronous Claude and task submission, availability checks, and per-feature drafts across island remounts. The React island subscribes to the existing assistant store and preserves the existing `data-fkey` hooks.

## Verification

- Current full browser run — `pnpm test:browser` passed all 153 tests: 128 UI, 4 development-host, 17 development-preview and 4 historical-parity tests.
- Current full checks — `pnpm test:unit` passed 617 tests across 111 files. `pnpm test:cli` passed 119 tests with 1 skipped, and `pnpm test:cdp` passed 1 test. `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (332 modules and 889 dependencies), `pnpm build`, `pnpm check:budget` (472,971 raw / 140,253 gzip bytes), `pnpm check:reproducibility` (14 deterministic fixtures), `pnpm check:template` and `git diff --check` passed.
- Two intermittent failures from the preceding full run did not recur. The Workspace confirmation test passed five consecutive targeted reruns and the complete browser suite. The initial causes remain unconfirmed.
- Previous broader checkpoint — `pnpm test:cli` passed 119 tests with 1 skipped, `pnpm test:cdp` passed 1 test, and `pnpm test:browser` passed 124 UI, 4 development-host, 11 development-preview and 4 historical-parity tests.
- Previous broader checkpoint — `pnpm check:legacy-types`, `pnpm format:check`, `pnpm check:architecture` (322 modules and 855 dependencies), `pnpm check:template`, `pnpm check:budget` and all 14 `pnpm check:reproducibility` fixtures passed.
- `git diff --check` passed.

## Remaining work

The planned Phase 5 React-island migration is complete in the codebase. The project-owned Reference markup remains build-time HTML by design and its compatibility tests pass. The remaining Phase 5 exit gate is releasing the updated panel in Psyght. The next code phase is Phase 6, which migrates Table, Roadmap, Overview and Graph while retaining the existing SVG drawing, followed by the KPI strip, facets, queue, recent-visit feed and copy actions.
