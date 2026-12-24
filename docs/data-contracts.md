# Feature Map compatibility contracts — baseline 0.11.0

This document freezes the interfaces in [modernization/plan.md](modernization/plan.md), §§2.3–2.4, before replacing the UI. A contract is verified only to the extent described below. Host-dependent behavior requires a scratch Claude Artifact. Existing published maps and the `bind.mjs` tool must continue to consume additive PM data.

## C1 — Generated HTML template

`tool/panel/panel.html` is the project-specific build template. `tool/lib/build.mjs` consumes `<!-- @project -->`, `<!-- @i18n -->`, `<!-- @feature-bind-data -->`, `<!-- @inline PATH -->`, and `<!-- @project-reference -->`. It replaces `__PROJECT_NAME__`, `__PROJECT_LOGO__`, and `__BOARDS_INTRO__`, stamps the build ID, and writes the template's stylesheet, each `@inline` file and the language engine beside the page as `app/<name>.js|css` (fixed names, like the data files below), which the page links with `<script src>` and `<link rel="stylesheet">`; `fm-viewer.js` and `fm-viewer.css` are minified from `tool/viewer.js` and `tool/viewer.css`. The project's data goes beside the page too, one script per kind under a fixed name, as `data/project.js`, `data/feature-rows.js`, `data/plan.js` and `data/feature-bind.js`, and a project's `reference.html` as `data/reference.js`. Claude serves each version of a map from an address of its own (`…/_f/<version>/…`, cached as immutable), so a fixed name never reaches a viewer stale, and each publish overwrites the same files instead of leaving the previous ones on the map, as a publish keeps files it does not name. The reference's script inserts the section in place while the page is parsed (a reference with scripts of its own stays in the page, where they run). The bindings in `data/feature-bind.js` are packed (a board table and one short row per usual record) and restored as the file loads, and the build keeps them plain when restoring would not give back the same JSON. The page keeps the project's markup and an inline script that adds the build's own fields to `FEATURE_BIND`: `buildId`, `contentId` (the same hash without `sync`, so equal content ids show viewers the same map) and `sync`. A republish leaves unchanged code and data files as they are, and the page read before each publish stays small. The single file for sharing outside Claude puts code and data back inline. Keep `window.PROJECT`, `FEATURE_ROWS`, `PM_DATA`, `FEATURE_BIND`, and `FEATURE_MAP_I18N` (when translated), each complete before `fm-panel.js` runs. Projects use `config.page`, often `../tools/feature-bind/panel/panel.html`.

Embedded JSON escapes literal `<` as `\\u003c`. Legacy `project.js` and `pm-data.js` remain executable JavaScript and are trusted project code. `boardsIntro` and `reference.html` are also trusted project HTML. Regression tests exercise the JSON escaping and real build paths. A future generated template must be byte-reproducible from committed sources.

## C2 — Shared PM database

The 0.11.0 baseline panel reads eight collections — `pmFeatures`, `pmSuggestions`, `pmDecisions`, `pmFlows`, `pmIdeas`, `pmHeal`, `pmVariants`, and `pmLists` — through `db.collection(name).onSnapshot`, writes documents with `doc(id).set`, and hard-deletes removed notes with `doc(id).delete`. Since 0.11.0, `pmTasks` (`task → pmTasks` in `apps/panel/src/state/pm-database.ts`) was added as an additive ninth collection for durable agent task handoffs and execution history; older 0.11.0 panels ignore it safely, while the modernized panel subscribes to all nine collections and the mod reads all nine through `PM_CALLS` in `hooks/runtime/decisions.ts` so `decisions/snapshot.json` keeps them all. Mutations to one document are serialized within a page session. `pmLog` is the separate best-effort audit trail, with documents containing `kind`, `id`, `patch`, `prev`, `by`, and `at`. New document writes add an opaque, unique per-session `operationId` to PM documents and their audit records. IDs are ordered within the writing page session so retries, snapshot acknowledgements, and delayed same-session snapshots can be correlated. Across sessions, committed snapshot order is the source of observed ordering. Client-generated `at` timestamps remain audit metadata and cannot establish authoritative global commit order because client clocks can differ. When collection metadata reports `hasPendingWrites`, the panel preserves documents with a local write queue while continuing to reconcile unrelated documents in that collection. If no local queue identifies the pending document, it defers that snapshot. Once an affected queue settles, the panel reads the document back with `doc.get()` when supported and applies the current saved value. Cache snapshots cannot supersede the last server-confirmed collection. `data/users/<uid>/seen` is per-viewer activity state. `tool/schemas/pm-documents.schema.json` describes the observed field shapes (including `pmTasks`) and permits additive properties.

