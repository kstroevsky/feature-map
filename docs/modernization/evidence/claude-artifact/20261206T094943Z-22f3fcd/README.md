# Hosted Claude Artifact compatibility run

2026-12-06, approximately 10:49–11:05 CET. Feature Map `22f3fcd8c518baad4f884b0caace7a4dcb276939`, Psyght inputs from `8d6aafc8e98a2c839f2c869fe78edf44cccb3c83`, original tool from `5cf2831146a214cfe83ecf02fec9e2aa8ee795e4`. Chrome extension reached the signed-in Claude web workspace. All hosted writes were in newly created owner-only scratch Artifacts. The sample dataset has 97 feature records, eight flows, 21 screens, and 12 boards.

## Reproduce the local comparisons

Extract the original tool with `git archive 5cf2831146a214cfe83ecf02fec9e2aa8ee795e4 tool` into a scratch directory. Build that revision and the current revision against separate copies of the disposable fixture, with each config pointing at its own tool's panel. Publish each `dist/index.html` plus the files enumerated by its `dist/build.json`. Use a private Artifact and a blank project URL.

For each saved PM export, run `node <versioned-tool>/bind.mjs fold <cloned-config> --pm <export.json>`, repeat with `--write`, then repeat with `--write` again. Use identical input copies for the two tools. Compare `product/features.json`, `bindings/bindings.json`, and `decisions/snapshot.json` byte for byte. The saved export files have pseudonymized actor values and collection-to-document-ID keys.

## Browser observations

- The private single-HTML probe ran classic and inline module scripts. A blob-based classic worker and a blob-based module worker each returned their expected constant, 42. A scratch localStorage key passed set, get, and removal. This did not test adjacent JavaScript imports or an external module worker.
- `window.claude.use` resolved `db`, `user`, `sample`, and `comments` in roughly 400 ms in one run. The owner session had `user.can("data.write") === true`. `user.id`, `user.profiles`, `sample.json`, `comments.anchorFor`, and `comments.canSendToClaude` were present. These availability observations do not establish invocation behavior for inference, identity/profile disclosure, or comments.
- On the scratch document, `update({n:2})` retained `kind` and `note`. A document subscription delivered the new value with pending writes before acknowledgment. One event had both `fromCache:true` and `hasPendingWrites:true`; other pending events had `fromCache:false`. The two flags describe different dimensions of the observed events. A fresh get after cleanup returned `exists:false`. See [the document trace](db-events.json). The app's collection subscription, deep merge, competing writes, and behavior under disconnection need their own tests.
- The full current build rendered the Workspace, switched to Flows, opened **Play the flow on the design**, rendered **B3 · New session · Application III** inside the board frame, and selected the **Client, session and language** walkthrough item. The caption changed. The actual served page's inline script contained exactly one build marker, `b0da7efed715ee0c`. This was a targeted smoke test of the existing panel.

## Historical contract and same-Artifact compatibility

- Claude web explicitly requested `0.2.100` with `publish_files`. The provider accepted it at version `1796550839-f104`, and the same four declared capabilities with user profile scope were confirmed at `1796550843-cabf`. The browser read embedded ID `cb7ee3b43d74bf83` from the served 0.11.0 page and replayed the same walkthrough used for the current build.
- In the original panel, the owner set **Upload a recording** to Phase 2. Claude web read `pmFeatures/upload-a-recording` at record version 1 and exported the scratch PM collections. It replaced the files on that same private Artifact using a base-version precondition, producing `1796550947-9e2e` with the current panel and the same 0.2.100 declaration. The browser independently checked the current embedded ID and the Phase 2 dropdown.
- In the current panel, the owner then set the same feature to Phase 3. Claude web read the document at record version 2 with the additive operation ID intact, then restored the original build on the same Artifact using base version `1796550947-9e2e`. It read the same phase record after version `1796551018-47d7`. The browser verified the restored embedded ID and a Phase 3 selection in 0.11.0. The setting was then returned to the roadmap Phase 1 in the browser. The scratch audit log was retained.
- The [original-to-current](pm/original-to-current.json) and [current-to-original](pm/current-to-original.json) exports are the sanitized hosted collection maps. For each, the historical and current CLI dry-ran the expected change, wrote it, and replayed idempotently. The resulting feature lists, bindings files and PM snapshots were byte-identical between versions. The current-to-original export retains provider record metadata as supplied. The one tested phase change does not establish parity for lists, variants, suggestions, or relation changes.
- In 0.11.0 on 0.2.100, a short prompt in the feature Workspace triggered the native **Use Claude** consent. After granting access scoped to this scratch Artifact, the answer was exactly `PHASE0_SAMPLE_OK`. The DOM showed the in-flight **Thinking…** state and the finished answer. No raw stream chunks, structured JSON inference, cancellation, tier selection, or page tool calls were recorded.

