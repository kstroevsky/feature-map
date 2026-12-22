# Feature Map — Complete Architecture Modernization & Migration Plan

**Project:** [kstroevsky/feature-map](https://github.com/kstroevsky/feature-map)\
**Objective:** Transform Feature Map into a scalable, modular, AI-native product-management application while preserving and strengthening its Claude ecosystem integrations.\
**Revision:** 2 (2026-12-04). Revision 1 was checked against the repository at `5cf2831` (tool 0.11.0), the live Psyght map (version 33, build `fe9a89629957f748`, runtime contract 0.2.100), the Artifact capability documentation, and the decisions recorded in the "Map fit, minimap, and commit" work. Every finding, with its evidence, is in [review.md](review.md). Changed or new sections open with a **Revision 2** note.

---

# 1. Vision and architectural principles

## 1.1. The objective

Feature Map should evolve from a Claude Artifact containing a complex, increasingly difficult-to-maintain HTML application into a professional product-management workspace.

Its purpose is to provide a structured, continuously synchronized representation of a product, combining:

- Product features and their maturity.
- User journeys and workflows.
- Relationships and dependencies between features.
- Design references, variants and previews.
- Product decisions, approvals and unresolved questions.
- Roadmaps and priorities.
- Evidence from Claude Design, conversations, specifications and source code.
- AI-assisted analysis and agent task management.

The application should support increasingly sophisticated visualization and interaction without making the underlying architecture increasingly difficult to understand.

It stays a desktop-first control panel for a product manager, and the designs it mirrors are only ever read, never written.

## 1.2. The most important architectural decision

**Separate the application from Claude's runtime, but preserve Claude as a first-class product integration.**

Feature Map should have one shared application architecture with three execution environments:

1. **Claude Artifact:** native Claude capabilities wherever supported.
2. **Standalone web:** independent deployment, authentication and storage.
3. **Local development:** complete application functionality using mock services and deterministic fixtures.

The application must not require Claude to render, navigate, calculate relationships or manage its domain state.

However, it should exploit Claude capabilities whenever they are available.

In particular, preserve:

- Claude-powered reasoning within the application.
- Claude identity and permissions.
- Shared Artifact persistence and real-time updates.
- Claude comments and anchored task handoff, where supported.
- Claude Code integration.
- Claude Design synchronization.
- The existing Feature Map CLI and plugin.
- Existing project data and binding formats.

## 1.3. Architectural principles

> **Revision 2:** added contracts first, parity before change, read-only designs and deterministic outputs; "incremental migration" now means a strangler that ships to real projects at every step.

| Principle | Application |
|---|---|
| Modular monolith | One application, clearly separated modules |
| Vertical feature slices | Organize code around product functionality |
| Functional core, imperative shell | Domain calculations independent of runtime |
| Ports and adapters | Claude, storage and graph engines are interchangeable |
| Single source of truth | One canonical product model |
| Explicit state transitions | Commands instead of arbitrary mutations |
| Provenance | Every important extracted fact can be traced to its source |
| Progressive enhancement | Host capabilities enhance rather than define the application |
| Contracts first | Anything another component, a consumer project or a published map reads (section 2.3) is written down, versioned and tested; it changes only additively or through a migration |
| Parity before change | A migration step changes no behavior. Behavior changes are separate, named, tested items, made after parity |
| Strangler migration | Every step is a normal tool release that a real project (Psyght) runs; no parallel rewrite, no big-bang cutover |
| Read-only designs | Claude Design canvases are only ever read; nothing in the application, the tool or an agent writes to them |
| Deterministic outputs | The same inputs give the same build id; what changed is written by the tool, not described by an agent |
| Agent-friendly development | Clear boundaries, contracts and independent testability |

Do not introduce microservices, a graph database, CRDTs, Kubernetes or other infrastructure without a demonstrated requirement.

---

# 2. Existing implementation: preserve and improve

The current `main` branch at commit `5cf2831146a214cfe83ecf02fec9e2aa8ee795e4` is the migration baseline.

The primary architectural problem is the concentration of responsibilities in `tool/panel/panel.html`: 5,466 lines and 426 KB, about 1,200 lines of CSS and markup followed by one ES5 IIFE of about 4,250 lines, divided only by comments (helpers, vocabularies, data, saved decisions, facets, table, roadmap, overview, graph, workspace, drawer, variants, decisions, boards, flows, feature workspace, writes, connection, routing, events).

It currently combines:

- HTML and styling.
- Product data and normalization.
- UI state.
- Product-management logic.
- Graph calculations and rendering.
- Relationship derivation.
- Lists and filters.
- Persistence and synchronization.
- Claude integrations.
- Navigation and interactions.
- Interface translation, done by a `MutationObserver` (`panel/i18n/translate.js`) that rewrites rendered text after the fact.
- A test hook, `window.FeatureMapPanel`, that the page tests drive.

Other parts of the repository are already substantially more modular.

**Baseline facts (2026-12-04).** Tool and plugin 0.11.0. Tests as last run for that release: 45 tool, 41 page (headless Chrome over CDP, `tool/cdp.mjs`), 34 plugin; CI on Node 22 (`.github/workflows/test.yml`, page tests repeated 20 times nightly). Reference project: Psyght, 97 features, tool copy 0.11.0 in `tools/feature-bind/`, live map version 33 (build `fe9a89629957f748`) published as `index.html` (636 KB) plus `boards/*.json` and `dc-runtime.js`, runtime contract 0.2.100, capabilities `db`, `user` (profile), `sample` and `comments`.

## 2.1. Preserve existing components

> **Revision 2:** corrected `tool/runtime/` (it holds the Claude Design runtime, not G6), replaced "migrate `tool/lib/` to TypeScript" with typing that needs no build step, and added the parts the first table missed.

| Component | Action |
|---|---|
| `tool/bind.mjs`, `tool/lib/` | Preserve, dependency-free, on the documented Node version. Add types with JSDoc and `// @ts-check` (`tsc --checkJs` in CI). Converting to `.ts` waits for an ADR that raises the Node floor (Node 22.18+ runs erasable TypeScript without a flag) |
| `tool/schemas/` | Preserve and strengthen; add the PM database schemas (2.3, C2) here, because this folder is what projects vendor |
| `tool/runtime/dc-support.js` | The Claude Design runtime the board previews run on. Change it only through `bind.mjs runtime --try` and `render-check` |
| `tool/viewer.js`, `tool/viewer.css` | Preserve with their `FeatureBind` API (C9); modularize only in Phase 10 |
| `tool/panel/panel.html` | Becomes a generated file: the compiled application with the same template contract (C1). Its source moves to `apps/panel/` |
| `tool/panel/i18n/` | Preserve the dictionary format (C7); only the translation engine changes |
| `tool/cdp.mjs`, `tool/test/ui.test.mjs` | Preserve as the parity oracle: the same page tests run against the legacy and the new code until the shell flip |
| `tool/test/bind.test.mjs`, `hooks/*.test.ts` | Preserve |
| `.claude-plugin/`, root `tsconfig.json` | Preserve; the root `tsconfig.json` types the mod and stays separate from the application's configuration |
| `hooks/` (the mod) | Preserve its behavior; put its Artifact calls behind an `ArtifactPort` (7.1) |
| `agents/` | Preserve their responsibilities and model routing (publisher: Sonnet, medium effort; fixer: Sonnet, extra-high; analyst: Opus, medium; deep-analyst: Opus, extra-high) |
| `skills/` | Preserve existing workflows |
| `docs/workspace.md` | Retain as the workspace specification. Its domain model (§3), statuses (§4), layers (§5) and interaction specification (§6) are the vocabulary of this plan |
| `.github/workflows/` | Keep the three jobs; add the application's jobs beside them |

The current CLI and plugin should remain independently usable.

Do not force them to depend on the React application or its npm dependency tree. Nothing the plugin runs on a user's machine (the mod, `bind.mjs`, any bundled server) may need a package install: the plugin is installed by copying this repository, and projects copy `tool/`.

## 2.2. Preserve the existing project format

> **Revision 2:** the list now matches a real project (Psyght). Schemas are not in the project's folder; the data files name the vendored copy in `$schema`.

Existing projects should continue using their established structure, including:

- `.feature-map.json` at the project root (config path, map URL, tool path, check interval, commit policy)
- `feature-map/config.json`
- `feature-map/product/features.json`, `project.json`, `reference.html`
- `feature-map/plan/{boards,conflicts,decisions,docs,flows,links,screens,suggestions}.json`
- `feature-map/bindings/bindings.json`
- `feature-map/decisions/snapshot.json`
- `feature-map/log/` (`changelog.json`, `sync.json`; `checks.json`, `issues.json`, `parity.json` when imported)
- `feature-map/FEATURES.md`, `DESIGNS.md` (written by each build)
- `feature-map/.cache/` and `dist/` (not committed)
- the vendored tool in `tools/feature-bind/`, whose `schemas/` the data files name

Existing bindings, design references, hashes, synchronization markers and project-specific decisions must remain compatible.

New data fields should be introduced through explicit, reversible migrations. Layout changes go through `bind.mjs migrate` (layout 3 today), which reads everything back and undoes every move on any difference.

Never require every existing consumer project to regenerate its data simply because the application frontend has changed.

## 2.3. Contracts that must not break

> **Revision 2:** new. These are the interfaces that other components, consumer projects and already-published maps depend on. Phase 0 writes each down as a versioned contract with a test; afterwards each changes only additively or through an explicit migration.

| # | Contract | Defined in | Read by | Rule |
|---|---|---|---|---|
| C1 | Page template at `tool/panel/panel.html` (projects name it in `config.json` `page`, as `../tools/feature-bind/panel/panel.html`): markers `<!-- @project -->`, `<!-- @i18n -->`, `<!-- @feature-bind-data -->`, `<!-- @inline … -->`, `<!-- @project-reference -->`; placeholders `__PROJECT_NAME__`, `__PROJECT_LOGO__`, `__BOARDS_INTRO__`; the build-id slot; globals `PROJECT`, `FEATURE_ROWS`, `PM_DATA`, `FEATURE_BIND`, `FEATURE_MAP_I18N`; `viewer.js`, `viewer.css` and `i18n/translate.js` inlined from paths relative to the template | `tool/panel/panel.html`, `tool/lib/build.mjs` | `bind.mjs build` in every project | The compiled application is a template with the same markers and globals, so `build.mjs` and the mod need no change |
| C2 | PM database: `pmFeatures` (`priority`, `phase`, `note`, `cond`, `rank`, `links`, `confirmed`, `confirmedBy`, `confirmedAt`, …), `pmSuggestions`, `pmDecisions`, `pmFlows`, `pmIdeas`, `pmHeal`, `pmVariants`, `pmLists` (`{title, ids, deleted}`; smart-list order in `smart:<key>`), `pmLog`, `data/users/<uid>/seen`; every document stamped `by` and `at` | `panel.html` (`COL`, `write`), `skills/feature-map/SKILL.md` | the panel; the mod (`PM_CALLS`, `pmHeal`, `doctor`); `bind.mjs fold` (`layout.mjs`); the build (`snapshot.json`); every published map | Additive only: no collection or field is renamed or removed. A document written by new code must read correctly in the 0.11 panel and in `fold`. A new collection joins `PM_CALLS` so `snapshot.json` keeps it |
| C3 | Tool copy: `TOOL_FILES` and `TOOL_DIRS` (`lib`, `panel`, `runtime`, `schemas`) copied into `tools/feature-bind/`; `VERSION` in `bind.mjs` and `plugin.json` bumped together | `tool/lib/setup.mjs` | `/designs upgrade`, the mod | New shipped files live inside these folders; the copy stays self-contained |
| C4 | Routes: `#workspace`, `#graph`, `#overview`, `#table`, `#features`, `#roadmap`, `#flows`, `#decisions`, `#boards`, `#reference` (also `#product`, `#about`), `#f-<id>`, `#flow-<id>`, `#design-<id>` | `panel.html` (`route`, `MODEH`), `viewer.js` | links in copied tables (`<map url>#f-<id>`), agents' messages, bookmarks | Every existing link keeps opening the same thing |
| C5 | Viewer storage: the `localStorage` key `project.storeKey` (or `fmap-ui-<slug>-v2`) and its `-ws` companion (layout, layers, rail, positions `apos` and `mpos`, lines, flow, key, screen lines) | `panel.html` (`STORE_KEY`, `wsSave`) | each viewer's browser | New code reads these keys; a format change migrates them on first load |
| C6 | Test contract: `window.FeatureMapPanel` (`state`, `pm`, `ws`, `wsView`, `wsGraph()`, `wsFly()`, `connectWith(db, user)`) and the `data-fkey` hooks (set in about 100 places in `panel.html`) | `panel.html` | `tool/test/ui.test.mjs` | New code implements the same contract, so the 41 page tests run against both. Phase 0 lists the fields of `state`, `ws` and `pm` the tests actually read and freezes only those |
| C7 | Interface dictionaries `panel/i18n/<lang>.json` (`exact`, `phrases`, `patterns` with plural forms), chosen by `language` in `project.json`; the build inlines the dictionary and `i18n/translate.js`, which exposes `FeatureMapI18n.tr` (used by `T()` for canvas text) | `tool/panel/i18n/` | the build; projects with a language | Keep the format and both files; only the engine's way of applying translations changes |
| C8 | Keyboard map (keys help; docs/workspace.md §6): `1`–`6` views, `/`, `?`, `j`/`k`, `Enter`/`o`, `s`, `t`, `Alt+↑`/`↓`, `1`–`5` layers in the workspace, `Esc` in layers; multi-select only with Shift, Cmd or Ctrl. The earlier draft included `[`/`]`, which 0.11.0 does not implement. | `panel.html`, `docs/workspace.md` | product managers | Keep existing keys; bracket shortcuts require an explicit new-feature decision. A command palette is additive. |
| C9 | Viewer API: `FeatureBind.init`, `open(id)`, `sequence(ids)`, `register(id, meta, records)`, `preview(id, host, o)`, `isOpen()`; boards in same-origin `srcdoc` frames | `tool/viewer.js` | the panel | Preserve until Phase 10 replaces it behind the same API |
| C10 | Agent-side Artifact operations: list and read files, publish, list collections; publish verification (the build id in the page, file hashes against `build.json`, two publisher attempts, then the person) | `hooks/register.ts`, `hooks/live.ts`, `agents/`, SKILL.md | the mod; the publisher, fixer and analyst agents | The same guarantees through whichever tool surface the session offers (7.1) |
| C11 | Project data files and their schemas (2.2) | `tool/schemas/`, `tool/lib/layout.mjs` | the tool, editors, reviews | Changes go through a schema change plus `migrate` |
| C12 | AntV G6 5.1.1 only, from jsDelivr with an SRI hash, loaded when the workspace opens; tests load a local copy checked against the same hash (`?g6=local`). 5.2.1 and 5.3.1 are malicious (MAL-2026-3982) | `panel.html` (`G6_URL`, `G6_SRI`) | the workspace | No other version without a provenance and behavior review; never 5.2.1 or 5.3.1 |

## 2.4. Behaviors to carry over

> **Revision 2:** new. Decisions and fixes from the "Map fit, minimap, and commit" work (tool 0.10.0 and 0.11.0) that a rewrite would otherwise lose. Each becomes a parity test before the code behind it moves.

- **Views kept side by side.** The Features switch has four modes: Workspace (G6, the default), Graph (areas as bubbles and features as dots, drawn in SVG), Overview (one square per feature, areas by phase) and Table. Beside them: Roadmap, User flows, Decisions, Boards and Reference. None is replaced or removed.
- **Workspace interaction.** Hovering fades unrelated features (to 0.42) rather than hiding them; a click focuses and ghosts the unrelated (0.1); areas never fade. Multi-select only with Shift, Cmd or Ctrl. Opening an area is a semantic zoom (zoomed out: area glyphs on their territories; zoomed in: features on them; threshold `ZMICRO` = 0.744), never a modal. Links between areas are off by default and labelled; a feature's links show when it is focused. The flow picker numbers a named flow's steps; screen lines join the features on one board by a minimum spanning tree. Transitions are instant (`animation: false`) since 0.11.0, and reduced motion is respected.
- **Layout.** The workspace computes positions (deterministic force packing of territory boxes, Kahn-ranked hierarchy lanes, cached ring clusters) and hands them to G6. Dragged positions are view state in the browser (`apos`, `mpos`), never feature data; only Re-arrange resets them.
- **G6 5.1.1 workarounds.** `fitView` ignores a padding argument, so fitting and flying use the workspace's own aim (`wsAim`) over the territories' boxes (canvas bounds leave out the SVG territories). The minimap places itself once, at creation, and forces its container to `position: relative`, so it sits in a wrapper pinned bottom-right by CSS, hidden while zoomed out, with an accent viewport frame. G6 reorders shapes and draws combos above nodes, so territories are an SVG underlay (`#wsTerr`) rather than combos. The lasso is the workspace's own overlay, because G6's lasso did not report a selection. Pointer tests need real input over CDP; synthetic DOM events do not reach G6.
- **The key** (colour and shape legend for areas and features) lives in the lists rail and floats on the stage only when the rail is hidden (`wsKeyInset`), because an overlay cost about a quarter of the graph's width.
- **Commands and undo.** Every change of a call from the workspace is a command with its inverse (`wsDo`, undo, redo).
- **Writes.** One write at a time per document; every change also goes to `pmLog` with the value it replaced; a viewer is told when someone else overwrote what they had just changed.
- **Determinism.** The tool writes what changed (`build.json` `summary`, the build's `» ` lines); agents publish but do not describe. Every publish is checked against the build id and the file hashes. Folding twice changes nothing. Nothing is kept only in the map (`decisions/snapshot.json`). One Claude Code session per project syncs at a time.
- **Working rules.** Designs are never written. Commit, push or merge only when asked, on a branch first. Bump `VERSION` in `bind.mjs` and `plugin.json` together. Read files in full before publishing files Claude did not write. Spokodrums is not onboarded until the person asks.

---

# 3. Technology stack

Use mature, widely adopted technologies with strong ecosystems and good support from both Claude Code and Codex.

Exact package versions should be selected and pinned during implementation, based on the latest stable releases and actual Artifact compatibility. Do not blindly use `latest`.

> **Revision 2:** versions checked in December 2026 (Vite 8 has shipped with Rolldown as its only bundler since March 2026; Base UI 1.x is stable under the new package name `@base-ui/react`). Libraries without a present need moved to "deferred, by ADR"; the oracle test harness and the i18n format stay; a dependency policy was added.

| Area | Recommended technology | Notes |
|---|---|---|
| Frontend | React 19, replaced by Preact 11 ([ADR 0003](../adr/0003-preact-islands.md)) | Host subscriptions live outside components (development StrictMode mounts twice; the host asks for one subscription per query) |
| Language | TypeScript, strict mode | `tool/` stays `.mjs` with `checkJs` (2.1) |
| Build | Vite 8 (Rolldown) | An own post-build script inlines the output into the one-file template (C1); no single-file plugin |
| Package manager and workspace | pnpm ≥ 10.16 workspaces | See the dependency policy below |
| Application state | Zustand: vanilla stores plus React bindings | Vanilla stores let the legacy panel and new components share state during the strangler |
| UI primitives | Base UI (`@base-ui/react` 1.x) | |
| Styling | CSS Modules + CSS variables | Start from the panel's existing tokens and themes (12) |
| Graph visualization | AntV G6 5.1.1 from the CDN with SRI (C12) | `@antv/g6` only as a type-only dev dependency, pinned to 5.1.1 by `overrides` |
| Graph algorithms and layout | The existing deterministic code | Graphology and ELK.js deferred, by ADR, for new views only; they never re-lay out an existing view |
| Flow editor | React Flow | Deferred, by ADR, when a real flow editor is wanted |
| Runtime validation | Ajv at build time (`bind.mjs doctor`); generated standalone validators or hand-written guards for database documents in the page | No schema compiler shipped in the page |
| Data contracts | Existing JSON Schema plus the PM database schemas (C2) | |
| Unit testing | Vitest | |
| Browser testing | The existing CDP harness (`tool/cdp.mjs`, `node:test`) as the parity oracle; Playwright for new end-to-end tests after review | The oracle is not rewritten during the migration |
| Component development | A fixture-driven development entry (`?fixture=…`, `--project`) | Storybook deferred, by ADR |
| Tables | TanStack Table | TanStack Virtual only when a measured table needs it |
| Localization | The existing dictionaries (C7) with a render-time `t()` | i18next only by ADR, with an importer for existing dictionaries |
| Icons | The existing SVG sprite | Lucide optional |
| State machines | TypeScript state unions | XState by ADR |
| Local persistence | `localStorage` (C5) | IndexedDB or Dexie by ADR |
| Architecture enforcement | ESLint restrictions + dependency-cruiser | |

### Dependency policy

AntV G6 5.2.1 and 5.3.1 shipped malware (MAL-2026-3982). Every new package is a supply-chain decision:

- It passes the third-party install review before it is added, and its ADR says why, what else was considered and what it adds to the page.
- Exact versions, a committed lockfile, `pnpm install --frozen-lockfile` in CI.
- `minimumReleaseAge` of at least 1440 minutes (pnpm 10.16+; the default in pnpm 11); exclusions only by ADR.
- Dependency lifecycle scripts stay blocked except an explicit allowlist.
- `overrides` pin `@antv/g6` to 5.1.1.
- A budget for the shipped page: Phase 0 measures today's page, Phase 1 sets the budget for the template's JavaScript and CSS (gzip) and CI enforces it.
- The page's runtime dependencies start as `react`, `react-dom`, `zustand` and `@base-ui/react`; anything else arrives with the phase that needs it.

### Framework decision

> **Replaced on 2026-12-22 by [ADR 0003](../adr/0003-preact-islands.md):** the views run on Preact. The text below is the original decision.

Use React rather than introducing a less familiar frontend framework.

React offers the strongest overall ecosystem for the combination of complex inspectors, interactive editors, graph integrations, accessible UI primitives and development tooling.

Next.js is unnecessary at this stage. Feature Map does not require SSR, SEO or server-side React components.

Vite is a better fit for a client-side application with multiple distribution targets.

---

# 4. Target repository structure

Use a lightweight monorepo, separating the application, shared domain logic, infrastructure and existing plugin.

> **Revision 2:** removed the top-level `adapters/` (it duplicated `platform/adapters` inside the application), `integrations/` (the agent protocol becomes a contract in `packages/contracts` plus CLI commands; an MCP server gets a folder only if Phase 9 ships one), the separate `domain`/`application`/`graph-core` packages (one `core` package with folders until a boundary needs its own build), and the top-level `tests/` (page, visual and performance tests stay with the page tests in `tool/test/`; package tests sit beside their code). Added the generated template, the islands used during the strangler, and the mod's own `tsconfig.json`.

```
feature-map/
├── apps/
│   └── panel/                         # the React application; its build is tool/panel/panel.html
│       ├── legacy/panel.html          # the 0.11 panel, moved here in Phase 1, shrinking until Phase 8
│       ├── src/
│       │   ├── app/                   # shell, providers, routing (C4), keys (C8)
│       │   ├── entries/
│       │   │   ├── artifact.tsx       # → the template (C1)
│       │   │   ├── development.tsx    # fixtures, or a real project with --project
│       │   │   └── standalone.tsx     # later
│       │   ├── islands/               # mount points the legacy panel uses during the strangler
│       │   ├── modules/               # workspace, graph, overview, table, roadmap, user-flows, decisions,
│       │   │                          # boards, reference, inspector (drawer), lists, ai-assistance,
│       │   │                          # design-preview (Phase 10)
│       │   ├── platform/hosts/        # claude-artifact, development, standalone (page-side ports, 7.1)
│       │   ├── state/
│       │   ├── ui/                    # primitives, patterns, tokens, styles
│       │   └── i18n/                  # render-time t() over the C7 dictionaries
│       └── package.json
├── packages/
│   ├── contracts/                     # types generated from tool/schemas; PM database (C2); test contract (C6); agent tasks;
│   │                                  # migrations of stored data and viewer storage
│   ├── core/                          # pure: domain/, application/ (queries, commands), graph/ (projection, layout)
│   │                                  # also built as an IIFE (window.FMCore) for the legacy panel (Phase 2)
│   └── fixtures/                      # project fixtures and a fake host database
├── tool/                              # CLI, viewer, runtime, schemas (dependency-free); panel/panel.html is generated
├── hooks/  agents/  skills/  .claude-plugin/
├── docs/                              # architecture.md, data-contracts.md, workspace.md, testing.md, adr/
├── scripts/                           # build-template.ts, verify-template.ts
├── AGENTS.md
├── CLAUDE.md                          # imports @AGENTS.md
├── package.json  pnpm-workspace.yaml  tsconfig.base.json
└── tsconfig.json                      # the mod's, unchanged
```

The plugin is installed by copying this repository. Phase 1 checks that `claude plugin validate .` and `claude plugin test .` stay green with the workspace files at the root, and records how much the source tree adds to an install.

This is the target organization, not a requirement to create every directory immediately.

Introduce modules when their functionality is migrated.

---

# 5. Domain model and canonical product representation

This is the most important architectural improvement.

The product model must exist independently of the frontend, graph renderer, Claude runtime and persistence provider.

## 5.1. Separate entities

> **Revision 2:** the model types what exists rather than introducing a storage format. `ProductSnapshot` is what a build embeds (`PROJECT`, `FEATURE_ROWS`, `PM_DATA`, `FEATURE_BIND`), and its `revision` is the build id. `ProductDecisions` is a read model over the PM database (C2), mapped below. Entities that exist today were added to the list.

The core model should contain distinct entities:

- Feature.
- Area.
- User flow.
- Flow step.
- Relationship.
- Decision.
- Design binding.
- Design variant.
- Screen.
- Evidence reference.
- Product assessment.
- Feature list.
- Roadmap phase.
- Agent task.
- Canvas, board and view (a tab of one board).
- Binding rule and offered fix.
- Suggestion, conflict and idea.
- Check run (per platform), issue and parity row.
- Change-log entry.

Features should have stable IDs and should not be defined by their position in a particular UI. Ids already follow a rule (a given `id`, in any language, else the name lowercased with the bracketed part dropped; `tool/README.md`); keep it.

Example:

```
interface ProductSnapshot {
  schemaVersion: number;
  revision: string;

  features: Record<FeatureId, Feature>;
  areas: Record<AreaId, Area>;
  screens: Record<ScreenId, Screen>;
  flows: Record<FlowId, UserFlow>;
  decisions: Record<DecisionId, Decision>;
  bindings: Record<BindingId, DesignBinding>;
  variants: Record<VariantId, DesignVariant>;
  relationships: Record<RelationshipId, Relationship>;
}
```

Human-controlled product-management decisions should be stored separately:

```
interface ProductDecisions {
  assessments: Record<FeatureId, FeatureAssessment>;
  priorities: Record<FeatureId, Priority>;
  variantChoices: Record<FeatureId, VariantChoice>;
  lists: Record<ListId, FeatureList>;
  manualRelationships: Record<RelationshipId, Relationship>;
}
```

Where each part of `ProductDecisions` is stored today:

| `ProductDecisions` | Stored in (C2) |
|---|---|
| `assessments` | `pmFeatures.cond` (the PM's condition), `confirmed`, `confirmedBy`, `confirmedAt` |
| `priorities` | `pmFeatures.priority`, on the project's scale |
| phase moves | `pmFeatures.phase`, folded into `features.json` |
| queue order | `pmFeatures.rank` |
| `variantChoices` | `pmVariants`, folded into `bindings.json` (`variants.chosen`) |
| `lists` | `pmLists` (`{title, ids, deleted}`; smart-list order in `smart:<key>`) |
| `manualRelationships` | `pmFeatures.links` (`[{to, kind}]`, kind `needs` or `related`) |
| notes, ideas, decisions, triage, accepted fixes, flow reviews | `pmFeatures.note`, `pmIdeas`, `pmDecisions`, `pmSuggestions`, `pmHeal`, `pmFlows` |

The effective product representation is calculated from these inputs.

```
const effectiveProduct = reconcileProduct(
  importedSnapshot,
  productDecisions
);
```

This prevents AI-extracted information, human decisions and calculated values from being confused.

## 5.2. Separate maturity dimensions

Do not represent product maturity through one overloaded status.

> **Revision 2:** the dimensions are mapped onto what exists, and every scale a project configures stays configuration (`project.json`: `statuses` and `designStatus`, `priorities` with `exclude`, `phases` and `currentPhase`, `platforms`, `readyText`, `tiers`, `words`, `language`). Hard-coding Must/Should/Could/Won't or Current/Next/Later would break projects that define their own.

| Dimension | Today | Values |
|---|---|---|
| Design status | from bindings (`designStatus: "bindings"`) or the list's word | the project's `statuses` (default Live, Clickable, Drawn, Not drawn) |
| Condition | computed; the PM's override in `pmFeatures.cond` wins | approved, needs decision, needs refinement, experimental, out (docs/workspace.md §4) |
| Confirmation | `confirmed` | drafted by Claude, or confirmed by a person (who, when) |
| Design freshness | change log, "Design changed", "New since your last visit" | changed since a build, since this viewer's visit |
| Choice between ways | `pmVariants` | chosen, rejected, open |
| Checks | `log/checks.json`, from test runs and JUnit reports | works, differs, does not work, per platform |
| Issues and parity | `log/issues.json`, `log/parity.json` | open issues; intentionally different |
| Priority | `pmFeatures.priority` | the project's `priorities` |
| Phase | the feature list plus `pmFeatures.phase` | the project's `phases` |
| Implementation | not modelled | deferred until development starts; it would come from imports (checks, tests, issues), not from a hard-coded state |

The UI can derive simplified statuses from these dimensions.

Define precedence rules centrally and test them.

An approved feature should not silently lose its approval merely because its design has changed. Instead, it should become outdated and require re-review. Today the PM's override always wins (so an approved feature stays approved, silently), while a computed condition turns to "needs refinement" when the design changed under it. Making an approval "outdated, needs re-review" is a behavior change: it goes to the post-parity backlog (Phase 8) with its own test, not into the migration.

## 5.3. Provenance and evidence

> **Revision 2:** provenance partly exists: `src` on features, `plan/` (Claude's drafts) beside `product/` (what was agreed), `confirmed` with who and when, `by` and `at` on every call, and `pmLog`. Type these first; add `EvidenceReference` fields additively.

Every important extracted fact should be traceable.

```
interface EvidenceReference {
  sourceId: string;
  sourceRevision: string;
  locator: string;
  extractedAt: string;

  kind:
    | "design"
    | "conversation"
    | "specification"
    | "human"
    | "repository";

  confidence?: number;
}
```

This enables:

- Understanding why a feature exists.
- Distinguishing human decisions from AI interpretations.
- Finding contradictory requirements.
- Detecting outdated information.
- Understanding the impact of design changes.
- Reviewing the evidence behind readiness assessments.

Provenance should be part of the domain model, not an optional UI annotation.

---

# 6. Application state and command architecture

Use Zustand with separate stores and selective subscriptions.

Do not replace the current global variables with one giant reactive store.

## 6.1. State ownership

| Store                 | Responsibility                            |
| --------------------- | ----------------------------------------- |
| Product snapshot      | Imported product information              |
| PM decision store     | Approvals, priorities and notes           |
| Workspace store       | Selection, filters, active layers         |
| Preferences store     | Theme, density and view preferences       |
| Inspector store       | Drawer state and selected tabs            |
| Command history       | Undo/redo                                 |
| Synchronization state | Pending operations and conflicts          |
| Graph runtime         | Camera and transient pointer interactions |
| Preview runtime       | Active board and walkthrough state        |

> **Revision 2:** today these live in `st` (interface), `WS` (session), `WSV` (viewer, C5) and `PM` (database). During the strangler they become vanilla Zustand stores that the legacy code and React components both use; the React bindings are thin selectors over them.

Frequently changing graphical state should not cause unrelated components to rerender.

For example, pointer coordinates and drag positions should remain within the graph interaction subsystem.

## 6.2. Unified commands

All product-changing actions should go through a command layer.

```
type ProductCommand =
  | {
      type: "feature.approve";
      featureIds: FeatureId[];
    }
  | {
      type: "feature.setPriority";
      featureIds: FeatureId[];
      priority: Priority;
    }
  | {
      type: "feature.moveToPhase";
      featureIds: FeatureId[];
      phaseId: PhaseId;
    }
  | {
      type: "relationship.create";
      relationship: Relationship;
    }
  | {
      type: "list.reorder";
      listId: ListId;
      orderedIds: FeatureId[];
    };
```

Commands should own:

- Validation.
- Permission checks.
- Optimistic updates.
- Undo information.
- Persistence.
- Conflict detection.
- Audit metadata.

The same command must be callable from the UI, keyboard shortcuts, agent tools and future automation.

> **Revision 2:** the workspace already works this way (`wsDo` records each change with its inverse; undo and redo replay them). Extend that model rather than adding a second one, and name commands after the stored fields (C2): `feature.setCondition` writes `pmFeatures.cond`, `feature.moveInQueue` writes `pmFeatures.rank`, `feature.link` writes `pmFeatures.links`.

Undo should not blindly restore stale values over newer remote changes. Check expected revisions and report conflicts. Today `wsUndo` writes each recorded `before` value without checking (`panel.html` line 3260); comparing the document's `by` and `at` with what the command wrote, and refusing with a notice when someone else changed it since, is a post-parity fix with its own test.

---

# 7. Claude ecosystem integration architecture

This section is a central part of the new plan.

Claude must remain a first-class integration, but application code must not directly depend on undocumented or environment-specific global APIs.

> **Revision 2:** `window.claude.use(name)` is the current, documented page contract, not a legacy one: the live map runs runtime contract 0.2.100 (0.2.101 is current) and declares `db`, `user` (profile), `sample` and `comments`. Two corrections follow. Design sources and publishing are not page capabilities: the tool and the mod do them. And the Claude surface most at risk is the agent side, where the mod calls the built-in `Artifact` and `ArtifactData` tools by name.

## 7.1. Capability-based host integration

Introduce two host contracts: what the page can use, and what the tool and the mod use.

```
interface PageHost {
  identity: IdentityProvider;      // user: id(), can("data.write"), profiles(ids)
  decisions: DecisionRepository;   // db: collection/doc get, set, update, delete; where, orderBy, limit; onSnapshot
  ai: AIProvider;                  // sample: text and json answers, onText streaming, page tools, modelTier, abort
  comments: CommentProvider;       // comments: anchorFor, openComposer, sendToClaude (write-only)
  agentTasks: AgentTaskProvider;   // over db (pmTasks) plus comments.sendToClaude (8.1)
}

interface ArtifactPort {           // the mod and the CLI side (C10)
  listFiles(url: string): Promise<FileListing>;
  readFile(url: string, path: string, outDir: string): Promise<SavedFile>;
  publish(url: string, files: FilesMap, baseVersion?: string): Promise<PublishedVersion>;
  listCollection(url: string, name: string): Promise<Record<string, unknown>>;
}
```

The application receives implementations during initialization.

The actual capabilities should be detected and verified, not assumed.

### Claude Artifact host (page)

Wrap the existing interfaces:

- `window.claude.use("db")`
- `window.claude.use("user")`
- `window.claude.use("sample")`
- `window.claude.use("comments")`

Keep these references inside the Artifact host only.

The host translates them into the application's internal interfaces.

Do not expose `window.claude` to domain logic or React components.

Rules from the runtime contract that the host must follow:

- `use()` may resolve `null` up to 10 seconds later, and `null` means not served, not granted or failed (indistinguishable). Render first and light features up when they arrive.
- A resolved namespace is frozen and platform-owned: keep and wrap it; never assign to it or patch it.
- Subscribe once per query, never in render. Subscriptions live in the store layer, so React's double mount in development cannot open a second one.
- One write at a time per document, and only on change.
- Values from the database, from Claude or from other viewers are never markup. React escapes text; G6 labels, SVG strings and any `innerHTML` must escape them too.
- `comments` verbs only from a deliberate viewer gesture, never on load. The shell renders every thread; the page never lists them. (Today the drawer calls `canSendToClaude()` while rendering, line 5159; Phase 0 checks whether that is allowed.)
- `sample` asks for consent on its first call, so call it on a click; back off on `rate_limited`, hide on `not_granted`, never loop.

### Agent-side port

`hooks/register.ts` calls `$.tool.call({ tool: 'Artifact' | 'ArtifactData', … })` (lines 61, 147, 151, 331, 336, 343, 397, 435), the agents list `Artifact` in their tools, and SKILL.md tells Claude to read the calls with `ArtifactData`. In the desktop session where this plan was reviewed, `ArtifactData` and `ArtifactComments` were withdrawn mid-session and the `claude-artifacts` MCP server (`list_files`, `read_file`, `publish_files`, `db_list`, `describe_capabilities`, …) was offered instead. Put these calls behind an `ArtifactPort` with two drivers (the built-in tools; the `claude-artifacts` MCP server), choose the driver by probing at session start, show which one is in use in `/designs doctor`, and let the agents use either. Publish verification (C10) must hold through both.

### Development host

Provide complete in-memory implementations:

- Mock identity (owner, editor, viewer, commenter).
- A fake database with the host's semantics: snapshots, `fromCache`, and the error codes the panel handles today (`invalid_argument`, `quota_exceeded`, `unavailable`, `revoked`). It grows out of today's `connectWith(db, user)` test fake.
- Real-time subscriptions.
- Mock permissions.
- Mock Claude responses, including streaming and page tools.
- Mock comments and task handoff.

Local development should not require an active Claude session.

### Standalone host

Prepare interfaces for:

- Own authentication.
- Own persistence.
- AI provider.
- Agent task transport.
- Optional hosted synchronization.

Do not implement an entire standalone backend during the initial frontend migration.

Only build it when independent deployment becomes an actual requirement.

## 7.2. Capability detection

The UI should distinguish between:

- Available.
- Unavailable.
- Unsupported.
- Requires authorization.
- Temporarily disconnected.
- Read-only.

For example, if the user can inspect features but cannot write decisions, the application should remain functional in read-only mode.

Use the successful `user.can("data.write")` and role results together. A `true` write capability requires an explicit Owner or Editor role. A `null` result also allows controls when `user.canEdit()` explicitly confirms edit access. On the hosted guest path Claude returned `null` for Viewer, Commenter, and Editor, with `canEdit()` true only for Editor. A `false` capability or a failed lookup keeps the panel read-only. The database rules still authorize writes. For host sessions returning `null`, use serial collection reads if supported to compensate for guest subscriptions that miss updates.

## 7.3. Native Claude functionality to preserve

| Functionality | Integration |
|---|---|
| Current user identity | `user.id()` |
| User profiles | `user.profiles(ids)` (needs the `profile` scope) |
| Shared PM database | `db` (C2) |
| Real-time updates | `db` `onSnapshot` |
| Permission checking | `user.can("data.write")`, `user.isOwner()`, `user.canEdit()`, and the database rules |
| Claude reasoning | `sample`, with page tools from the query registry (8.3) |
| Streaming responses | `sample` `onText` |
| Anchored comments | `comments.anchorFor` and `openComposer`; the shell shows threads |
| Claude Code handoff | `comments.sendToClaude`, outbound only (8.2) |
| Design source retrieval | the mod and `bind.mjs`, never the page |
| Publishing | the publisher agent through `ArtifactPort` |
| Not planned, available | `room` (who has the map open now); `files` (reads a Claude Code project's files as the viewer, which could let a map read data without a republish, but needs a claude.ai project) |

The existing host integration stays supported until a replacement is verified in its real environment.

Do not replace native Claude inference with API calls by default. This would change usage billing and introduce API credential management.

API access should be an explicit standalone option.

## 7.4. Artifact compatibility investigation

Before the main migration, build a small React compatibility prototype as a template (C1): built by `bind.mjs build` from Psyght's data, published to a scratch artifact (never the live map) with the same capability declaration as the live map.

Page side:

1. The React template runs under contract 0.2.100 and under the current contract; inline module scripts and the external origins in use today (Google Fonts, jsDelivr for G6, unpkg for the board runtime) load.
2. `db`: reads, `set`, `update` (does it merge fields?), `onSnapshot` (does a snapshot include this viewer's pending writes; what does `fromCache` mean?), error codes.
3. `user`: `id`, `can`, `profiles`, as an owner, an editor, a commenter and a viewer.
4. `sample`: streaming, `json`, page tools, `modelTier`, abort, consent.
5. `comments`: `anchorFor`, `sendToClaude`, and whether `canSendToClaude` may run outside a gesture.
6. Files beside the page: `fetch` of `boards/*.json` (works today) and of a separately published JavaScript chunk; dynamic `import()`; module and blob workers.
7. Board frames: can a script in a `srcdoc` board reach `parent.claude.use`? (This sizes the risk in 11.1.)
8. Page weight and first render on Psyght's 97 features, legacy against prototype; the CSS and fonts load as today.
9. Storage and execution limits: document size, collection size, `quota_exceeded`, rate limits.

Agent side:

10. List, read and publish through the built-in `Artifact` and `ArtifactData` tools and through the `claude-artifacts` MCP server; the mod's publish check passes through both.
11. Database reads for `fold` and `snapshot.json` through both. Can the mod call an MCP tool through `$.tool.call`? If not, the mod hands those steps to an agent that has the tools.

Data:

12. Documents written by the prototype read correctly in the 0.11 panel and in `bind.mjs fold`; documents written by 0.11 read correctly in the prototype.
13. The database survives a new published version.

Record the results, with the contract version and the date, in `docs/adr/0001-artifact-runtime.md`. Do not assume that features, storage limits or APIs from one contract version or tool surface are available in another.

**Compatibility with Claude is a release gate, not a future optimization.**

---

# 8. Claude Code, Codex and agent integration

Feature Map should evolve into a structured interface between human product managers and coding agents.

The application should not simply display AI-generated product information. It should enable agents to retrieve context, propose changes and report results through controlled interfaces.

> **Revision 2:** the page cannot read comment threads, so task status cannot come back through comments; it comes back through the database. Agents get context from CLI commands first, from one tool registry that also feeds `sample` page tools and, only if needed, an MCP server. Proposals reuse the existing `plan/` → triage → `fold` pipeline. Tool names lost their dots, which the Claude API rejects.

## 8.1. Agent task protocol

Introduce a shared task model.

```
interface AgentTask {
  id: string;
  featureIds: FeatureId[];

  instruction: string;
  context: ProductContext;

  status:
    | "pending"
    | "accepted"
    | "running"
    | "completed"
    | "failed"
    | "cancelled";

  assignee?: string;
  result?: AgentResult;

  createdAt: string;
  updatedAt: string;
}
```

Who writes what: the page creates the task (a new, additive `pmTasks` collection, added to `PM_CALLS`) and sends the anchored request with `comments.sendToClaude`; Claude Code (through the mod or its own Artifact tools) writes status and result into the task; the page shows them live.

## 8.2. Task transport

1. Comments: the outbound request with its anchor (exists today). The page never reads threads, so nothing comes back this way.
2. The database: status and results in `pmTasks`, written by the agent, read live by the page.
3. Local development: the fake host database.
4. Optional later: MCP (8.3) or an authenticated backend queue.

The user experience should not depend on which transport is used.

The existing workflow should remain recognizable:

- Open a feature.
- Write a request.
- Send it to Claude.
- Track execution.
- Receive the result.
- Review proposed changes.
- Accept or reject them.

## 8.3. Context and proposal tools

Agents already run `bind.mjs`. Start with read-only JSON commands generated from the same query layer the page uses (`packages/core/application/queries`), for example:

```
bind.mjs context <feature> --json
bind.mjs search <text> --json
bind.mjs relations <feature> --json
bind.mjs flows --json
bind.mjs decisions --json
bind.mjs evidence <feature> --json
```

One registry describes each tool once and produces:

- `sample` page tools, so Claude answering inside the map can call `get_project_context`, `get_feature`, `search_features`, `get_relationships`, `get_user_flows`, `get_decisions` and `get_design_evidence` as page functions;
- the CLI commands above, for Claude Code and Codex;
- an MCP server, only if an agent without a shell needs one.

Tool names use letters, digits, `_` and `-`, and stay within 64 characters including Claude Code's `mcp__<server>__` prefix: the Claude API accepts only `^[a-zA-Z0-9_-]{1,64}$`. So `get_feature`, not `feature_map.get_feature`.

Proposals reuse the existing pipeline: Claude's drafts go to `plan/` (for example `plan/suggestions.json`, its kinds extended additively for feature changes, relationships and decisions), the map shows them for triage (`pmSuggestions`), and `fold` writes the accepted ones into the files. Task results that propose changes point at these suggestions. So Revision 1's `propose_feature_change`, `propose_relationship` and `propose_decision` become CLI commands that add a suggestion to `plan/` (`bind.mjs propose … --json`), and `submit_task_result` writes the result into the task (8.1).

The tools provide structured context and controlled mutation proposals.

Do not expose unrestricted database writes. No agent writes the PM's calls directly, and nothing writes to the designs.

AI-proposed changes should be distinguishable from accepted human decisions.

MCP is an integration protocol, not a replacement for the application's own command layer. A bundled server is declared in the plugin's `.mcp.json` with `${CLAUDE_PLUGIN_ROOT}` and must run without a package install (a committed single-file bundle). See the Claude Code [plugins reference](https://code.claude.com/docs/en/plugins-reference) and [MCP documentation](https://code.claude.com/docs/en/mcp).

## 8.4. Shared agent instructions

Use a root `AGENTS.md` for common instructions.

Use a minimal `CLAUDE.md` that imports it (`@AGENTS.md`), so Claude Code and Codex read the same text.

Document:

- Architecture.
- Module ownership.
- Data contracts (2.3).
- Behaviors to carry over and working rules (2.4).
- Testing requirements and the release gate (16).
- Prohibited dependency directions.
- Build commands.
- Migration conventions.
- Definition of done.

Use separate worktrees and branches for concurrent tasks.

---

# 9. Graph visualization architecture

Preserve AntV G6 initially.

The current workspace contains significant custom functionality that would be expensive and risky to reproduce during the frontend migration.

Do not replace the graph renderer simultaneously with the framework migration.

## 9.1. Separate graph semantics from rendering

Use the following pipeline:

```
Canonical product relationships
          ↓
Graph projection
          ↓
Aggregation and semantic zoom
          ↓
Layout calculation
          ↓
Graph scene
          ↓
Renderer adapter
          ↓
AntV G6
```

The graph core must be testable independently of G6 and React.

## 9.2. Renderer abstraction

> **Revision 2:** the interface gained the camera, fitting to boxes and the overlay layers, because today's territories (SVG underlay), lasso, key and minimap follow the camera outside G6, and G6 5.1.1's own fitting ignores padding (2.4).

```
type Point = [number, number];

interface Camera {
  zoom: number;
  center: Point; // canvas-space point mapped to the viewport centre
}

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface GraphRenderer {
  readonly layers: {
    underlay: SVGSVGElement;                       // area territories
    canvas: HTMLElement;                           // renderer-owned canvas container
    overlay: HTMLElement;                          // lasso, cards and floating key
    minimapHost: HTMLElement;
    minimap: HTMLElement;
  };

  getSceneData(): { nodes: WorkspaceSceneElement[]; edges: WorkspaceSceneElement[] };
  getNodes(): WorkspaceSceneElement[];
  getNode(id: string): WorkspaceSceneElement | undefined;
  getEdges(): WorkspaceSceneElement[];
  getEdge(id: string): WorkspaceSceneElement | undefined;
  getElementPosition(id: string): Point | null | undefined;
  getElementStates(id: string): string[];
  getElementVisibility(id: string): "visible" | "hidden";

  updateScene(scene: WorkspaceSceneData): Promise<void>; // the renderer never lays out
  updateNodeStyles(state: Record<string, unknown>): Promise<void>;
  setElementStates(state: Record<string, string[]>): Promise<void>;
  setElementVisibility(ids: string[], visible: boolean): Promise<void>;
  focusElement(id: string, options?: { animate?: boolean }): Promise<void>;
  zoomTo(zoom: number, options?: { animate?: boolean }): Promise<void>;

  getCamera(): Camera;
  setCamera(camera: Camera, options?: { animate?: boolean }): Promise<void>;
  fitBoxes(
    boxes: Box[],
    padding: number,
    options?: { minZoom?: number; maxZoom?: number; animate?: boolean }
  ): Promise<void>;
  canvasToClient(point: Point): Point;
  translateBy(delta: Point, options?: { animate?: boolean }): Promise<void>;
  onCameraChange(listener: (camera: Camera) => void): () => void;
  subscribe(listener: WorkspaceGraphEventListener): () => void;
  observeResize(stage: HTMLElement, canvas: HTMLElement, onResize: () => void): void;

  destroy(): void;
}
```

The current G6 implementation is created by `createWorkspaceGraphAdapter`. The host prepares the typed DOM layers with `createWorkspaceGraphLayers` before G6 finishes loading, then passes those layers into the adapter. The adapter exposes the renderer contract and keeps the G6 graph instance private.

Keep this interface limited to capabilities actually used by Feature Map.

Do not build a speculative universal graph-renderer framework.

The G6 integration owns the loader behavior through `createWorkspaceGraphLibraryLoader` and every 5.1.1 workaround listed in 2.4. The host injects environment-specific dependencies such as the document, URL query and global-library lookup.

## 9.3. Technology decisions

| Technology | Intended use |
|---|---|
| AntV G6 5.1.1 | Main relationship workspace |
| Existing SVG drawing | Graph view (bubbles and dots); kept |
| React Flow | Deferred: a dedicated flow editor, by ADR |
| ELK.js | Deferred: new directional views, by ADR |
| Graphology | Deferred: by ADR, when an algorithm needs it |
| Sigma.js, Cytoscape.js | Not planned |

Use G6 5.1.1 only (C12). Any other version requires a provenance, dependency and behavior review; 5.2.1 and 5.3.1 never.

## 9.4. Relationship layers

> **Revision 2:** today's layers are user flow, decision (a hub per question), screen (a hub per board), needs and related, plus named flows, screen lines and aggregated links between areas (docs/workspace.md §5). New layers are additive.

Support independently switchable layers such as:

- User flows.
- Dependencies.
- Navigation.
- Shared screens.
- Shared components.
- Decisions.
- Alternatives.
- Data dependencies.
- Implementation links.
- Change impact.

A feature may participate in several relationships simultaneously.

The graph should not be restricted to one hierarchy.

Avoid creating a direct edge between every pair of features sharing a common screen or component. Use hubs or aggregation where appropriate.

## 9.5. Semantic zoom and stable layout

The graph should have different levels of detail:

- Areas.
- Feature groups.
- Individual features.
- Relationship details.

Preserve positions where possible.

Use incremental layout, persistent positions, deterministic calculations, cached results and explicit rearrangement commands.

Do not automatically rearrange the entire workspace after every product change.

Mental-map stability is more important than minimizing edge crossings in every update.

Today there are two levels (areas, then features at `ZMICRO`), positions per layout in each viewer's storage (C5), and Re-arrange as the explicit command. Keep them; further levels are additive.

---

# 10. Persistence and synchronization

Keep Claude Artifact persistence as the first production adapter.

Do not immediately introduce an independent backend.

However, improve the internal persistence model significantly.

## 10.1. Separate confirmed and pending state

Maintain:

- Confirmed remote state.
- Pending local operations.
- Optimistic application projection.
- Conflict state.

Each operation should have:

```
interface DecisionOperation {
  id: string;
  actorId: string;

  targetType: string;
  targetId: string;

  changes: Record<string, unknown>;

  expectedRevision?: string;
  createdAt: string;

  status:
    | "pending"
    | "submitted"
    | "confirmed"
    | "conflicted"
    | "failed";
}
```

Use unique operation IDs and idempotent retries. Put the operation id into the `pmLog` key and record (additive).

Do not lose the original operation when retrying a failed write.

## 10.2. Concurrency

The existing implementation writes whole documents (a `set` of the merged document, `panel.html` lines 5220–5228) through a per-document promise chain, logs each change to `pmLog` with the value it replaced, and tells a viewer when someone overwrote their recent change (`noticeOverwrites`).

> **Revision 2:** two defects, to fix in Phase 3, each with a test.
>
> - A write refused as `unavailable` is retried as `write(kind, id, {})` (line 5235). The retry re-reads the in-memory document, which a snapshot may have replaced in the meantime (line 5279 replaces the whole collection), so the user's change can be lost while the map reports "Saved", and `pmLog` gets an empty entry. Retry the original operation instead.
> - Two people changing different fields of one feature at the same time: a whole-document `set` keeps only the last writer's copy of every field. Write the patch with `update` once Phase 0 confirms that `update` merges fields.

This should be improved through:

- Explicit operation intent.
- Revision checking where supported.
- Conflict detection.
- Idempotency.
- Reconciliation.
- Clear error states.

The adapter must expose the actual guarantees of its underlying backend.

Do not promise transactional writes or compare-and-swap behavior unless the host supports them. The host documents `get`, `set`, `update`, `delete`, queries and `onSnapshot`, and no transactions. Detect conflicting edits after the fact from operation IDs and actor metadata, and use committed snapshot order to converge across sessions because `at` is client-generated.

## 10.3. Audit history

Keep the existing change-history concept.

Improve it with:

- Operation IDs.
- Actor identity.
- Before/after values.
- Timestamps.
- Origin (human, AI or import).
- References to related tasks.
- Reconciliation status.

The application should distinguish a proposed change, an accepted change and a successfully persisted change.

## 10.4. What not to introduce yet

- CRDT synchronization.
- Event sourcing for the entire product.
- Neo4j or another graph database.
- A custom distributed synchronization engine.

These may become useful later, but current product-management operations do not justify them.

---

# 11. Design-preview architecture and security

Treat the existing `viewer.js` as a separate execution subsystem.

It handles more than rendering: iframe management, runtime injection, bindings, highlighting, variant selection and walkthrough execution.

Preserve its behavior initially.

Then extract:

```
design-preview/
├── PreviewPanel.tsx
├── PreviewToolbar.tsx
├── VariantComparison.tsx
│
├── engine/
│   ├── PreviewEngine.ts
│   ├── FrameManager.ts
│   ├── BindingResolver.ts
│   ├── HighlightLayer.ts
│   ├── WalkthroughPlayer.ts
│   ├── RuntimeLoader.ts
│   └── PreviewBridge.ts
│
└── adapters/
    └── legacy-viewer.ts
```

## 11.1. Isolate imported executable HTML

> **Revision 2:** boards are the team's own Claude Design canvases, mirrored read-only and rendered in same-origin `srcdoc` frames so the viewer can measure and press bound elements; the runtime loads React from unpkg and builds board logic with `new Function`. Real isolation means an opaque-origin frame plus a message bridge for every measurement and every click, which is a rewrite of `viewer.js` (1,079 lines). Size the risk first (7.4, item 7) and schedule isolation in Phase 10, after the shell flip, not during the migration. Cheap hardening can come earlier: a CSP `<meta>` in board documents, and no code path from a board to the page's `claude` namespace. Walkthroughs and `render-check` must keep working at every step.

The existing preview system creates iframes using imported HTML and directly accesses their documents.

This creates a security boundary that should be improved.

The target architecture should use:

- Sandboxed preview iframes.
- Separate preview execution contexts.
- Restricted communication through `postMessage`.
- Message schema validation.
- Per-session nonces.
- Content Security Policy.
- Controlled network access.
- Explicit permissions for preview interactions.

Do not let imported design scripts inherit unrestricted access to the parent application's storage or runtime.

Moving to a sandbox requires changing the current direct DOM access model. Implement it incrementally and preserve existing walkthrough functionality through a dedicated bridge. The list above is the target state for Phase 10.

---

# 12. UI and design-system architecture

Build a small, consistent design system.

> **Revision 2:** start from what the panel has: its tokens (`--s1`–`--s3`, `--ink`, `--line`, `--accent`, `--warn`, `--good`, `--bad`, …), light and dark themes, and reduced-motion handling. The `--e-*` emotion colours are defined but never used (no `var(--e-…)`); drop them rather than port them. Desktop-first: the workspace is designed for 1280 px and wider; narrow screens keep today's fallbacks (the rail hidden under 900 px, facets folded under 880 px).

Use Base UI for accessible primitives and CSS Modules for component-specific styling.

Use shared CSS tokens for:

- Surfaces.
- Typography.
- Borders.
- Spacing.
- Density.
- Status colors.
- Graph relationship colors.
- Animation.
- Panel dimensions.

Prefer native CSS capabilities:

- Container queries.
- CSS Grid.
- Custom properties.
- Cascade layers.
- Subgrid.
- Logical properties.
- Reduced-motion preferences.

## 12.1. Shared interaction patterns

Build reusable patterns for:

- Feature inspectors.
- Resizable panels.
- Property rows.
- Context menus.
- Selection bars.
- Command palettes.
- Search and filtering.
- Empty states.
- Confirmation dialogs.
- Status indicators.

Most already exist in the panel and are the starting point: the KPI strip, facets, the drawer and its tabs, the card beside a feature, the selection bar, the lists rail, the queue, the keys help, toasts, and copying as TSV or Markdown.

Do not build every screen as a separate design system.

## 12.2. Complex interaction states

Use explicit state machines selectively.

Good candidates:

- Dragging and connecting graph elements.
- Multi-step feature creation.
- Preview walkthroughs.
- Asynchronous AI workflows.
- Conflict resolution.
- Bulk operations.

Do not introduce XState for every ordinary UI toggle.

---

# 13. Performance architecture

Establish benchmarks before attempting premature optimization.

Suggested test datasets:

| Fixture | Features | Purpose            |
| ------- | -------- | ------------------ |
| Small   | 100      | Basic interactions; Psyght's size (97) |
| Medium  | 500      | Normal workspace   |
| Large   | 2,000    | Stress testing     |
| Extreme | 10,000   | Scalability limits |

Initial performance targets:

| Operation          | Target                                  |
| ------------------ | --------------------------------------- |
| Selection feedback | Under 50 ms                             |
| Inspector opening  | Under 100 ms                            |
| Layer switching    | Under 100 ms for typical datasets       |
| Filtering          | Under 100 ms for typical datasets       |
| Graph interaction  | Approximately 60 FPS on target hardware |

These are engineering targets, not existing measured performance.

> **Revision 2:** Phase 0 measures the 0.11 panel on these fixtures first; from then on a regression against that baseline blocks a release, whatever the targets say. Page weight is budgeted too (3, dependency policy): today's map page is 636 KB before compression, most of it data.

Prioritize:

1. Selective state subscriptions.
2. Incremental graph updates.
3. Precomputed relationship indexes.
4. Cached graph projections.
5. Virtualized tables.
6. Lazy-loaded design previews.
7. Worker-based expensive calculations where supported.

Keep synchronous or cooperatively scheduled fallbacks for environments that restrict workers.

Do not introduce Rust/WASM until profiling identifies a specific bottleneck.

---

# 14. Testing and quality assurance

Preserve existing tests and expand them into a comprehensive test architecture.

| Test type              | Responsibility                              |
| ---------------------- | ------------------------------------------- |
| Domain tests           | Maturity, priorities and reconciliation     |
| Property-based tests   | Graph invariants and reversible commands    |
| Graph projection tests | Nodes, edges, aggregation and layers        |
| Layout tests           | Determinism and position stability          |
| Adapter tests          | Claude, standalone and mock implementations |
| Component tests        | Interactions and accessibility              |
| Integration tests      | Commands, stores and persistence            |
| E2E tests              | Complete PM workflows; the 41 page tests first |
| Visual tests           | Graph, inspector, dialogs and previews      |
| Artifact tests         | Actual packaged application; contract tests C1–C12 |
| Performance tests      | Representative and extreme datasets         |

Use Vitest and Playwright.

Use the fixture-driven development entry for important UI scenarios (Storybook deferred, by ADR).

## 14.1. Differential migration tests

This is especially important.

The legacy and new implementations should process identical project fixtures.

Compare:

- Effective feature statuses.
- Priorities.
- Relationship derivation.
- Flow membership.
- List ordering.
- Variant selection.
- Filtering.
- Readiness calculations.
- Design binding resolution.

Do not rely only on tests created during the rewrite.

Existing behavior must be independently captured before replacing it.

> **Revision 2:** how.
>
> - **Same tests, both builds.** The new code implements the test contract (C6), so `tool/test/ui.test.mjs` runs unchanged against the legacy template and the new one; a difference blocks the release.
> - **Golden files.** In Phase 0 a test-only export on the legacy hook dumps, for each fixture: per feature the effective phase, design status, condition, priority, readiness and list memberships; each list's order; relationships per layer; flow steps; variant choices; filter and search results; workspace positions per layout. The files are generated from the 0.11.0 panel and committed; code moved in Phase 2 must reproduce them.
> - **Screens.** Screenshots of every view in both themes, legacy against new, reviewed by a person at each phase.

## 14.2. Development fixtures

Maintain realistic fixtures:

- Empty project.
- Mature product.
- Early-stage product.
- Large product.
- Conflicting designs.
- Missing bindings.
- Offline state.
- Read-only user.
- Concurrent modification.
- Broken preview runtime.
- Long localized labels.
- Narrow viewport.
- A project with its own language (ru) and its own scales (statuses, priorities, phases).
- A React Native style project: one design for two platforms, with test runs per platform (synthetic; Spokodrums is not onboarded).
- A fake host database with contract 0.2.100 behaviour, roles and failures.

Fixtures in the repository are synthetic. Checks against a real project stay local (`FEATURE_MAP_CONFIG=<project>/feature-map/config.json`).

Agents should be able to develop against these scenarios without connecting to a real Claude Artifact.

---

# 15. Distribution and build architecture

One source application should generate several distribution targets.

```
React + TypeScript source
          ↓
      Vite build
          ↓
   Distribution layer
          │
          ├── Development build
          │
          ├── Claude Artifact build
          │
          └── Standalone web build
```

## 15.1. Claude Artifact packaging

Preserve the existing publishing workflow.

> **Revision 2:** the compiled application is the page template (C1), so everything downstream stays as it is.

1. `pnpm build` compiles the application and inlines its JavaScript and CSS into `tool/panel/panel.html`, keeping every marker and global of C1 (an own post-build script, `scripts/build-template.ts`).
2. The file is committed. CI rebuilds it with the frozen lockfile and fails if the result differs by a byte, and checks the template contract (markers, globals, test contract). On a merge conflict in it, rebuild it; never resolve it by hand.
3. Projects get it as now: `/designs upgrade` copies `tool/`, and `bind.mjs build` fills the template with the project's data, inlines `viewer.js` and `viewer.css`, writes the boards and the runtime, the build id and `build.json`.
4. The publisher agent publishes with the files map; the mod checks the build id and the hashes (C10).

Large data stays in files beside the page (`boards/*.json`, as today). Whether the application itself may be split into chunk files is decided by Phase 0 (7.4, item 6); the default is inline.

Do not assume workers, external assets or dynamic imports are permitted by every Artifact environment.

## 15.2. Standalone web build

Generate an ordinary web application using the same domain and UI code.

Initially, standalone deployment may use mock services or read-only data.

Introduce an independent backend only when there is a concrete need for independent collaboration, persistence or authentication.

## 15.3. Preserve self-contained project installation

The current `setup.mjs` vendors the tool into consumer projects.

Preserve this property.

The consumer project should not need to install the full React development dependency tree. The template arrives compiled inside the tool copy (C3).

> **Revision 2:** today's habit of editing the vendored panel inside a project (the 0.11.0 changes were made in Psyght's copy and then moved back) does not survive compilation: an edit to the compiled template would be lost, and `vendor()` already deletes and recopies `tool/panel` without looking (`setup.mjs` lines 40–43). Two changes:
>
> - `pnpm dev --project <path>` runs the application with hot reload against a real project's build data, so interface work happens in the plugin repository while looking at that project.
> - `vendor()` writes a manifest of the hashes it copied; `upgrade` lists files changed since and stops unless given `--force`.

Keep the existing CLI compatible with its documented Node.js requirements. Do not force a frontend runtime upgrade to break existing CLI installations.

## 15.4. Build-time hardening

> **Revision 2:** new. The build puts project data into the page as JSON inside `<script>` and escapes only `</script` (`build.mjs` lines 322–326). In the JSON payloads (`PROJECT` from `project.json`, `FEATURE_ROWS`, `PM_DATA` from `plan/`, `FEATURE_BIND`, the dictionary) escape every `<` as `\u003c`, as the runtime contract asks, with a test. Raw scripts from older layouts (`project.js`, `pm-data.js`) are code, so they keep the `</script` escape only. `__BOARDS_INTRO__` and `reference.html` stay project HTML by design; document that they are trusted project content.

---

# 16. Concrete migration roadmap

Use incremental replacement rather than a big-bang rewrite.

> **Revision 2:** Revision 1 built the new application beside the old one and switched at Phase 10, which is a parallel rewrite with a big-bang cutover; its Phase 3 exit ("all product-changing operations go through the command layer") could not be met while the old interface still did the writing. This revision strangles the legacy panel from the inside: the shared logic first, then views as islands, the workspace last, the shell flip after parity. Every phase ends in a normal tool release that Psyght runs.

**Release gate, for every phase:**

- Tool, page and plugin tests green, and the 41 page tests green against the new build (C6).
- Golden files reproduced (14.1); contract tests C1–C12 green.
- Screenshots of every view in both themes compared with the previous release and reviewed; the performance baseline holds (13).
- The template rebuilds byte for byte; the page budget holds.
- Psyght rebuilt twice gives the same build id (the id changes with every template change, so it is a determinism check, not a parity check), and the tool-written summary reports no product changes unless the phase meant some.
- A document round trip with the 0.11 panel and `bind.mjs fold` (C2).
- Published first to a scratch artifact built from Psyght's data, then, when the person asks, to the live map, and checked against the build (C10).
- Rollback: `/designs upgrade` from the previous plugin version, which works because the database only grows.
- Commit, merge, push and republish only when the person asks.

## Phase 0 — Baseline, contracts and compatibility spike

**Goal:** Freeze what exists and answer the runtime questions. A separate, reviewed task.

Tasks:

- Tag the baseline (`5cf2831`, tool 0.11.0); record Psyght's live build and screenshots of every view in both themes.
- Write contracts C1–C12 down as documentation and tests (`docs/data-contracts.md`; PM database schemas in `tool/schemas/`).
- Add the test-only export to the legacy hook and generate the golden files (14.1).
- Build the fixtures (14.2).
- Measure the legacy baseline (13).
- Run the compatibility matrix (7.4) on a scratch artifact and record the ADR.
- Check that the plugin stays valid with a workspace at the repository root (4).

**Exit criteria:** every contract has a test that passes on 0.11.0; the golden files exist; every matrix item is answered, and each limitation has a written fallback.

Phase 1 may start once the contracts are written, since it changes nothing visible; Phase 2 waits until this phase is reviewed.

## Phase 1 — Toolchain beside the legacy panel

**Goal:** A modern development environment, with no visible change.

Tasks:

- pnpm workspace under the dependency policy (3); TypeScript strict; Vite 8; linting and formatting; dependency-cruiser boundaries; Vitest.
- `apps/panel` with the development entry (fixtures and `--project`).
- Move the legacy panel to `apps/panel/legacy/panel.html`; `scripts/build-template.ts` produces `tool/panel/panel.html` from it, proving the generated-and-committed flow end to end.
- CI jobs: build, byte-for-byte reproducibility, budget, contract tests.
- `checkJs` for `tool/`; the escaping fix (15.4); `upgrade` protection (15.3).
- In parallel, touching only `hooks/` and `agents/`: the `ArtifactPort` with both drivers (7.1).

Keep the existing CLI and plugin working.

**Exit criteria:** local development works without Claude, on fixtures and on a real project; Psyght rebuilt from the generated template gives the same page as 0.11.0 apart from the escaping fix; all suites green; plugin validate and test green; install size recorded.

## Phase 2 — Core extraction, shipped inside the legacy panel

**Goal:** One implementation of the product logic, proven in production before any new interface.

Move pure calculations into `packages/core`, one at a time:

- Vocabularies and project settings.
- Feature rows and the effective phase.
- Design status and condition (with the PM's overrides).
- Readiness and the KPI strip's numbers.
- Facets, filters and search.
- Lists and their orders, the queue.
- Relationships per layer (hubs, aggregation between areas, screen lines).
- User flows and their steps.
- Variants and choices.
- "New since your last visit".
- Layouts (force packing, hierarchy lanes, ring clusters, grids).

Build `core` also as an IIFE (`window.FMCore`), inlined into the generated template at the plugin's build so projects receive no new file; the legacy panel calls it instead of its own copy, function by function. Its types come from `packages/contracts`, generated from the schemas. Validate external data through schemas at build time and guards in the page.

**Exit criteria:** the golden files are reproduced, the legacy page tests are green, and no moved function keeps a second implementation.

## Phase 3 — Stores, commands and the write path

**Goal:** Controlled state transitions, still inside the legacy panel.

Implement:

- Vanilla Zustand stores for the interface, the session, the viewer (C5) and the database.
- Commands with inverses over the C2 fields, extending `wsDo`; validation; selectors and query functions.
- Optimistic state that a snapshot cannot erase, and conflict detection from `by` and `at`.
- The operation queue: one document at a time, the original operation retried, the operation id in `pmLog`.
- The fixes in 10.2: the lost retry; `update` instead of whole-document `set` if Phase 0 allows.

**Exit criteria:** every write goes through a command; the fake host's failure tests pass (refused, unavailable, quota, revoked, concurrent edits); documents remain readable by 0.11 and by `fold`.

## Phase 4 — Page host ports

**Goal:** Isolate the page's external dependencies.

Implement:

- The Claude Artifact host over `claude.use`, following the runtime rules (7.1).
- The development host with the fake database; standalone interfaces only.
- The identity, decision, AI, comment and agent-task providers behind them.
- Capability states (7.2).
- The render-time `t()` over the C7 dictionaries (React renders `{n} features` as two text nodes, which the observer's count patterns never match, so islands cannot rely on the observer).
- `sample` page tools from the query registry (8.3).

Wrap existing Claude functionality rather than rewriting it.

**Exit criteria:** the legacy panel and the development entry run on the ports without changes to domain logic; nothing outside `platform/hosts` touches `window.claude`.

## Phase 5 — First React islands

**Goal:** The new presentation architecture, on low-risk views.

Mount React islands inside the legacy shell for Decisions, Boards and User flows, then the drawer's sections (details, relationships, variants with their side-by-side compare, the feature workspace: ideas, asking Claude, sending to Claude). Islands carry `data-i18n-skip` (they translate at render time), keep their `data-fkey` hooks, and read and write only through the stores and commands. The legacy renderers rebuild their DOM on each render, so an island gets a container the legacy code never clears, and a legacy render only updates the stores. Design tokens, Base UI primitives, resizable panels and the shared patterns (12.1) arrive with them.

The Reference view remains build-time project HTML. Projects can supply multiple top-level sections and custom markup, so preserve the injected DOM, its IDs and its existing browser behavior. Add regression coverage for the canonical route, the `#product` and `#about` aliases, section visibility, missing-content fallback and theme variables. React routing takes responsibility for showing these sections when the shell moves in Phase 8. The graph workspace follows these views in Phase 7.

**Exit criteria:** app-owned surfaces are React, the project-owned Reference markup remains intact with its compatibility tests green, page tests and golden files pass, and Psyght is released.

## Phase 6 — Table, Roadmap, Overview, Graph and the rest

**Goal:** Every surface but the workspace in React.

Migrate the Table, Roadmap, Overview and Graph modes (the Graph keeps its SVG drawing), the KPI strip, facets, the queue, "New since your last visit" and copying.

**Exit criteria:** as Phase 5.

## Phase 7 — Workspace on the renderer contract

**Goal:** Rebuild the most complex view around the new architecture without changing it.

Tasks:

- The G6 adapter (9.2), with the loader (C12) and the 5.1.1 workarounds (2.4).
- Graph projection and node and edge styling from `core`.
- Viewport controls: zoom, fit, fly to an area, minimap.
- Territories underlay, lasso, key, minimap.
- Layers, semantic zoom, focus states, selection, the lists rail, the selection bar, filters, keys, undo and redo.
- Canvas strings through `t()`.

**Exit criteria:** the workspace tests with real input green; screenshots match; Psyght released. New graph functionality can then be built without touching the domain.

## Phase 8 — Shell flip

**Goal:** Remove the legacy panel.

React owns routing (C4), navigation, keys (C8), the top bar and the sync status. The legacy IIFE is deleted, and so is the `MutationObserver` part of `translate.js`; the file itself stays, because the build inlines it and `FeatureMapI18n.tr` remains the engine (C7). `window.FeatureMapPanel` stays as the test contract.

**Exit criteria:** no legacy panel code remains, and the architecture items of the definition of done hold.

Then open the post-parity backlog, each item with its own test: approval becomes "outdated" when the design changes (5.2); undo checks for newer changes (6.2); a command palette; whatever the product manager asks for next.

## Phase 9 — Agent integration

**Goal:** Make Feature Map a structured control plane for AI agents.

Implement:

- The query registry, its CLI commands and page tools (8.3).
- Tasks in `pmTasks` (additive, in `PM_CALLS`) with the outbound `sendToClaude` (8.1, 8.2).
- Proposals through `plan/` and triage.
- Structured task results, human approval through triage, and agent activity shown with each feature.
- An MCP server only if an agent without a shell needs one.

Preserve the existing Claude comment handoff.

**Exit criteria:** Claude Code and Codex can retrieve product context, propose changes and report completed work through these interfaces; nothing writes the PM's calls or the designs directly.

## Phase 10 — Preview subsystem and standalone build

**Goal:** The deferred items, once the application is whole.

Tasks:

- Modularize `viewer.js` behind its API (C9) into the `design-preview` module: engine, frame manager, binding resolver, highlight layer, walkthrough player, runtime loader, bridge; `viewer.css` becomes preview-specific styles.
- Preview isolation, if Phase 0 showed the risk is real (11.1).
- A standalone build with the development host or read-only data; a backend only when a real need appears.

**Exit criteria:** previews and walkthroughs work on every board type, `render-check` is unchanged, and the standalone build runs without Claude.

---

# 17. Architecture decisions to avoid

The following should not be introduced during the initial migration without explicit justification.

| Proposal                                | Decision                          |
| --------------------------------------- | --------------------------------- |
| Microservices                           | Avoid                             |
| Next.js                                 | Unnecessary currently             |
| Graph database                          | Not required                      |
| GraphQL                                 | Not required                      |
| Full event sourcing                     | Excessive                         |
| CRDTs                                   | Premature                         |
| Custom WebGL renderer                   | Premature                         |
| Rust/WASM                               | Benchmark first                   |
| Nx/Turborepo                            | Not necessary initially           |
| Universal plugin architecture           | Wait for concrete extension needs |
| One global application store            | Avoid                             |
| One component per graph primitive       | Avoid                             |
| Simultaneous G6 replacement             | Avoid                             |
| Simultaneous CLI rewrite                | Avoid                             |
| Independent backend before requirements | Avoid                             |
| Renaming or removing a database collection or field | Never (C2 is additive) |
| Changing a contract in 2.3 without a migration and its test | Never |
| A parallel rewrite with a big-bang cutover | Avoid (16) |
| Behavior changes inside migration steps | Avoid; post-parity backlog |
| Rewriting the oracle tests during the migration | Avoid |
| Replacing the i18n dictionary format | Avoid (C7) |
| Any AntV G6 version but 5.1.1 | Never without review; 5.2.1 and 5.3.1 never |
| A package install on users' machines | Never |
| Writing to Claude Design canvases | Never |
| Hand-editing the generated `tool/panel/panel.html` | Never |

The objective is a highly maintainable application, not the largest possible technology stack.

---

# 18. Definition of done

The migration is complete when the following conditions are satisfied.

### Architecture

- No monolithic frontend file.
- Domain logic is independent of React and Claude.
- Clear module boundaries.
- No unrestricted global state.
- All product mutations go through commands.
- Runtime integrations are isolated behind adapters.
- Contracts C1–C12 are tested in CI.

### Product functionality

- The Workspace, Graph, Overview and Table modes work.
- Roadmap, User flows, Decisions, Boards and Reference work.
- The drawer works: details, the design preview, relationships, ways it is drawn and their comparison, and the feature workspace.
- Relationship layers, lists, the queue, filters and search work.
- Decisions and approvals work.
- "New since your last visit" and copying as TSV or Markdown work.
- Every key in C8 works.
- Both themes and the project's language work.
- Design previews and walkthroughs work.
- Provenance is available.
- Existing project data is preserved.

### Claude ecosystem

- Claude Artifact functionality is verified.
- User identity and permissions work.
- Shared persistence works.
- Real-time synchronization works.
- Claude inference works where supported.
- Existing comment/task handoff is preserved where supported.
- The mod's operations and publish verification work through both Artifact tool surfaces.
- Claude Code integration works.
- Design synchronization remains functional.
- Publishing remains reproducible.

### Development

- Local development works without Claude.
- Mock services are complete.
- Unit and integration tests pass.
- E2E tests pass.
- Visual regression is acceptable.
- Performance targets are measured.
- CI enforces architecture boundaries.
- Claude Code and Codex can work independently on different modules.

### Distribution

- Artifact build works.
- Standalone build works.
- The committed template rebuilds byte for byte.
- `upgrade` protects local edits.
- Existing projects can upgrade safely.
- CLI remains compatible.
- Build hashes and publishing checks work.
- Rollback is possible: the previous tool version runs on today's data.

---

# 19. Final architectural recommendation

The most important outcome is not replacing `panel.html` with React.

It is creating three independent but connected layers:

**1. Product intelligence**

The canonical domain model, evidence, relationships, decisions, readiness calculations and graph algorithms.

**2. Application experience**

The React interface, workspace, inspectors, graph renderer, flow editor, previews and interactions.

**3. Execution and integration**

Claude Artifact, Claude Code, Codex, design synchronization, persistence, agent task transport and standalone hosting.

These layers should evolve independently.

The result should be an application that:

- Can be developed locally without Claude.
- Can exploit Claude's native capabilities when hosted in Claude.
- Can eventually run independently.
- Can support multiple AI coding agents.
- Can manage increasingly complex product structures.
- Can introduce new visualization paradigms without changing the domain model.
- Can retain existing project data and integrations.
- Can evolve without repeatedly rewriting the application architecture.

**The strategic direction is not to leave Claude. It is to stop being architecturally dependent on Claude while becoming much more deeply integrated with its ecosystem.**

That is the foundation I would use for the next several years of Feature Map development.

---

# 20. Implementation rules for Claude Code and Codex

The migration must be executed incrementally.

Before implementing any phase:

1. Read the relevant architecture and data-contract documents, and sections 2.3 and 2.4 of this plan.
2. Inspect the existing implementation and tests.
3. Identify the exact responsibilities being migrated.
4. Define the expected behavior and acceptance criteria.
5. Implement the smallest cohesive change.
6. Add regression tests.
7. Run the relevant tests and build.
8. Review dependency boundaries.
9. Update documentation and ADRs when architecture decisions change.
10. Report any unverified assumptions or unsupported host capabilities.

Do not:

- Rewrite unrelated modules.
- Delete legacy behavior before proving parity.
- Introduce abstractions without a concrete use case.
- Duplicate domain calculations.
- Bypass schemas.
- Make components access Claude globals directly.
- Modify production data during testing.
- Upgrade external runtimes without compatibility and security review.
- Claim an integration works without testing it in its actual environment.
- Rename or remove a database collection or field, or change any contract in 2.3 without a migration and its test.
- Edit the generated `tool/panel/panel.html` by hand.
- Write to Claude Design canvases.
- Use any G6 version but 5.1.1.
- Commit, push, merge or republish a live map without being asked.

Parallelize only independent workstreams with agreed contracts and separate worktrees.

The migration should be considered successful when the architecture makes future development easier, not merely when the old application has been replaced.

## **One important recommendation before implementation**

I would make **Phase 0 a separate, independently reviewed task**, not let Claude Code immediately start implementing the entire plan.

There are three particularly important unknowns:

1. Which Artifact tool surface each environment gives the mod and the agents (the built-in `Artifact` and `ArtifactData` tools, or the `claude-artifacts` MCP server), and how `db` snapshots, `update` and `comments` behave under contract 0.2.100 and the current one. The page API itself, `claude.use`, is current, not legacy.
2. Whether the compiled template keeps the build contract (C1) and the test contract (C6), and today's page weight and first render on Psyght.
3. Whether documents written by new code read correctly in the 0.11 panel and in `fold` (C2), so already-published maps keep working.

Resolving these first prevents a technically beautiful rewrite from accidentally removing the functionality that makes Feature Map valuable.

The plan deliberately treats unverified Artifact behavior as compatibility questions. For the agent integration, see the Claude Code [plugins reference](https://code.claude.com/docs/en/plugins-reference) and [MCP documentation](https://code.claude.com/docs/en/mcp).
