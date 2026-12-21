# Phases 8–10 progress — Islands, Agent Control Plane, Preview Subsystem, and Standalone Web Build

Updated 2026-12-21

- **Phase 9 (Agent integration):** Complete locally.
- **Phase 10 (Preview subsystem & standalone web build):** Complete locally — C9 modularization, §11.1 CSP hardening + opaque-origin `sandbox="allow-scripts"` preview isolation with a per-frame nonce-validated `postMessage` bridge, and §15.2 standalone browser host/build are all landed and verified locally.
- **Phase 8 (Shell flip & legacy retirement):** Complete locally — all views, controls, dialogs, Graph overlays, Drawer shell, and Workspace chrome run in React 19; `MutationObserver` removed from `tool/panel/i18n/translate.js` (render-time i18n, C7); `apps/panel/legacy/panel.js` retired and replaced by 15 modular TypeScript modules under `apps/panel/src/app/` compiled to `tool/panel/fm-panel.js`. External `../psyght` visual comparison and hosted Claude Artifact checks remain release gates below.

## Completed

### Phase 9 — Agent control plane

- Restored preview regressions (`dev-preview.test.mjs`, `dev-host.test.mjs`, `mock-host.js`) and reconciled contract C2 (`docs/data-contracts.md`, `PM_COLLECTIONS`, `tool/schemas/pm-documents.schema.json`, `PM_CALLS`) for the ninth additive collection `task -> pmTasks`.
- Added shared `AGENTS.md` and `CLAUDE.md` repository instructions codifying module boundaries, C1–C12 invariants, budgets, and verification gates.
- Built the unified read-only product query registry (`packages/core/src/queries/`) and exposed all seven tools (`get_project_context`, `search_features`, `get_feature`, `get_user_flows`, `get_decisions`, `get_design_evidence`, `get_relationships`) identically to:
  - In-page Claude `sample` page tools (`createPanelQueryTools`), reading live PM state.
  - Self-contained CLI (`node tool/bind.mjs query`, compiled to `tool/panel/fm-queries.mjs` via `scripts/build-queries.mjs`).
- Hardened query runtime parity and validation across both `fm-core.js` and `fm-queries.mjs`: strict argument schema validation (rejecting malformed types, blank strings, unknown keys, prototype-chain keys), negative-vs-unavailable app evidence parity, order-independent board catalogue deduplication (preserving distinct canvas-only catalogue entries when no file-specific evidence covers that canvas), `closestFeatures` suggestions separated from product suggestions, and non-aliasing snapshot projections.
- Added additive CLI agent helpers without mutating PM decisions or Claude Design canvases directly:
  - `bind.mjs propose` validates proposals and stages them into `plan/suggestions.json` when `--write` is passed.
  - `bind.mjs task-result` builds and validates a structured task-result payload (optionally saved via `--out`) for downstream persistence into `pmTasks`.
- Wired structured task results, inline proposal triage, and Decisions jumps into the feature drawer Workspace island (`apps/panel/src/ui/drawer/feature-workspace.tsx`), and added `/designs tasks` inspection (`hooks/runtime/tasks.ts`, `hooks/register.ts`).

### Phase 10 — Preview subsystem, CSP hardening, and standalone web build

- Unified all five classic Artifact script bundles (`fm-core.js`, `fm-host.js`, `fm-state.js`, `fm-panel.js` via `scripts/bundle-classic.mjs`, and `fm-viewer.js` via `scripts/build-viewer.mjs`) on Vite 8 Oxc minification, and generated the readable non-minified `tool/viewer.js` copy through `scripts/build-viewer.mjs`.
- Modularized `tool/viewer.js` behind the frozen C9 `FeatureBind` API into `packages/design-preview/src/` (`engine.ts`, `frame-manager.ts`, `preview-bridge.ts`, `binding-resolver.ts`, `highlight-layer.ts`, `walkthrough-player.ts`, `runtime-loader.ts`, `chrome.ts`, `still-preview.ts`, `dom.ts`, `types.ts`, `entry.ts`), covered by unit tests (`binding-resolver.spec.ts`, `engine.spec.ts`, `highlight-layer.spec.ts`, `preview-bridge.spec.ts`, `runtime-loader.spec.ts`) and build checks (`scripts/build-template.test.mjs`).
- Implemented Phase 10 §11.1 board preview isolation (`packages/design-preview/src/runtime-loader.ts` & `preview-bridge.ts`):
  - CSP `<meta>` hardening (`BOARD_CSP_POLICY`, `hardenBoardHtml`) via a linear-time WHATWG HTML5 §13.2.5 prologue and start-tag scanner, plus inline-script safety checks (no literal `<!--` or `<script` in generated viewer bundles) and case-sensitive `/\bclaude\b/` checks in `scripts/build-template.test.mjs`.
  - Opaque-origin `sandbox="allow-scripts"` isolation across all preview iframes (`makeBoardFrame`, variant comparison panes, `renderStillPreview`, and `showBefore`), eliminating direct parent `contentDocument` access and parent `localStorage` mutation while providing an ephemeral per-frame in-memory Web Storage (`localStorage`/`sessionStorage`) shim so boards that read UI state at boot render cleanly without touching host storage (note: `document.cookie` and `indexedDB` remain blocked by the sandbox, and legacy `clearStorage` stays in the config schema for additive compatibility since every frame already starts with clean storage).
  - Per-frame 128-bit nonce + `event.source` + opaque-origin (`"null"`) validated `postMessage` bridge (`injectPreviewBridge`, `parseBridgeMessage`, `postBridgeCommand`) with null-prototype payloads, strict schema/bounds/prototype-key validation, board-whitelist navigation, `clickView` confirmation (with a dedicated 1,000 ms reply window), walkthrough playback (`click`, `select`, `reveal`, `clickView`), and untouched `FeatureBind.withRuntime` compatibility for `bind.mjs render-check` (consumer Psyght and hosted Artifact verification remain external gates below).
