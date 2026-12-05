# Phase 1 verification record — 2026-12-04

This is a checkpoint against [the approved plan](plan.md), not a Phase 1 exit or an authorization to begin Phase 2.

## 2026-12-05 Claude hook runtime extraction

- Moved project configuration, built-in Artifact access, collection reads, and CLI invocation into `hooks/runtime/project.ts`. Moved sync locking, scoped Git commits, and history lookup into `hooks/runtime/git.ts`. The registered hook entry stays at `hooks/register.ts` as declared in `hooks/hooks.json`, and its size dropped from 681 to 582 lines.
- Claude's hook compiler requires the imported `artifacts($)` helper to use a function declaration so it can trace its tool access across the module boundary. The first extraction failed 25 hook tests before this was corrected. All 37 Claude hook tests then passed, including locking, scoped commits, fixed-branch commits, provider access, initialization, upgrade, and publishing checks.
- Verification passed `claude plugin validate .`, 54 workspace unit tests, 48 CLI tests (one skipped), 59 legacy browser tests, three development browser checks, the CDP timeout regression, TypeScript, lint, formatting, dependency rules, legacy JavaScript type checks, production build, template consistency, HTML budget, and fixture reproducibility. Production HTML and the Claude hook manifest remain unchanged.
- These tests exercise the local Claude testing runtime and preserve the original built-in Artifact driver. Real Claude-host compatibility remains subject to the scratch-Artifact experiments and Phase 0 review.

## 2026-12-05 fixture follow-up

- The disposable development server now has thirteen reproducible scenarios. `missing-bindings` covers features without boards, `multi-platform` imports Android and iOS JUnit results through the production parser, and `conflicting-designs` binds the same feature to distinct implementations on two HTML boards while identifying reused navigation.
- The conflict fixture exercises the production scanner, variant proposals, explicit variant marking, and generated page metadata. The development-preview integration check also verifies both served boards contain their corresponding bindings.
- The `offline`, `read-only`, and `concurrent-modification` previews inject a development-only synthetic host through the panel's existing `connectWith` hook. The mock supplies collection snapshots, denied or accepted writes, user permission responses, and a console-accessible `__featureMapDevHost.push()` for simulating remote changes. Its behavior requires comparison with real Claude database 0.2.100 experiments before it can count as host compatibility evidence.
- A browser-level development-host check exercises all three synthetic modes plus the ordinary local preview. It verifies connection state, permission-driven sync indicators, remotely published priority changes in the rendered table, and user edits reaching the mock database.
- The `broken-preview` fixture keeps a valid design binding while its board runtime removes the bound DOM. A browser check verifies the existing viewer's failure message, closing the preview, and returning to the panel. Another browser check verifies the localized table at 375 px without document-level horizontal overflow. Existing scenarios retain their original build fingerprints.
- The current local verification passed 54 workspace unit tests, 48 CLI tests with one skip, 59 legacy browser tests and three development browser checks, TypeScript, lint, formatting, architecture, legacy type checks, the production build and HTML budget, and all thirteen deterministic fixture builds. These local checks leave the Claude-host experiments and Phase 0 review gates below open.

## Verified locally

