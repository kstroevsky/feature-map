# Phase 7 progress — Workspace renderer contract

Updated 2026-12-17

Status is in progress.

## Completed

- Extracted G6 5.1.1 graph construction, plugin and behavior configuration, event forwarding, feature dragging, drag-click suppression, resize observation and teardown into `createWorkspaceGraphAdapter`.
- Kept Workspace domain callbacks in the legacy host. The adapter handles G6-specific pointer and resize behavior while the existing scene, layout, selection, persistence and commands continue to run.
- Added document-level pointer completion and cancellation handling so a feature drag can finish when the pointer leaves the graph canvas.
- Converted graph initialization exceptions into the existing failed state with retry and alternate-view links.
- Added adapter unit tests for graph configuration, event forwarding, drag completion, duplicate-click suppression, pointer cancellation, resize and cleanup.
- Added a browser regression proving that completing a feature drag does not trigger a node click or change selection.
- Reset pending idea-deletion confirmation when changing drawers, closing a drawer or leaving the Work tab. Confirmation survives rerenders while the same Workspace remains active.
- Moved G6 node shapes, status/area glyph styling, relationship-edge styling and interaction-state visuals into `createWorkspaceG6Styles`. Theme tokens, semantic zoom, translation and label sizing are injected by the host rather than read from global state inside the renderer module.
- Added focused style tests covering node types, semantic-zoom visibility, feature markers, edge layers and interaction states.
- Moved area/feature node construction, relationship-edge mapping and layout area grouping into `createWorkspaceG6Scene`. The legacy host now supplies core projections and the relationship-label callback.
- Changed core area-edge aggregation to return renderer-independent area endpoints, layer, count, weight, direction and label. G6 IDs, endpoint prefixes and data fields are now added by the renderer scene mapper.
- Added focused scene tests for node data, area grouping, relationship labels, area-edge mapping and direction preservation.
- Moved the layout projection away from G6 node records. `createWorkspaceG6Scene` now supplies typed layout areas and placement-node inputs, while `applyWorkspaceG6Placement` owns G6 node mutation and territory-underlay box construction.
- Verified the production scene shape. Workspace creates G6 area glyphs and feature nodes, while territory shapes remain in the SVG underlay and use the calculated area boxes. Added a full scene-to-core-placement regression covering glyph geometry, manual feature positions and stable feature references.
- Exported `applyWorkspaceG6Placement` through `FMState` and regenerated the runtime bundles. A runtime smoke check confirmed the state bundle exposes the function and the panel bundle calls it.
- Moved camera reading, setting, zooming, fitting, viewport translation and canvas-to-client conversion behind the graph adapter. The adapter now preserves the floating-key inset when fitting territories and flying to areas or features, and publishes camera changes through `onCameraChange`.
- Replaced legacy G6 camera calls in the Workspace host with adapter operations. Core still supplies the renderer-independent bounds-to-zoom calculation, while the host decides which feature or territory should be focused.
- Added adapter regressions for camera reads and writes, key-aware multi-box fitting, empty-box fallback, coordinate conversion, viewport translation, camera-change notifications and unsubscribe behavior.
- Moved the pinned G6 script loader, integrity check and offline-test override into the renderer state module. Added tests for existing-library reuse, in-flight deduplication, integrity attributes, local loading and retry after load failures.
- Extracted the Workspace underlay, canvas, overlay, lasso and minimap containers into `createWorkspaceGraphLayers`. The adapter exposes the typed layer set, while the host supplies the product-specific content drawn into those layers.
- Routed scene updates and node-style refreshes through the adapter. `WorkspaceSceneController` serializes scene draws and defers theme refreshes until pending updates settle.
- Routed graph events through the adapter's typed `subscribe` API. The host handles semantic Workspace actions without registering G6 event listeners directly.
- Normalized G6 5.1.1 lookups for missing IDs and IDs belonging to the other element type to `undefined`. Added regressions for node, edge and style inspection paths.
- The adapter exposes the renderer contract without exposing its G6 graph instance. Its internal G6 surface is confined to `workspace-graph-adapter.ts`.
- Confirmed the Phase 0 review was approved on 2026-12-08 and its Phase 2 gate is met. The accepted first-release follow-ups remain tracked and do not block Phase 7.

## Verification

- `pnpm test:unit` passed 669 tests across 124 files. The focused renderer suite passed 40 tests across the adapter, scene controller, layer factory and library loader.
- The latest `pnpm test:browser` run passed 129 UI tests, 4 development-host tests, 36 development-preview tests and 4 historical-parity tests. `pnpm test:cli` passed 119 tests with 1 skipped; `pnpm test:cdp` passed 1 test.
- Typecheck, strict legacy type checks, lint, formatting, architecture checks, page budget, reproducibility and template checks passed on the final adapter state. The architecture check covered 358 modules and 949 dependencies. All 14 reproducibility scenarios were deterministic.
- `pnpm build` passed and the panel template matches its source. The current shipped HTML budget is 495,408 raw bytes, 147,058 gzip bytes and 18,559 page bytes. `git diff --check` passed.
- Two read-only dry builds against Psyght produced build ID `32b211d7521a76fa`, 152,342 page bytes and SHA-256 `d182d7b8b6bdb393370470321c1fe16429649a334c366a8660c76dae3f61ab8c`. Both builds matched. The current read-only preview returned HTTP 200 for `/` and `/legacy/index.html`. `node tool/bind.mjs check` exited successfully and reported 87 of 96 non-quality features bound, 67 walkthroughs and 251 bindings across 12 boards, with one unbound quality feature that has no screen. Psyght's Git working tree remained clean.

## Remaining

- Complete interactive Workspace validation in connected Chrome. Compare graph loading, layers, overlays, interactions and screenshots in both themes against the Phase 0 captures. The read-only Psyght preview is available with `pnpm dev --project /path/to/psyght`.
- The earlier connected-browser attempt failed with `Browser access requires the originating browser context`. In this continuation, the available screen-context action returned `Screen context is only available during an active voice chat for this task`; connected Chrome tab controls were not available in the task's tool set. No alternate browser profile was launched, so the interactive visual gate remains open.
- Complete the Psyght release after visual review. Phase 0 approval is already recorded. The release plan keeps live publication, merge and push behind an explicit user request.