- Implemented Phase 10 §15.2 standalone browser host (`apps/panel/src/platform/hosts/standalone.ts`, `standalone-entry.ts`) supporting `read-only` and `local` (`localStorage` under C5-isolated `fmap-standalone-db:<project>:` prefix, emptied-seed tombstones, quota-full startup read/delete resilience, cross-tab `storage` sync, and double-fault storage guards) and the dry standalone web build CLI (`scripts/build-standalone.mjs`, `pnpm build:standalone`) producing both static web directories and self-contained single-file `<product>-feature-map.html` outputs for Layout-1 and Layout-2 projects.

### Phase 8 — Remaining view islands, shared UI patterns, and budget reclamation

- Extracted feature Markdown/TSV export into `packages/core/src/features/feature-export.ts` and migrated remaining Boards surfaces (`BoardsMirror`, `BoardsDriftList`, `BoardsCoverageBody`) to React islands.
- Removed unused `--e-*` CSS custom properties (`plan.md §12`) from `apps/panel/legacy/panel.html`, deduplicated legacy `panel.js` helpers (`renderNews`, `formatWaitingOn`, `peekConnectionsSection`, `peekNoteSection`, `handleShiftDigitPriority`, `flowRelatedItems`, `renderKpis`, `renderFacets`, `whoLineText`, `roNoteText`, `projectFeatureChips`), and unified eleven panel island mount/unmount sites behind `mountPanelIsland` / `unmountPanelIsland`.
- Extracted shared UI patterns (`plan.md §12.1`) into `apps/panel/src/ui/shared/feature-badges.tsx` (`SvgIcon`, `StatusBar`, `FeatureStatusBadge`, `FeatureDesignControl`, `FeatureFlags`) and `apps/panel/src/ui/shared/review-controls.tsx` (`FeatureChipList`, `DisclosureNoteSlot` with live revocation-race safety, external note-clear collapse, and unkeyed transition isolation) shared across Table, Roadmap, Flows, Decisions, Boards, Drawer, Facets, Queue, and Topbar.
- Completed Decisions view React migration by adding `DecisionsSuggestionFilter`, `DecisionsSuggestionTableBody` (`mountDecisionsSuggestions`), and `DecisionsCardList` (`mountDecisionsCards` for `#decList` open questions and `#confList` conflicts) with full C6 `data-fkey` hooks, C7 render-time translation, synchronous `flushSync` focus/scroll semantics, undoable review commands, and legacy fallback parity.
- Completed Phase 8A–8D Shell Flip (ADR 0002):
  - Retired dual legacy fallback DOM renderers, migrated remaining view controls, dialogs, Graph overlays/popovers, Drawer shell & Add-Feature drawer, and Workspace chrome into React 19.
  - Replaced `tool/panel/i18n/translate.js`'s `MutationObserver` DOM pass with boot-time static-shell localization and render-time `T(...)` translation while preserving `window.FeatureMapI18n.tr` (C7) and untouched Reference HTML (C4).
  - Deleted `apps/panel/legacy/panel.js` and replaced it with 15 strictly typed ES modules under `apps/panel/src/app/` compiled to `tool/panel/fm-panel.js`, preserving C1–C12 (`window.FeatureMapPanel`, `data-fkey`, dynamic `window.FMCore` swaps, G6 5.1.1 SRI).
  - Tightened `PAGE_BUDGET` to `435,000 raw / 135,000 gzip` alongside `ISLAND_BUDGET` (`420,000 / 125,000`) and `FIRST_LOAD_BUDGET` (`770,000 / 230,000`).

## Remaining for Post-Parity Backlog and Release

### Post-parity backlog (`plan.md §16`)

1. **Outdated approval on design change (`§5.2`):** Keep PM's approval record intact (C2 additive), surface `"outdated — needs re-review"` when the feature's design changes after approval, and clear on re-approval.
2. **Additive command palette (`§12.1`):** `Cmd+K` / `Ctrl+K` quick jumper with zero collision with C8 shortcuts.
   (`§6.2` conflict-aware undo checking remote changes is already implemented and tested.)

### External & environment verification gates (not executed in local synthetic runs)

- **Consumer project (`../psyght`) visual and release gate:** Interactive Chrome comparison in light and dark themes against Phase 0 captures, deterministic dry builds on Psyght data, and authorized `/designs upgrade` rollout.
- **Hosted Claude Artifact verification:** Live verification of all seven `PM.sample` page tools, `pmTasks` round-trip persistence across roles, and `srcdoc` board CSP behavior inside hosted Claude.
- **Alternate `claude-artifacts` MCP driver:** Deferred per Phase 0 exit reconciliation (native Claude Code Artifact provider remains the active driver).
