# Phase 2 progress

## 2026-12-10 — Feature source resolution

- Extracted feature-source resolution into the typed `createFeatureSourceResolver` core function. It handles screen codes, board-prefixed codes, configured aliases, ordered regular-expression patterns, board titles and aliases, document references, raw references, and middle-dot-separated source strings.
- The legacy panel now builds one resolver from its prepared board and screen catalogues plus `PROJECT.sourceAliases`, `PROJECT.sourcePatterns`, and `PM_DATA.docs`. Feature rows use that resolver. `clickablePattern` remains part of the separate design-status calculation.
- Added focused tests for precedence, alias expansion, pattern order and stripping, board matching, document and raw fallbacks, token splitting, empty sources, and invalid regular expressions.
- Compared the new resolver with the previous implementation using the current Psyght product and plan data. All 97 features and 133 source tokens produced identical results.
- `pnpm build`, 205 unit tests, 110 CLI tests (one skipped), the CDP test, typechecking, lint, formatting, architecture checks, template consistency, page budget, and all 13 reproducibility fixtures passed. The dependency scan covered 204 modules and 595 dependencies.
- The full UI browser suite completed 95 tests with 94 passing. The idea-delete rollback test failed in the full run and passed when rerun alone. The development-host test, all three development-preview tests, and all four historical browser-parity tests passed separately.

## 2026-12-10 — Feature row construction

- Extracted feature-row construction into the typed `buildFeatureRows` core function. It builds normalized rows, resolves source references, combines source and binding board IDs, derives binding/design counts, and associates suggestions, decisions, and conflicts.
- The legacy panel prepares the host-specific binding facts and continues to apply clickable status, binding-derived design status and provenance, and the live-with-gaps flag.
- Added focused tests for field normalization, association, board aggregation and ordering, missing bindings, duplicate rows, fallback IDs, and prototype-like IDs.
- Compared the extracted result against the previous row-construction logic using the current Psyght product and plan data. All 97 feature rows matched, including 87 features with bindings and 251 binding records. The comparison also covered 18 boards, 29 suggestions, 6 decisions, and 5 conflicts, with no field differences.
- `pnpm build`, 211 unit tests, typechecking, lint, formatting, architecture checks, 110 CLI tests (one skipped), all 13 reproducibility fixtures, the CDP test, template consistency, and the page-size budget passed. The dependency scan covered 206 modules and 598 dependencies.
- The full UI browser run completed 95 tests with 94 passing. Three focused idea/rollback tests passed on rerun. The development-host, development-preview, and historical browser-parity tests passed separately (8/8). The full-suite failure still needs a clean full-suite rerun before release.

Phase 2 remains in progress. Feature-source resolution, effective-phase selection, project vocabularies, base design-status helpers, and condition assessment are already delegated to core. Feature-row construction is now delegated as well. The next extraction is the remaining binding-derived design-status pipeline, including live-binding detection, status provenance, and the live-with-gaps calculation, followed by readiness/KPI calculations and the remaining items listed in the plan.
