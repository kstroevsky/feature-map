# Phase 2 and Phase 3 progress

## 2026-12-14 — Phase 3 write-path audit

- Traced production product-document mutations from command entry points to persistence. Workspace feature, variant, idea, review, queue, and saved-list changes flow through their command controllers and `WorkspaceHistoryController`, then through the legacy write adapter into `createDocumentWriteCoordinator`. The coordinator is the only production path that calls document `set`, `update`, or `delete` for PM product records. `FeatureMapPanel.writeForTest` remains a test-only hook.
- Classified the remaining direct database writes. `pmLog` is a best-effort audit side effect after a successful product write and retains the stable operation ID. `data/users/<uid>/seen` stores private per-user visit metadata for cross-device history through `loadSeen` and `saveSeen`. These records are outside the product-command model. Collection subscriptions remain read-only. No additional direct product-document mutation paths were found.
- Reviewed operation sequencing, optimistic application, stable operation identity, retry payloads, partial updates, deletion races, queued-write rebasing, snapshot refresh, rollback, failure reconciliation, and synchronization status. Existing unit and browser regressions cover refused, unavailable, quota, revoked, and concurrent-write scenarios, plus undo/redo and reload persistence.
- Phase 3 exit criteria are satisfied. Every production product-changing write enters through a command, fake-host failure scenarios pass, and historical compatibility checks pass for 0.11.0 and `fold`. The next phase is the Page Host Ports integration audit. Workspace rendering remains scheduled for Phase 7.
- Verification passed `pnpm test:unit` (543 tests across 99 files), `pnpm test:browser` (119 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (119 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm build`, `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (304 modules and 806 dependencies, zero violations), `pnpm check:template`, `pnpm check:budget` (527,564 raw and 145,359 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-13 — Workspace queue command ownership

- Extended `createWorkspaceCommandController` to own queue command planning and application. It obtains the command-specific queue context, delegates rank calculation to `planQueueRankChanges`, and sends the resulting `feature.moveInQueue` command through the existing validated workspace-history path.
- Removed the legacy panel's separate queue-planning and rank-application wrappers. The panel retains permission checks, command labels, notifications, and interaction flow. The adapter preserves the previous empty `queueIds` context for removal commands.
- Preserved sparse rank updates, queue/navigation ordering, no-op boundaries, persistence, and undo/redo. Added controller coverage for context-driven planning and validated rank application.
- Verification passed `pnpm test:unit` (524 tests across 96 files), `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (298 modules and 793 dependencies, zero violations), `pnpm check:template`, `pnpm check:budget` (524,349 raw and 144,624 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`. The complete `pnpm test:browser` run passed 117 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests. After the final queue-context compatibility adjustment, the two affected queue/list persistence browser regressions passed again.
- Next, continue the Phase 3 command/store audit and close remaining write-path gaps. The Phase 2 calculation extraction is complete. Workspace rendering remains scheduled for Phase 7.

## 2026-12-13 — Workspace position ownership and feature dragging

- Extracted persisted workspace area positions (`apos`) and manual feature positions (`mpos`) into `createWorkspacePositions` under `apps/panel/src/state`. The legacy panel retains enumerable `WSV.apos` and `WSV.mpos` compatibility accessors, preserving the existing `-ws` storage schema, hydration, `wsSave`, and workspace export behavior.
- Preserved independent position maps per layout. Automatic area placement updates only the active layout, feature dragging persists only the active layout, and Re-arrange resets both maps for the active layout while leaving every other layout untouched.
- Fixed feature dragging with G6 5.1.1's Canvas renderer. Its built-in `drag-element` behavior did not receive the expected node drag events because the DOM target is the shared canvas. The panel now handles G6 hit-tested pointer events for micro-level feature nodes, preserving Shift/lasso interaction, primary-pointer tracking, a movement threshold, and persisted positions.
- Added focused state tests and a browser regression covering force and hierarchy dragging, full-reload restoration, layout-independent reset behavior, automatic area-position preservation, and the legacy compatibility facade.
- Verification passed `pnpm build`, `pnpm test:unit` (471 tests across 85 files), `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (276 modules and 743 dependencies), `pnpm check:template`, `pnpm check:budget` (506,074 raw and 139,948 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.
- Next, inventory the remaining legacy-owned state against the Phase 2 extraction list before choosing another module. Workspace rendering remains scheduled for Phase 7.

## 2026-12-13 — Workspace viewer preference ownership

- Extended `createWorkspaceViewer` to own the four remaining persisted viewer preferences: `lines`, `areaLinks`, `screenLines`, and `key`. The legacy panel now exposes them through the same compatibility facade as layout, layers, rail, and flow; storage hydration, normalization, and `wsSave` remain in the panel orchestration layer.
- Preserved the historical `-ws` storage key and existing saved values. New installations default to lines/area links/screen lines off and the key on. Older or partially saved records retain their existing layout and rail values while missing or `null` new fields receive defaults.
- Added focused state coverage for independent preference updates and a browser regression covering new-install defaults, partial legacy-state normalization, independent toggles, persistence, and reload restoration.
- Verification passed `pnpm build`, `pnpm test:unit` (467 tests across 84 files), `pnpm test:browser` (116 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (274 modules and 739 dependencies), `pnpm check:template`, the page-size budget (504,036 raw and 139,274 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-12 — Canonical document snapshot refresh controller

- Extracted the asynchronous canonical-document refresh lifecycle into `createDocumentSnapshotRefreshController` under `apps/panel/src/state`. The controller owns per-document read coalescing, follow-up reads after invalidation, cache-version checks, confirmed-snapshot validation, cache and local-version reconciliation, deletion handling, overwrite/failure reconciliation, and synchronization-count settlement. The legacy panel supplies the host, cache, rendering, and status adapters.
- Preserved the rule that refreshes run only when requested and no write is pending. A read is discarded if a write starts or the server-cache version changes while it is in flight. Cache-backed and pending-write snapshots remain rejected, failed reads leave refresh work pending, and concurrent invalidations are drained before the refresh promise settles whenever no write is pending.
- Added 13 focused test cases covering idle and queued-write behavior, unavailable readers, coalesced and repeated requests, cache-version changes, unconfirmed snapshots, writes beginning during reads, confirmed updates, remote deletion, failed-read recovery state, concurrent pending work, and read-only settlement.
- Verification passed `pnpm build`, `pnpm test:unit` (455 tests across 82 files), `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (270 modules and 728 dependencies), `pnpm check:template`, the page-size budget (502,287 raw and 138,913 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-12 — Ordered document-operation rebasing

- Extracted FIFO rebasing of queued document operations into `rebaseDocumentOperations` in shared core. Each operation is rebased against the result of its predecessor, and the helper returns the final optimistic document while preserving the original queue-entry identities.
- The legacy panel now applies the returned rebase steps and keeps UI updates in the panel. Shared core owns the ordered persistence calculation. The pending-write queue reuses the shared rebased-field type.
- Preserved the original field patches, per-operation metadata, server document version, deletion markers, and delete-then-recreate behavior. Added focused tests for sequential updates, input immutability, and recreation after a queued deletion. Existing browser regressions for failed predecessors and remote commits passed.
- Verification passed the panel build, `pnpm test:unit` (396 tests across 77 files), `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), typechecking, legacy JavaScript typechecking, lint, formatting, architecture checks (260 modules and 695 dependencies), template consistency, the page-size budget (495,488 raw and 137,197 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-12 — Document snapshot refresh tracking

- Moved pending refresh markers, requested follow-up markers, and active per-document refresh promises into `createDocumentSnapshotRefreshStore` under `apps/panel/src/state`. The legacy panel retains the asynchronous refresh lifecycle, canonical snapshot validation, retry policy, and conflict decisions.
- Preserved promise identity checks when clearing completed refreshes, coalescing of concurrent refresh requests, and exact kind-scoped projection of active refreshes for collection reconciliation.
- Added four focused tests for independent pending/requested state, stale-promise cleanup protection, exact kind projection, and independent panel instances.
- Verification passed `pnpm build`, 394 unit tests across 77 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (260 modules and 695 dependencies), `pnpm check:template`, the page-size budget (495,078 raw and 137,098 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-12 — Server document cache ownership

- Moved confirmed server document snapshots and per-document server revisions into `createServerDocumentCacheStore` under `apps/panel/src/state`. The legacy panel now uses the store for document lookup, per-kind snapshots, revision reads and updates, and revision projections for collection reconciliation. The panel retains decisions about conflict reconciliation, pending refreshes, retry timing, and applying confirmed snapshots.
- Preserved independent snapshots and revisions across document kinds, document-body identity, and the exact `kind/` prefix when projecting revisions. Prototype-like document IDs remain safe in revision projections.
- Added five focused tests for document lookup, kind snapshot replacement, per-document revision isolation, kind-scoped revision projection with prototype-like IDs, and independent panel instances.
- Verification passed `pnpm build`, 390 unit tests across 76 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (258 modules and 692 dependencies), `pnpm check:template`, the page-size budget (494,213 raw and 136,914 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-12 — Local document version ownership

- Moved locally acknowledged document bodies into `createLocalDocumentVersionStore` under `apps/panel/src/state`. The store owns per-document overlays and projects the records for one kind when collection snapshots are reconciled. The panel retains decisions about rebasing, rollback, snapshot refresh, and when a local version is superseded.
- Preserved document-body identity and deletion tombstones, and kept collection projection scoped to the exact kind prefix. The projection safely supports prototype-like document IDs.
- Added five focused tests for per-document set/get/clear, kind-scoped snapshots, snapshot freshness, deletion tombstones, prototype-like IDs, and independent panel instances.
- Verification passed `pnpm build`, 385 unit tests across 75 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (256 modules and 689 dependencies), `pnpm check:template`, the page-size budget (493,606 raw and 136,804 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-12 — Recent document write tracking

- Moved the legacy `MINE` map into `createRecentDocumentWriteStore` under `apps/panel/src/state`. The store owns immutable per-document write stamps and operation-guarded clear and restore transitions. The panel retains snapshot comparison, the five-minute expiry rule, overwrite/deletion decisions, and user notifications.
- Preserved rollback to the previous local write, failed-deletion handling, and protection against an older asynchronous failure clearing a newer write. Existing browser regressions for remote overwrites and snapshots received during pending writes passed unchanged.
- Added five focused tests for document isolation, immutable stamps, operation-guarded clearing and restoration, missing rollback state, and independent panel instances.
- Verification passed `pnpm build`, 380 unit tests across 74 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (254 modules and 686 dependencies), `pnpm format:check`, `pnpm check:template`, `pnpm check:budget` (493,363 raw and 136,715 gzip bytes), all 13 reproducibility fixtures, generated panel/state consistency checks, and `git diff --check`.

## 2026-12-12 — Document operation clock ownership

- Extracted session ID generation, per-session operation sequencing, and same-session version detection into `createDocumentOperationClock` under `apps/panel/src/state`. The legacy panel now uses the clock for operation IDs, workspace cache invalidation, version comparison, and asynchronous guest-read invalidation.
- Preserved 128-bit hexadecimal Web Crypto session IDs, the timestamp/random fallback, the `${sessionId}-${sequence.toString(36)}` operation ID format, and the original sequence-advance point. At this milestone the recent-write attribution map remained in the panel and was extracted in the following milestone.
- Added seven focused tests for secure and fallback ID generation, sequence progression, independent clock instances, same-session detection, and asynchronous read revision stability.
- Verification passed `pnpm build`, 375 unit tests across 73 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (252 modules and 683 dependencies), `pnpm format:check`, `pnpm check:template`, `pnpm check:budget` (492,989 raw and 136,587 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Design completion predicate and remaining panel helpers

- Extracted the shared design-completion rule into `isDesignDone` in `packages/core/src/features/feature-assessment.ts`. The legacy panel now delegates `doneDesign` to core. Both `review` and `approved` remain completed design conditions, used by the feature-card approval action, overview count, and area completion rings.
- Added core coverage for both completed conditions and representative non-completed conditions.
- Audited the remaining candidate helpers. `groupState` combines the existing core decision-review state with suggestion records to produce panel labels. `wsShown` applies the active condition filter, `wsSetBy` reads the persisted PM override, and `wsLists` owns UI-state-aware memoization while `wsListsRaw` supplies current project facts to the existing `projectWorkspaceLists` projection. These responsibilities remain in the panel because they depend on presentation, persisted state, or browser-side caching.
- Verification passed 349 unit tests across 69 files, 115 browser tests (107 UI, one development-host, three development-preview, and four historical-parity), 110 CLI tests with one existing skip, and one CDP test. `pnpm build`, `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (244 modules and 668 dependencies), `pnpm format:check`, `pnpm check:template`, `pnpm check:budget` (487,983 raw and 135,044 gzip bytes), all 13 reproducibility fixtures, and `git diff --check` passed.

## 2026-12-11 — Application state and assessment exclusion

- Extracted application feature-state resolution and presence classification into `resolveAppFeatureState` and `isAppFeaturePresent` in shared core. The legacy panel now delegates state fallback and presence classification while retaining project-data lookup.
- Extracted `isAssessmentExcluded` into `packages/core/src/features/feature-assessment.ts`, preserving existing priority and retirement exclusions alongside the rule for features removed from the app. The panel resolves the app state once per assessment and passes it to both presence and exclusion logic.
- Added core coverage for unavailable versus completed app checks, explicit app states, presence categories, and assessment exclusions. Added a browser integration test for core delegation.
- Verification passed `pnpm build`, 342 unit tests across 68 files, `pnpm test:browser` (106 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (242 modules and 662 dependencies), `pnpm format:check`, `pnpm check:template`, `pnpm check:budget` (486,626 raw and 134,763 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Roadmap fixed-phase grouping

- Extended `groupRowsByOrder` with an optional `includeEmpty` argument, defaulting to `false`, so fixed-column views can retain empty groups while existing table grouping remains unchanged.
- Migrated Roadmap columns to shared grouping with the configured phase order and retained every phase after filtering. Added core and browser regressions for ordered empty groups and zero-result searches.
- Verification passed `pnpm build`, 336 unit tests across 68 files, `pnpm test:browser` (104 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (242 modules and 662 dependencies), `pnpm format:check`, `pnpm check:template`, `pnpm check:budget` (486,037 raw and 134,644 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Graph directional navigation

- Extracted the directional target calculation into `findDirectionalTarget` in shared core. The legacy Graph view delegates arrow-key navigation to it, while the Workspace geometry module retains `findWorkspaceDirectionalTarget` as a compatibility alias.
- Preserved all four direction vectors, the forward-distance threshold, the cross-axis penalty, first-candidate tie behavior, and the no-target result. Added dedicated core tests and a browser integration test that verifies the Graph view calls the shared implementation and focuses its returned target.
- Verification passed `pnpm build`, 335 unit tests across 68 files, `pnpm test:browser` (103 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (242 modules and 662 dependencies), `pnpm format:check`, `pnpm check:template`, `pnpm check:budget` (485,934 raw and 134,623 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Feature overview projection

- Extracted overview aggregation into `projectFeatureOverview` in shared core, including ordered phase and area summaries, category counts, per-feature highlight state, current-phase readiness, and new-feature counts. Extracted tooltip content projection into `projectFeatureOverviewTooltip`. The legacy panel retains DOM rendering and supplies its application-specific selectors and labels.
- Preserved the optional not-phased column, area and phase ordering, excluded-feature readiness rules, category and filter highlighting, and tooltip metadata. Added core coverage for the overview projection and tooltip variants, plus a browser assertion for the total feature count.
- Verification passed `pnpm build`, 330 unit tests across 66 files, `pnpm test:browser` (102 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (238 modules and 654 dependencies), `pnpm format:check`, `pnpm check:template`, `pnpm check:budget` (485,546 raw and 134,587 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Workspace relationship projections

- Extracted hierarchy-rank edge construction into `buildWorkspaceRankEdges`. The core now combines directed flow transitions with incoming `needs` relationships, while the panel supplies the current flow layout and feature links.
- Extracted relationship label projection into `workspaceRelationshipLabel`. Flow titles, active-flow state, and localization are explicit inputs. The panel retains the G6 edge adapter and supplies those application values.
- Preserved flow-step deduplication and ordering, first-flow title selection, missing-title fallback, decision-title truncation, screen-board labels, reason counts, and translated `needs`/`related` labels. Added unit coverage for each relationship layer and the label boundary cases.
- Combined verification passed `pnpm build`, 326 unit tests across 65 files, `pnpm test:browser` (102 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), typechecking, legacy JavaScript typechecking, lint, architecture checks (236 modules and 651 dependencies), formatting, template consistency, the page budget (482,014 raw and 133,528 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Workspace hover and focus state

- Extracted hover eligibility (`canHoverWorkspaceNode`) and graph element-state projection (`computeWorkspaceElementStates`) into shared core. The legacy panel retains pointer handling, graph and store reads, context assembly, and applies only changed G6 states.
- Preserved focus precedence, hover previews, direct-neighbor and screen-mate relevance, flow trails, optional relationship lines, peek ghosts, selection and focus marks, and area-edge LOD. Board membership remains relevant whenever the screen layer is enabled, including when optional screen paths are hidden.
- Made `screenMates` safe for prototype-like feature IDs. Added core coverage for hover eligibility, state combinations and special IDs, plus a browser regression for hovering a screen mate while screen lines are disabled.
- Verification passed `pnpm build`, 320 unit tests across 65 files, the full browser suite (100 UI, 1 development-host, 3 development-preview and 4 historical-parity tests), the updated screen-layer browser case, CLI tests (110 passed, 1 skipped), the CDP test (1 passed), typechecking, legacy typechecking, lint, architecture checks (236 modules and 651 dependencies), formatting, template consistency, the page budget (481,198 raw and 133,313 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Workspace semantic zoom transitions

- Moved the inclusive `0.744` macro/micro threshold and zoom-level resolution into shared core. Added a pure transition planner that partitions feature and area node IDs into visibility changes while the panel retains G6 rendering, DOM classes, ARIA state, and key refresh. The panel checks the target level before collecting node IDs, preserving the existing no-transition fast path.
- Added coverage for the inclusive threshold, both transition directions, an unset initial level, no-op transitions, ignored node IDs, ordering, and input immutability.
- Verification passed 17 workspace geometry tests, the focused workspace browser scenario, typechecking, lint, architecture checks (234 modules and 647 dependencies), formatting, production build, template consistency, the page-size budget (478,613 raw and 132,787 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Workspace territory hit testing

- Extracted inclusive territory hit testing into `findWorkspaceTerritoryAtPoint` in shared core. The legacy panel passes the precomputed placement bounds to core while retaining pointer-event handling, area selection, and camera navigation.
- Preserved first-match ordering for overlapping territories and inclusive edges. Added unit coverage for overlaps, boundaries, outside points, empty lists, prototype-like area identifiers, and input immutability. The existing browser regression for clicking anywhere on a territory passed.
- Verification passed `pnpm build`, 308 unit tests across 64 files, the focused territory-click browser scenario, typechecking, lint, architecture checks (234 modules and 647 dependencies), formatting, template consistency, the page-size budget (477,879 raw and 132,528 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Workspace directional navigation

- Extracted nearest-node selection for arrow-key navigation into `findWorkspaceDirectionalTarget` in shared core. The legacy panel now supplies graph-node positions and delegates directional scoring while retaining focus, selection, and keyboard handling.
- Preserved the forward-distance cutoff (`<= 1`), cross-axis penalty (`2.2`), and first-candidate tie behavior. Added unit coverage for all four directions, threshold handling, cross-axis scoring, tie ordering, empty results, input immutability, and prototype-like IDs.
- Added a browser regression verifying that ArrowRight moves Workspace focus and the selected feature to the expected nearest node.
- Verification passed `pnpm build`, 305 unit tests across 64 files, browser tests (100 UI, 1 development-host, 3 development-preview, and 4 historical-parity), CLI tests (110 passed, 1 skipped), the CDP test (1 passed), typechecking, legacy JavaScript typechecking, lint, architecture checks (234 modules and 647 dependencies), formatting, template consistency, the page-size budget (477,617 raw and 132,456 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Design catalogue and binding provenance

- Extracted project/design board matching, automatic board creation, screen-code resolution, project-screen overrides, and board screen indexes into `buildDesignCatalogue` in shared core.
- Extracted live walkthrough detection and the board selection used in design-status provenance into `hasLiveBinding` and `bindingStatusSource`. The panel retains localized status wording and FeatureBind integration.
- Added coverage for canvas/file matching, document-canvas behavior, automatic board generation, screen precedence, generated-board screen indexes, prototype-like identifiers, live bindings, provenance selection, and fallbacks.
- Verification passed 302 unit tests across 64 files, browser tests (99 UI, 1 development-host, 3 development-preview, and 4 historical-parity), CLI tests (110 passed, 1 skipped), the CDP test (1 passed), typechecking, legacy typechecking, lint, architecture checks (234 modules and 647 dependencies), formatting, the production build, template consistency, the page budget (477,056 raw and 132,305 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Queue rank planning

- Extracted move-to-top, add-to-end, adjacent movement, drag-and-drop placement, and removal rank calculations into `planQueueRankChanges`. The panel retains permission checks, labels, notifications, command validation, persistence, undo, and rendering.
- Preserved queue and navigation ordering, sparse rank updates, midpoint calculations, duplicate selection behavior, and no-op movement boundaries.
- Updated `orderByPositions` to use `Map`, so `__proto__`, `constructor`, and `toString` remain ordinary identifiers during ordering.
- Added coverage for every queue operation, boundary behavior, duplicate selections, input immutability, prototype-like IDs, and integration with workspace feature command planning.

## 2026-12-10 — Activity feed projection

- Extracted aggregation, display summaries, and reverse-chronological ordering for saved ideas, feature updates, suggestions, decisions, variant choices, and flows into `projectActivityFeed`.
- The panel now maps the returned action descriptors to its existing navigation handlers. Activity copy, source ordering for timestamp ties, and the fields consumed by the news summary remain compatible.
- Verification passed `pnpm build`, 249 unit tests, `pnpm test:browser` (97 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), typechecking, legacy JavaScript typechecking, lint, architecture checks (220 modules and 621 dependencies), template consistency, the page-size budget (461,457 raw and 128,687 gzip bytes), all 13 reproducibility fixtures, focused Prettier checks, and `git diff --check`.

## 2026-12-10 — Feature row grouping

- Extracted ordered row grouping into `groupRowsByOrder`. The panel continues to own the selected grouping mode, group definitions, and row sorting.
- Added coverage for configured group order, stable row order within each group, omitted empty or unconfigured groups, and input immutability.

## 2026-12-10 — Feature-note projection

- Extracted feature-scoped note filtering and chronological ordering into `projectFeatureIdeas`. The panel keeps note creation, deletion, prompt assembly, and rendering in its integration layer.
- Preserved the `created` timestamp with the historical `at` fallback, equal-timestamp source order, extra record fields, and input immutability.

## 2026-12-10 — Saved-list projection

- Extracted active saved-list filtering and title ordering into `projectSavedLists`. The legacy panel now passes the saved PM list records to core and keeps list actions and presentation in the panel.
- Added coverage for deleted and untitled records, title ordering, input immutability, extra record fields, and prototype-like IDs.
- The filter/render audit confirmed that facet matching, facet counts, and multi-key sorting already delegate to core. `filterRows` is a separate DOM-only search for popup lists and feature-link pickers. The remaining `match` wrapper supplies current UI state and row-specific PM notes. No duplicate domain filter or measured caching bottleneck was found.

## 2026-12-10 — Feature-card connection projection

- Extracted feature-card relationship discovery into `featureConnections` in shared core. It projects flow, decision, screen, outgoing-link, and incoming-link relationships in legacy display order, preserving adjacent-step deduplication, link order, and duplicate link records.
- The legacy panel retains relationship labels, decision-state presentation, and navigation callbacks while mapping core results to its existing card structure.
- Added tests covering relationship category order, multiple flow steps, adjacent-feature deduplication, missing feature targets, group membership, self-links, duplicate outgoing and incoming links, and empty results.
- Verification passed `pnpm build`, 239 unit tests, `pnpm test:browser` (97 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (214 modules and 612 dependencies), `pnpm check:template`, `pnpm check:budget` (459,392 raw and 128,210 gzip bytes), all 13 reproducibility fixtures, focused Prettier checks, and `git diff --check`. The list-picker no-redraw assertion failed once during the first full UI run, then passed in isolation and in the full rerun.

## 2026-12-10 — Flow playback projection

- Extracted the pure flow-step-to-player-record projection into `buildFlowPlaybackRecords`. It preserves selected-variant filtering, untagged binding inclusion, reference ordering, sequential playback numbering, and the original flow-step prefix.
- The legacy panel retains `FB.register` and its host-specific metadata while delegating record construction to core.
- Added regression coverage for selected and unselected variants, empty reference groups, numbering, ordering, cloned records, and input immutability.
- Verification passed `pnpm build`, all 237 unit tests, `pnpm test:browser` (97 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp`, typechecking, legacy JavaScript typechecking, lint, architecture checks (212 modules and 609 dependencies), template consistency, the page-size budget (457,904 raw and 127,865 gzip bytes), all 13 reproducibility fixtures, focused Prettier checks, and `git diff --check`.

## 2026-12-10 — Feature source resolution

- Extracted feature-source resolution into the typed `createFeatureSourceResolver` core function. It handles screen codes, board-prefixed codes, configured aliases, ordered regular-expression patterns, board titles and aliases, document references, raw references, and middle-dot-separated source strings.
- The legacy panel now builds one resolver from its prepared board and screen catalogues plus `PROJECT.sourceAliases`, `PROJECT.sourcePatterns`, and `PM_DATA.docs`. Feature rows use that resolver. `clickablePattern` remains part of the separate design-status calculation.
- Added focused tests for precedence, alias expansion, pattern order and stripping, board matching, document and raw fallbacks, token splitting, empty sources, and invalid regular expressions.
- Compared the new resolver with the previous implementation using the current Psyght product and plan data. All 97 features and 133 source tokens produced identical results.
- `pnpm build`, 205 unit tests, 110 CLI tests (one skipped), the CDP test, typechecking, lint, formatting, architecture checks, template consistency, page budget, and all 13 reproducibility fixtures passed. The dependency scan covered 204 modules and 595 dependencies.
- The full UI browser suite completed 95 tests with 94 passing. The idea-delete rollback test failed in the full run and passed when rerun alone. The development-host test, all three development-preview tests, and all four historical browser-parity tests passed separately.

## 2026-12-10 — Feature row construction

- Extracted feature-row construction into the typed `buildFeatureRows` core function. It builds normalized rows, resolves source references, combines source and binding board IDs, derives binding/design counts, and associates suggestions, decisions, and conflicts.
- The legacy panel prepares the host-specific binding facts and continues to apply clickable status, binding-derived design status and provenance, and the live-with-gaps flag.
- Added focused tests for field normalization, association, board aggregation and ordering, missing bindings, duplicate rows, fallback IDs, and prototype-like IDs.
- Compared the extracted result against the previous row-construction logic using the current Psyght product and plan data. All 97 feature rows matched, including 87 features with bindings and 251 binding records. The comparison also covered 18 boards, 29 suggestions, 6 decisions, and 5 conflicts, with no field differences.
- `pnpm build`, 211 unit tests, typechecking, lint, formatting, architecture checks, 110 CLI tests (one skipped), all 13 reproducibility fixtures, the CDP test, template consistency, and the page-size budget passed. The dependency scan covered 206 modules and 598 dependencies.
- The full UI browser run completed 95 tests with 94 passing. Three focused idea/rollback tests passed on rerun. The development-host, development-preview, and historical browser-parity tests passed separately (8/8). The full-suite failure still needs a clean full-suite rerun before release.

## 2026-12-10 — Binding-derived design status

- Extracted the remaining per-feature design-status resolution into the typed `resolveFeatureDesignStatus` core function. It applies the clickable-note rule, combines listed and binding-derived status using the configured status order, reports whether the result was derived or agreed, and calculates live-with-gaps.
- The legacy panel retains host-specific preparation. It evaluates the project's clickable regular expression, determines whether live bindings exist, and resolves the board/source text used by the status provenance shown in the UI.
- Added focused regression tests for clickable-note promotion, list-only mode, binding-derived live/clickable/drawn states, listed-status precedence, provenance, unavailable binding data, and live-with-gaps conditions.
- `pnpm build`, 220 unit tests, 110 CLI tests (one skipped), typechecking, legacy JavaScript typechecking, lint, architecture checks, all 13 reproducibility fixtures, template consistency, and the page-size budget passed. The dependency scan covered 208 modules and 602 dependencies.
- The full UI browser suite passed 95/95 tests. The development-host, development-preview, and historical browser-parity suites passed separately (8/8).

Phase 2 remains in progress. Feature-source resolution, effective-phase selection, project vocabularies, design-status resolution, condition assessment, feature-row construction, readiness aggregation, facet matching and counts, multiword search, multi-key sorting, Workspace relationship projection, and Workspace layout calculations are delegated to core. The legacy panel retains application-specific graph scene assembly, G6 synchronization, and SVG/DOM rendering for the later Workspace migration.

## 2026-12-10 — Readiness and KPI aggregation

- Extracted phase-readiness aggregation into `summarizeReadiness` in `packages/core`. The legacy panel now supplies per-feature blockers and uses the core summary for eligible totals, ready totals, and blocker counts.
- The summary ignores excluded and non-feature rows, counts each blocker once per feature, handles empty phases, and uses a prototype-safe count map.
- Added core tests for eligible rows, duplicate blockers, prototype-like keys, aggregate blocker counts, and empty summaries. Added a browser regression for retired features, platform verification, variant blockers, empty phases, priority changes, and readiness-filter interaction.
- `pnpm build`, 222 unit tests, 110 CLI tests (one skipped), the CDP test, 96 UI tests, the development-host test, three development-preview tests, and four historical browser-parity tests passed. Typechecking, legacy JavaScript typechecking, lint, formatting, architecture checks, template consistency, page budget, and all 13 reproducibility fixtures passed. The dependency scan covered 208 modules and 602 dependencies.

The Workspace graph projection and layout audit is recorded below.

## 2026-12-10 — Facet value counting

- Extracted `countFacetValues` into the typed core filtering module. Each facet count now applies the other active facets, source and selected-ID restrictions, suggestion visibility, and every search word while ignoring the facet's own selection.
- Preserved per-row PM-note search and one-count-per-row behavior for facets that can return repeated values. Count maps are prototype-safe.
- Added core coverage for selected-facet interaction, source and search restrictions, suggestions, selected IDs, row-specific notes, duplicate memberships, and prototype-like values. Added a browser regression for PM-note search combined with multiple selected facets.
- `pnpm build`, all 225 unit tests, and the focused facet-count browser test passed. Typechecking, lint, formatting, architecture checks, and `git diff --check` passed.

## 2026-12-10 — Workspace graph layout

- Extracted force packing and hierarchy-lane calculation into the typed `computeWorkspaceLayout` core function. The legacy panel supplies normalized areas, hierarchy ranks, inter-area flow edges, saved area positions, viewport aspect ratio, and label width. It retains manual feature-position overrides, glyph and territory placement, layout caching, and persistence.
- Preserved the existing force simulation, area-link weighting, hierarchy row packing, saved-position behavior, and force-layout cache key. The core function also handles empty areas and prototype-like feature IDs safely.
- Confirmed that relationship degree, screen mates, relationship projection and visibility, area-edge aggregation, hierarchy ranks, ring clusters, feature bounds, zoom calculation, and lasso polygon geometry already live in core. `wsBuild` still prepares application-specific graph view data, while `wsSync` and theme refresh own G6 lifecycle work. SVG overlays and pointer interaction remain renderer responsibilities for the later Workspace migration.
- Added tests for deterministic force layout, input immutability, hierarchy geometry, empty workspaces and areas, and prototype-like IDs. The generated-template test verifies that `computeWorkspaceLayout` is available through `window.FMCore`.
- Verification passed `pnpm build`, 230 unit tests, `pnpm test:browser` (97 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm typecheck`, `pnpm lint`, `pnpm check:architecture` (210 modules and 606 dependencies), focused Prettier checks, and `git diff --check`.
- Committed as `475ff46` (`Refactor: extract workspace graph layout`).

## 2026-12-10 — Workspace overview grid geometry

- Extracted miniature feature-grid positions, SVG dot radii, and stage-space hit targets into `computeWorkspaceOverviewGrid`. Extracted nearest-target selection into `findWorkspaceOverviewHit`, preserving radius-boundary inclusion and first-in-order tie behavior.
- The legacy panel supplies feature IDs, the stage-space center, and glyph diameter. It uses core results for SVG mark placement and hit targets while retaining SVG creation and styling, pointer-coordinate conversion, macro-level gating, and G6 lifecycle work.
- Added coverage for single and empty grids, uneven final rows, small and large glyphs, prototype-like IDs, nearest overlapping hits, radius-boundary inclusion, and equal-distance candidates. The existing Workspace browser scenario passed its overview hover-tooltip and feature-card click checks.
- Audited the remaining Workspace path. `wsBuild` assembles application-specific G6 graph data, `wsPlace` applies saved and manual positions plus glyph and territory placement, `wsSync` and theme refresh manage G6, and `wsTerr` and `wsAreaMix` render SVG overlays. Territory containment and directional keyboard navigation remain coupled to the later Workspace interaction migration.
- Verification passed `pnpm build`, 233 unit tests, `pnpm test:browser` (97 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (210 modules and 606 dependencies), `pnpm check:template`, `pnpm check:budget` (457,528 raw and 127,780 gzip bytes), all 13 `pnpm check:reproducibility` fixtures, focused Prettier checks, and `git diff --check`.

## 2026-12-10 — Platform verification predicates

- Extracted the shared platform-result predicates `allPlatformsWork` and `hasPlatformFailure` into `packages/core/src/features/feature-assessment.ts`. The legacy panel now uses these functions for readiness and feature flags, preserving the distinction between an unrecorded check and a recorded non-working result.
- Added core tests for complete platform coverage, missing checks, failed checks, empty records, null records, and empty platform lists.
- Verification passed `pnpm build`, 272 unit tests across 61 files, `pnpm test:browser` (97 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (228 modules and 635 dependencies), `pnpm format:check`, `pnpm check:template`, `pnpm check:budget` (467,598 raw and 130,382 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-10 — Prototype-like workspace identifiers

- Expanded the workspace graph projection regression to cover `__proto__`, `constructor`, and `toString` identifiers, including a `__proto__` status key. The fixture now assigns the intended status explicitly and constructs the expected status-count record with `Object.fromEntries`.

## 2026-12-10 — Workspace placement projection

- Extracted manual feature-position overrides, glyph sizing and placement, territory sizing and placement, and area-bound and status-count projection into `projectWorkspacePlacement` in shared core. The legacy panel continues to own layout caching, saved positions, G6 node updates, and persistence.
- Preserved layout and area ordering, manual-position precedence for existing feature positions, glyph offsets and size limits, territory rounding, and area-bound calculations. Prototype-like identifiers are handled as own record keys.
- Added parity coverage against the legacy projection, input immutability, stale manual positions, missing feature positions, and `__proto__`, `constructor`, and `toString` identifiers.
- Verification passed `pnpm build`, 275 unit tests, `pnpm test:browser` (97 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), typechecking, legacy JavaScript typechecking, lint, architecture checks (230 modules and 638 dependencies), template consistency, the page-size budget (468,952 raw and 130,711 gzip bytes), all 13 reproducibility fixtures, formatting, and `git diff --check`. One full browser run had a list-picker redraw assertion fail once. The test passed in isolation and in the complete rerun.

## 2026-12-11 — Graph curve geometry

- Extracted quadratic curve control-point calculation, bend limiting, and endpoint insets into `computeQuadraticCurveGeometry` in shared core. The legacy panel retains SVG path serialization, element creation, layer-specific bend values, and area-circle endpoint placement.
- Preserved feature-edge bend limits and endpoint offsets, area-bundle bend limits, signed bend direction, coincident-point behavior, and one-decimal SVG coordinates.
- Added tests for signed and capped bends, independent endpoint insets, coincident endpoints, input immutability, and legacy feature-edge and area-bundle coordinates.
- Verification passed `pnpm build`, 334 unit tests, `pnpm test:browser` (102 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm lint`, `pnpm check:architecture` (240 modules and 657 dependencies), `pnpm format:check`, `pnpm check:template`, `pnpm check:budget` (486,050 raw and 134,704 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`. The first full browser run had one unrelated empty-draft status assertion fail. It passed in isolation and in the complete rerun.

## 2026-12-11 — Pending assessment work summary

- Centralized the notification and decision-tile counts in `summarizePendingAssessmentWork`. The legacy panel now supplies the project suggestions, questions, conflicts, saved review records, and resolved variant inputs. Shared core owns the category counts and total.
- Preserved the existing defaults for missing and empty suggestion statuses, open decision and conflict statuses, and the feature-only unresolved-variant rule. Added core coverage for each category and zero-input behavior. Extended the browser regression to verify that resolving one question, one conflict, and one suggestion reduces the notification badge by three.
- Verification passed `pnpm build`, 348 unit tests across 69 files, `pnpm test:browser` (107 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), typechecking, legacy JavaScript typechecking, lint, architecture checks (244 modules and 668 dependencies), formatting, template consistency, the page-size budget (487,875 raw and 135,022 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Document write-failure reconciliation

- Extracted canonical-snapshot reconciliation and later-operation supersession for failed document writes into `packages/core/src/persistence/write-failures.ts`. The legacy panel retains per-document failure ownership and delegates the reconciliation rules to shared core.
- Preserved operation-ID confirmation, field-level confirmation, unresolved fields after partial snapshots, failed deletion handling, and supersession by later writes. Prototype-like field names remain safe own properties.
- Added nine focused core tests covering snapshot confirmation, partial confirmation, missing documents, failed deletions, field-level supersession, confirmed full-document bodies, later deletion and write operations, and prototype-like property names.
- Verification passed `pnpm build`, 359 unit tests across 70 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (246 modules and 670 dependencies), `pnpm check:template`, the page-size budget (489,640 raw and 135,496 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Document write-failure state ownership

- Moved per-document unresolved failure lists into `createDocumentWriteFailureStore` under `apps/panel/src/state`. Shared core continues to own snapshot reconciliation and later-operation supersession.
- Preserved per-document isolation, removal of empty entries, and independent panel instances. Added state unit coverage and browser assertions for field-level supersession and final recovery.
- Verification passed `pnpm build`, 363 unit tests across 71 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (248 modules and 674 dependencies), the page-size budget (490,126 raw and 135,621 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-11 — Workspace history orchestration

- Moved workspace command recording, undo/redo planning, replay conflict checks, and history transitions into `createWorkspaceHistoryController` under `apps/panel/src/state`. Shared core retains the history and conflict rules, while the legacy panel supplies permission, document lookup, persistence, notification, and rendering adapters.
- Preserved workspace-only recording, permission checks, inactive-view behavior, replay ordering, and protection against overwriting newer remote decisions. Added controller tests for recording, inactive context, permission denial, undo/redo, and conflict refusal.
- Verification passed `pnpm build`, 368 unit tests across 72 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (250 modules and 680 dependencies), `pnpm check:template`, the page-size budget (492,599 raw and 136,444 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-12 — Queued-write server-base refresh

- Extracted the canonical server read used before rebasing queued writes into `createQueuedWriteBaseRefresher` in `apps/panel/src/state`. The module owns pending-state gating, waiting for an active refresh, bounded retries for cached or pending snapshots and transient `unavailable` errors, version and pending-state rechecks, server-cache replacement, and local-version cleanup.
- The legacy panel injects its existing snapshot-validation and document-equality rules together with the existing state stores. The refresh remains compatible with the classic-script panel integration.
- Kept failed-write reconciliation as a separate responsibility. Its deterministic field-level confirmation and supersession rules already live in `packages/core/src/persistence/write-failures.ts`, while `createDocumentWriteFailureStore` owns per-document failure state. The remaining panel functions are small adapters. The user-visible `refreshSavedDocument` lifecycle remains in the panel because it also owns conflict notices, visible document updates, render scheduling, and synchronization status.
- Recovered the generated-script build path. `apps/panel/src/state/entry.ts` is bundled by `scripts/build-state.mjs` into `tool/panel/fm-state.js`, then inlined with the generated core, host, and panel scripts. No Vite configuration change was needed.
- Added ten focused unit tests for successful refreshes, deletions, unchanged documents, cache and pending-write snapshots, bounded transient retries, stale-version and newly-pending races, in-flight refreshes, and unavailable readers. Existing browser regression coverage remains in place for queued-write rebasing and canonical refresh recovery.
- Verification passed `pnpm build`, 406 unit tests across 78 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (262 modules and 701 dependencies), `pnpm check:template`, the page-size budget (495,874 raw and 137,388 gzip bytes), and `git diff --check`.

## 2026-12-12 — Workspace scene lifecycle controller

- Moved the asynchronous Workspace G6 render/draw orchestration into `createWorkspaceSceneController` in `apps/panel/src/state`. The controller owns scene signatures, update coalescing, theme refresh scheduling, initial fitting, unchanged nested graph-data references, renderer-owned style preservation, and recovery after draw failures.
- Kept Workspace data construction, layout, fit geometry, interaction-state styling, and overlays in the legacy panel as injected callbacks. Compatibility getters retain the existing `WS` state inspection interface, with lifecycle state owned by the controller.
- Repaired the unchanged-scene fit-reset path, retained invalidations made during active renders, retried failed fitting without redrawing an already-rendered scene, and drained queued scene changes after theme failures. Added 17 focused tests for rendering, coalescing, reference stability, theme coordination, inactivity, fit resets, invalidation, and recoverable errors.
- Verification passed `pnpm build`, 423 unit tests across 79 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli`, `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (264 modules and 704 dependencies), `pnpm check:template`, the page-size budget (497,380 raw and 137,894 gzip bytes), all reproducibility fixtures, and `git diff --check`.

## 2026-12-12 — Document write coordinator

- Extracted optimistic document-write orchestration into `createDocumentWriteCoordinator` under `apps/panel/src/state`. It owns operation creation, optimistic updates, per-document scheduling, transient retries, queued-write rebasing, failure settlement, synchronization transitions, and decisions about when canonical snapshots must be refreshed.
- Reused the existing operation clock, pending-write queue, write scheduler, retry helper, local and server document stores, snapshot-refresh tracker, and failure store. Core continues to own operation construction/rebasing and deterministic failed-field supersession. The panel retains database and permission adapters, workspace-history recording, rendering, overwrite notices, and the user-visible `refreshSavedDocument` lifecycle.
- Preserved retry payload and operation identity, stable queued-entry identity, independent field updates, remote changes to unrelated fields, field-level failure supersession and confirmation, protection against cache-only snapshots, and recovery when a failed deletion is already absent remotely. The coordinator exposes only `write`. Its rebasing helper remains private to the coordinator.
- Added seven focused tests for per-document serialization and independent progress, retry identity, ordered queued-edit rebasing, stale-snapshot rejection, confirmed remote rebasing, already-absent deletion recovery, and refresh ordering.
- Regenerated the classic-script state and panel bundles through the existing build pipeline. Verification passed `pnpm build`, 430 unit tests across 80 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (266 modules and 719 dependencies), `pnpm check:template`, the page-size budget (500,785 raw and 138,715 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-12 — Collection snapshot application and subscriptions

- Extracted collection snapshot orchestration into `createCollectionSnapshotApplier` under `apps/panel/src/state`. It gathers queued and local document bodies, invokes the existing pure reconciliation algorithm, applies version and refresh-tracker changes, updates the confirmed server cache, and delegates overwrite and failed-write recovery hooks.
- Kept PM record updates, flow registration, initial-load timeout handling, synchronization status, name resolution, and rendering in the legacy panel through explicit callbacks. `reconcileCollectionSnapshot` remains the single implementation of snapshot conflict and optimistic-overlay rules.
- Extracted collection listener setup and invited-viewer polling into `createCollectionSubscriptionController`. It preserves live subscriptions for ordinary roles and serial collection reads for invited viewers, including the five-second polling interval, database-identity checks, pending-write and operation-sequence guards, confirmed-snapshot checks, and read-error handling.
- Guarded live subscription callbacks against snapshots and errors from a database that is no longer current. Guest reads retain their serial polling and stale-read checks.
- Added eleven focused tests covering snapshot application, confirmed-cache and local-version updates, pending-write overlays, ignored or cached snapshots, live subscriptions, stale live callbacks, serial guest reads, polling, stale-read rejection, and error handling.
- Regenerated the classic-script state and panel bundles. Verification passed `pnpm build`, 466 unit tests across 84 files, `pnpm test:browser` (115 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (274 modules and 739 dependencies), `pnpm check:template`, the page-size budget (503,676 raw and 139,187 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-13 — PM state mutation ownership

- Audited the PM declaration, all field reads and writes, the database connection path, and the `FeatureMapPanel` test contract. The existing PM store intentionally contains collection data, synchronization and permission state, host service ports, the current user identity, and collaborator profile names. The host references use provider-neutral `DatabasePort`, `IdentityPort`, `InferencePort`, and `CommentsPort` interfaces.
- Kept this compatibility snapshot in one store because browser tests and the development host use `FeatureMapPanel.pm` and `databaseStore` as an integration contract. No concrete Firebase SDK object or provider implementation was introduced into the state module.
- Moved the remaining PM mutations behind `createPmDatabaseState`, including connection and identity updates, inference and comment service updates, and additive profile-name updates. Record writes, pending counts, version increments, permissions, sync mode, and loaded-collection flags were already moved in the in-progress extraction.
- Kept host acquisition, asynchronous permission checks, collection subscription setup, profile lookup, and render scheduling in the legacy panel. Production calls `connect()` once during startup. `connectWith()` remains the development and test injection seam. There is no separate production disconnect lifecycle.
- Added focused unit coverage for connection/service references and profile-name merging. The generated classic-script state and panel bundles are synchronized.
- Verification passed `pnpm build`, 473 unit tests across 85 files, `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (276 modules and 743 dependencies), `pnpm check:template`, the page-size budget (506,875 raw and 140,171 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`.

## 2026-12-13 — Workspace graph interaction state

- Extracted transient graph interaction state into `createWorkspaceGraphRuntime`. The store owns hover identity, the active edge, and the lasso-active flag. Legacy `WS.hover`, `WS.edge`, and `WS.lasso` properties remain enumerable getter/setter adapters, preserving existing G6 event handlers and call sites.
- Kept lasso polygon points inside the pointer gesture handler. The store tracks only whether the gesture is active, avoiding a mutable points array inside Zustand state while pointer movement appends coordinates.
- Moved overview hit targets out of `WS` into a private render cache. The cache is rebuilt from the overview SVG and cleared at the start of every `wsTerr` pass, including early-return paths, so stale hit targets cannot survive a failed or unavailable redraw. It remains derived rendering data and does not produce store notifications.
- Exposed the runtime through `FeatureMapPanel.workspaceGraphRuntime` and the existing store test collection. The new store is appended after the navigation and session stores to preserve their established positions. Extended the development-preview integration test to verify legacy-to-store and store-to-legacy updates for hover, edge, and lasso state.
- Added focused store tests for state updates, redundant-update suppression, subscriptions, and independent instances. The existing browser scenarios also exercised overview-dot tooltip and click hit testing, Shift-drag lasso selection, and workspace interaction flows.
- Verification passed `pnpm build`, 475 unit tests across 86 files, focused state tests (6 tests across 3 files), `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (278 modules and 747 dependencies), `pnpm check:template`, the page-size budget (507,489 raw and 140,336 gzip bytes), and `git diff --check`.

## 2026-12-13 — Workspace semantic zoom and key legend state

- Audited the remaining `WS` properties and traced their reads and writes. `peek`, `focus`, `list`, `menu`, `afocus`, `confirmDeleteList`, `listQuery`, and `menuFocus` were already backed by `bindWorkspaceSession`. Added the semantic zoom `level` (`macro` or `micro`) to the same store while preserving the enumerable legacy `WS.level` accessor.
- Moved the key legend's per-section `keyFlip` map into the workspace session store. The section toggle now replaces the map immutably so Zustand observes the update. The legacy `WS.keyFlip` access remains available to the panel.
- Kept `WS.graph` in the legacy panel because it is the imperative G6 instance used throughout the rendering and event pipeline. `WS.lib` is the graph-library loading status. Layout outputs and gesture or transition values such as `pos`, `territoryBounds`, `boxes`, `drag`, `flight`, `sliding`, and `lod` remain local runtime data. `WS.undo` and `WS.redo` are already enumerable compatibility accessors over the workspace history store. The history controller updates that store through `replaceHistory` when recording commands and replaying undo or redo, while the toolbar reads the current stacks.
- Added unit and development-preview integration coverage for bidirectional `level` and `keyFlip` updates. The key legend browser regression confirms that section folding still survives rerendering.
- Regenerated the classic-script state and panel bundles. Verification passed `pnpm build`, 477 unit tests across 86 files, the full browser suite (117 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (278 modules and 747 dependencies), `pnpm check:template`, the page-size budget (507,534 raw and 140,352 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`. After the final `keyFlip` update, reran all 3 development-preview tests and the focused key legend browser regression (1 passed).

## 2026-12-13 — Workspace graph library lifecycle

- Corrected the undo/redo ownership note above. The history controller appends recorded commands and moves entries between the undo and redo stacks through the existing history store. Replay checks for remote conflicts before changing the stacks or applying writes. The controller tests cover recording, undo, redo, and conflict protection.
- Extracted graph-library status into `createWorkspaceGraphLibrary` with the typed `idle`, `loading`, `ready`, and `failed` states. Added `createWorkspaceGraphLibraryController` to coordinate asynchronous loading, suppress duplicate concurrent requests, publish status before callbacks, and reset for retries. `WS.lib` remains an enumerable legacy getter/setter, and `WS.graph` remains the imperative G6 instance.
- Kept `WS.lastQ` as the single-consumer search deduplication marker. `WS.forceLayout` remains a layout cache. `WS.pos`, `WS.territoryBounds`, and `WS.boxes` remain derived layout outputs. `WS.drag`, `WS.lod`, `WS.flight`, and `WS.sliding` remain gesture or transition state because their lifecycles are tied to the legacy event and animation pipeline.
- Regenerated the classic-script state and panel bundles. Verification passed `pnpm build`, 481 unit tests across 88 files, 2 focused graph UI tests covering successful and failed library loads, 1 development-host test, 3 development-preview tests, 4 historical-parity tests, `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (282 modules and 755 dependencies), `pnpm check:template`, the page-size budget (508,236 raw and 140,558 gzip bytes), all 13 reproducibility fixtures, and `git diff --check`. The full 117-test UI suite had one failure in the unrelated audit-log failure scenario. That test passed when rerun alone. The graph load success and failure UI tests both passed after the controller extraction.

## 2026-12-13 — Workspace force-layout cache ownership

- Moved the reusable force-layout result into `createWorkspaceForceLayoutCache` under `apps/panel/src/state`. The store owns cache replacement, membership-key lookup, clearing, and defensive copies of cached positions and area boxes.
- Kept membership-key construction, force and hierarchy layout calculation, saved area-position updates, placement projection, and G6 integration in the legacy panel. `WS.forceLayout` remains an enumerable compatibility getter/setter backed by the new store. Hierarchy layout continues to leave the force cache untouched, and Re-arrange clears it as before.
- Added focused store tests for empty state, matching and changed membership keys, replacement, invalidation, and defensive copies. Extended the workspace browser regression to cover the legacy accessor, hierarchy switching, and Re-arrange invalidation.
- Regenerated the classic-script state and panel bundles. Verification passed `pnpm build`, 484 unit tests across 89 files, the focused workspace browser regression (1 passed), historical fixture parity (4 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (284 modules and 759 dependencies), `pnpm check:template`, the page-size budget (508,796 raw and 140,723 gzip bytes), and `git diff --check`.

## 2026-12-13 — Phase 2 extraction reconciliation

- Extracted the remaining pure variant-title lookup into `variantTitle` in `packages/core/src/features/feature-state.ts`. The legacy `vTitle` adapter now delegates to core. Tests preserve first-match ordering, empty titles, and the fallback to the variant name when no match exists.
- Reconciled the Phase 2 plan against the current implementation. All listed calculation groups now have shared-core implementations:
  - Project vocabularies and source/design catalogues — `project/vocabularies.ts`, `project/sources.ts`, `project/design-catalogue.ts`.
  - Feature rows, effective phase, design status, and conditions — `features/feature-rows.ts`, `features/feature-state.ts`, `features/feature-design-status.ts`, `features/feature-assessment.ts`.
  - Readiness, KPI and pending-work counts — `features/feature-assessment.ts`.
  - Facets, filtering, search and sorting — `features/feature-filter.ts`.
  - Lists, ordering and queue ranks — `features/feature-queue.ts`, `lists/list-order.ts`, `lists/workspace-lists.ts`, and `commands/lists/`.
  - Relationship layers, aggregation and graph connections — `graph/relationships.ts`, `graph/relationships/workspace.ts`, `graph/workspace/area-edges.ts`, `graph/feature-connections.ts`.
  - Flow resolution, phases, playback, related items, summaries and Markdown — `flows/`.
  - Variant choice, rejection, playback, commands and display titles — `features/feature-state.ts`, `commands/workspace-variant-commands.ts`.
  - Activity and new-since-last-visit projections — `news/`.
  - Force packing, hierarchy ranks, ring clusters, overview grids, placement and geometry — `graph/force-layout.ts` and `graph/workspace/`.
- The remaining legacy panel code in these paths prepares host-specific inputs, applies commands and persistence, manages caches, and renders or interacts with G6, SVG and DOM. No further Phase 2 product calculation with a second legacy implementation was found in this reconciliation.
- Phase 2 exit criteria are satisfied. The legacy golden-state browser test passes, all 13 reproducibility fixtures are deterministic, and the complete legacy browser suites pass.
- Fresh verification passed `pnpm build`, `pnpm test:unit` (485 tests across 89 files), `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (284 modules and 759 dependencies), `pnpm check:template`, `pnpm check:budget` (508,929 raw and 140,751 gzip bytes), all 13 `pnpm check:reproducibility` fixtures, and `git diff --check`.

## 2026-12-13 — Workspace history command adapter cleanup

- Replaced the history controller's public callback-based `runCommand` API with `applyCommand(label, changes, afterApply)`. The controller now applies planned changes through the existing document-write adapter while retaining history capture at the write-coordinator boundary.
- Updated legacy workspace commands to pass their existing core-generated change plans directly to the controller. Removed the obsolete `wsDo`, `wsRecord`, and `setFeat` wrappers while preserving permission checks, inactive-workspace behavior, delete callbacks, notifications, rendering, and undo/redo adapters.
- Added controller regressions for multiple sequential changes to one document and deletion with undo/redo. Both verify actual document mutations and the resulting write sequence.
- Regenerated `tool/panel/fm-panel.js` and `tool/panel/fm-state.js` through `pnpm build`.
- Verification passed `pnpm build`, `pnpm test:unit` (487 tests across 89 files), `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (284 modules and 759 dependencies), `pnpm check:template`, `pnpm check:budget` (508,544 raw and 140,661 gzip bytes), all 13 `pnpm check:reproducibility` fixtures, and `git diff --check`. One earlier full browser run had a single list-picker redraw assertion failure. The affected test passed in isolation and the subsequent full browser run passed.

## 2026-12-13 — Panel visibility preference state

- Added `bindPanelViewState` for the persisted `fold`, `collapsed`, and `flowsOff` maps. The store provides immutable actions for facet sections, feature groups, and individual or bulk flow visibility.
- Replaced legacy in-place mutations with the store actions while retaining enumerable legacy fields and the existing local-storage format.
- Added unit coverage for immutable updates, legacy-to-store and store-to-legacy synchronization, bulk flow visibility, and preservation of unrelated state. Extended development-preview and browser persistence regressions.
- Regenerated `tool/panel/fm-panel.js` and `tool/panel/fm-state.js` through `pnpm build`.
- Verification passed `pnpm build`, `pnpm test:unit` (494 tests across 91 files), `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (288 modules and 767 dependencies), `pnpm check:template`, `pnpm check:budget` (509,947 raw and 141,103 gzip bytes), all 13 `pnpm check:reproducibility` fixtures, and `git diff --check`. One earlier full UI run had a transient list-picker redraw assertion failure. It passed in isolation and in the complete browser-suite rerun.

## 2026-12-13 — Graph and overview preference ownership

- Extended `bindPanelViewState` to own the persisted graph `layers`, overview `ovColor` and `ovNames`, and queue `qOpen` fields alongside facet, group, and flow visibility preferences.
- Replaced the remaining direct legacy mutations for graph layers, overview preferences, and queue visibility with immutable store actions. Preserved the enumerable legacy-field bridge and existing local-storage field names.
- Added unit, development-preview, and browser persistence coverage for the extended state and its legacy synchronization.
- Regenerated `tool/panel/fm-panel.js` and `tool/panel/fm-state.js` through `pnpm build`.
- Verification passed `pnpm build`, `pnpm test:unit` (495 tests across 91 files), `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (288 modules and 767 dependencies), `pnpm check:template`, `pnpm check:budget` (510,345 raw and 141,202 gzip bytes), all 13 `pnpm check:reproducibility` fixtures, and `git diff --check`. The first full browser run had one timeout in the idea-deletion rollback test. It passed in isolation, with its immediately preceding persistence tests, and in the complete browser-suite rerun. The cause was not reproduced.

## 2026-12-13 — Drawer tabs and flow routing state

- Extended `bindPanelNavigation` to own `drTab`, `flow`, and `flowStep`. The store now covers the legacy drawer tab, active user flow, and flow-step scroll target alongside the existing panel navigation fields.
- Initialized all three fields in the legacy panel state. The existing `bindLegacyFields` bridge preserves enumerable properties and bidirectional legacy-to-Zustand and Zustand-to-legacy updates.
- Added unit coverage for synchronization and independent panel instances, including the new fields. Extended the development-preview integration test to check their initial values and both update directions.
- Regenerated `tool/panel/fm-panel.js` and `tool/panel/fm-state.js` through the existing build pipeline.
- Verification passed `pnpm build`, `pnpm test:unit` (496 tests across 91 files), `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (288 modules and 767 dependencies), `pnpm check:template`, `pnpm check:budget` (510,393 raw and 141,228 gzip bytes), all 13 `pnpm check:reproducibility` fixtures, and `git diff --check`. The updated navigation-store and development-preview tests passed again after the final test assertions were strengthened. Earlier full browser runs showed a list-picker redraw assertion and a localization page-load timeout. The list-picker test passed in isolation, and the subsequent full browser-suite run passed all tests.

## 2026-12-13 — Graph interaction and disclosure state

- Extracted transient graph, preview, popup, list, queue-drag and link-kind state into `bindPanelGraphInteraction`. Extracted note-editor, feature-detail and activity expansion state into `bindPanelDisclosureState`.
- Routed legacy panel mutations through immutable store actions while preserving the existing defaults, popup/list transitions, queue-drag cleanup and enumerable legacy properties. Completed feature-filter ownership of `ovPick` and routed remaining `only` filter updates through store actions.
- Added unit coverage for immutable updates, popup transitions, defensive graph-selection copies, legacy synchronization and isolated panel instances. Extended the live development-preview integration test to verify both synchronization directions, enumerable migrated fields, and the registered graph-runtime and graph-library stores.
- Regenerated `tool/panel/fm-panel.js` and `tool/panel/fm-state.js` through `pnpm build`.
- Verification passed `pnpm build`, `pnpm test:unit` (504 tests across 93 files), `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (292 modules and 775 dependencies), `pnpm check:template`, `pnpm check:budget` (512,172 raw and 141,739 gzip bytes), all 13 `pnpm check:reproducibility` fixtures, `pnpm format:check`, and `git diff --check`.

## 2026-12-13 — Feature assistant state

- Extracted per-feature assistant request, streamed-answer, permission, and comment-handoff state into `bindPanelAssistantState`. Kept the enumerable `st.ws` compatibility field while routing all updates through immutable store actions.
- Replaced direct nested mutations in assistant requests, note-kind selection, answer saving/clearing, comment sending, and asynchronous send-permission checks. Added unit coverage for lazy defaults, isolated features, immutable transitions, failure handling, legacy synchronization, and independent panel instances.
- Extended the development-preview integration test to verify the assistant store registration, legacy-to-store and store-to-legacy synchronization, default state, and enumerable compatibility. Regenerated the shipped panel and state bundles through `pnpm build`.
- Kept `st.nav` as a derived per-view navigation index because its five render paths produce different ordered ID lists consumed by keyboard and drawer navigation. Kept `st.rendered` as the initial-route lifecycle guard. The `saved.f` copy remains in bootstrap hydration before the feature-filter store binds, preserving validated array copies and existing persisted values.
- Verification passed `pnpm build`, `pnpm test:unit` (509 tests across 94 files), `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm check:architecture` (294 modules and 779 dependencies), `pnpm check:template`, `pnpm check:budget` (513,191 raw and 142,070 gzip bytes), all 13 `pnpm check:reproducibility` fixtures, `pnpm format:check`, and `git diff --check`. The first full browser run had one list-picker graph-redraw assertion failure. That test passed in isolation and the complete browser-suite rerun passed.

## 2026-12-13 — Workspace idea command extraction

- Consolidated idea creation, completion and deletion into `planWorkspaceIdeaCommand`. The same planner now handles assistant-saved ideas and multi-feature workspace comments, with IDs and timestamps supplied by the panel host.
- Added validation for feature and idea references, duplicate IDs, command payloads and text bounds. Kept deletion as a reversible document removal and preserved its `deleted: true` audit-log patch.
- Renamed the legacy `wsWrite` adapter to `wsPatch` and removed its delete parameter. Remaining suggestion, decision, flow-review and design-match updates are simple record patches and still pass through `WorkspaceHistoryController`.
- Verification passed `pnpm build`, `pnpm typecheck`, `pnpm test:unit` (512 tests across 94 files), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (294 modules and 779 dependencies), `pnpm check:template`, `pnpm check:budget` (514,152 raw and 142,251 gzip bytes), all 13 `pnpm check:reproducibility` fixtures, and `git diff --check`. The first full browser-suite run passed 116 of 117 UI tests. It exposed the missing deletion audit marker, which was restored. The affected idea-deletion and multi-feature-comment browser tests then passed together (2/2). The complete browser suite has not yet been rerun after that fix.

## 2026-12-13 — Workspace command controller

- Added `createWorkspaceCommandController` to the state layer and exposed it through `FMState`. It owns planning and history application for feature, variant, and idea commands, using injected host lookups and the existing workspace history controller.
- Routed queue-rank updates, feature commands, variant decisions, idea creation, deletion, completion, and reopening through the controller. Removed the corresponding planner adapters from the legacy panel while preserving command labels, validation, history recording, and the existing undo/redo path.
- Kept saved-list create/delete/move/membership planners separate for a dedicated list-command extraction. Kept `planWorkspaceLevelTransition` in the rendering path because it computes graph visibility changes and does not mutate product data.
- Regenerated the shipped panel and state bundles through `pnpm build`.
- Verification passed `pnpm test:unit` (517 tests across 95 files), `pnpm test:browser` (117 UI, 1 development-host, 3 development-preview, and 4 historical-parity tests), `pnpm test:cli` (110 passed, 1 skipped), `pnpm test:cdp` (1 passed), `pnpm typecheck`, `pnpm check:legacy-types`, `pnpm lint`, `pnpm format:check`, `pnpm check:architecture` (296 modules and 785 dependencies), `pnpm check:template`, `pnpm check:budget` (520,247 raw and 143,660 gzip bytes), all 13 `pnpm check:reproducibility` fixtures, and `git diff --check`.