## React and adjacent files

The private multi-file probe loaded React 18.3.1 from unpkg, rendered all 97 public-build fixture rows, and returned one row for **Upload a recording**. One observed navigation committed those rows at 732.3 ms. This is a standalone probe, so the timing is not a matched performance baseline for Feature Map. Adjacent JS and JSON returned HTTP 200 with usable MIME types. Dynamic import and the adjacent module worker returned 42. The Google Fonts stylesheet loaded Onest, and G6 5.1.1 loaded with the production integrity pin. The same source files were published under 0.2.100 and gave the same observed functional outcomes. Its single first-render observation was 773.8 ms. See [the recorded React probe output](react-probe.json).

On 0.2.103 a second set removed an omitted field. An object-form update preserved nested siblings, and an array was replaced in the same write. A dotted key was stored as a literal key in this test. Updating a missing document returned `invalid_argument` and left it absent. Documents of 1, 16, and 64 KiB round-tripped, and the collection returned to zero documents after cleanup. The largest tested size is a lower bound. No quota or rate limit was approached.

The read-only `srcdoc` observation could see the parent capability function in a same-origin frame. The opaque-origin frame raised `SecurityError` on that property. No host capabilities were called from either frame. `canSendToClaude()` returned `available` both during render and on click. This capability check sent no message.

In the 0.2.100 React probe, native comment mode attached the composer to the visible **Feature table** heading. A private **Send to Claude** comment appeared in that same thread and Claude replied exactly `PHASE0_COMMENT_OK`. This was the host composer on a disposable Artifact. The direct page APIs and the Feature Map handoff to a Claude Code project were outside this subtest.

In two Chrome tabs running the same original 0.11.0 Artifact on 0.2.100 under the same signed-in owner, a Phase 2 edit from the direct Artifact page appeared in the chat preview without reload. The edit back to roadmap Phase 1 from the chat preview subsequently appeared in the direct Artifact page. Distinct-account synchronization and concurrent conflicting writers remain untested.

## Claude web agent operations

- For the current artifact, Claude web reported creating version `1796550702-3122` via `publish_files`, then declaring `db`, `user` with profile scope, `sample`, and `comments` at version `1796550707-2c54`. `describe_capabilities` and `read_declaration` reported contract `0.2.103`. The synthetic probe also reported `0.2.103`, with no explicit profile scope. The browser could observe the runtime API but did not expose a documented version field.
- Claude web used `list_files` and `read_file`. The reported SHA-256 values for the three published companion files match the locally verified manifest in the ADR. The provider reported a served HTML size of 689,286 bytes versus the 688,740-byte input. It observed a wrapper and a rewritten title. The browser independently checked the served embedded build marker. Use the embedded page ID and companion hashes for verification.
- In the synthetic probe, `db_write` created a scratch sentinel, and `db_get` and `db_list` returned version 1 and `{"n":42,"run":"phase0"}`. Claude web applied a harmless HTML comment via `edit_version`, moving version `1796550582-6062` to `1796550772-3505`. It read the same sentinel version, timestamp and value afterward and confirmed the capability declaration. It then deleted the sentinel using `ifVersion:1`. This verifies a single scratch record through one agent-side version edit. It leaves concurrent viewers and the full PM database for follow-up.
- Claude Code CLI `2.1.337` lists no `claude-artifacts` MCP server in this checkout's effective registry. The web agent operations establish a working hosted tool surface independent of the CLI mod. The mod's `$.tool.call()` reachability remains unverified.

