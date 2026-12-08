# Phase 0 review packet — 2026-12-06

**Status: Phase 0 approved by kstroevsky on 2026-12-08. The Phase 2 gate is met.**

The local annotated tag `phase-0-baseline-0.11.0` points to `5cf2831146a214cfe83ecf02fec9e2aa8ee795e4`. The current comparison uses the verified fixes at `4cb3f2a`. The core Claude findings are in [ADR 0001](../../../adr/0001-artifact-runtime.md) and [the hosted test matrix](../claude-artifact/20261206T094943Z-22f3fcd/matrix.json).

## Completed checks

- **Historical goldens.** The automated browser test builds the immutable 0.11.0 tool and the current tool against the same 13 synthetic development fixtures, then compares feature state, memberships, relations, flows, variants, workspace state, binding locators and search results with the committed historical capture. The sample also checks view keys 1–6, search focus and the viewer API. The offline, read-only and concurrent fixtures in these goldens cover their starting projection; separate browser and hosted tests supply the failure and interaction evidence.
- **Keyboard parity replay (2026-12-07).** The differential replay compares 0.11.0 and the current build on isolated development fixtures using Chrome's real key-input path and observable UI-state snapshots. The read-only replay covers sample, localized, two-feature multi-platform and 32-feature mature projects. It exercises help, copy menu, search input, first-result opening, bounded table selection, drawer traversal, modifier suppression, Graph and Workspace layers, filters, selection, Graph queue/status menus, and Workspace layout/status-menu commands. A separate writable mock-Artifact replay verifies persisted queue insertion and reordering in Graph and Workspace. Saved-list cases cover overlapping manual lists, insertion into an existing list, appending to an empty list, movement in both directions, boundary no-ops, computed smart-list ordering, and rejection of a non-member. A bound-design fixture verifies the `s` preview shortcut and Escape closure against the historical viewer. These supplement the existing read-only shortcut checks. The Workspace capture waits for its initial G6 draw. Other feature/data combinations and hosted-key interception remain unverified.
- **Published Psyght baseline.** Native Artifact list/read copied all four files at provider version `1796375380-c8f8`, embedded build `fe9a89629957f748`. The served HTML has SHA-256 `8005d5d4f641b702fb209a00950397bfd333408e34d3f3fbee8046a676f31048`. Eighteen 1440 × 900 screenshots cover Workspace, Graph, Overview, Table, Roadmap, Flows, Decisions, Boards and Reference in both themes. They render the exported published bytes in the repository Chrome runner, with the Claude host blocked. They do not include authenticated live PM state. The [capture index](published-screenshot-index.json) and PNGs are available in `~/Documents/Feature Map Phase 0 2026-12-06/automated/`. Earlier matched local original/current screenshots are in its parent folder.
- **Hosted C1.** Exact CLI build `f9ea0946ca8c89cd` rendered all 97 rows under `0.2.100` and `0.2.103`. The [matched host comparison](hosted-comparison.json) uses the historical bundle and C1 prototype under `0.2.103`, same fixture, same signed-in Chrome tab and same 1512 × 756 content viewport. Median navigation-to-visible count was 1,027 ms for 0.11.0 and 884 ms for the React probe. This includes browser-driver overhead and compares a full legacy panel with a minimal compatibility UI.
- **Publishing and permissions.** The native mod read, published and verified an owner-only scratch build. The shared scratch tests verified Editor writes, disabled Viewer and Commenter controls, and two write conflicts that converged without reload. The direct panel `sendToClaude` action returned **Sent** after consent on the owner-only scratch Artifact and kept the synthetic request under Ideas and notes. Native Claude Code read back the anchored request, its matching Claude reply, and the resolved thread. The specific session that handled the reply remains unidentified.
- **Final local checks.** The latest full browser suite passed all 89 tests — 82 UI, one development-host, two development-preview and four historical-parity tests, with zero failures or skips. The same verification passed 125 unit tests, 58 CLI tests with one existing skip, one CDP regression, and 40 Claude plugin tests. Type checking, lint, formatting, architecture checks, root plugin validation, template consistency, HTML budget and all 13 reproducibility fixtures passed. The directory validation profile separately blocks on a missing license and warns about the missing icon. Standard root validation passes.
- **Assertion review (2026-12-08).** The Workspace hierarchy test now verifies finite positive area bounds and pairwise non-overlap in both axes, allowing valid row-wrapped layouts. Its previous `|| true` condition could never fail. The historical keyboard replay now requires full-name search to return exactly the intended feature across its four fixture configurations. The complete 89-test suite passed after the geometry correction, and the focused four-test historical parity suite passed again after tightening search coverage.