`pmFeatures` holds `priority`, `phase`, `note`, `cond`, `approvedAt` (additive since 0.11.0 for outdated-approval detection when designs change after approval), `rank`, `links`, `confirmed`, `confirmedBy`, and `confirmedAt`. `pmSuggestions` holds `status`. `pmDecisions` holds `status`, `text`, and the legacy `note` field. `pmFlows` holds `status` and `note`. `pmTasks` (additive since 0.11.0) holds `id`, `featureIds`, `instruction`, `context`, `status` (`pending` | `accepted` | `running` | `completed` | `failed` | `cancelled`), `assignee`, `result` (`summary`, `details`, `proposalIds`), `error`, `createdAt`, `updatedAt`, and `dispatchedAt` — distinguishing accepted dispatch from completed work. `pmIdeas` holds `f`, `kind`, `text`, `done`, `created`, and `deleted`. `pmHeal` holds the accepted design-match flag and its `feature` ID. `pmVariants` holds `chosen`, `rejected`, and `why`. `pmLists` holds a manual list's `{title, ids, deleted}` or a smart list's `order` under `smart:<key>`. The panel stamps document writes with `by`, `at`, and the additive `operationId` (with `by` possibly `null` for anonymous callers), without enforcing a revision or a transaction.

**Additive only.** Preserve collection names, document IDs, field meanings, old values, and old-reader behavior. New collections must also be registered with `PM_CALLS` to reach `snapshot.json`. The `fold` command reads PM documents from snapshots. Existing `bind.test.mjs` and `historical-fold.test.mjs` tests verify fold semantics, including choices, ordering, and 0.11 round-trip compatibility. The hosted database's `update` semantics, snapshot consistency, and effective quotas remain **unverified**.

## C3 — Self-contained tool copy

`setup.mjs` ships `TOOL_FILES` and `TOOL_DIRS` (`lib`, `panel`, `runtime`, `schemas`) into a consumer project's `tools/feature-bind`. No frontend package manager is required in that project. `bind.mjs VERSION` and `.claude-plugin/plugin.json` agree. Upgrades now keep a hash manifest, refuse locally changed managed files (or files added inside managed directories), and accept explicit `--force` to replace them. Legacy installs without a manifest can be adopted if byte-identical; other legacy copies require explicit force. Unmanaged top-level files survive. Tests exercise refused and forced upgrades.

The C3 historical vendor regression additionally executes both independently installed 0.11.0 and modernized CLIs from disposable consumer roots, covering initialization, builds, validation and the copied manifest. These local runs do not establish Claude plugin installation behavior.

## C4 — Existing routes

Keep `#workspace`, `#graph`, `#overview`, `#table`, `#features`, `#roadmap`, `#flows`, `#decisions`, `#boards`, `#reference`, aliases `#product` and `#about`, and deep links `#f-<id>`, `#flow-<id>`, and `#design-<id>`. The panel's `route`, `MODEH`, and viewer own the behavior. Existing UI tests exercise navigation and deep links. The configured `product/reference.html` is trusted project-owned HTML inserted at build time. It may contain multiple top-level view sections, including `#v-product` and `#v-about`. When Reference is active, show every section present and preserve its markup and IDs.

## C5 — Local browser storage

The main key is `project.storeKey` or `fmap-ui-<slug>-v2`, with a `-ws` companion and a `-seen` visit marker. Main fields include `f`, `sugg`, `group`, `sort`, `dir`, `collapsed`, `sugFilter`, `rphase`, `fold`, `ovColor`, `ovNames`, `mode`, `layers`, `flowsOff`, and `qOpen`. Workspace fields include `layout`, `layers`, `rail`, `apos`, `mpos`, `lines`, `areaLinks`, `key`, `flow`, and `screenLines`. New formats must upgrade existing keys before writing.

## C6 — Browser test API

Keep `window.FeatureMapPanel.state`, `.pm`, `.ws`, `.wsView`, `.wsGraph()`, `.wsFly(area)`, and `.connectWith(db,user)` and the existing `[data-fkey]` selectors. Browser tests currently read `state.gsel`, `state.layers`, `pm.canWrite`, `pm.feat`, `pm.list`, `pm.loaded`, `ws.boxes`, `ws.busy`, `ws.level`, and `ws.pos`. Preserve `FeatureBind` behavior and selectors used elsewhere in the tests. The extra `.exportBaseline()` gives an independently captured projection from the legacy calculations. Golden files are in `tool/test/fixtures/` for the local and PM-overridden cases.