See [the matrix](matrix.json) for outstanding subtests. The tested host results support preserving native inference and comments, using document-level acknowledgment evidence, and keeping served build ID plus companion hashes as the publish check. They leave multi-role write enforcement, concurrent writers, real Claude Code mod access, and broader Phase 0 review open. No production Artifact or Claude Design canvas was used as a write target.

## Follow-up at 12:26–12:29 CET

The [CLI-generated C1 prototype](c1-probe.html) built through `tool/bind.mjs build` on a disposable config with `page` set to the probe template. Its [manifest](c1-build.json) records build `f9ea0946ca8c89cd`. The 0.2.103 hosted page displayed the embedded ID and 97 React-rendered features. The provider reported matching companion-file hashes. Chrome's input automation lost focus in the nested C1 iframe, so the C1 search interaction was not scored. The earlier standalone React probe has passing search evidence.

The [final native probe](final-runtime.json) recorded collection snapshot behavior during overlapping writes, inference callbacks and errors, owner profile response shape, direct comment anchoring and composer, and both blob worker types on 0.2.100. Only one stream callback arrived in the short test, so multi-chunk delivery remains unobserved. The documented DB capacities in the JSON are provider-reported limits. The bounded tests did not attempt quota exhaustion.

## Local visuals and Roadmap regression

The repository's Chrome CDP runner captured an original/current desktop baseline for nine routes in each theme. The screenshots, route manifest and exported table state are in `~/Documents/Feature Map Phase 0 2026-12-06/`. The original and current default table exports on the 97-record fixture were structurally equal. The shots use disposable local builds and theme overrides. They do not measure hosted performance or freeze the production record.

The two current Roadmap captures initially failed with `ReferenceError: cmpKeys is not defined`. The legacy template now uses the existing shared comparator through `FMCore.sorted` with the original keys and direction. The focused real-browser regression passed against the historical original card order. The rebuilt local scratch page rendered 97 Roadmap cards in both [corrected captures](roadmap-fix.json). The original failing captures remain as diagnostic evidence.

## Native Claude Code read access

A signed-in interactive Claude Code 2.1.337 session with an empty strict MCP config successfully used native `Artifact(action=list, scope=files)` on the owner-only historical scratch Artifact. It listed `index.html`, both board JSON files and `dc-runtime.js`. A separate session with the same config successfully used `ArtifactData(action=list)` for `pmFeatures` with limit 1. No record contents were reported and both calls were read-only. This demonstrates direct native tool reachability. Running either operation from inside the Feature Map mod remains a separate check.

## Invited account and native mod checks

The [role and conflict record](two-account-roles.json) covers the original 0.11.0 Artifact on 0.2.100 in separate owner and invited Chrome sessions. The editor write appeared live for the owner. The reverse reset and the winner of one two-account write race were visible to both after reload. Viewer and Commenter were denied writes. Their phase control was initially enabled and continued showing the attempted value after the host switched them to **View only**. The stored phase stayed unchanged. The Commenter opened the native composer and the Viewer had no comment button. The invited account was returned to Editor and the feature to roadmap Phase 1.

In a disposable project with the working plugin loaded, interactive Claude Code `/designs doctor` reported the built-in Artifact/ArtifactData provider, successfully listed scratch files and read the map database, and passed local reference checks. The command ran with an empty strict MCP config. This closes the repository mod’s native read path.