## C1–C12 exit review — 2026-12-07

The Phase 0 exit rule in [the plan](../../plan.md) requires a passing 0.11.0 compatibility test for every contract, an answered hosted matrix and documented fallbacks. The evidence below distinguishes demonstrated behavior from remaining coverage or review decisions. A passing current-version test alone does not establish historical parity.

| Contract | Evidence already recorded | Outstanding for Phase 0 review |
| --- | --- | --- |
| C1 — Page template | Historical/current fixture builds and goldens, template reproducibility, and a CLI-generated 97-feature React probe rendered on hosted Claude contracts 0.2.100 and 0.2.103. | Review the full compiled-application template contract and real PM write path when replacing the legacy shell. The hosted React probe exercises a narrower interface. |
| C2 — PM documents | Historical/current `fold()` round trips, hosted cross-panel phase writes, current panel role/concurrent-write checks on the scratch Artifact, and a writable historical/current mock-Artifact replay for queue and saved-list ordering. | The hosted cross-version write/read round trip covers a phase field. Variants, suggestions, relation writes and interrupted write recovery need either targeted evidence or explicit acceptance of the additive-field fallback. |
| C3 — Vendored tool | `tool/test/parity/historical-vendor.test.mjs` runs both versions' copied CLI from standalone consumer roots and validates the modern manifest. | Claude plugin installation outside the tested local root is a separate acceptance question. |
| C4 — Routing | Browser navigation, direct-feature-route tests and 97-feature desktop/hosted route checks. | Independent review of deep links and host handling for less-common route/feature combinations. |
| C5 — Persisted preferences | A historical/current saved-state replay verifies filters, sorting, collapsed areas and Workspace layout/positions on the sample fixture. | Additional persisted keys and migration combinations remain outside that sample. |
| C6 — Page test interface | `tool/test/ui.test.mjs` exercises the current panel hooks, viewer state, database injection and `[data-fkey]` selectors. Historical/current tests inspect shared observable projections. | Confirm the complete frozen public test surface at extraction time, including hooks beyond the sampled projections. |
| C7 — Localization | The build and browser suites test inline dictionaries, translation and Russian plurals. | Cross-version comparison beyond the tested language and content combinations remains an acceptance decision. |
| C8 — Keyboard and selection | Historical/current replays cover table navigation, search, drawers, modifiers, Graph and Workspace layers, layouts, filters, menus and selection across sample, localized, multi-platform and 32-feature fixtures. Writable mock-database cases confirm matching queue insertion and reordering, overlapping and empty manual lists, member insertion, movement, boundary no-ops, computed smart-list ordering and non-member rejection. The bound-design `s` shortcut opens and closes the same preview. Existing suites cover view keys and other interactions. | Native host keyboard interception and independent keyboard-accessibility review remain open. The legacy 0.11.0 code has no handler for the draft plan's `[`/`]` shortcuts. |
| C9 — Design preview | Browser tests exercise `FeatureBind` methods, design bindings and walkthroughs with the actual viewer. | Review board-kind and iframe variations before replacing this API in a later phase. |
| C10 — Artifact agent operations | Scratch publication, native Claude Code provider reads, publisher read-before-write verification and file-hash checks were observed. | The separate `claude-artifacts` MCP provider is unavailable. Decide whether the working native-provider fallback satisfies the gate. The precise session awakened by comment handoff and quota behavior remain unverified. |
| C11 — Project schema and migration | Historical/current `fold()`, `migrate()` and `doctor()` comparisons, plus current-version migration safety regressions. | Uncovered layout/schema permutations, process-termination recovery and cleanup failures require follow-up or explicit scope acceptance. |
| C12 — G6 runtime | The panel pins G6 5.1.1 with SRI. Browser tests load an integrity-verified local copy, and hosted scratch observations exercised the runtime. | Independent review of the dependency pin and production-host loader assumptions. |