## C7 — Project localization

`panel/i18n/<language>.json` contains `exact`, `phrases`, and `patterns`. The build inlines the selected dictionary and `i18n/translate.js` exposes `FeatureMapI18n.tr`. English remains the fallback. The page suite exercises Russian and plural forms.

## C8 — Keyboard and selection

`docs/workspace.md` §6 specifies workspace navigation and keyboard behavior. Preserve `1`–`6` view switches, `/`, `?`, `j`/`k`, `Enter`/`o`, `s`, `t`, `Alt+↑`/`↓`, workspace layers `1`–`5`, and Escape. Shift, Command, and Control modify multiselection. The draft modernization plan also lists `[`/`]`, but the frozen 0.11.0 panel has no handler for either shortcut. Future bracket-key support requires a separate feature decision. Page interaction tests remain release gates.

## C9 — Design preview API

The page calls `FeatureBind.init`, `open`, `sequence`, `register`, `preview`, and `isOpen` from `tool/viewer.js`. Preserve binding, element targeting, walkthroughs, before/after, variants, and supported board kinds. The existing viewer is tested by the page suite.

## C10 — Agent-side Artifact operations

The plugin and publishing agents retrieve design sources, list/read database collections, publish files, and verify build IDs and file hashes (`build.json`). Preserve two publisher attempts and human escalation. The hosted Claude web publishing and database tools passed the scratch Artifact checks recorded in ADR 0001. The repository mod also published and verified an owner-only scratch Artifact through the native provider. The separate `claude-artifacts` MCP route still needs verification. Page-side `window.claude.use()` and agent-side APIs are separate boundaries.

## C11 — Project data layouts and schemas

Preserve `config.json`, `product/project.json`, `product/features.json`, `bindings/`, `plan/`, screenshots, boards, and their existing schemas under `tool/schemas/`. Existing `bind.mjs migrate`, `doctor`, `check`, and `fold` validate or transform the established layouts. A schema change requires an explicit migration and round-trip tests.

Additive since 0.12.1, all optional, so older files stay valid and need no migration: `plan/coverage.json` (`boards`, `notes`, `app`, `docs`, `map`: reasons by key; a note's and a disagreement's reason holds a print of the text it was given for); `outcome` and `outcomeFrom` on suggestions (`accepted`, `later`, `rejected`), decisions (`decided`, with `answer`) and conflicts (`resolved`), which a `pmSuggestions` or `pmDecisions` status always overrides; `canvases[].marks`, `skipDesigns`, `import.app.ref` and `import.app.skipRefs` in the config; `standing` on a page board; `marks` and `notes` in the change log; `log/designs.json`. An older tool copy rejects a file that uses these keys in `doctor`, so upgrade the project's copy before writing them.

Also additive and optional, on each answer in `plan/app.json`: `commit` (the commit it was read in, with `+` when a cited file had uncommitted changes), `code` (a fingerprint of each cited place), `match` (what the automatic check found then) and `also` (the answers of other branches, kept beside the newest). A place in `files` may name another branch: `<branch>:<path>[:<line>]`. An answer without these keys is used as it is. An older tool copy rejects them in `doctor`, so upgrade the project's copy before writing them.

## C12 — Graph runtime

The workspace lazy-loads exactly `@antv/g6@5.1.1` with `G6_SRI`. Tests can load a local cached copy only after verifying the same SHA-384 SRI. Keep the existing layout and interaction workarounds. The dependency is deliberately pinned pending provenance/security review of later versions.

## Baseline acceptance and unresolved checks

Tool tests, Claude plugin tests, browser tests, and determinism checks provide local evidence. `tool/test/fixtures/baseline-*.json` is generated once from 0.11.0 behavior and then compared byte-for-byte as structured data. It covers feature status, priorities, readiness blockers, smart/manual list membership and order, relationships, flows, variants, filtering, and persisted positions (when present). Graph physics, accessibility, and routes are additionally exercised through browser tests.

The hosted checks and remaining role, limits, and agent-tool coverage are recorded in [ADR 0001](adr/0001-artifact-runtime.md). Never use Psyght's live Artifact or modify its production data for those tests.
