# Phase 0 review packet — 2026-12-06

**Status: ready for independent review. Phase 2 approval remains open.**

The local annotated tag `phase-0-baseline-0.11.0` points to `5cf2831146a214cfe83ecf02fec9e2aa8ee795e4`. The current comparison uses the verified fixes at `4cb3f2a`. The core Claude findings are in [ADR 0001](../../../adr/0001-artifact-runtime.md) and [the hosted test matrix](../claude-artifact/20261206T094943Z-22f3fcd/matrix.json).

## Completed checks

- **Historical goldens.** The automated browser test builds the immutable 0.11.0 tool and the current tool against the same 13 synthetic development fixtures, then compares feature state, memberships, relations, flows, variants, workspace state, binding locators and search results with the committed historical capture. The sample also checks view keys 1–6, search focus and the viewer API. The offline, read-only and concurrent fixtures in these goldens cover their starting projection; separate browser and hosted tests supply the failure and interaction evidence.
- **Published Psyght baseline.** Native Artifact list/read copied all four files at provider version `1796375380-c8f8`, embedded build `fe9a89629957f748`. The served HTML has SHA-256 `8005d5d4f641b702fb209a00950397bfd333408e34d3f3fbee8046a676f31048`. Eighteen 1440 × 900 screenshots cover Workspace, Graph, Overview, Table, Roadmap, Flows, Decisions, Boards and Reference in both themes. They render the exported published bytes in the repository Chrome runner, with the Claude host blocked. They do not include authenticated live PM state. The [capture index](published-screenshot-index.json) and PNGs are available in `~/Documents/Feature Map Phase 0 2026-12-06/automated/`. Earlier matched local original/current screenshots are in its parent folder.
- **Hosted C1.** Exact CLI build `f9ea0946ca8c89cd` rendered all 97 rows under `0.2.100` and `0.2.103`. The [matched host comparison](hosted-comparison.json) uses the historical bundle and C1 prototype under `0.2.103`, same fixture, same signed-in Chrome tab and same 1512 × 756 content viewport. Median navigation-to-visible count was 1,027 ms for 0.11.0 and 884 ms for the React probe. This includes browser-driver overhead and compares a full legacy panel with a minimal compatibility UI.
- **Publishing and permissions.** The native mod read, published and verified an owner-only scratch build. The shared scratch tests verified Editor writes, disabled Viewer and Commenter controls, and two write conflicts that converged without reload. The direct panel `sendToClaude` action returned **Sent** after consent on the owner-only scratch Artifact and kept the synthetic request under Ideas and notes. Native Claude Code read back the anchored request, its matching Claude reply, and the resolved thread. The specific session that handled the reply remains unidentified.
- **Final local checks.** 81 browser checks, 125 unit checks, 55 CLI checks with one existing skip, and 40 plugin checks passed. Root plugin validation, template consistency, HTML budget and all 13 reproducibility fixtures passed. The validator separately flagged a missing license for directory submission; standard root validation passed.

## Comparative performance

Three alternating table samples per subject on the same Chrome runner and synthetic fixtures of 100, 500, 2,000 and 10,000 rows, plus the 97-row Psyght scratch fixture. Durations use browser timings and two animation frames after the measured interaction. Individual samples remain in [local-performance.json](local-performance.json). Paint measurements are absent when Chrome did not expose a paint entry.

| Fixture | Inspector median, old / current | Filter median, old / current | Graph pan, old / current |
| --- | ---: | ---: | ---: |
| Psyght, 97 | 32.2 / 31.4 ms | 31.2 / 32.2 ms | 60 / 60 callback frames/s |
| Synthetic, 100 | 31.9 / 29.0 ms | 32.5 / 33.1 ms | 60 / 60 |
| Synthetic, 500 | 31.9 / 31.1 ms | 32.3 / 32.4 ms | 60 / 60 |
| Synthetic, 2,000 | 29.5 / 31.0 ms | 31.5 / 32.0 ms | 51.6 / 43.4 |
| Synthetic, 10,000 | 49.1 / 50.3 ms | 113.2 / 128.8 ms | 6.0 / 6.3 |

The graph run sampled `requestAnimationFrame` callbacks during a controlled drag. It did not measure rendered frame throughput on real user devices. Panning data and layer-switch durations are in [local-graph.json](local-graph.json). On Psyght, the repeated layer-switch median was **32.4 ms for 0.11.0 and 95.4 ms for current**, with sample ranges **30.6–82.8 ms** and **29.2–95.9 ms**. Both medians meet the 100 ms target, but the overlap and limited sample size warrant an isolated follow-up before clearing the no-regression criterion. See [the repeat measurements](psyght-layer-repeat.json). Very large fixtures exposed expected scalability limits in both versions.

## Review decisions still open

- **Performance acceptance.** Resolve the Psyght layer-switch difference and the smaller synthetic stress results against the plan’s no-regression gate. Review the baseline screenshots in both themes. Some keyboard actions remain covered by the current suite only rather than a complete original/current keyboard replay.
- **Alternate provider.** The test environment has no `claude-artifacts` MCP provider, so its independent list/read/publish/fold branch and `$.tool.call()` reachability remain unverified. The native Claude Code provider is the now-verified fallback. Decide whether this fallback is enough for the Phase 0 review or supply the alternate provider.
- **Remaining hosted limits.** The phase round trip was verified on the original and modern full panels. Local differential fold also covers suggestions and variants. The identity of the specific Claude Code session awakened by the handoff, the React prototype’s PM write path, optional role/contract permutations, and quota ceilings are outside the evidence recorded here. Their fallbacks are in ADR 0001.
- **Human review.** Sign off on screenshots, the remaining limitations, and the Phase 0 exit criteria before proceeding to Phase 2.

## Reproduce the baseline

Run the repository Chrome suite with the original Git object present. The synthetic golden test runs under `pnpm test:browser`. To recreate the measured runs against a disposable Psyght config, use `node scripts/phase-0-baseline.mjs performance <scratch-config> <output>` and `node scripts/phase-0-baseline.mjs graph <scratch-config> <output>`. The graph mode uses the integrity-checked G6 asset cached by the browser suite. Add `psyght-only` to repeat only the 97-row graph comparison. `node scripts/phase-0-baseline.mjs screenshots <native-export-directory> <output>` captures the published snapshot without Claude-host access.
