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

## Verification

- `pnpm test:browser` passed 172 tests — 128 UI, 4 development-host, 36 development-preview and 4 historical-parity tests.
- `pnpm test:unit` passed 649 tests across 122 files.
- `pnpm test:cli` passed 119 tests with 1 skipped.
- Typecheck, lint, formatting, architecture checks, build, template consistency, page budget and reproducibility checks passed. Architecture checks covered 354 modules and 942 dependencies. The measured page budget was 490,854 raw bytes, 145,535 gzip bytes and 18,559 page bytes.
- The three directly affected style, adapter and drawer suites passed 14 tests. The generated template matched its source and `git diff --check` passed.

## Remaining

- The adapter still exposes the raw G6 graph and does not yet implement the complete renderer contract in `plan.md` §9.2. The G6 library loader also remains composed by the legacy host.
- `projectWorkspaceGraphNodes`, visible relationship projection and area-edge aggregation now supply renderer-independent graph data. The remaining layout placement code still reads and mutates G6 node records, so layout and renderer scene objects are not fully separated yet.
- Implement the renderer camera, fit-to-box, overlay-layer and event-subscription interfaces, then move viewport controls and Workspace interactions onto them.
- Verify the completed Workspace against representative real project input and screenshots. Phase 7 exit criteria also require the Psyght release, after the outstanding Phase 0 review and release checks.