- The legacy tool has a CI-enforced `pnpm check:legacy-types` check over `bind.mjs`, `cdp.mjs`, and all `tool/lib/*.mjs` files. It enables `checkJs`, `strictNullChecks`, and other strict TypeScript checks, with `noImplicitAny` temporarily disabled. The previously recorded 64 non-implicit-any diagnostics are resolved.
- Legacy behavior checks passed with 48 CLI tests passing and one skipped, 43 browser tests passing, and nine workspace unit tests passing.
- `pnpm typecheck`, `pnpm lint`, `pnpm check:architecture`, `pnpm build`, `pnpm check:template`, and `pnpm check:budget` passed. The committed HTML is still byte-for-byte identical to the legacy source template.
- `claude plugin test .` passed 37 tests. `claude plugin validate .` exited successfully, while its optional directory-submission checks still identified a missing license and icon.
- Repeated dry builds of the local Psyght project, using `scripts/measure-build.mjs`, returned the same build ID `d0747cff12615c59`, page SHA-256 `818baab160da81e6ecbdd0b6ab745c116d7ee9ab2d696a800116819c8229cb0a`, and asset hashes. The generated page measured 637,312 bytes. The local project was not modified.
- CI now executes `pnpm check:reproducibility`, using the actual CLI build path twice per disposable fixture. It verifies stable build IDs, generated HTML hashes, asset hashes, and an unchanged project tree after the dry builds.
- The development preview supports `pnpm dev --fixture <name>` for `sample`, `empty`, `early`, `mature`, `large` (240 features), and `localized` (Russian labels with explicit stable feature IDs). All six fixture builds passed the reproducibility gate, and the workspace unit suite now has nine passing tests, including a build-fingerprint sensitivity test.
- The `localized` fixture was served through the actual development CLI. Both `/` and `/legacy/index.html` returned HTTP 200, and the legacy response contained the Russian product name and feature labels.
- Plugin validation no longer reports the type warning for an optional Artifact file-list URL. Its 37 behavioral tests still pass. Directory-submission metadata warnings remain.
- Prettier 3.6.2 now checks the React development shell, its Vite config, and its preview plugin in CI. The formatting-only diff passed TypeScript, lint, dependency-cruiser, workspace tests, build, budget, and reproducibility checks. Formatting of the preserved legacy source is outside the current enforcement scope.
- The source checkout contained 1,808,370 bytes of tracked files. A gzip-compressed `git archive` of the commit measured 505,759 bytes. These figures exclude dependencies and ignored build outputs, and do not establish the size of an installed plugin.
- The existing user-installed plugin at `~/.claude/plugins/cache/feature-map/feature-map/0.11.0` occupies 1,180 KiB on disk (`du -sk`). Claude records this installation as version 0.11.0 from baseline commit `5cf2831`. This is a measurement of the installed baseline, not a distribution measurement of the modernization branch. The installed files were left untouched.
- On 2026-12-05 at `9fb7173`, the tracked checkout contains 117 files totaling 1,990,435 bytes, and its gzip-compressed `git archive` is 552,236 bytes. The 0.11.0 commit (`5cf2831`) contains 47 tracked files totaling 1,077,755 bytes and compresses to 297,494 bytes with the same command. These are source-package comparisons, excluding ignored artifacts and dependencies. A modernized plugin installation has not been measured. The existing 0.11.0 installation measured 1,164 KiB on this check and was left untouched.
- On the same commit, `claude plugin test .` passed all 37 tests and `claude plugin validate .` exited successfully. The optional directory-submission checks still report `LICENSE_MISSING`, warn about `ICON_MISSING`, and request network-host declarations. Directory submission readiness is therefore unverified.

## Open gates

- Full `noImplicitAny` checking for legacy JavaScript still reports 713 diagnostics, predominantly untyped parameters and dynamic object keys. Keep the current narrower check enabled while gradually annotating these interfaces.
- Phase 0 requires scratch-Artifact experiments, real Claude-host compatibility findings, complete golden exports, screenshot baselines, and independent review. Local browser mocks cannot settle database merge semantics, permission behavior, publishing, or runtime import restrictions.
- The `ArtifactPort` currently has one verified built-in driver. MCP schemas, tool invocation, and provider selection remain unverified. Preserve the built-in Claude integration and existing publishing flow.
- Extended formatting coverage beyond the modern panel, expanded future-package dependency boundaries, the modernized plugin's install size, and plugin-directory submission metadata remain open Phase 1 items.

Phase 2 extraction must wait for the Phase 0 compatibility findings and review specified in the approved plan. The checked-in React entry remains an isolated development shell around the legacy panel.
