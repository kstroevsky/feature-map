# Phase 0 — independent 0.11.0 calculation comparison

## Reference and provenance

- Original panel: `5cf2831146a214cfe83ecf02fec9e2aa8ee795e4:tool/panel/panel.html`.
- Original panel SHA-256: `e39a144779613b6ad5dd2af37690dd5eb68b8b1cb05abf8e848669621e142476`.
- Modernized panel: `apps/panel/legacy/panel.html`, compiled with `window.FMCore` from `packages/core`.
- Shared inputs: the disposable Acme fixture built by `tool/test/ui.test.mjs` using the current `feature-bind` builder. It contains seven features, two variants of one feature, design bindings, checks, an issue, and parity data.
- Reference runner: `tool/test/helpers/original-panel.mjs`. It extracts the **original Git tree** for `tool/`, verifies the panel's SHA-256, injects a test-only snapshot observer into the original IIFE and builds the reference with the **original 0.11.0 CLI and viewer**. The original selectors and calculations remain unchanged. The source template is never replaced in the working tree or installed plugin.

## Reproduce

```sh
pnpm test:browser
```

The legacy browser suite loads both `index.html` (the current build) and `original-v011/index.html` (the complete 0.11.0 build, including its own board assets) in Chrome. The builders read the same disposable project inputs. It compares all exported fields under identical in-browser mutations. The local and override cases additionally compare the original output against the existing committed JSON goldens, without regenerating them.

The test uses `git show`, so a CI checkout needs the history containing `5cf2831`. The browser job explicitly fetches full history. A missing reference fails the test instead of silently substituting the current panel.

## Verified scope

The `local` case covers phase, priority, automatic condition, readiness, smart lists, screen relations, variant choices, filtering and workspace settings. The `overrides` case adds PM phase/priority/condition overrides, feature-to-feature relationships, ranks, a manual list and search. A third `complex` case combines multiple priorities and links, a selected/rejected design variant, reordered smart lists, filtering, and saved graph positions. A separate generated flow case exercises playable, drawn and missing flow steps, flow membership and the relationships between flow features. These cases compare the original implementation to the current shared-core implementation using deep equality.

The reference output matches `baseline-local.json` and `baseline-overrides.json`. Those files now have **independent 0.11.0 evidence for the fixture and recorded fields**. They were not rewritten.

A historical/current keyboard replay in `tool/test/parity/historical-fixtures.test.mjs` exercises sample, localized, two-feature multi-platform and 32-feature mature projects in the repository Chrome runner. It compares observable panel projections after each action, including shortcut help, copy-menu dismissal, bounded `j`/`k` selection, `o`/Enter drawers, Escape closure, modifier suppression, search focus and typing, and opening a matching search result. Graph coverage includes all four relationship layers, queue visibility, filters, status menu, selection, Alt-arrow dispatch and `t`. Workspace coverage includes five relationship layers, all-lines and area-links switches, Force/Hierarchy layout keys, filters, status menu, selection and `t`. The original read-only replay establishes input and state parity. A separate writable replay connects both panels to equivalent seeded mock-Artifact documents and compares persisted queue insertion and reordering in Graph and Workspace. Saved-list coverage includes overlapping manual lists, insertion into an existing list, appending to an empty list, movement in both directions, boundary no-ops, computed smart-list ordering and rejection of a non-member. A bound-design fixture separately verifies the `s` preview and Escape closure. Both versions start with cleared local preferences. The original panel is rebuilt from the SHA-verified Git reference. The Workspace replay waits for initial graph rendering, while asynchronous zoom-level transitions during subsequent draws are excluded from layer-preference snapshots. The four focused cases passed on 2026-12-07 and passed again in the complete browser suite on 2026-12-08. Other feature/data combinations, native host interception and independent keyboard-accessibility review remain open. The draft's `[`/`]` entries are absent from the historical 0.11.0 handler.

A separate C5 browser-state case loads the same saved `fmap-ui-acme-v2` and `-ws` keys into both the historical and modernized pages, then compares restored filters, sorting, collapsed areas, workspace layout, positions and visible features. Its assertions include independently expected values for the historical page. This validates the tested fields and fixture, with other stored keys still requiring coverage.

