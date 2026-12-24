# Keeping the feature map in step with the designs

The local design folders are exact copies of the designs in Claude. Bindings live beside them in `bindings.json` as rules, and the build applies them to whatever the copies hold now. A sync refreshes the copies, rebuilds and republishes the map. The designs in Claude are never written to.

With the feature-map plugin installed, the mod does steps 1 to 5 by itself: when a Claude Code session starts in the project and every few minutes after (`every` in `.feature-map.json`). It hands Claude a prompt for steps 6 and 7 only when something changed. `/designs` runs a check now; `/designs status` says what the last one found. The steps below are the same sync by hand, for when the plugin is not installed or a check stopped.

Only Claude can list and read the designs in Claude; the Node tool does the comparing and recording. Below, `CFG` is the project's `feature-map/config.json` and `MAP` the feature map's link (`map` in `.feature-map.json`).

## A map on a branch of its own

The steps are the same, with other paths: the tool is `.feature-map/tool/bind.mjs`, `CFG` is `.feature-map/config.json`, and `MAP` is in `.feature-map/.feature-map.json`. First run `where --checkout` with the plugin's copy of the tool ([README](README.md#a-map-on-a-branch-of-its-own)). Each step that changes the map saves it to the branch `feature-map` by itself; after an edit by hand, run `save "what changed"`. A stopped save has to be settled before you publish: the folder is behind the branch, so its build would be older. Sync from one session at a time.

## Steps

1. **Check.** For each canvas in `CFG`, list its files with the Artifact tool (`action: "list"`, `scope: "files"`, the canvas `url`). Compare the version with `sync.json`.
   - Same version as last time: stop. Nothing changed.
   - New version: write a live file (scratchpad) with the version and the sha256 of every file under `project/` that `node tools/feature-bind/bind.mjs status $CFG` shows, plus any new `*.dc.html`:
     `{ "<canvas id>": { "version": "…", "files": { "project/Export.dc.html": "<sha256 as listed>" } } }`
2. **Compare.** `node tools/feature-bind/bind.mjs status $CFG --live <live file>` lists `pull` (changed), `new` (boards added) and `gone` (removed).
   - Nothing to pull: run step 4 with `--record` (the type's own files often change the version without touching the design) and stop.
3. **Pull.** Read each `pull` and `new` file with the Artifact tool (`action: "read"`, its `path`, an `out_dir` in the scratchpad), then put it in place with `node tools/feature-bind/bind.mjs pull $CFG --canvas <id> --path <path> --from <saved file> --sha <listed sha256>`. The tool refuses a file that does not match the listing and keeps the copy it replaces, for before/after. A new board is listed in the pulled `canvas.json`.
4. **Record.** `node tools/feature-bind/bind.mjs status $CFG --live <live file> --record` writes `sync.json`.
5. **Rebuild.** `node tools/feature-bind/bind.mjs build $CFG`. Lines starting with `✗ binding lost` or `! binding may point elsewhere` are drift: the design changed under a rule. `~ fix offered` means the tool found the closest match; `bind.mjs heal $CFG` lists the offers.
6. **Publish.** Publish `dist/index.html` to `MAP` with the files map the build prints. Keep the stored capabilities (omit `capabilities`).
7. **Tell the user** what changed (boards pulled, new boards, element changes) and any drift, with the feature names. Apply a user-approved offered fix only with its exact fingerprint, `bind.mjs heal $CFG --accept <key>=<proposalHash>`. A key-only approval is rejected, and a changed proposal must be reviewed again. Otherwise fix the rule by hand (below), or ask the user if the element is truly gone.

## Fixing a rule

A rule finds its element by text, an attribute, or both, then `nth` among equal matches:

```json
{ "canvas": "app", "file": "Export.dc.html",
  "find": { "tag": "button", "text": "PDF or DOCX, with timestamps.", "nth": 1, "of": 1 },
  "feature": "export:2", "label": "Export format" }
```

`of` records how many elements matched when the rule was made. Script rules (`after` + `insert`) add the binding right after a unique piece of the script.

To bind something new, use `bind.mjs inventory $CFG` to find the element and `bind.mjs bind $CFG <board> --text "…" <feature>:<step>` to add a checked rule.
