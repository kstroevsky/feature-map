# Feature Map — Agent Development Instructions

Shared repository instructions for Claude Code, Codex, and any coding agent working on `feature-map`. Read [docs/modernization/plan.md](docs/modernization/plan.md) (Revision 2, especially §§2.3–2.4 and §§16–20), [docs/data-contracts.md](docs/data-contracts.md), and [docs/workspace.md](docs/workspace.md) before making architectural or contract-adjacent changes.

## 1. Architecture & Module Ownership

Feature Map is a modular monolith evolving along three independent layers:

| Path | Ownership & Rules |
|---|---|
| `packages/core/src/` | Pure domain logic (features, flows, decisions, graph, lists, news, commands, persistence, plan, queries). Zero React, DOM, or Claude runtime dependencies. Compiled to `tool/panel/fm-core.js`. |
| `apps/panel/src/ports/` | Application-owned host interfaces (`PageHost`, `DatabasePort`, `IdentityPort`, `InferencePort`, `CommentsPort`, `AgentTaskPort`). |
| `apps/panel/src/platform/hosts/` | Claude Artifact and capability adapters. **Only place allowed to touch `window.claude`.** Compiled to `tool/panel/fm-host.js`. |
| `apps/panel/src/state/` | Zustand stores, write coordinator, workspace session, controllers. Must depend on `ports/`, never `platform/`. Compiled to `tool/panel/fm-state.js`. |
| `apps/panel/src/ui/`, `apps/panel/src/entries/` | Preact views (ADR 0003; import from `preact`, not `react`) and Artifact/development island mounts. Compiled to `tool/panel/fm-islands.js`. |
| `apps/panel/src/app/` | Modular TypeScript panel application shell (bootstrap, routing, selectors, commands, PM sync, views, drawer, Graph, the Workspace tile map, `window.FeatureMapPanel`). Compiled to `tool/panel/fm-panel.js`. |
| `apps/server/` | The self-hosted server ([docs/self-hosting.md](docs/self-hosting.md), ADR 0007): sign-in, live documents, comments, backups, asking Claude. Stands alone; its page script is `apps/panel/src/platform/hosts/server/`. Built by `pnpm build:server` into `apps/server/dist/` (not tracked). |
| `apps/panel/legacy/` | Editable HTML template & stylesheet (`panel.html`). Never hand-edit generated files in `tool/panel/`. |
| `apps/panel/dev/`, `packages/fixtures/` | Local dev host (`mock-host.js`, `legacy-preview.mjs`) and synthetic fixtures (`pnpm dev`). Never imported by production `apps/panel/src/` or `tool/`. |
| `tool/` | Zero-dependency, self-contained CLI (`bind.mjs`, `lib/*.mjs`, `viewer.js`, `runtime/`, `schemas/`, generated `panel/`). Copied into consumer projects as `tools/feature-bind/`, or as `tool/` on a map's own branch (C3). Type-checked via `tsc --checkJs --strict`. |
| `hooks/` | Claude Code plugin mod (`register.ts`, `live.ts`, `artifact-port.ts`, `runtime/*.ts`). Tested via `claude plugin test .`. |
| `agents/`, `skills/` | Agent definitions and skill instructions for Claude Code workflows. |

### Enforced Dependency Boundaries (`.dependency-cruiser.cjs`)

- No circular imports anywhere across `apps/panel/`, `packages/`, `hooks/`, `scripts/`, `tool/`.
- `apps/panel/src/` must not import `apps/panel/dev/`, `packages/fixtures/`, `scripts/`, `tool/`, `hooks/`, or `agents/`.
- `apps/panel/src/state/` must not import `apps/panel/src/platform/`.
- `packages/` (excluding `packages/fixtures/`) must not import `apps/`, `tool/`, `scripts/`, `hooks/`, `agents/`, or `packages/fixtures/`.
- `tool/` (excluding `tool/test/`) must not import `apps/`, `packages/`, `hooks/`, `agents/`, or `scripts/`.
- `hooks/` must not import `apps/`, `tool/`, `scripts/`, or `packages/fixtures/`.
- `scripts/` must not import `apps/panel/src/`.
- `apps/server/src/` must not import anything else in this repository, and nothing may import `apps/server/` except its own tests.

