# Workspace rendering trace — G6 5.1.1

- **Investigation:** 2026-12-07
- **Scope:** `tool/panel/panel.html`, its legacy mirror, and the published `@antv/g6@5.1.1` package
- **Status:** Source trace, G6 instrumentation, Workspace optimization and repeated A/B benchmarks completed. Phase 0 was approved on 2026-12-08. The accepted follow-ups remain relevant before changing the pinned runtime or loader.

This trace describes the Workspace graph and its pinned G6 runtime, the pre-existing Phase 0 baseline, and the subsequent measured optimization. The optimization is present in both panel copies. Measurements distinguish historical 0.11.0 comparisons from controlled before/after changes to the current panel.

## 1. Application lifecycle

```text
renderWork() → renderWsView()
  ├─ first entry → loadG6() → wsCreate() → wsWatchSize()
  └─ wsSync()
       ├─ if a draw is active → set WS.again, reuse its promise
       ├─ if WS.drawn and scene key is unchanged → wsStates(), refresh dirty theme
       └─ wsBuild() → wsPlace() → wsStablePayloads() → graph.setData()
            ├─ first draw → await graph.render()
            └─ subsequent draw → await graph.draw()
                 → commit WS.sig, optionally wsFit()
                 → wsTerr(), wsLevelCheck(), wsStates(),
                   wsPlaceCards(), wsZoomLabel()
                 → repeat wsSync() if WS.again was set
                 → otherwise refresh dirty theme
system-theme change → WS.themeDirty = true
  ├─ hidden Workspace → defer until reentry
  ├─ active draw → defer until its completion
  └─ idle Workspace → setNode() → graph.draw()
       → restore visible states and drain any newer theme/scene changes
```

- `loadG6()` loads the integrity-pinned `@antv/g6@5.1.1` browser bundle. `wsCreate()` configures node and edge style functions, drag/zoom and label behaviors, and a minimap. The application calculates its own positions. Source: `tool/panel/panel.html:2992–3004`, `3425–3490`.
- The scene key includes data revisions, filter and search inputs, layout, enabled relationship layers, flow selection, active list and selected feature IDs. It excludes panels and hover. Source: `tool/panel/panel.html:3507–3511`.
- `wsSync()` serializes scene draws with `WS.busy` and coalesces subsequent requests with `WS.again`. A matching scene key skips reconstruction and can still apply an outstanding theme refresh. `wsRefreshTheme()` serializes theme draws against scene draws. Source: `tool/panel/panel.html:3543–3577`.
- Relationship-layer toggling updates the viewer store and calls `renderWork()`. A changed scene key rebuilds all graph data and uses `setData()` followed by `draw()` after the initial render. Source: `tool/panel/panel.html:4075`, `4151–4177`, `3543–3559`.
- `wsBuild()` constructs area-glyph and feature nodes, current-layer relationship edges and optional aggregated area edges. `wsPlace()` assigns positions and reuses a force-layout cache when area membership remains constant. Source: `tool/panel/panel.html:3250–3280`, `3295–3361`.
- Camera transforms update territory SVG, level-of-detail visibility, cards and zoom labels without directly invoking `wsSync()`. Zoom-dependent node visibility is changed through `hideElement()` and `showElement()`. Source: `tool/panel/panel.html:3484–3490`, `3627–3650`.

## 2. G6 5.1.1 data and rendering internals

The following paths refer to the **published G6 5.1.1 npm package**, extracted locally to `/tmp/feature-map-g6-5.1.1-source/package/`. They describe the exact pinned version rather than earlier G6 APIs.

