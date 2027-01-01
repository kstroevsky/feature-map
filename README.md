# feature-map

A product manager's control panel for a product designed in Claude Design, kept in step with the designs.

The map is a page published as a Claude artifact. It opens on the workspace, a map where every feature is one small tile in a fixed place ([docs/workspace.md](docs/workspace.md)): tiles grouped by area, a status you can read from each tile (ready, approved, needs decision, idea, needs refinement, experimental), the links of a feature drawn when you point at it (user flows, shared decisions, screens, the PM's own links), what to decide first in a row above, lists with an exact order each, multi-selection with bulk actions, keys and undo, filters behind a button, and a docked drawer with a live preview of the design. Beside it is a graph of the whole product: each area is a bubble whose ring fills with the share of its features designed and decided, each feature a dot colored by its condition (approved, ready for approval, needs a decision, needs more work, experimental), and connections drawn as layers you switch with a key (user flows, shared decisions, the same screen, links you draw). A click opens a card beside the feature; Enter opens its details, with a preview of how it looks. Select several to approve them, set a priority or phase, put them first in your queue (an exact order you drag), or keep them as a list. The same switch shows an overview (one square per feature, areas by phases) and the table, where every feature has its phase, design status, priority and readiness. Beside them are the roadmap, user flows, open decisions and the boards. Each feature opens on the real design: its elements are outlined, and a walkthrough presses the design's own buttons. The product manager's calls (priorities, phase moves, notes, ideas, decisions) are saved in the map itself. When a design changes in Claude, the map follows. The designs are only ever read, never written.

## Install

At the prompt of a Claude Code session in a terminal:

```
/plugin install feature-map --marketplace kstroevsky/feature-map
```

Answer `y` to add the marketplace, then choose a scope (user scope makes it available in every project).

From a shell:

```
claude plugin install feature-map --marketplace kstroevsky/feature-map
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `kstroevsky/feature-map`, then Add plugin.

This repository is private: the install works only for people who can read it on GitHub and whose computer already has a git credential for github.com (an SSH key, or `gh auth login` then `gh auth setup-git`).

## Start a feature map in a project

1. In Claude Code, in the project: `/designs init "Product name" app=<design link>`. Add `proto=<link>,kind=html` for a plain-HTML design. This writes `feature-map/`, copies the tool into `tools/feature-bind/`, writes `.feature-map.json` and pulls the designs.
2. Claude then publishes the map, drafts the feature list from your spec for you to review, and proposes which design elements belong to which feature. The `feature-map` skill holds every step.
3. From then on the mod keeps the map in step (below). Requires Node 18+.

## What runs, and when

| Part | Where | What it does |
|---|---|---|
| The mod | `hooks/` | When a Claude Code session starts in a project with `.feature-map.json`, and every few minutes after (`every`, default 5), it lists the designs' files and compares their hashes with the local copies. Nothing changed: only the status line moves, with no model call. Something changed: it waits until the files hold still for one check (at most half an hour, so a run of edits is handled once), pulls them, rebuilds and hands the map to the agent its problems need. |
| The agents | `agents/` | Who does the work, at a cost that fits it: `publisher` (Sonnet, medium effort) publishes a clean rebuild; `fixer` (Sonnet, extra-high effort) checks offered fixes for lost bindings; `analyst` (Opus, medium effort) rebinds when no fix was offered and does the feature map's judgment calls; `deep-analyst` (Opus, extra-high effort) decides calls the person handed to Claude. Their reports go to the status line and `/designs status`; the chat hears only of a call that needs the person, or a run that did not finish. |
| The tool | `tool/` | `bind.mjs`: binding rules, checks, drift and fixes, pulls, the build. Each project keeps its own copy in `tools/feature-bind/`, so a build never depends on the installed plugin version. |
| The panel | `tool/panel/panel.html` | Generated page template (editable source: `apps/panel/legacy/panel.html`). A project supplies only data: `product/features.json`, `product/project.json`, `plan/*.json`, `product/reference.html`, `bindings/bindings.json`. Its interface can be in the project's language (`"language": "ru"`; dictionaries in `tool/panel/i18n/`). |
| The skill | `skills/feature-map/` | How Claude sets up a project, binds elements, handles drift and folds decisions back. |

**Ways of drawing one feature.** When a feature is drawn more than one way (two boards, two options), its bindings are marked as variants. The map shows them side by side, the product manager chooses one, and walkthroughs, flows and readiness follow that choice.

**New since your last visit.** Every build records what changed for each feature in `feature-map/log/changelog.json`. The map shows each viewer what changed since they were last there: features changed on the designs, moved, added or removed, and calls other people recorded.

**The product manager's calls reach the files.** Phase moves, accepted additions and variant choices are saved in the map; the mod writes them into the feature list and the bindings at session start and with every design change, so the project's files (and git) agree with the map.

Commands: `/designs` (check now), `/designs status`, `/designs log` (the map's history), `/designs doctor` (check the whole chain: the tool copy, reading a design and the map, the map's database, and the files' structure, schemas and references), `/designs init`, `/designs fold` (fold the product manager's calls now), `/designs upgrade` (replace the project's tool copy with this plugin's), `/designs reorganize` (move an older project into the folder layout), `/designs pause`, `/designs resume`.

**A design edited from this session is checked at once.** When Claude publishes to one of the project's canvases, the mod checks the designs a moment later instead of at the next interval. Before a board is changed, `bind.mjs impact` says which bindings the draft would break.

**A team without Claude accounts can have the map on its own server.** People sign in with a name and a password, decide together live, comment, and can ask Claude with the server's own key. See [docs/self-hosting.md](docs/self-hosting.md).

**Renamed boards are followed; the runtime is never swapped blindly.** When a board disappears and most of its rules find their elements on exactly one new board, the rules move there; a board that is just gone is reported. Each sync records the runtime a canvas ships, and a new one is adopted only if every board still renders its bound elements (`bind.mjs render-check`, `runtime --try`).

**Nothing is kept only in the map.** Every call recorded in the map goes to `feature-map/decisions/snapshot.json` at each fold; every change in the map also goes to a change trail (`pmLog`) with the value it replaced, and someone who changes what you just changed is named on your screen. With `"commit": true` in `.feature-map.json`, each sync is committed on the current branch (only the feature map's folder and the design copies, with what changed as the message), so every design version and every call has a history. With `"commit": "<branch>"` the commits go to that branch instead, through a separate index: the working tree and the checked-out branch are not touched. Only one Claude Code session per project syncs at a time.

**Projects that already have a feature checklist** (coded items in Markdown) import it instead of drafting one, and filled copies of it, one per test run, become a status per feature per platform (`platforms` and `readyText` in `project.json`). Automated test reports (JUnit) count like runs, GitHub issues are matched to features by code, and a parity document with an original marks features that are intentionally different. With `"import"` in the config, the plugin re-imports all of them at session start and with every design change.

**Designs that are not one page per screen.** A board with tabs lists them as views, and a binding can belong to a view: the map opens that tab before showing the element. A design that exists only as screenshots becomes boards with named regions to bind.

**The project's files, by who writes them:** `product/` (the product as agreed), `plan/` (Claude's drafts for the product manager), `bindings/` (the rules and offered fixes), `decisions/` (the calls), `log/` (what happened). Data is JSON with named fields, one feature per line, each file checked against its schema; `FEATURES.md` and `DESIGNS.md`, written at each build, are the same in plain text for an editor or a review. `bind.mjs doctor` checks the structure and every reference.

The map does not change while no Claude Code session runs in the project; design edits made meanwhile are caught up at the next session start. The map's own data (priorities, notes, decisions) is saved in the map and needs no session.

## Reliability

- The mod reads the Artifact tool's typed result. If only text comes back it reads that instead, and if it can read neither for certain it stops and says so in the status line. It never treats an unreadable answer as "everything changed".
- Every pulled file must match the hash in the listing, or it is refused and the local copy stays as it was.
- Every publish is checked, not trusted: each build has an id (a hash of the page and its files) and a `build.json` of the files' hashes. After a publish the plugin compares the live map's files with those hashes and looks for the id in the published page. If the map is not that build, the publisher tries once more; after that you are told exactly what differs. A build that never reached the map (a failed publish, a session that closed first) is published at the next check.
- What changed is written by the tool, in feature names (`build.json` `summary`, and the build's `» ` lines). Agents publish; they do not describe.
- A file that still differs after it was pulled stops the check, so a mismatch cannot cause a pull, and a prompt to Claude, every few minutes.

## Development

The modernization workspace runs on Node 22 and pnpm 11. The map ships as a page template plus scripts, all generated into `tool/panel/`: the template and styles come from `apps/panel/legacy/panel.html`, the panel and its Preact views from `apps/panel/src/`, the domain logic from `packages/core/src/`. Edit those sources and run `pnpm build`; never edit `tool/panel/` by hand.

```sh
pnpm install --frozen-lockfile
pnpm dev                                 # sample fixture, /legacy/index.html for the full map
pnpm dev --project /path/to/project      # read-only preview of an existing project
pnpm typecheck && pnpm lint && pnpm check:architecture && pnpm test:unit
pnpm build && pnpm check:template && pnpm check:budget
```

The development preview uses dry builds in temporary directories, leaving project data and published artifacts intact. The size check enforces the fixture's shipped HTML budget in raw and gzip bytes.

```
node --test tool/test/bind.test.mjs                              # the tool
node --test --test-timeout=900000 tool/test/ui.test.mjs           # the map in a headless Chrome (CHROME_PATH if not found)
node --test --test-timeout=300000 tool/test/tabs.test.mjs         # its other tabs, on wide and narrow screens
pnpm test:server                                                 # the self-hosted server with three browsers
FEATURE_MAP_CONFIG=<project>/feature-map/config.json \
  node --test tool/test/bind.test.mjs                            # plus checks on a real project
claude plugin test .                                             # the mod: its loop against a fake project, its readers
claude plugin validate .
```

GitHub Actions runs the tool's, the page's and the mod's tests on every push (`.github/workflows/test.yml`; the mod's run on a pinned Claude Code, with no login), and the page's tests 20 times each night.

`tool/README.md` documents bindings, rules, settings and every command; `tool/SYNC.md` is the sync done by hand. Bump `VERSION` in `tool/bind.mjs` and `version` in `.claude-plugin/plugin.json` together; projects pick up a new tool with `/designs upgrade`.

`tool/runtime/dc-support.js` is the Claude Design runtime the board previews run on, copied from a Claude Design export. Change it only through `bind.mjs runtime <config> --try <file>`, which adopts a runtime only if every board renders at least as well with it.
