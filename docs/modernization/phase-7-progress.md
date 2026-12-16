# Phase 7 progress — Workspace renderer contract

Updated 2026-12-16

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

## Verification

- `pnpm test:browser` passed 172 tests — 128 UI, 4 development-host, 36 development-preview and 4 historical-parity tests.
- `pnpm test:unit` passed 650 tests across 122 files.
- `pnpm test:cli` passed 119 tests with 1 skipped.
- Typecheck, lint, formatting, architecture checks, build, template consistency, page budget and reproducibility checks passed. Architecture checks covered 354 modules and 943 dependencies. All 14 reproducibility scenarios were deterministic. The measured page budget was 491,084 raw bytes, 145,615 gzip bytes and 18,559 page bytes.
- The generated template matched its source, the generated state bundle exposed the new placement function, and `git diff --check` passed.

## Remaining

- The adapter still exposes the raw G6 graph and does not yet implement the complete renderer contract in `plan.md` §9.2. The G6 library loader also remains composed by the legacy host.
- `projectWorkspaceGraphNodes`, visible relationship projection, area-edge aggregation and layout inputs now use renderer-independent data. Camera operations, fit-to-box, SVG underlay and overlay layers, and a public camera-change subscription remain to be moved behind the renderer contract.
- Implement the renderer camera, fit-to-box, overlay-layer and event-subscription interfaces, then move viewport controls and Workspace interactions onto them.
- Verify the completed Workspace against representative real project input and screenshots. Phase 7 exit criteria also require the Psyght release, after the outstanding Phase 0 review and release checks.
