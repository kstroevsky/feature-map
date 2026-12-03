# feature-bind

Bind elements of a Claude Design canvas to product features, then show each feature on the design itself from a feature-map page: its elements outlined, and a walkthrough that presses the canvas's own buttons.

Project-agnostic: a project supplies only its data (in `feature-map/`); the page is the shared template `panel/panel.html`. Plain Node 18+, no dependencies. `node bind.mjs help` lists every command.

## How a binding looks

One attribute on an element in a board's HTML (`.dc.html` or any HTML board):

```html
<button data-feature="export:2 private-notes-kept-apart" …>Transcript</button>
```

- `export:2`: bound to the feature `export` as walkthrough step 2.
- `private-notes-kept-apart`: bound, without a step (outlined, not played).
- Optional `data-feature-label="…"` names the element in the list; optional `data-feature-note="…"` replaces the generated caption.
- Optional `data-feature-do="click|select|none"` sets what a step does. By default a step presses buttons and links (and anything with an `onclick` handler) and only highlights everything else. `select` selects the first words of the element's text and fires `mouseup`, for flows that start from a text selection.

Screens that a script renders are bound in the script, the same way: put `data-feature="…"` (and `data-feature-label`, `-do`) inside the template string, or call `el.setAttribute('data-feature', '…')` followed by `el.setAttribute('data-feature-label', '…')`. One tag in a template covers every element it renders; a step acts on the visible one nearest the middle of the board and scrolls it into view first.

A token may end in `~variant` (`export:2~compact`): that element belongs to one of several ways the feature is drawn (see Variants).

Feature ids come from the feature list: the name, lowercased, with the part in brackets dropped and other characters turned into hyphens. "Mark a moment (⚑, M)" becomes `mark-a-moment`.

Elements that share a feature and a step on one board are highlighted together as one box, so a section without a single wrapper (a heading plus its rows) can still be one step. Do not tag `<sc-if>` or `<sc-for>`: they are template controls and do not render as elements.

## Rules: bindings kept beside the design

In a project that mirrors designs from Claude, the design files stay exactly as the designs have them and the bindings live in `bindings.json` as rules. A rule finds its element by text, an attribute, or both (then its position among equal matches), or, inside a script, by the code right before the spot. The build applies the rules to whatever the files hold now. When the design changes, rules that no longer find their element are reported as `✗ binding lost`, and rules whose match count changed as `! binding may point elsewhere`; the page shows both.

To add a binding: `inventory` lists the elements with a ready locator and `bind` adds a checked rule. (Or `tag` it in the local copy as below, then `extract` turns the tag into a rule and restores the file.) Keeping the copies in step with Claude is described in [SYNC.md](SYNC.md).

## A new project, step by step

1. `node tools/feature-bind/bind.mjs init feature-map --name "Product" --canvas app=<design url> [--canvas proto=<url>,kind=html]` writes `feature-map/` (config, `features.json`, `project.js`, `pm-data.js`, `reference.html`, `bindings.json`) and `.feature-map.json`, and copies this tool in when run from elsewhere. With the feature-map plugin, `/designs init "Product" app=<url>` does this and pulls the designs.
2. Pull the designs (`/designs`, or SYNC.md by hand). A plain-HTML design lists its boards in the config.
3. Fill `features.json` (`area, name, desc, phase, status, note, src` per row, and `quality: true` for a feature with no screen, such as performance) and `project.js` (name, map url, summary, rules, phases).
4. `bind.mjs inventory <config>` lists every button, link, field and heading with a ready locator; `bind.mjs bind <config> <board file> --text "<text>" <feature>:<step>` adds a checked rule.
5. `bind.mjs build <config>` and publish `dist/index.html` with the files it prints (capabilities: db, user with profile, sample, comments).

The page is the shared template `panel/panel.html`; a project only supplies data. `node --test tools/feature-bind/test/bind.test.mjs` runs the tests.

## Commands

```bash
B=tools/feature-bind/bind.mjs
CFG=feature-map/feature-bind.config.json

# Bind: pick the element by a unique piece of its start tag, or by text it directly holds.
node $B tag design/app/Export.dc.html --attr '{{ fmt1.pick }}' --label "Export format" export:2
node $B tag design/app/Summary.dc.html --text "Highlights" one-page-summary:1
#   --up N climbs to a parent, --nth N takes the Nth match, --dry previews without writing.

node $B untag <board> <feature>   # removes one feature from every element in a board
node $B list  $CFG                # bindings per feature
node $B check $CFG                # unknown feature ids, gaps in step numbers, coverage
node $B build $CFG                # writes feature-map/dist/ (page, boards, runtime)

# Rules, without touching the design files:
node $B inventory $CFG --board Export.dc.html          # elements with a ready locator
node $B bind $CFG Export.dc.html --text "Cancel" export:3
node $B unbind $CFG export --board Export.dc.html
node $B heal $CFG [--accept <key,...>]                # fixes offered for lost bindings
node $B fold $CFG --pm <export.json> --write          # the PM's phase moves, accepted additions and variant choices (the mod runs it)

node $B version                                          # this copy's version
node <plugin>/tool/bind.mjs upgrade .                    # replace tools/feature-bind with a newer copy
```