The [first-release disposition](#first-release-disposition--2026-12-08) below records scope and follow-ups for these contracts. The independent reviewer still needs to accept the disposition against the visual, performance, and hosted evidence before closing Phase 0.

## Historical/current visual comparison — 2026-12-07

The paired local 1440 × 900 screenshots in `~/Documents/Feature Map Phase 0 2026-12-06/` were reviewed side by side for all nine routes in light and dark themes. Overview, Graph, Table, Roadmap, Flows, Decisions, Boards and Reference show matching visible structure, counts, content grouping and major controls at this viewport. The Roadmap comparison uses the corrected `current-*-roadmap-fixed.png` captures. The original `current-*-roadmap.png` files predate the direct-route fix and should not be used for acceptance.

Workspace retains its major controls, list rail, visible features and relationship legend in both themes. The light captures place some G6 nodes differently, consistent with dynamic graph layout and capture timing. Both dark Workspace captures exhibit low-contrast graph labels on the dark background. These observations identify an existing readability issue and a nondeterministic visual region. They do not establish device-level accessibility, deterministic graph geometry, or authenticated Claude-host rendering. Independent visual acceptance remains open.

The final complete browser run at `/tmp/feature-map-browser-final-manual-20261207.log` exited with code 0 after the manual-list replay additions. It recorded 80 main UI tests, one additional browser check, two host/preview checks and four historical/parity checks passing (87 total, zero failures). The earlier full run and focused four-case historical/parity rerun also exited successfully.

## Comparative performance

Three alternating table samples per subject on the same Chrome runner and synthetic fixtures of 100, 500, 2,000 and 10,000 rows, plus the 97-row Psyght scratch fixture. Durations use browser timings and two animation frames after the measured interaction. Individual samples remain in [local-performance.json](local-performance.json). Paint measurements are absent when Chrome did not expose a paint entry.

| Fixture | Inspector median, old / current | Filter median, old / current | Graph pan, old / current |
| --- | ---: | ---: | ---: |
| Psyght, 97 | 32.2 / 31.4 ms | 31.2 / 32.2 ms | 60 / 60 callback frames/s |
| Synthetic, 100 | 31.9 / 29.0 ms | 32.5 / 33.1 ms | 60 / 60 |
| Synthetic, 500 | 31.9 / 31.1 ms | 32.3 / 32.4 ms | 60 / 60 |
| Synthetic, 2,000 | 29.5 / 31.0 ms | 31.5 / 32.0 ms | 51.6 / 43.4 |
| Synthetic, 10,000 | 49.1 / 50.3 ms | 113.2 / 128.8 ms | 6.0 / 6.3 |

The graph run sampled `requestAnimationFrame` callbacks during a controlled drag. It did not measure rendered frame throughput on real user devices. Panning data and the earlier layer-switch samples are in [local-graph.json](local-graph.json) and [psyght-layer-repeat.json](psyght-layer-repeat.json). The earlier layer-switch comparison is superseded because alternating versions shared an origin and could inherit different saved layer preferences.

### Corrected Psyght graph comparison, 2026-12-07

The corrected runner clears `localStorage` before each subject reload and asserts the exact Flow transition. It discards one warm-up run and retains seven alternating samples per subject. All samples initialized, all state transitions were verified, and neither subject produced browser errors. Chrome 158.0.8127.108, 1440 × 900.

| Operation | 0.11.0 median (range) | Current median (range) |
| --- | ---: | ---: |
| Flow disable | 32.3 ms (28.0–35.0) | 31.9 ms (31.3–34.6) |
| Flow enable | 74.7 ms (73.3–80.7) | 77.6 ms (75.7–81.5) |
| Pan callback rate | 60 frames/s | 60 frames/s |

Both layer-switch directions remain below the 100 ms target. The 2.9 ms difference in Flow-enable medians is small relative to the overlapping sample ranges, so this run shows no convincing regression on the 97-feature Psyght fixture. Raw samples and verified before/after states are in [the corrected repeat measurements](psyght-layer-repeat-corrected.json).

The synthetic `large` fixture scales feature-node count but contains no flow, decision, screen or user-link relationships. Its graph measurements therefore do not establish edge-rendering scalability. The bounded edge-rich sweep now covers 100, 250 and 500 features, plus isolated decision fanouts of 10, 25, 50 and 100. It retains five measured samples per subject after one warm-up, alternates 0.11.0 and current, clears shared `localStorage` before each subject, and asserts the expected layer state and edge counts. All 80 measured samples initialized and produced no browser errors. Raw results are in [the edge-rich graph sweep](edge-rich/graph.json).

| Fixture | Features | Decision edges | Total edges when enabled | Decision enable median, old / current | Decision disable median, old / current |
| --- | ---: | ---: | ---: | ---: | ---: |
| Edge-rich 100 | 100 | 450 | 546 | 181.0 / 175.3 ms | 49.5 / 50.4 ms |
| Edge-rich 250 | 250 | 1,125 | 1,365 | 430.4 / 433.9 ms | 133.4 / 134.1 ms |
| Edge-rich 500 | 500 | 2,250 | 2,730 | 865.1 / 870.6 ms | 307.3 / 294.2 ms |
| Decision fanout 10 | 100 | 45 | 141 | 47.3 / 48.4 ms | 35.9 / 35.8 ms |
| Decision fanout 25 | 100 | 300 | 396 | 136.4 / 134.9 ms | 46.3 / 45.4 ms |
| Decision fanout 50 | 100 | 1,225 | 1,321 | 436.1 / 432.2 ms | 103.4 / 100.8 ms |
| Decision fanout 100 | 100 | 4,950 | 5,046 | 1,697.5 / 1,684.0 ms | 555.0 / 565.9 ms |

The sample ranges overlap across every old/current comparison, so the sweep shows no convincing migration regression. Decision enable exceeds the 100 ms target from 300 decision edges in the tested fixtures. Decision disable exceeds it around 1,100–1,200 decision edges, depending on graph shape. Enabling 2,250 decision edges takes about 0.87 seconds, while the 4,950-edge fanout case takes about 1.68 seconds. The current 50-fanout enable series includes one 891.7 ms sample against a 432.2 ms median, showing some tail variability. The edge-rich pan probe reported 60 animation-frame callbacks per second, which does not establish rendered frame throughput on physical devices.

A corrected instrumented run of the 500-feature, 2,730-edge case retained five measured samples after one warm-up. It verified all ten layer transitions in every sample, including the expected 480-to-2,730 and 2,730-to-480 edge counts for Decision. No browser or instrumentation errors occurred. During Decision enable, median `wsRelsAll` was 0.9 ms, `wsBuild` 2.1 ms, `g6.setData` 9.0 ms and `g6.draw` 775.4 ms. During disable, `wsRelsAll` was 0.8 ms, `wsBuild` 1.7 ms, `g6.setData` 82.3 ms and `g6.draw` 193.7 ms. `wsSync` took 789.4 ms and 279.7 ms respectively, including nested render work. Relationship discovery and graph construction are small compared with G6's data update and drawing. The [stage profile](edge-rich/decision-500-stage-profile.json) contains the five samples. Stage instrumentation is available only for the current panel. The historical 0.11.0 page was not instrumented.

## First-release disposition — 2026-12-08

**Provider decision (C10): defer the alternate `claude-artifacts` MCP driver from the first release.** Release scope is the native Claude Code `Artifact` and `ArtifactData` provider. Its real mod list, database read, publish, and build-ID and hash readback succeeded on scratch. The alternate server was unavailable, so its tool schemas, list/read/publish/fold behavior, and reachability through `$.tool.call()` remain unverified. Reopen this item when the server is available and test those operations in an isolated Claude session before advertising support. See [ADR 0001](../../../adr/0001-artifact-runtime.md).

**Visual evidence.** The read-only live Psyght review on build `fe9a89629957f748` covered all nine desktop routes in dark mode at a 1512 × 812 content viewport. Table and Roadmap each showed 97 features, both graphs drew, and a live walkthrough opened and closed. Light-theme evidence is from the read-only export of the same published build. The original/current paired captures cover both themes, and hosted keyboard checks matched across both scratch builds for view navigation, search, help, row movement, feature details, the walkthrough, and Workspace layer keys. Existing dark graph label contrast and dynamic node positions remain visual follow-ups.

**Performance evidence.** The corrected Psyght Flow medians were 32.3/31.9 ms to disable and 74.7/77.6 ms to enable (0.11.0/current), with overlapping ranges and 60 pan callbacks/s for both. The bounded edge-rich sweep also found no convincing migration regression. Both versions exceed the 100 ms Decision-enable target from 300 decision edges in the tested shapes. Keep that scalability limit visible and track G6 drawing separately.

| Contracts | First-release scope and follow-up |
| --- | --- |
| C1–C2 | Keep the legacy panel entry, published file layout and additive PM document schema. Validate the candidate's real Psyght upgrade and PM preservation on scratch. Exercise React PM writes and broader hosted mutation and interrupted-write cases before relying on them. |
| C3 | Use the independently tested standalone vendored CLI format. Measure and verify the installed and vendored contents of the exact release package during qualification. |
| C4–C8 | Keep existing URLs, preference storage, test hooks, localization and keyboard behavior. Preserve the measured historical cases as regression gates and add focused checks when extracting those surfaces. Keep less-common deep links, additional preference keys and independent keyboard-accessibility review as follow-ups. |
| C9 and C12 | Keep the existing design-viewer API and G6 5.1.1 integrity pin. Check unfamiliar board kinds and iframe policies before changing preview boundaries or the graph loader. |
| C11 | Preserve existing consumer layouts and migration behavior. Exercise the exact candidate's upgrade and rollback on disposable Psyght. Track uncovered layout combinations and interrupted migration recovery separately. |

**Human approval: kstroevsky, 2026-12-08.** Accepted the evidence, the native-only provider boundary and the follow-ups above, with no exceptions. Phase 0 is closed and the Phase 2 gate is met. The follow-ups stay open and are tracked in their own rows.

## Reproduce the baseline

Run the repository Chrome suite with the original Git object present. The synthetic golden test runs under `pnpm test:browser`. To recreate the measured runs against a disposable Psyght config, use `node scripts/phase-0-baseline.mjs performance <scratch-config> <output>` and `node scripts/phase-0-baseline.mjs graph <scratch-config> <output>`. The graph mode uses the integrity-checked G6 asset cached by the browser suite. Add `psyght-only <current-panel>` to repeat the 97-feature graph comparison, or `edge-rich <current-panel>` to run the bounded feature-size and decision-fanout sweep. `node scripts/phase-0-baseline.mjs screenshots <native-export-directory> <output>` captures the published snapshot without Claude-host access.

For focused historical keyboard replay and golden validation, run `node --test --test-timeout=90000 tool/test/parity/historical-fixtures.test.mjs`. The command does not update historical goldens.