## 2. Hard Invariants & Contracts (C1–C12)

1. **Designs are read-only.** Nothing in the application, CLI, mod, or agent tools writes to Claude Design canvases.
2. **PM data is additive-only (C2).** Never rename or remove a PM collection or field. Documents written by new code must read cleanly in the 0.11.0 panel and in `bind.mjs fold`. Register any new collection in `PM_COLLECTIONS`, `tool/schemas/pm-documents.schema.json`, and `PM_CALLS` (`hooks/runtime/decisions.ts`).
3. **No direct PM mutation by agents.** Coding agents propose changes into `plan/` (e.g., `plan/suggestions.json`) for human triage (`pmSuggestions`) and report task results into `pmTasks`. They never overwrite PM decisions directly.
4. **Frozen contracts C1–C12.** Preserve page template markers & globals (C1), self-contained tool copy & version lockstep between `tool/bind.mjs` and `.claude-plugin/plugin.json` (C3), hash routes & Reference HTML preservation (C4), browser `localStorage` keys (C5), `window.FeatureMapPanel` & `[data-fkey]` test hooks (C6), i18n dictionaries & `FeatureMapI18n.tr` (C7), keyboard shortcuts & modifier multi-select (C8), `FeatureBind` viewer API (C9), Artifact publish verification (C10), project data schemas & reversible migrations (C11), and **AntV G6 pinned strictly to 5.1.1 with verified SRI hash** (C12 — never 5.2.1 or 5.3.1; the panel itself no longer loads it, ADR 0005).
5. **Generated files are rebuilt, never hand-edited.** Run `pnpm build` after editing `packages/core/src/`, `apps/panel/`, or `tool/viewer.*`. Generated assets (`tool/panel/panel.html`, `fm-core.js`, `fm-host.js`, `fm-state.js`, `fm-panel.js`, `fm-islands.js`, `fm-viewer.*`) must rebuild byte-reproducibly.
6. **Page budgets (`scripts/check-page-budget.mjs`, ADRs 0002, 0003, 0005 and 0006).** Respect explicit raw & gzip caps (`PAGE_BUDGET`: 423,500 raw / 131,500 gzip; `ISLAND_BUDGET`: 150,500 raw / 45,000 gzip; `FIRST_LOAD_BUDGET`: 572,000 raw / 176,000 gzip). Never silently loosen caps without documenting why.
7. **Authorization & safety.** Never push, merge, publish to a live Claude Artifact, prune existing worktrees, or modify external consumer repositories (such as `../psyght`) unless explicitly asked by the user.

## 3. Working Conventions

- **Code location:** When `.codegraph/` exists at the repository root, query `codegraph_explore` (scoped to 1–2 files or symbols) first, then verify actual source files on disk.
- **Keep modules focused:** Around ~10 files per directory or ~250–300 lines per file, look for a cohesive split without unrelated churn.
- **Incremental, verified slices:** Make the smallest cohesive change, add behavior-level regression tests, verify dependency boundaries, and commit locally in clean, reviewable slices when local commits are requested.
- **Parallel work:** Use separate Git worktrees and branches for concurrent writers with disjoint file ownership.
- **Honest verification:** Distinguish local synthetic fixture checks from real consumer-project (`--project`) and hosted Claude Artifact checks. Report skipped tests and unverified host capabilities explicitly.

## 4. Required Build & Verification Commands

Toolchain: Node `>=22.12`, pnpm `11.29.0`.

```sh
pnpm build
pnpm check:template
pnpm check:budget
pnpm typecheck
pnpm check:legacy-types
pnpm lint
pnpm format:check
pnpm check:architecture
pnpm test:unit
pnpm test:cli
pnpm test:cdp
pnpm test:browser
pnpm test:server
pnpm check:reproducibility
git diff --check
```

Plugin checks (also run in CI):

```sh
claude plugin validate .
claude plugin test .
```

Generated-file CI guard (in a clean tree or after staging intended build output):

```sh
git diff --exit-code -- tool/panel/panel.html tool/panel/fm-core.js tool/panel/fm-host.js \
  tool/panel/fm-state.js tool/panel/fm-panel.js tool/panel/fm-islands.js
```