`build` prints the `files` map to publish with the page. Publish `feature-map/dist/index.html` with those files to the feature-map artifact.

## Layout, migration and checks

New projects start with one folder per writer (`config.json`, `product/`, `plan/`, `design/`, `decisions/`, `log/`; `.cache/` and `dist/` are not committed); the folder's `README.md` says what each holds. `node $B migrate $CFG` lists the moves that put an older project into this layout; `--write` makes them, splits `pm-data.js` into `plan/<kind>.json`, writes `config.json` and points `.feature-map.json` at it, then reads everything back and compares: any difference undoes every move. `node $B doctor $CFG` checks the structure and that every flow, suggestion, open question, conflict and binding names features and screens that exist.

`node $B heal $CFG --auto` applies the fixes that meet the rule (same kind of element, similarity ≥ 0.95, and no other candidate within 0.1); every other offered fix waits for a person.

## A coded checklist as the feature list; test runs

A project whose features are already listed as a Markdown checklist (`## Area`, then items `- [ ] \`CODE\` — text`) imports it instead of having the list drafted:

```bash
node $B import $CFG checklist ../Product-checklist.md --write   # features matched by code; rerun any time
node $B import $CFG runs ../docs/checks --write                  # filled copies of the checklist, one per test run
node $B import $CFG --write                                      # both, from "import": { "checklist": …, "runs": … } in the config
```

The checklist import writes `product/features.json` with one feature per line: the code is the id (`APP-01` → `app-01`), the heading is the area, the text up to its first colon is the name and the whole line the description. Importing again updates changed text, adds new codes and marks codes that left the checklist `retired` (with the date) without deleting them; what people set on a feature (phase, notes, priorities) is kept.

A test run is a filled copy of the checklist: its header names the build, the platform or device, the date and the tester; a ticked item works, ticked with a note it differs, a note without a tick means it does not work. The run's platform comes from its device line, matched by `platforms` in `project.js` (`[{ k: "ios", t: "iOS", match: "iphone|ipad|ios" }, …]`). Per feature and platform the latest run decides; the result is `log/checks.json`, shown in the map beside each status, in the feature's details, as a filter ("Does not work on a platform") and in readiness ("works on every platform"). `readyText` in `project.js` names what ready means for the project (default "ready to build").

Feature ids are made from a given `id` when a row has one (in any language), else from the name; a name with no Latin letters or digits needs an id, and the tool says so.

## The build's id and summary

