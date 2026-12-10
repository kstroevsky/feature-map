# Phase 2 progress

## 2026-12-10 — Feature source resolution

- Extracted feature-source resolution into the typed `createFeatureSourceResolver` core function. It handles screen codes, board-prefixed codes, configured aliases, ordered regular-expression patterns, board titles and aliases, document references, raw references, and middle-dot-separated source strings.
- The legacy panel now builds one resolver from its prepared board and screen catalogues plus `PROJECT.sourceAliases`, `PROJECT.sourcePatterns`, and `PM_DATA.docs`. Feature rows use that resolver. `clickablePattern` remains part of the separate design-status calculation.
- Added focused tests for precedence, alias expansion, pattern order and stripping, board matching, document and raw fallbacks, token splitting, empty sources, and invalid regular expressions.
- Compared the new resolver with the previous implementation using the current Psyght product and plan data. All 97 features and 133 source tokens produced identical results.
- `pnpm build`, 205 unit tests, 110 CLI tests (one skipped), the CDP test, typechecking, lint, formatting, architecture checks, template consistency, page budget, and all 13 reproducibility fixtures passed. The dependency scan covered 204 modules and 595 dependencies.
- The full UI browser suite completed 95 tests with 94 passing. The idea-delete rollback test failed in the full run and passed when rerun alone. The development-host test, all three development-preview tests, and all four historical browser-parity tests passed separately.

Phase 2 remains in progress. The next planned extractions are feature-row and effective-phase calculations, followed by design status and condition, readiness, and the remaining calculations listed in the plan.