1. `Graph.setData()` delegates to `DataController.setData()`. The controller retrieves existing data, diffs nodes, edges and combos by ID, and batches additions, updates and removals. **Unchanged element IDs alone do not force recreation.** Sources: `esm/runtime/graph.js:505–518`, `esm/runtime/data.js:253–280`, `esm/utils/diff.js:12–40`.
2. `arrayDiff()` compares common IDs using `isElementDataEqual()`. That comparator checks top-level `data` and `style` property values with strict `===`. Array-valued `states` and `children` are compared element by element. **Nested arrays and objects inside `data` or `style` use reference identity**, not deep structural equality. Sources: `esm/utils/diff.js:21–39`, `esm/utils/data.js:79–105`.
3. `DataController` accumulates change records. `reduceDataChanges()` folds repeated changes per element ID. `ElementController.computeChangesAndDrawData()` classifies additions, updates and removals, handles updates whose rendered element is absent, passes the result through required transforms, and clears the change log. Sources: `esm/runtime/data.js:49–65`, `esm/utils/change.js:10–63`, `esm/runtime/element.js:287–339`.
4. The mandatory `update-related-edges` transform adds every edge incident to an **updated node or combo** to the edge-update map, unless already present. It skips that expansion for the `visibility` stage. A node update therefore often causes more work than a node-only shape update. Sources: `esm/runtime/transform.js:2–21`, `esm/transforms/update-related-edge.js:7–21`.
5. `ElementController.draw()` destroys removed elements, creates additions and updates retained elements. An updated element is normally reused. A change to its resolved type destroys and recreates that particular element. Sources: `esm/runtime/element.js:239–247`, `340–358`, `400–466`.
6. On any nonempty draw, `getDrawData()` calls `computeStyle(stage)` **without a restricted ID list**. Except for special `translate` and `zIndex` stages, that recomputes palette, default callback styles and state styles across all model nodes, edges and combos. Actual element updates are then scheduled for the reduced, transformed change set. Sources: `esm/runtime/element.js:183–190`, `223–232`, `239–247`.
7. `Graph.render()` prepares the runtime, draws elements, optionally performs graph layout, and handles autofit. `Graph.draw()` prepares and draws elements while bypassing graph layout. This Workspace supplies positions itself and performs an external fit. Sources: `esm/runtime/graph.js:882–896`, `912–952`, `tool/panel/panel.html:3295–3361`.
8. `setElementState()` and `setElementVisibility()` update model data and invoke `ElementController.draw()` internally with `state` and `visibility` stages. Their work is **not visible in a counter that wraps only public `graph.draw()`**. State updates can also propagate to incident edges through the mandatory transform. Sources: `esm/runtime/graph.js:1287–1332`, `1405–1423`, `esm/transforms/update-related-edge.js:8–20`.
9. With no pending change records, `computeChangesAndDrawData()` returns `null`. A bare `graph.draw()` consequently performs no element style recomputation. Source: `esm/runtime/element.js:287–292`.

## 3. Confirmed causes of redundant element updates

`wsBuild()` re-creates nested data objects and arrays even when the visible Workspace scene has not changed. The pinned G6 5.1.1 comparator compares those nested values by reference, and its mandatory `update-related-edges` transform expands node updates to their connected edges.

| Field                              | Reconstruction and effect                                                                                                                                  | Current mitigation                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Feature `data.flowSteps`           | New empty or populated arrays in each build trigger retained feature updates.                                                                              | Reuse the previous array when its JSON content matches.        |
| Area-glyph `data.mix`              | Fresh per-area status-count objects trigger retained glyph updates.                                                                                        | Reuse an equal status-count object.                            |
| Relationship `data.why`            | Newly projected reason arrays trigger retained edge updates.                                                                                               | Reuse an equal reason array.                                   |
| `style.zIndex`, `style.visibility` | G6 itself inserts and preserves these fields on existing nodes or edges. Fresh application data omits them, causing additional false-positive differences. | Retain these G6-managed fields for elements with the same IDs. |

Instrumentation exposed **two independent causes**. Reusing the nested data alone left 508 retained nodes and 2,730 retained edges classified as updates in the 500-feature Decision-enable test. Their newly reconstructed styles omitted G6's existing `zIndex` and `visibility` fields. Preserving those fields as well eliminated all retained-element updates during the measured layer transitions. Both causes must be addressed for the observed improvement.