`build` writes `dist/build.json`: `buildId` (a hash of the page and every file published with it; the same inputs give the same id), `files` (each published file's sha256) and `summary` (what this build changed, in feature names, and the binding problems now open). The id is also in the page's data (`FEATURE_BIND.buildId`), so a published map can be checked against the build. The build prints the summary as `  » ` lines and `build id: <id>`.

## What changed: the change log

Each `build` compares the project with the previous build and appends what changed to `feature-map/changelog.json` (config key `changelog`): features whose elements changed on a design (each bound element's own markup, so binding it differently does not count), features put on or taken off the design, features added, removed, moved to another phase or edited in the list, and the boards whose files changed. A build that changes nothing adds nothing; the first build only records where things stand. The last 100 entries are kept. Commit the file with the project: it is the map's history.

The page reads the log for **New since your last visit**: a strip above the readiness numbers, a "New" marker on each feature (and a filter for them), a note in the feature's details, and a count on the Features tab. Calls other people recorded in the map since the viewer was last there count too. "Last visit" is kept in the viewer's own browser; a visit ends after 30 minutes away, and "Mark as seen" clears the list.

## Config

`feature-map/feature-bind.config.json` lists the feature file and the designs. A Claude Design canvas reads its boards from `canvas.json`; a plain HTML design lists its boards and can name localStorage keys to clear before each run, so walkthroughs start from the same state:

```json
{ "id": "prototype", "title": "Prototype", "kind": "html", "dir": "../design/boards",
  "boards": [{ "file": "Prototype.html", "title": "P1 · Prototype", "w": 1440, "h": 900 }],
  "clearStorage": ["proto-ui"] }
```

## Project settings

`project.js` sets `window.PROJECT`, which the panel reads:

| Key | What it does |
|---|---|
| `name`, `logo` | The title and the top bar. |
| `url` | The map's own link, for links back to a feature. |
| `storeKey` | The localStorage key for each viewer's view settings. |
| `summary`, `rules` | What the product is and the rules every feature follows. Shown in the panel and sent with every question to Claude. |
| `askRules` | One more sentence added to every question to Claude (for example a rule the answer must keep). |
| `suggestionsNote` | A sentence under the Suggestions heading. |
| `phases`, `currentPhase` | The roadmap's phases in order (`{k, t, s, short?}`; any key; `-` is not phased) and the one being built now, which is highlighted and opens the readiness strip. `init --phases "MVP, Beta, Launch" --current MVP` writes them. |
| `statuses`, `designStatus` | Design statuses, strongest first (default Live, Clickable, Drawn, Not drawn). With `designStatus: "bindings"` (the default) a feature's status is raised to what its bindings show: a walkthrough on a board marked `live` in the config is Live, any walkthrough is Clickable, outlined is Drawn. `"list"` keeps the feature list's word. |
| `gapFromNotes` | A note on a Live feature means "live with gaps" (off by default). |
| `priorities` | The priority scale, in order (default Must, Should, Could, Won't). One with `exclude: true` leaves a feature out of readiness. |
| `tiers` | Board tiers in order of authority; the first is highlighted in the board catalogue. |
| `presets` | The quick questions in a feature's Workspace. |
| `boardsIntro` | The text above the Boards view. |
| `clickablePattern`, `sourceAliases`, `sourcePatterns` | How the feature list's notes and sources are read. |

Screens need no list: the build reads them from the designs (a board titled "B4 · Summary", every `data-screen-label="A1 Home"`), and the board catalogue gets an entry for every mirrored design `pm-data.js` does not describe. `pm-data.js` sets `window.PM_DATA`: `links`, `screens` (to add or override), `boards`, `docs`, `suggestions`, `decisions`, `conflicts` and `flows`. `reference.html` is the Reference view, as is. `init` writes all three with empty values.

## Variants: several ways of drawing one feature

When a feature is drawn more than one way (two boards, two options on a canvas), its bindings are marked with a variant name:

```bash
node $B variants $CFG                       # proposals: features bound on several designs, and whether they look reused
node $B variants $CFG --mark export --board "Export B.html" --as compact --title "Compact"
node $B variants $CFG --mark export --canvas app --as full --title "Full"
node $B bind $CFG Export.html --text "Cancel" --variant compact export:3
```

Elements without a variant are shared by every way. In the map, the feature gets a "Ways it is drawn" section and appears under Decisions, Ways to choose between: each way can be shown on the design, two can be compared side by side (each zoomed to its own elements; one control zooms both out to the whole boards, and each can be dragged or scrolled), and the product manager chooses one (or rejects some) with a reason. Until a way is chosen the feature is not ready to build. Walkthroughs and user flows play the chosen way, or the first not rejected. `fold` writes the choice into `bindings.json` (`variants.chosen`). When a variant's elements all leave the design while another way is still there, the build reports it as removed (`◦`), not as lost bindings, and offers no fix; `variants --prune` then removes the rules of rejected variants that are gone.

## What the build does

- Inlines `viewer.js`, `viewer.css`, the feature list and the bindings index into the page (`<!-- @inline path -->` and `<!-- @feature-bind-data -->` markers).
- Writes `boards/<canvas>.json` with each board's HTML, adding `data-fb-key` to bound elements (and to bindings inside scripts) so the viewer finds them at runtime. For plain HTML designs it inlines the local stylesheets and scripts, so the board is self-contained. The source boards are not changed.
- Copies the Claude Design runtime (`support.js`) as `dc-runtime.js`.

## How the viewer works

`FeatureBind.open(id)` (or the URL `#design-<id>`) opens a full-window view. `FeatureBind.sequence(ids)` tells it which features the host page lists now, in order; the view then shows previous and next feature buttons (keys `[` and `]`). Closing the view puts back the host page's own hash (a view or a selected feature) without firing `hashchange`. `FeatureBind.isOpen()` lets the host ignore its own shortcuts while the view is open.

`FeatureBind.register(id, meta, records)` adds a walkthrough the host page composes itself, such as a user flow stitched from several features' walkthroughs. `records` are copies of binding records (same canvas, board and order) with a new `step`, and optionally a `prefix` that goes before each caption ("Step 5 · Fix what was misheard"). The panel builds its user flows this way from `pm-data.js`, so a flow needs no extra tags in the boards. Each board renders in a same-origin `srcdoc` frame with the runtime inlined, so the viewer can measure bound elements and click them. Links between boards switch boards instead of navigating. Steps run in order; a step with exactly one button or link is pressed after a short pause.

## Limits

- With rules, the designs in Claude never carry the bindings, and they don't need to: each sync re-applies them. Without rules (plain tags), bindings live only in the local copy.
- Nothing tells Claude that a design changed. With the feature-map plugin, the mod checks when a Claude Code session starts in the project and every few minutes while it runs; design edits made while no session runs are caught up at the next start (see SYNC.md).
- The runtime loads React from unpkg and builds each board's logic with `new Function`. This works in Claude artifacts today; if a host forbids either, the view shows a message and the bound-element list still works.
- Plain HTML boards must load their scripts and styles by relative path (they are inlined at build time); images referenced by relative path are not copied yet.
