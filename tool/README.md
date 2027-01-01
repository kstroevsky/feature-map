# feature-bind

Bind elements of a Claude Design canvas to product features, then show each feature on the design itself from a feature-map page: its elements outlined, and a walkthrough that presses the canvas's own buttons.

Project-agnostic: a project supplies only its data (in `feature-map/`); the page is the shared template `panel/panel.html`. Plain Node 18+, no dependencies. `node bind.mjs help` lists every command.

`bind.mjs` holds the version and the command line; the work is in `lib/`, one module per part: `html` (reading design files), `rules` (bindings kept beside the design), `project` (config, features, canvases, pulls), `setup` (the tool's copy, `init`), `imports` (checklists, test runs, issues, parity), `layout` (folders, `migrate`, `doctor`, `bind`, `fold`), `heal` (variants, lost bindings, renamed boards, impact), `checks` (render checks, schemas), `agent` (canonical product queries over `panel/fm-queries.mjs`, additive proposals, and `pmTasks` result validation) and `build`. Everything `bind.mjs` exported before is still exported from it.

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

**Text rules.** A Claude Design board draws much of its interface from script (`sc-for`, `sc-if`, labels in arrays), so those controls have no element in the file for a rule to find; the inventory shows them as "…". A text rule binds them by the words they show: `{ "canvas", "file", "live": { "text": "Метроном" }, "feature": "ed-11:1" }`, added with `bind --shows "Метроном"`. The words must be a whole text of the board (a text node, an attribute value or a script string), compared without case and punctuation. The build adds a small script to the board that tags the rendered element showing those words, the deepest one, lifted to the control around it, and tags it again whenever the board re-renders, so a control that appears after a click (a tab, a menu) is found when it appears. `check` reports a text rule as lost when its words leave the board; `render-check` says which text rules are not shown when their board opens.

**User flows from the app.** `flows <config>` reads how the app is used: its device flows (Maestro YAML: `tapOn`, `inputText`, `assertVisible`, `scrollUntilVisible`, `runFlow` with its conditional blocks marked optional; a flow that only opens and checks is a helper), UI tests that press controls at least twice (`fireEvent`, `userEvent` with `getByTestId`, `getByText`, `getByRole(…, { name })` and the other queries; `expect(…).toBeNull()` is "no longer see"), and the Mermaid flowcharts in the project's Markdown. Each step's control is resolved by element id (a literal, a template such as `` `tab-${id}` ``, `'prefix-' + value`, or `` `${testID}-inc` `` in a shared component, which resolves to where the parent passes `testID`) or by the words shown, to its file and line, the words the element shows (a container by its own tag; words a parent passes in as a prop, with placeholders kept as `…`), the screens it is part of (through the imports, as the app check finds them), the sheet, dialog or menu around it, the features matched on those lines, and the bound design elements showing the same words, as `play` references. Each journey becomes a proposed flow: a new step at each comment block of the journey and each change of screen or sheet; checks alone make no step. The report (`log/journeys.json`) also lists the features the app has that no journey reaches and the screens and sheets none opens. `--journey <name>` prints one journey step by step and as a flow. Drafted flows (written by a person or the analyst from the report) go into `plan/flows.json` with `flows <config> --apply <file> --write`, which merges them by id after the checks `doctor` runs on the file; `doctor` also reports a replay that names no binding, which the map would otherwise drop silently. When `--bind` drops a walkthrough step and the rest are renumbered, the flows' replays follow the new numbers, and a replay of the dropped step is removed rather than left pointing at another element.

**Areas.** A checklist's headings become areas: by default the nearest one (`##` to `####`). `"import": { "areas": { … } }` regroups them without editing the checklist, and a re-import keeps the grouping: `level: 2` takes the `##` section, and a row whose area is not its own heading keeps that heading as `section`; `map` sends a heading (a sub-section first, then its section) to a named area; `deltas` names sections of changes to other parts (a changelog), whose items go to the area most items of their code family (`ED` in `ED-12`) are in; `move` sends one item, by code, to an area. A setting that matches no heading or code is named on import. `areas <config>` checks the grouping against three signals it is not made from: the app screens a feature lives on (the app check), the boards it is drawn on and the flow steps it is used in. Features sharing one are neighbours (a flow step counts double; a screen or board holding most of the product counts for nothing). The grouping's score is its modularity: the share of neighbour links inside areas minus what areas of the same sizes would keep by chance (0 is no better than chance, and one area for everything also scores 0). It lists each area with the share of links it keeps, the screens and boards it spreads over and where the rest go; the features whose neighbours are mostly in another area, with the screens, boards and flow steps that tie them there; and the features no signal reaches, whose area nothing checks. It advises past `max` areas (default 15), on areas under `min` features (default 4), on an area spread over many screens and boards that keeps few of its links (a collection from across the product), and on one sending most of its links to a single other area (one area split in two). The advice never moves a feature: the person decides, in `import.areas`. `doctor` prints the advice as `!` lines without failing; `import` says how the areas and the score change before `--write`; each build keeps the score in `log/areas.json` and prints a line when it changes.

Area history records fingerprints for feature grouping and its relationship graph. A new baseline is recorded when either changes, even when the score is numerically equal. Scores from different relationship graphs reflect different evidence and cannot be interpreted as a direct improvement or regression.

**Evidence.** `evidence` reads the project's own Markdown and code (everything under the folder holding `.feature-map.json`, except hidden folders, dependencies, build output, the map and the design copies) for feature codes: the last code of a feature's `src` (`checklist.md ED-05`) or its id read as one (`ed-05`). Ranges count (`ED-01…04`, `ED-01..04`, `` `ED-01`…`ED-04` ``). For each feature it keeps the lines that describe it, the boards they name (by file name, a CamelCase name, or the start of the board's title), the code and tests that mention it, and the codes a line says it changes or replaces. Lines naming more than six codes are indexes and describe none of them, except a row that changes them (`changes`, `replaces`, `изменяет`, `заменяет`): it describes the codes before that word, and each code it changes keeps the row and a relation to them. Labels a line quotes become proposed bindings when the board shows them: an element rule if the element is written in the file, a text rule otherwise, the line's labels in order as a walkthrough. `--bind` applies the proposals that name their board, renders the boards and drops rules whose element does not appear, numbering a walkthrough's remaining steps from 1 again; its rules carry the note `evidence: <doc>:<line> «<label>»` and a rerun replaces them. Every build reads the evidence again into `log/evidence.json` and the page. `"import": { "evidence": false }` turns it off; `{ "root": "<folder>" }` reads another folder.

**The app check.** The canvas says how a feature is drawn; the app says whether it exists. `app <config> --code <folder>…` reads the app's source: the words it shows (string literals, text between tags, `t('…')` keys with their dictionary entries, so a design in one language finds an app keyed in another), element ids (`testID`, `data-testid`, Android ids), feature codes in comments, tests and device flows (a line saying a code was removed or is not supported does not count), and its screens (`…Screen`, `…Page`, files under `screens/` or `pages/`, reached through the imports; a file most screens import names none). A feature is matched by its code, by the labels its description quotes, by the words of the design elements bound to it, and by an app text of two to six words that its description holds (at most three features share one, and two common words make no phrase). Technical words alone (`MIDI`, `swing`) only hint. Saved screens of a built app (`--ui`: a Maestro `hierarchy` JSON, an Android `uiautomator` XML dump, a saved page, or `--capture <url>` for a web build) mark the features they show as seen there. What reading the code showed is recorded with `--verdict` in `plan/app.json` and wins over the match; a feature recorded as `removed` (dropped on purpose) reads "Left out", not as work still to do. With `--save` the folders go into `import.app` (`{ "code": […], "ui": […], "phase": "P0", "exclude": […] }`, paths from the config's folder) and every build writes `log/app.json`, shows "In the app" in each drawer and as a filter, and stops calling a feature without a phase "Experimental" when the app has it; `phase` shows such features in that phase on the page, marked as placed by the app check, without changing the list.

**Answers and their code.** `app <config> --verdict` records the commit and a fingerprint of each cited place: the line with eight on each side, or the whole file when no line is given. The answer is about this checkout, or about the branch `--ref <branch>` names; one place on another branch is written `<branch>:<path>[:<line>]`. It is then in one of three states, and the drawer says which:

- **Read here:** its commit is in this history and the cited code is the same.
- **Carried over:** its commit is not in this history, and the cited code is the same here.
- **To check again:** the cited code changed or is gone, the automatic check now finds more than when the feature was answered missing or removed, or an `in` or `partial` answer that cites nothing was read in other code. It no longer counts: the feature shows what the check finds, `--todo` lists the answer with what changed, and the drawer shows it apart.

After reading the code again, `--confirm <id>` records that the answer still holds, in this checkout or at `--ref <branch>`; where the cited line or file is gone, record a new `--verdict`. `--confirm` also records the code of an answer that names no commit. When `import.app.ref` names a branch, the lists read that branch and say which `--ref` to answer with; `--here` makes them read this checkout. An answer that `--todo` lists as read on another branch is not for confirming: read the code the map is made from and record it with `--verdict`, or name that branch in `import.app.ref`.

With an app to compare with, the page answers "how much is built" before "what is ready to build". The Overview opens coloured by it, the readiness strip starts with it (the number counts what is confirmed; what only its words show stands beside it), and the feature table's status shows it: `Built` (seen in the running app, or read in the code and recorded), `Found in code` (its words match, nobody has confirmed it), `Partly built`, `Not built`, `Not found` (nothing matched, which is no proof that it is missing) and `Left out`. Readiness then counts only what is still to build: a built feature has the single blocker `built`, and one found in the code by its words alone has `found` (in `context` and `search` too): it is counted neither as built nor as left to build until somebody reads the code. So record `--verdict <id> --state in` when the match is right, and `partial` or `missing` when it is wrong. A map without an app check looks as before.

**Words and numbers.** A match by words says the words are there. The check counts those apart from what somebody read in the code, `--words` lists them with the files, and `build` prints both. It also compares the ranges a feature promises ("from 0 to 100", `40–250`) with the limits of the controls beside its words (`min`/`max`, `minimumValue`, `0...100`, a clamp; constants are followed when they have one value), and prints those that differ and those no control confirms. A range that differs is a disagreement in `coverage` until a verdict says `partial` or the list is corrected.

**Which code is read.** The checked-out files, or, when `import.app.ref` names a branch, that branch, taken from git into the cache without touching the checkout. Everything read from the project then follows it: the app and the saved screens in `import.app.ui`, the documents and their flowcharts, the checklist, test runs, test reports and parity that `import` names. What does not follow it: the map's own folder, a file or folder typed on the command line, and issues. Code in another repository than the app's is read where it is, and said to be. A source the branch does not have is said (`not on <branch>: <path>`) and what was imported from it earlier stays; it is never read from the checkout instead, so a test report that Git ignores has to be typed on the command line. A branch that is both here and, fetched, as `origin/` has it is read from the copy that holds the other one, and from origin's when they have parted. `--ref` names a branch for one run of the app check. A check with other settings than the project's own (`--ref`, `--code`, `--ui`, `--phase`) only prints what it found; `log/app.json` changes when `--save` makes them the project's, and with every build.

A product built on several branches names its main line in `import.app.ref` and the others in `import.app.branches` (`["feat/next", "fix/tempo"]`). The app is read on each: a feature is the main line's when that has it or had it removed on purpose, else it is taken from the branch that shows it best, and the page then says `Only on a branch` and which one. Everything else (documents, lists, saved screens) still comes from `ref`; answer about a branch with `--ref <branch>`: what the main line and the other branches use stays as it was. A match by words alone on a branch does not outweigh an answer given on the main line; `app --todo` lists it as one to read on that branch. After a merge the answer whose commit holds the other counts. Where neither does, `missing` gives way to an answer that found the feature in code that was not there when `missing` was recorded; if they still disagree, `--todo` gives both. `--verdict <id> --state clear --ref <branch>` removes only the answer used on that branch.

**The code in front of you.** `build <config> --here` makes a local page from this checkout, uncommitted changes included, whatever `import.app.ref` says: the app, the documents and the recorded answers are all judged here. It writes only under `.cache/here/`, so `dist/`, the change log, the saved reports and `FEATURES.md` stay as they are; open `.cache/here/index.html` in a browser. It is never published. What agents ask (`context`, `search`, `query` and their shorthands) is answered from this checkout too: the documents and code references are read here at each call, and so is the app with `import.app` set (else the saved report is used), and each result names the code in `code`: `{ branch, commit, changed }` (left out outside Git).

**What the list lacks.** `app <config> --discover` reads the same app the other way round. Each screen, sheet, dialog and panel of the source, with the files only it uses, is compared by its own words (a text two of them show describes neither) with the features. It lists those that no feature describes, those that nothing in the app opens, the places where the app itself says it is not finished ("coming soon", a stub's error), and saved screens of the running app that neither the code nor the list explains. `--unit <key>` prints one's words. `--propose <key> --title "…"` adds it to `plan/suggestions.json` as an addition, which the product manager accepts or declines in the map; the feature list is not touched, and what was proposed once is not offered again. `--add <key>` drafts a row for something the app already has, with the files that show it as its source and as the check's verdict, and `--write` puts it into the list; with a new id, `--title`, `--area` and `--files` it does so for a feature that is only a part of a screen. A suggestion you already have counts as the screen's proposal once its text names the screen's file (`ScanImportScreen.tsx`). A new function inside a screen the list already describes is not found this way: read the code, or the documents (`coverage` lists the codes they define and the list lacks).

**The running app.** `app <config> --capture ios|android --as <screen>` saves the texts and element ids of the screen that a simulator or device shows now, through Maestro (iOS; it adds its helper app to the simulator, and the first read can take over a minute) or `adb` (Android). It never taps or types: open each screen yourself and save it under its own name. With several running, `--device <name or id>` picks one. An accessibility tree saved as `.txt` (one element a line, its label in quotes) is read too. A feature seen on a saved screen is `Built`.

**What the map leaves out.** `coverage <config>` goes through every board, every note on a Claude Design canvas, every app screen and every feature code the project's documents define, and lists those that lead to nothing on the map: no binding, and no feature, suggestion, question, conflict or flow that names them. A board that shows a covered one in another state (`EditorEmpty` beside `Editor`), and one the canvas marks as refused, count as accounted for. App screens are recognised by their file names; when none is, it says that no screen was compared. `--explain <key> "<why>"` records a reason in `plan/coverage.json`; a reason for a note holds until the note is reworded. It also lists where the sources contradict each other; a board marked as built is no contradiction when a branch in `import.app.branches` has the feature. `check` and `build` print one `coverage:` line, which is advice and never fails them.

**Marks on the canvas.** Coloured areas around boards become the board's standing (built, partly built, agreed, to discuss, later, refused), from the area's own name or the canvas's legend. Nothing is guessed: a colour nobody explains is reported, and `canvases[].marks` in the config says what it means. The standing is shown on the Boards view and in DESIGNS.md, and the change log records when a mark or a note changed. A suggestion, question or conflict can carry an `outcome` with `outcomeFrom`, when a source already settles it; the product manager's own call wins over it.

**Whether the sources are current.** `sources <config>` warns about app code on newer branches, boards the canvas has and the local copy lacks, designs not compared for 14 days, and, given a saved list of artifacts (`--designs <list.json>`), other designs of the product. `skipDesigns` and `import.app.skipRefs` name what does not count.

## A new project, step by step

1. `node tools/feature-bind/bind.mjs init feature-map --name "Product" --canvas app=<design url> [--canvas proto=<url>,kind=html]` writes `feature-map/` (`config.json`, `product/features.json`, `product/project.json`, `product/reference.html`, `plan/*.json`, `bindings/bindings.json`) and `.feature-map.json`, and copies this tool in when run from elsewhere. With the feature-map plugin, `/designs init "Product" app=<url>` does this and pulls the designs.
2. Pull the designs (`/designs`, or SYNC.md by hand). A plain-HTML design lists its boards in the config.
3. Fill `product/features.json` (one object per line with named fields: `id?, area, name, desc, phase, status, note, src`, and `quality: true` for a feature with no screen, such as performance) and `product/project.json` (name, map url, summary, rules, phases). Every data file names its JSON Schema (`$schema`, in `schemas/`), so an editor checks it as you type.
4. `bind.mjs evidence <config>` shows what the project's docs and code already say about each feature and the bindings their quoted labels propose; `--bind` applies them. Then `bind.mjs inventory <config>` lists every button, link, field and heading with a ready locator; `bind.mjs bind <config> <board file> --text "<text>" <feature>:<step>` adds a checked rule, `--shows "<words>"` a text rule for a control a script draws.
5. `bind.mjs sources <config>` and `bind.mjs coverage <config>` say what is missing or out of date: add it, or record why it does not belong.
6. `bind.mjs build <config>` and publish `dist/index.html` with the files it prints (capabilities: db, user with profile, sample, comments).

The page is the shared template `panel/panel.html`; a project only supplies data. The tests live in the plugin, not in a project's copy: `FEATURE_MAP_CONFIG=feature-map/config.json node --test <plugin>/tool/test/bind.test.mjs` runs them with checks on the project.

## Commands

```bash
B=tools/feature-bind/bind.mjs
CFG=feature-map/config.json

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
node $B bind $CFG Tempo.dc.html --shows "Метроном" ed-11:1   # a control the board's script draws
node $B evidence $CFG [--bind [--all]] [--json]       # what the docs and code say about each feature; proposed bindings
node $B app $CFG --code ../apps/mobile/src --ui log/app-ui --phase P0 --save   # what the app itself has; every build runs it
node $B app $CFG --todo                                # features no match settles, with the files to read
node $B app $CFG --verdict ed-15 --state in --note "…" --files src/history.ts:12   # what reading the code showed
node $B app $CFG --capture http://localhost:8081 --as home   # what a web build shows, saved for the check
node $B app $CFG --capture ios --as editor             # what a running simulator shows now (android: a device)
node $B app $CFG --discover                            # screens and sheets of the app that no feature describes
node $B app $CFG --propose score-scan --title "…"      # one of them, proposed to the product manager
node $B app $CFG --words                               # features found by their words only: nobody has read the code
node $B app $CFG --ref main --save                     # read the app's code from a branch, without switching to it
node $B build $CFG --here                              # a local page of this checkout, never published
node $B app $CFG --add score-scan --area "Import"      # a row for something the app already has: a draft until --write
node $B sources $CFG [--designs artifacts.json]        # newer branches, missing boards, other designs of the product
node $B coverage $CFG                                  # boards, notes, app screens and codes that lead nowhere
node $B coverage $CFG --read all                       # the canvas's notes in full
node $B coverage $CFG --explain "app/Land*" "why"      # why one needs nothing
node $B unbind $CFG export --board Export.dc.html
node $B heal $CFG [--accept <key=proposalHash,...> | --all | --auto] # exact reviewed fixes; --auto: only those that meet the rule
node $B impact $CFG Export.dc.html draft.html          # which bindings a draft of a board would break
node $B doctor $CFG                                    # structure, schemas, every reference
node $B fold $CFG --pm <export.json> --write          # the PM's phase moves, accepted additions and variant choices (the mod runs it)

# Agent control plane (read-only product queries, additive proposals, structured task results):
node $B query $CFG --list                              # list registered read-only product query tools
node $B context $CFG [feature-id] [--pm <file>]        # product overview or one feature's full context
node $B search $CFG [text] [--area ...] [--ready true|false] [--suggestions] [--pm <file>]
node $B relations $CFG <feature-id> [--pm <file>]      # flows, decisions, screens, and links for a feature
node $B decisions $CFG [--feature <id>] [--kind all|decision|conflict|suggestion] [--pm <file>]
node $B flows $CFG --plan [--flow <id>] [--feature <id>] [--pm <file>]
node $B evidence $CFG --feature <id> [--pm <file>]     # design bindings, walkthroughs, and app evidence
node $B propose $CFG --kind improve|add|feature-change|relationship|decision --title "..." [--write]
node $B task-result $CFG --task <id> --status accepted|running|completed|failed|cancelled [--summary "..."] [--proposals a,b]

node $B version                                          # this copy's version
node <plugin>/tool/bind.mjs upgrade .                    # replace tools/feature-bind with a newer copy
```

`build` prints the `files` map to publish with the page. Publish `feature-map/dist/index.html` with those files to the feature-map artifact.

## Layout, migration and checks

New projects start with one folder per writer (`config.json`, `product/`, `plan/`, `bindings/`, `decisions/`, `log/`; `.cache/` and `dist/` are not committed); the folder's `README.md` says what each holds. Data is JSON with named fields, one feature per line, so a diff shows one changed feature. `node $B migrate $CFG` lists the moves that put an older project into this layout (layout 3); `--write` makes them, splits `pm-data.js` into `plan/<kind>.json`, turns `features.js` and `project.js` into JSON, writes `config.json` and points `.feature-map.json` at it, then reads everything back and compares: any difference undoes every move.

`node $B doctor $CFG` checks the structure, each data file against its schema (with a "did you mean" for a misspelt key or value), and that every flow, suggestion, open question, conflict and binding names features, screens, boards and views that exist. The build writes `FEATURES.md` (each feature, its status and where it is drawn) and `DESIGNS.md` (each board and what is bound on it) beside the data, for reading in an editor or a review.

`node $B heal $CFG --auto` applies the fixes that meet the rule (same kind of element, similarity ≥ 0.95, and no other candidate within 0.1); every other offered fix waits for a person. It also follows a renamed board: when a board disappears and at least 80% of its rules find their elements on exactly one new board, the rules move there. A board that is simply gone is reported as such, with its rules, and never guessed.

`node $B impact $CFG <board> <draft>` says, before a board is changed in Claude, which bindings the draft would break or move and which controls it adds or removes.

## A map on a branch of its own

A map can live on its own Git branch, `feature-map`. The branch has no parent and is never merged. Each checkout of the code opens it in the hidden folder `.feature-map/`, so the same map is there whatever branch the code is on. The folder holds the map, the design copies (`design/`), the map's own copy of the tool (`tool/`) and `.feature-map.json`. The code's Git does not see it.

The tool needs Git 2.29 or newer for this; its tests need 2.32.

Below, `<plugin>` is this plugin's folder.

### Moving a map there

```bash
node <plugin>/tool/bind.mjs branch feature-map/config.json          # says what it would do; nothing changes
node <plugin>/tool/bind.mjs branch feature-map/config.json --write  # does it
```

`--write` makes the branch from the last committed map and puts the tool that runs on it. It keeps the branch only if it builds the same page as before. The code's branch, files and history stay as they are, the old copy of the map too.

It stops, says why and makes nothing when, among other things:

- the map is not committed, or is in an older layout (`migrate` first);
- the map's folder is not at the top of the repository, or a design is outside it or not in Git;
- there is a `feature-map` branch or a `.feature-map/` already, or a branch named `feature-map/…`;
- the project has a newer copy of the tool;
- Git does not know your name and address;
- the page needs a file that is not in Git.

A moved map keeps its old `README.md`, which may name `tools/feature-bind/`. Delete the old copy in the code in a commit of its own, when you are happy with the new one. Until then a command that writes refuses its `config.json` and names the one to use; a 0.12 copy of the tool does not, so change the commands in the project's instructions too. Until then `git log feature-map` is ambiguous: add `--` after it.

### Opening it

The plugin opens the map when a session starts. By hand, in any checkout:

```bash
node <plugin>/tool/bind.mjs where --checkout
```

`where` alone says where the map is and changes nothing. `--checkout` opens the folder, or moves it forward to the branch when all in it is saved.

Without the plugin, make the local branch if a clone does not have it (`git branch feature-map origin/feature-map`), hide the folder, then open it:

```bash
echo '/.feature-map/' >> "$(git rev-parse --git-path info/exclude)"
git worktree add --detach .feature-map feature-map
```

A clone of one branch (CI, cloud sessions) does not have the map's branch. Fetch it first: `git fetch origin feature-map:refs/remotes/origin/feature-map`. Without that, an old copy of the map left in the code is taken for the map.

### Working and saving

Run the map's own copy of the tool, from the project: `node .feature-map/tool/bind.mjs check`. A command with no `<config>` works on the map in `.feature-map/`.

A command that changes the map's files saves them at once, as one commit on the branch, and says `saved <commit> to feature-map`. `--no-save` leaves the change in the folder. After an edit by hand, or after `--no-save`:

```bash
node .feature-map/tool/bind.mjs save "what changed"
```

A command that fails half-way is not saved. It says what it left and prints the `save` command.

Two checkouts can save one after the other: their changes are put together record by record (one feature, one answer, one binding).

**Save before you remove a checkout.** `git worktree remove` on a code checkout deletes its `.feature-map/` without a word, because the folder is ignored. Edits that are not saved go with it. So does `git clean -ffdx`.

Let one Claude session at a time sync a map. A lock between sessions is not built yet.

### A stopped save

A save stops when the same record was changed here and in another save, or when a changed file is not whole JSON. Nothing is lost. It names the record and prints two commands: `--mine` keeps this folder's version, `--branch` the one on the branch. Give a record as printed (`plan/app.json#mx-01`), a whole file, or `all`.

The stopped save is also kept under `refs/feature-map/unsaved/`, so it outlives its checkout. To settle it from another checkout, find its name and pass it with `--from`:

```bash
git for-each-ref refs/feature-map/unsaved
node .feature-map/tool/bind.mjs save "what changed" --from <name> --mine all   # or --branch all
```

The folder stays behind the branch until its save is settled.

### The copy of the tool, and upgrading it

The copy on the branch is a program that no pull request reviews. The plugin runs it only when its files are those of a release it knows. Otherwise it names the changed files and asks. If you know the changes, `/designs trust` (or `node <plugin>/tool/bind.mjs where --trust`, run with the plugin's copy, not the branch's) accepts the files that were shown, for this repository; when they have changed since, it says so instead. The acceptance is kept in the repository's local Git settings, not on the branch.

`upgrade` replaces the copy that `.feature-map.json` names and saves it, so one upgrade reaches every checkout:

```bash
node <newer copy>/bind.mjs upgrade
```

It refuses a copy with local changes unless you add `--force`.

### What the map may name

Nobody reviews the map's branch, so its `config.json` may not lead out of its place. The map's own data, its designs (`canvases[].dir`, `canvas`, `regions`, `runtime`), what the page's template takes in with `@inline`, `out` and `cache` are inside `.feature-map/`; the app's code, documents and tests that `import` names may be in the project's code, not outside the project. Links count as the place they lead to, and a canvas `id` has only Latin letters, digits, `.`, `_` and `-`. Otherwise every command stops and names the path; `doctor`, `where` and `save` still work, so you can correct it.

### Sharing it

The tool pushes nothing. Until you run `git push origin feature-map`, the branch is on this computer only.

A new clone opens the pushed map with `where --checkout`. Later saves from another computer do not come by themselves: `git fetch`, and when the fetched map has saves that yours lacks, `where --json` says so in `hold` with the command that brings them, and the plugin publishes nothing until then. **A clone that has not fetched cannot know.** Its plugin would publish its older map, so fetch before you start Claude there, or keep to one computer that writes and publishes.

### Other tools

Only Git is told to leave `.feature-map/` alone. Add it to `.easignore`, `.dockerignore` and the ignore files of linters and formatters. Search tools skip it from the project's root; search it by name: `rg <words> .feature-map`.

### Undoing a move

The move changed nothing in the code, so undoing it is removing the branch. **Everything saved on the branch since the move goes with it.** Save and copy what you want to keep, then:

```bash
git worktree remove .feature-map     # in each checkout that has it
git worktree prune                   # forgets folders that are gone
git branch -D feature-map
```

If you pushed it, also `git push origin --delete feature-map`, and remove it from every other clone. While any of these still has the branch, the map is taken to be there.

## The design runtime

Claude Design boards run on a runtime the map carries (`runtime/dc-support.js`, or one adopted per canvas). Each sync records the runtime the canvas ships; when it changes, the plugin says so. `node $B render-check $CFG` opens every Claude Design board with bound elements in headless Chrome and counts those that appear, or says that there was nothing to check. A board can draw other boards inside itself (`<dc-import name="Presets">` draws `Presets.dc.html`): the build gives their files to the map, and `render-check` names the ones that are missing beside the board or that the runtime did not draw, without failing. `node $B runtime $CFG --try <file>` adopts a new runtime only if every board renders at least as many as with the current one, and never when no board could be compared. A runtime is never switched unchecked.

## A coded checklist as the feature list; test runs, issues and parity

A project whose features are already listed as a Markdown checklist (`## Area`, then items `- [ ] \`CODE\` — text`) imports it instead of having the list drafted:

```bash
node $B import $CFG checklist ../Product-checklist.md --write   # features matched by code; rerun any time
node $B import $CFG runs ../docs/checks --write                  # filled copies of the checklist, one per test run
node $B import $CFG tests reports/ios.xml --platform ios --write  # a JUnit report: test names that carry a code count for that feature
node $B import $CFG issues issues.json --write                   # `gh issue list --json number,title,state,labels,url` output
node $B import $CFG parity ../docs/feature-map.md --write        # parity with an original, with its intentional deltas
node $B import $CFG --write                                      # every source named in "import": { checklist, runs, tests, parity } in the config
```

The checklist import writes `product/features.json` with one feature per line: the code is the id (`APP-01` → `app-01`), the heading is the area, the text up to its first colon is the name and the whole line the description. Importing again updates changed text, adds new codes and marks codes that left the checklist `retired` (with the date) without deleting them; what people set on a feature (phase, notes, priorities) is kept.

A test run is a filled copy of the checklist: its header names the build, the platform or device, the date and the tester; a ticked item works, ticked with a note it differs, a note without a tick means it does not work. The run's platform comes from its device line, matched by `platforms` in `project.json` (`[{ "k": "ios", "t": "iOS", "match": "iphone|ipad|ios" }, …]`). An automated test report (JUnit XML) counts like a run for one platform: a test whose name carries a feature's code passes or fails it. Per feature and platform the latest run decides; the result is `log/checks.json`, shown in the map beside each status, in the feature's details, as a filter ("Does not work on a platform") and in readiness ("works on every platform"). `readyText` in `project.json` names what ready means for the project (default "ready to build").

Issues are matched to features by a code in their title or labels, or a `feature:<id>` label (`log/issues.json`); open ones show on the feature and as a filter. With the plugin, `gh issue list` reads them at each sync when the config says `"import": { "issues": true }`. A parity document becomes `log/parity.json`: its table rows (`` | `CODE` | what the original does | ``) are the original's behaviour per feature, and rows under a heading about intentional changes or deltas (ranges like `PR-09…PR-22` included) mark features as intentionally different, with the reason shown on the feature.

Feature ids are made from a given `id` when a row has one (in any language), else from the name; a name with no Latin letters or digits needs an id, and the tool says so.

## The build's id and summary

`build` writes `dist/build.json`: `code` (the branch and commit the project was read from; left out outside Git), `buildId` (a hash of the page and every file published with it; the same inputs give the same id), `contentId` (the same hash without `code` and the record of the last sync with the designs), `files` (each published file's sha256) and `summary` (what this build changed, in feature names, and the binding problems now open). Both ids are also in the page (`FEATURE_BIND.buildId`, `FEATURE_BIND.contentId`), so a published map can be checked against the build. The page carries that code as `FEATURE_BIND.code` and the Overview says it: `Read from <branch> at <commit>, <date>`, with `, with changes not yet committed` when a map without `import.app.ref` was built from files that were not committed (the map's own folder does not count). A new commit that changes nothing shown gives a new build id and keeps the content id. A design change viewers cannot see, such as a board moved on the canvas or the canvas's own notes, gives a new build id but the same content id: the plugin then leaves the map as it is instead of publishing it again. The build prints the summary as `  » ` lines and `build id: <id>`.

The page opens in the dark theme. Each build also writes `dist/<Name>-feature-map.html`: the same page as one file, with the boards, runtime and other published text files inside it, to send to someone outside Claude. It needs the internet (fonts, the graph library, the runtime's scripts) and has no shared database or comments, so the calls made in it stay in that browser.

## What changed: the change log

Each `build` compares the project with the previous build and appends what changed to `log/changelog.json` (config key `changelog`): features whose elements changed on a design (each bound element's own markup, so binding it differently does not count), features put on or taken off the design, features added, removed, moved to another phase or edited in the list, and the boards whose files changed. A build that changes nothing adds nothing; the first build only records where things stand. The last 100 entries are kept. Commit the file with the project: it is the map's history.

The page reads the log for **New since your last visit**: a strip above the readiness numbers, a "New" marker on each feature (and a filter for them), a note in the feature's details, and a count on the Features tab. Calls other people recorded in the map since the viewer was last there count too. "Last visit" is kept in the viewer's own browser; a visit ends after 30 minutes away, and "Mark as seen" clears the list.

## Config

`feature-map/config.json` lists the feature file and the designs. A Claude Design canvas reads its boards from `canvas.json`; a plain HTML design lists its boards and can name localStorage keys to clear before each run, so walkthroughs start from the same state:

```json
{ "id": "prototype", "title": "Prototype", "kind": "html", "dir": "../design/boards",
  "boards": [{ "file": "Prototype.html", "title": "P1 · Prototype", "w": 1440, "h": 900 }],
  "clearStorage": ["proto-ui"] }
```

**Views: tabs of one page.** A board that holds several screens behind tabs lists them as views, each with the selector of the control that opens it. A binding made with `--view <id>` belongs to that view, and the map presses its tab before showing or stepping to the element. One file serves every tab, instead of a copy per tab:

```json
{ "file": "App.html", "title": "App", "views": [{ "id": "settings", "title": "Settings", "click": "[data-tab=settings]" }] }
```

**Marks.** What the coloured areas on a canvas mean, where its legend does not say, or the standing of single boards: `"marks": { "colors": { "#f5c542": "discuss" }, "boards": { "Old.dc.html": { "k": "refused", "why": "…" } } }`. The standings are `done`, `partial`, `agreed`, `discuss`, `later` and `refused`.

**Screenshots as boards.** A design that exists only as screenshots is a canvas of kind `images`: a `regions.json` beside the images names each one's size and regions (`{ "home.png": { "title": "Home", "w": 1170, "h": 2532, "regions": [{ "id": "save", "label": "Save", "x": 40, "y": 2300, "w": 300, "h": 120 }] } }`). Regions bind like elements (`bind … --attr 'data-region="save"'`), and the images are published with the map.

## Project settings

`product/project.json` (or an older project's `project.js`, which sets `window.PROJECT`) holds what the panel reads:

| Key | What it does |
|---|---|
| `name`, `logo` | The title and the top bar. |
| `url` | The map's own link, for links back to a feature. |
| `storeKey` | The localStorage key for each viewer's view settings. |
| `summary`, `rules` | What the product is and the rules every feature follows. Shown in the panel and sent with every question to Claude. |
| `askRules` | One more sentence added to every question to Claude (for example a rule the answer must keep). |
| `suggestionsNote` | A sentence under the Suggestions heading. |
| `phases`, `currentPhase` | The roadmap's phases in order (`{k, t, s, short?}`; any key; `-` is not phased) and the one being built now, which is highlighted on the overview and opens the readiness strip. `init --phases "MVP, Beta, Launch" --current MVP` writes them. |
| `statuses`, `designStatus` | Design statuses, strongest first (default Live, Clickable, Drawn, Not drawn). With `designStatus: "bindings"` (the default) a feature's status is raised to what its bindings show: a walkthrough on a board marked `live` in the config is Live, any walkthrough is Clickable, outlined is Drawn. `"list"` keeps the feature list's word. |
| `gapFromNotes` | A note on a Live feature means "live with gaps" (off by default). |
| `priorities` | The priority scale, in order (default Must, Should, Could, Won't). One with `exclude: true` leaves a feature out of readiness. |
| `tiers` | Board tiers in order of authority; the first is highlighted in the board catalogue. |
| `presets` | The quick questions in a feature's Workspace. |
| `boardsIntro` | The text above the Boards view. |
| `clickablePattern`, `sourceAliases`, `sourcePatterns` | How the feature list's notes and sources are read. |
| `platforms`, `readyText` | The platforms test runs report on, and what "ready" means here (see above). |
| `words` | The project's own words for a few phrases (`liveNote`, `canvasNote`, `liveSource`, `gap`, `designsAssume`, `designsDefault`, `flowsSource`); the defaults are neutral. |
| `language` | The interface language (`"ru"`; English when absent). The dictionary is `panel/i18n/<language>.json`: whole phrases, fragments, and count patterns with plural forms. The project's own data is shown as written. |

Screens need no list: the build reads them from the designs (a board titled "B4 · Summary", every `data-screen-label="A1 Home"`), and the board catalogue gets an entry for every mirrored design `plan/boards.json` does not describe. `plan/` holds one JSON file per kind: `links`, `screens` (to add or override), `boards`, `docs`, `suggestions`, `decisions`, `conflicts` and `flows`. `product/reference.html` is the Reference view, as is. `init` writes them with empty values.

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

- Writes the tool's scripts and styles beside the page as `app/<name>.js` and `.css` under fixed names, which each publish overwrites, and links them (`<!-- @inline path -->` markers; the viewer is minified as `panel/fm-viewer.js` and `panel/fm-viewer.css` from `viewer.js` and `viewer.css`). The project's data goes beside it too, one script per kind under a fixed name in `data/`, which each publish overwrites; Claude serves every version from its own address, so they are never stale (`<!-- @project -->`, `<!-- @feature-bind-data -->`, and the project's reference at `<!-- @project-reference -->`, put back in place as the page is read), so the page keeps only its markup and the build's ids: it stays small, and a republish leaves every unchanged code and data file on the map as it is.
- Writes `boards/<canvas>.json` with each board's HTML, adding `data-fb-key` to bound elements (and to bindings inside scripts) so the viewer finds them at runtime. For plain HTML designs it inlines the local stylesheets and scripts, so the board is self-contained. The source boards are not changed.
- Copies the Claude Design runtime (`runtime/dc-support.js`, or the one adopted for a canvas) as `dc-runtime.js`, and screenshots under `img/<canvas>/`.
- Writes `dist/build.json`, `FEATURES.md`, `DESIGNS.md` and a change-log entry.

## How the viewer works

`FeatureBind.open(id)` (or the URL `#design-<id>`) opens a full-window view. `FeatureBind.sequence(ids)` tells it which features the host page lists now, in order; the view then shows previous and next feature buttons (keys `[` and `]`). Closing the view puts back the host page's own hash (a view or a selected feature) without firing `hashchange`. `FeatureBind.isOpen()` lets the host ignore its own shortcuts while the view is open.

`FeatureBind.register(id, meta, records)` adds a walkthrough the host page composes itself, such as a user flow stitched from several features' walkthroughs. `records` are copies of binding records (same canvas, board and order) with a new `step`, and optionally a `prefix` that goes before each caption ("Step 5 · Fix what was misheard"). The panel builds its user flows this way from `plan/flows.json`, so a flow needs no extra tags in the boards. Each board renders in a same-origin `srcdoc` frame with the runtime inlined, so the viewer can measure bound elements and click them. Links between boards switch boards instead of navigating. Steps run in order; a step with exactly one button or link is pressed after a short pause.

## Limits

- With rules, the designs in Claude never carry the bindings, and they don't need to: each sync re-applies them. Without rules (plain tags), bindings live only in the local copy.
- Nothing tells Claude that a design changed. With the feature-map plugin, the mod checks when a Claude Code session starts in the project and every few minutes while it runs; design edits made while no session runs are caught up at the next start (see SYNC.md).
- The runtime loads React from unpkg and builds each board's logic with `new Function`. This works in Claude artifacts today; if a host forbids either, the view shows a message and the bound-element list still works.
- Plain HTML boards must load their scripts and styles by relative path (they are inlined at build time); images referenced by relative path are not copied yet.