`wsStablePayloads()` now runs after placement and before `setData()`. It constructs ID maps from current graph data, compares the three nested payloads with `JSON.stringify()` and copies G6-managed style fields from retained elements. The helper is identical in `tool/panel/panel.html` and `apps/panel/legacy/panel.html`. The canonical viewer and selection stores, element IDs and layout code are preserved.

This implementation intentionally keeps the previous visibility value only for a retained element. The zoom-level visibility controller still calls G6 `hideElement()` and `showElement()` when switching between area and feature representations. The behavior needs regression coverage because G6 model data and visual styles share ownership of visibility.

## 4. Controlled performance measurements

### Historical Phase 0 baseline

The earlier 97-feature Psyght fixture was run with isolated local storage, one warm-up and seven measured samples. The historical 0.11.0 and pre-optimization current medians were 32.3 / 31.9 ms for Flow disable and 74.7 / 77.6 ms for Flow enable. Those ranges did not establish a modernization regression.

The earlier bounded edge-rich sweep used five measured samples after warm-up per subject. Historical 0.11.0 versus pre-optimization current Decision-enable medians were 181.0 / 175.3 ms at 100 features, 430.4 / 433.9 ms at 250, 865.1 / 870.6 ms at 500, and 1,697.5 / 1,684.0 ms for the 100-feature 4,950-decision-edge fanout. Their overlapping ranges establish a scaling limitation shared by both versions.

### New pre-optimization versus optimized-current comparison

The G6 internal profiler loaded the same pinned 5.1.1 bundle into a fresh browser profile and unique server origin for every run. The **before** panel was generated by removing only `wsStablePayloads()` and its call from the current panel. The **after** panel retained that helper. Both used the same fixture, 1440 × 900 viewport, four transitions, and sampling order. Repetition zero warmed each subject. The remaining three repetitions are reported as medians and observed ranges. The profiler recorded element identity, raw and transformed changes, real element create/update/destroy calls, style callback invocations, and page errors.

| Fixture and transition               | Before median (range), ms |  After median (range), ms |
| ------------------------------------ | ------------------------: | ------------------------: |
| 500 features, Decision enable        |       912.3 (907.1–934.6) |       505.8 (501.8–556.4) |
| 500 features, Decision disable       |       315.4 (310.8–319.9) |       192.5 (191.5–197.1) |
| 500 features, Flow disable           |         87.7 (86.5–102.2) |          36.4 (35.9–39.0) |
| 500 features, Flow enable            |       249.4 (248.0–251.7) |       127.6 (126.9–128.2) |
| 100-feature fanout, Decision enable  | 1,670.8 (1,633.6–1,673.7) | 1,032.3 (1,026.6–1,074.0) |
| 100-feature fanout, Decision disable |       562.6 (560.2–568.5) |       519.3 (513.7–527.3) |
| 100-feature fanout, Flow disable     |          25.4 (22.9–25.8) |          17.1 (16.9–17.5) |
| 100-feature fanout, Flow enable      |          57.4 (56.1–63.5) |          33.7 (33.2–35.0) |

The 500-feature fixture retained 508 nodes and 480 Flow edges when Decision was disabled. Enabling Decision created 2,250 edges. Before stabilization, it also updated all 508 retained nodes and 2,730 retained edges. After stabilization, **zero retained nodes and zero retained edges were updated**. Turning Decision off still destroyed 2,250 edges, as required by the layer state. The fanout fixture similarly created or removed its 4,950 Decision edges while eliminating unnecessary retained-element updates.

Each sampled transition completed, retained existing node identities, and recorded no browser error. Decision-enable median time improved about 45% on 500 features and about 38% on the dense fanout. These are local results with three measured repetitions per variant. They are evidence of an improvement under the controlled workload, without establishing device-wide latency or FPS guarantees. Raw sample details and panel/G6 hashes are saved in `evidence/phase-0-baseline-20261206/g6-stabilization-comparison.json`. The sample hashes describe the performance implementation prior to the subsequent theme-refresh correction.