A C2/C11 CLI round-trip suite runs each version's `fold()` against independent copies of the same JSON feature list, proposal, variant bindings and PM documents. It compares dry-run changes, committed file bytes, the PM snapshot and replay idempotence. A separate case exercises the legacy column-based JavaScript feature format, including a phase change and byte-identical reversal. This verifies local document serialization compatibility for the tested fields. Actual hosted database reads and writes remain unverified.

A separate C11 differential migration case starts both versions from the same layout-2 project with column-based features, JavaScript project settings, bindings and PM plan data. It compares dry-run moves, converted file bytes, layout-3 configuration (excluding each tool's installation-dependent `$schema` path), loaded features and plan, migration idempotence, and `doctor()` diagnostics for unknown features and stray files. This provides local migration and validation parity for the fixture. The remaining schema combinations and interrupted-migration recovery still need verification.

A current-version migration safety suite also covers three failure paths discovered during this review. A destination already containing user data now stops migration before any moves, an existing README is restored byte-for-byte when post-move validation fails, and a malformed project-root `.feature-map.json` is rejected before deleting legacy inputs. These are intentional error-path corrections beyond historical 0.11.0 behavior. Recovery after process termination, permissions failures during final cleanup, and other interrupted migrations still require separate verification.

A separate C3 test runs the historical and modern `vendor()` implementations into isolated consumer projects. Each copied CLI executes `version`, `help`, `init`, `build`, and `doctor` in a new Node process from its consumer root. Both produce the expected initial phases, empty feature list and standalone HTML, while the modern manifest's every shipped hash is checked against its file. This verifies the tested project-copy paths without workspace dependencies. Claude plugin installation and live-host execution remain separate gates.

## Initial local-only checkpoint

A disposable build was prepared from a local copy of Psyght's public build data using the current Feature Map template. It contains 97 feature records, eight flows, 21 screens, and 12 boards. The project URL was cleared and its storage key made unique. `doctor` and `check` passed, and `render-check` passed all seven generated board files. Build ID `b0da7efed715ee0c`. This establishes local packaging and board-render evidence only. No hosted Artifact was created or tested.

The default golden fixture has no user-flow definitions and only one screen-relationship group. The additional flow case supplies three steps, but broader feature/data combinations and the C1–C12 contract matrix remain necessary. This compares derived behavior through the historical and current builders. Other CLI commands, build metadata, every runtime output and hosted semantics remain outside the scope of these snapshots.

At this local-only checkpoint, database snapshot ordering, permissions, pending writes, Artifact APIs, hosted runtime restrictions, inference, comments, publication and MCP tools still required controlled experiments on disposable **hosted Claude Artifacts**. The later hosted runs and the approval recorded in the review packet below supersede that status. Production Psyght and source design canvases were not used as write targets.


## 2026-12-06 hosted parity checkpoint

The original 0.11.0 and current panels both read a phase change written by the other on the same 0.2.100 scratch database across two file replacements. The exported Phase 2 and Phase 3 records each produced equivalent feature, bindings and PM snapshot bytes with both local CLI versions, and both replays were idempotent. See [the hosted test evidence](evidence/claude-artifact/20261206T094943Z-22f3fcd/README.md) for the scope of the comparison and remaining gates.

### Desktop captures and derived state

A repository-runner capture of the 97-record disposable fixture produced 36 desktop screenshots across nine routes, two variants and both themes, plus a matched original/current default table export. It exposed a current Roadmap crash from a stale comparator reference. The focused original-versus-current card-order test passed after the repair, and corrected local captures contain 97 cards in each theme. See the [run evidence](evidence/claude-artifact/20261206T094943Z-22f3fcd/README.md) for the visual files and scope. At this checkpoint, live Psyght captures, broader fixtures and independent review were still open. The later review packet records the completed capture set and approval.

## Phase 0 review packet

The [baseline and review packet](evidence/phase-0-baseline-20261206/README.md) records the historical tag, 13 additional synthetic goldens, the exported published Psyght snapshot, the read-only live dark-theme visual review, local and hosted timings, root plugin validation, and the completed bounded edge-rich graph sweep. The corrected Psyght and edge-rich comparisons show no convincing regression against 0.11.0. Decision enable exceeds the 100 ms target from 300 decision edges in the tested fixtures, while current-only stage profiling identifies G6 drawing as the dominant cost. The first release is scoped to the verified native Claude Code Artifact provider. The alternate MCP driver is deferred. Phase 0 was approved by kstroevsky on 2026-12-08, which meets the Phase 2 gate.
