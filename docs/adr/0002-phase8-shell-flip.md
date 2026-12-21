# ADR 0002 — Phase 8 Shell Flip and First-Load Budget Rebalancing

- **Status:** Accepted
- **Date:** 2026-12-21
- **Context:** `docs/modernization/plan.md` (Revision 2, §16 Phase 8)

## Context

During Phases 5–7 of the strangler migration, every React view shipped inside `tool/panel/fm-islands.js` kept a duplicate legacy DOM renderer inside `apps/panel/legacy/panel.js` (`tool/panel/fm-panel.js`) so local preview tests could toggle individual islands on or off with `FEATURE_MAP_DEV_REACT_*` flags and verify fallback parity.

By commit `03e25d6`, thirteen major views and controls already run in React in production (`PanelTopbar` + global keyboard/shell layout, `FeatureNews`, `FeatureKpis`, `FeatureFacets`, `FeatureTable` + `FeatureTableCopyMenu`, `FeatureRoadmap`, `FeatureOverview`, `FeatureGraph` SVG, `FeatureQueue`, `FlowOverview`, `DecisionsOverview` + `DecisionsCardList` + `DecisionsSuggestions`, `BoardTable` + `BoardsSync` + `BoardsCoverage`, and the feature drawer sections `FeatureDrawerHeader`, `FeatureDetails`, `FeaturePlanControls`, `FeatureNoteEditor`, `FeatureRelationships`, `FeatureVariants`, `FeatureComparison`, and `FeatureWorkspace`), backed by 135 Chrome oracle tests in `tool/test/ui.test.mjs`, 40 preview tests in `tool/test/dev-preview.test.mjs`, 4 dev-host tests, 4 historical-fixture parity tests, and 779 Vitest unit tests.

Keeping those dual fallback renderers in `apps/panel/legacy/panel.js` had two costs:

1. **Wasted shipped payload:** `fm-panel.js` carried ~46 KB raw (~12 KB gzip) of minified dead legacy DOM builders (over 3,100 source lines) that never execute in production because `fm-islands.js` is always loaded first.
2. **Artificial split-budget deadlock:** `scripts/check-page-budget.mjs` enforced separate caps (`PAGE_BUDGET`: 560,000 raw / 150,000 gzip; `ISLAND_BUDGET`: 300,000 raw / 90,000 gzip) without capping combined first-load bytes (`802,221 raw / 238,439 gzip` at `03e25d6`). With only 1,067 raw bytes left under `ISLAND_BUDGET`, migrating the remaining Phase 8 surfaces (Graph overlays, Dialogs, Drawer shell, Workspace chrome, and App shell) out of `fm-panel.js` into React was blocked even though moving code out of `fm-panel.js` and retiring the legacy IIFE shrinks combined first-load substantially.

## Decision

1. **Retire migrated legacy fallbacks incrementally across Phase 8 slices (Slices 22–25):**
   - **Slice 22 (Phase 8A):** Delete the thirteen already-migrated legacy fallback DOM builders and legacy shell keyboard fallback from `apps/panel/legacy/panel.js`, switch `apps/panel/dev/legacy-preview.mjs` to mount the full Vite `/src/entries/artifact.tsx` island bundle by default (matching production `fm-islands.js`), and update preview/browser tests to verify React rendering, lifecycle, i18n, and accessibility directly instead of disabling `window.FeatureMapIslands`.
   - **Slice 23 (Phase 8B):** Migrate remaining Features/Overview controls (`renderActive`, `renderOvCtl`), dialogs (`#keysPop`, `#toast`), Graph overlays/popovers (`peekCard`, `listsPop`, `filtersPop`, `flowsPop`, `linkPop`, `actionBar`, `currentPop`), and Drawer shell / Add-Feature drawer into React.
   - **Slice 24 (Phase 8C):** Migrate Workspace chrome (`wsTop`, `wsRail`, `wsBar`, `wsMenu`, `wsListsPop`, `wsPeek`, `wsEdgeCard`, `wsKeyPanel`) into React backed by the existing Zustand stores and command controllers in `apps/panel/src/state/`.
   - **Slice 25 (Phase 8D):** Complete the Shell Flip — move application bootstrap, routing (C4), Reference HTML visibility preservation (C4), Workspace G6 host controller, and the `window.FeatureMapPanel` test facade (C6) into modular TypeScript modules under `apps/panel/src/app/`, remove the legacy IIFE (`apps/panel/legacy/panel.js`), and remove the `MutationObserver` DOM pass from `tool/panel/i18n/translate.js` while keeping `window.FeatureMapI18n.tr` (C7).

2. **Enforce a strictly tighter combined `FIRST_LOAD_BUDGET` alongside explicit rebalanced split caps in `scripts/check-page-budget.mjs`:**
   - Add an enforced **`FIRST_LOAD_BUDGET`** strictly below the pre-Phase-8 `802,221 raw / 238,439 gzip` baseline (`770,000 raw / 230,000 gzip` for Phase 8 parity slices 22–26B; Phase 8D Final Shell Flip commit `52e6c36` measured `758,054 raw / 229,981 gzip`, saving `44,167 raw` and `8,458 gzip` bytes vs `03e25d6`, leaving 19 gzip bytes under the parity cap).
   - **Post-parity feature allocation (Slices 27–28):** To ship the two post-parity backlog capabilities (`plan.md` §5.2 outdated approval detection & re-review, and §12.1 additive `Cmd+K`/`Ctrl+K` command palette) without weakening raw or split caps, allocate `+3,000` gzip bytes on `FIRST_LOAD_BUDGET` (`770,000 raw / 233,000 gzip`), keeping shipped first-load strictly at least `32,221 raw` and `5,439 gzip` bytes below pre-Phase-8 `03e25d6` (`802,221 / 238,439`). Slice 27 (§5.2) measured `+832` gzip bytes (`760,758 raw / 230,813 gzip`); Slice 28 (§12.1) measured `+2,169` gzip bytes (`767,885 raw / 232,982 gzip` total, still `34,336 raw` and `5,457 gzip` bytes below `03e25d6`).
   - Tighten **`PAGE_BUDGET`** as dead legacy code leaves `fm-panel.js` (from `560,000 / 150,000` -> `470,000 / 140,000` in Slice 22 -> `435,000 / 135,000` in Phase 8D).
   - Explicitly rebalance **`ISLAND_BUDGET`** (from `300,000 / 90,000` to `420,000 / 125,000`) to accommodate the remaining Phase 8 & post-parity React views while `FIRST_LOAD_BUDGET` guarantees net shipped first-load bytes strictly decrease relative to pre-Phase-8.

## Consequences

- Every Phase 8 slice reduces or holds down combined shipped raw and gzip first-load weight while preserving all frozen contracts **C1–C12** (read-only designs, additive C2 PM database, C3 tool self-containment, C4 routes & Reference HTML, C5 browser storage, C6 `window.FeatureMapPanel` & `data-fkey`, C7 i18n dictionaries & `FeatureMapI18n.tr`, C8 keyboard shortcuts, C9 `FeatureBind`, C10 Artifact publish verification, C11 schemas, C12 AntV G6 5.1.1 with SRI).
- External consumer (`../psyght`) visual comparison and hosted Claude Artifact checks remain explicitly tracked as external release gates outside local synthetic verification.