## 5. Correctness checks and theme refresh

The existing Workspace browser suite exercises layer membership, layouts, overview and feature zoom, flow badges, searching, lists, and editor interactions. A new focused regression verifies retained instance identity and stable positions across layer round trips, selection state after a layer update, feature/glyph visibility across zoom thresholds, and correct behavior after changing layout. The existing assertion that opening/searching the Workspace list picker triggers zero public `graph.draw()` calls remains in place.

An additional regression confirmed the CSS-variable theme defect. With a light-to-dark `prefers-color-scheme` change, the CSS token for an existing feature changed while the rendered G6 shape retained its light color. A bare `graph.draw()` does nothing when no model changes are pending. The media-query handler now calls `setNode()` with freshly resolved state colors. G6 5.1.1's `setNode()` invokes `refreshData()`, producing the required graph-wide refresh on the next draw. Workspace queues a pending theme refresh behind scene work and defers off-screen refresh until returning to Workspace. Completion of each draw drains newer theme changes and queued scene updates. The regressions verify actual rendered color after asynchronous repaint, deferral across views, overlap with an active scene draw, rapid changes, selected-halo and focused-node states, and preserved node identity, position and camera zoom.

The stabilization helper compares JSON-serializable payloads and recreates ID maps on each changed scene. The tested payload shapes are limited to flow steps, status counts and relationship reasons. Their serialization cost and the compatibility of preserved visibility with future G6 changes remain subjects for future profiling. The tested zoom, selection and layout transitions passed, while exhaustive UI and visual acceptance still depend on Phase 0 review.

## 6. Remaining rendering costs

Avoiding retained-element updates does not eliminate genuine relationship creation and deletion. The 500-feature optimized Decision-enable case still creates 2,250 G6 edge elements and recomputes 508 node-style and 2,730 edge-style callbacks during a nonempty draw. The optimized 100-feature fanout still takes about one second to enable 4,950 Decision edges.

Next measurable opportunities include reducing the cost of constructing and destroying relationships, inspecting minimap and auto-adapt-label overhead, and evaluating scoped updates against full `setData()`. Those changes should be justified by isolated profiling and visual parity, especially at high Decision fanout. Any further optimization must preserve the stable Workspace data stores and input semantics.

## 7. Verification and Phase 0 gates

Final verification on 2026-12-08 passed 125 unit tests across 35 files and both TypeScript projects. The complete `pnpm test:browser` chain passed 80 UI tests, one development-host test, two development-preview tests and four historical/parity tests, with zero failures or skips. The CLI suite passed 55 tests with one existing skip, and the CDP startup regression passed. Typechecking, legacy JavaScript checks, lint, formatting, architecture checks, reproducibility across 13 fixtures, page budget and template consistency all passed. The two panel files remain byte-identical. The existing 2,161-line UI test file remains outside full-file Prettier compliance, as verified against the committed version, so it was left un-reformatted to avoid unrelated churn.

Earlier full browser attempts exposed an unrelated idea-deletion rollback test failure (passed in isolation) and then a theme assertion that checked the rendered color before G6's asynchronous redraw completed. The final regression polls the actual rendered color and covers queued redraws. These failures did not recur in the final complete browser run.

The bounded historical/current scaling benchmark and expanded keyboard replay are complete. Phase 0 was approved on 2026-12-08, and the Phase 2 gate is met. That approval accepted the native Claude Code provider fallback, the visual and performance evidence, and the remaining keyboard, accessibility and hosted-runtime limitations as follow-ups. The alternate `claude-artifacts` MCP provider is deferred. These items remain relevant before changing host integration, keyboard behavior or the G6 loader, but they do not block Phase 2 extraction.