The fixed current build `77615d649bad26e8` then replaced the files of the same shared scratch Artifact at provider version `1796558797-980d`, preserving contract 0.2.100 and the invited account. The browser independently read the served ID. Claude web reported that the first publish was refused on the shared Artifact and an identical resend succeeded. This was the same fixture and permission scope. No further publication was attempted.

The current panel still enabled the restricted accounts' phase control initially. Both denied writes rolled back to Phase 1 immediately once the host rejected them, and the control changed to **View only**. In the two-account race, the live tabs held Phase 2 and Phase 3 respectively. Both read Phase 2 after reload. The original trial had persisted Phase 3, so these trials establish neither a deterministic winner nor live convergence. The shared scratch Artifact is back at Phase 1 with the invited account as Editor. See [both runs](two-account-roles.json).

## Retest of the committed fixes

The [committed-build retest](committed-build-retest.json) used code commit `d49eb9d` and scratch build `b63dc645792481cd`. The shared 0.2.103 update stopped at Claude web's automatic review because the second account could open the Artifact. The browser still read the previous build. The native `/designs` command on a separate owner-only scratch target detected the stale build and dispatched the real publisher. The initial publish called for a fresh read. The resumed attempt was denied tool permission before the new build reached the target. Neither path establishes a successful hosted retest of the fixes or a completed mod publish-and-verify.

## User-approved hosted retest of the committed fixes

The approved Manual-mode publication installed `b63dc645792481cd` on the shared scratch Artifact, version `1796574242-64d2`, contract `0.2.103`. Both browser sessions served that ID. Viewer and Commenter were view-only from the start, but the invited Editor was also view-only despite the owner’s sharing dialog showing Editor. The owner saved Phase 3. The invited tab retained Phase 1 during the live wait, then showed Phase 3 after reload. A two-writer test was unavailable because the invited Editor could not write. The feature was restored to Phase 1 and the invite to Editor.

The native mod’s `/designs` command dispatched its publisher on the separate owner-only scratch target. The parent Claude Code session read live version `1796550707-2c54` before running the mod. Claude refused the approved publish because the publisher subagent itself had not viewed the latest revision. The publisher issued `NEEDS DECISION`; the mod did not record a successful publish. See [the approved retest record](approved-hosted-retest.json).

## Invited Editor diagnostics and publisher fix

In the approved diagnostic build `354a7b85388ff5f2` on contract 0.2.103, Owner returned `data.write=true`, `isOwner=true`, and `canEdit=true`. Editor, Commenter and Viewer each returned `data.write=null` and `isOwner=false`. Only Editor returned `canEdit=true`. The Owner saved Phase 2, the invited Editor's collection listener received no corresponding update during the observation, and a direct document read returned Phase 2. The owner reset the fixture to Phase 1. Local targeted tests confirmed role gating and polling. The user approved shared scratch build `ae8c47e193d096e7`; results follow below.

The native publisher now reads the target page itself before attempting publication. In the owner-only scratch run, `/designs` dispatched the publisher with the candidate build `b63dc645792481cd`. The publisher read and published in its own session without force, producing version `1796577218-2a2d`. The mod displayed `published, checked` and wrote a receipt for build `b63dc645792481cd` at `2026-12-06T17:13:41.826Z`. This verifies the actual native mod publish and validation path independently of the shared Editor candidate.

## Final hosted two-account confirmation

Both accounts served build `ae8c47e193d096e7` on contract 0.2.103 at provider version `1796578193-9525`. The invited Editor saved Phase 2 and the owner saw it in about 0.6 seconds without reload. In two competing writes to the same phase field, reversing submission order, both tabs displayed the same saved phase in about 3.8 and 4.3 seconds without reload. Neither timing nor win order is guaranteed by these trials. Viewer and Commenter saw disabled phase controls and **View only** as soon as the panel settled. Editor access and roadmap Phase 1 were restored. See [the final retest](final-two-account-retest.json).
