# Phase 1 verification record — 2026-12-04

This is a checkpoint against [the approved plan](plan.md), not a Phase 1 exit or an authorization to begin Phase 2.

## Verified locally

- The legacy tool has a CI-enforced `pnpm check:legacy-types` check over `bind.mjs`, `cdp.mjs`, and all `tool/lib/*.mjs` files. It enables `checkJs`, `strictNullChecks`, and other strict TypeScript checks, with `noImplicitAny` temporarily disabled. The previously recorded 64 non-implicit-any diagnostics are resolved.
- Legacy behavior checks passed with 48 CLI tests passing and one skipped, 43 browser tests passing, and seven workspace unit tests passing.
- `pnpm typecheck`, `pnpm lint`, `pnpm check:architecture`, `pnpm build`, `pnpm check:template`, and `pnpm check:budget` passed. The committed HTML is still byte-for-byte identical to the legacy source template.
- `claude plugin test .` passed 37 tests. `claude plugin validate .` exited successfully, while its optional directory-submission checks still identified a missing license and icon.
- Repeated dry builds of the local Psyght project, using `scripts/measure-build.mjs`, returned the same build ID `d0747cff12615c59`, page SHA-256 `818baab160da81e6ecbdd0b6ab745c116d7ee9ab2d696a800116819c8229cb0a`, and asset hashes. The generated page measured 637,312 bytes. The local project was not modified.
- The source checkout contained 1,808,370 bytes of tracked files. A gzip-compressed `git archive` of the commit measured 505,759 bytes. These figures exclude dependencies and ignored build outputs, and do not establish the size of an installed plugin.

## Open gates

- Full `noImplicitAny` checking for legacy JavaScript still reports 713 diagnostics, predominantly untyped parameters and dynamic object keys. Keep the current narrower check enabled while gradually annotating these interfaces.
- Phase 0 requires scratch-Artifact experiments, real Claude-host compatibility findings, complete golden exports, screenshot baselines, and independent review. Local browser mocks cannot settle database merge semantics, permission behavior, publishing, or runtime import restrictions.
- The `ArtifactPort` currently has one verified built-in driver. MCP schemas, tool invocation, and provider selection remain unverified. Preserve the built-in Claude integration and existing publishing flow.
- Formatting enforcement, expanded future-package dependency boundaries, plugin install size, and plugin-directory submission metadata remain open Phase 1 items.

Phase 2 extraction must wait for the Phase 0 compatibility findings and review specified in the approved plan. The checked-in React entry remains an isolated development shell around the legacy panel.
