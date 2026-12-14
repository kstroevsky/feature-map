# ADR 0001 — Claude Artifact runtime verification

- Status — **Accepted. Phase 0 approved by kstroevsky on 2026-12-08 with the native first-release scope.**
- Date — 2026-12-04
- Plan — `docs/modernization/plan.md` §7.4 and C1–C12

## Context

The existing page uses `window.claude.use()` for shared database, identity, inference and comments. The plugin also uses agent-side Artifact access. These two surfaces can differ across Claude environments, and local mocks cannot establish actual hosted behavior.

## Decision

Keep the current page API, published file layout, G6 5.1.1, and agent workflows during the migration. Isolate future implementations behind capability-detected ports after a scratch-host test establishes their real behavior. Preserve the legacy 0.11.0 panel as a compatibility reference.

On 2026-12-08, the first-release disposition selected the verified native Claude Code `Artifact` and `ArtifactData` provider. The separate `claude-artifacts` MCP driver is deferred for this release. Reopen its capability discovery, list/read/publish/fold checks, and `$.tool.call()` reachability when a testable provider becomes available. The [Phase 0 review packet](../modernization/evidence/phase-0-baseline-20261206/README.md) records the disposition and outstanding independent approval.

## 2026-12-06 hosted scratch run

The signed-in Chrome extension reached Claude. The current build ran under contract 0.2.103 and the original 0.11.0 build ran under explicitly requested contract 0.2.100. The browser independently verified the served build ID and opened the same board walkthrough on both builds. A separate 0.2.103 synthetic probe exercised native database writes, snapshots, workers and local storage. Claude web exercised exact companion-file publication and readback and verified that a scratch database record survived a version edit. See the [run report and coverage](../modernization/evidence/claude-artifact/20261206T094943Z-22f3fcd/README.md).

The run does not close the Phase 0 review gate. Each matrix row retains the parts still missing.

## 2026-12-06 local code follow-up

The hosted 0.2.103 diagnostic returned a `null` write capability for all invited roles. Only the invited Editor had `canEdit() === true`. A saved owner update was absent from the invited account’s collection subscription and present in a direct document read. The panel now accepts explicit Editor permission with a `null` capability and refreshes invited sessions through serialized collection reads where supported. Explicit denial and failed capability checks still leave controls read-only. On the approved hosted fix, the invited Editor saved and two concurrent two-account trials converged without reloading.

The snapshot handler now preserves locally queued documents when collection-level `hasPendingWrites` is true and still applies unrelated document changes from the same collection snapshot. After an affected write queue settles, `doc.get()` reconciles the current saved document. A two-browser-context regression test verifies both editors converge on the same committed value. This is fake-host coverage. The updated panel still needs a live cross-account retest on contract 0.2.103.

## Compatibility matrix

| Check | Contract/runtime | Current result | Fallback if unsupported |
|---|---|---|---|
| Inline module scripts, imports, fonts, G6 SRI | Claude contract 0.2.100 and current | React, hosted panel/board smoke, fonts, and pinned G6 observed. The same CLI C1 bundle rendered 97 features on both contracts. Matched hosted median time to the visible count was 1,027 ms (0.11.0) versus 884 ms (C1), including driver overhead. | Inline classic scripts and CSS |
| Database get/set/update merge semantics | Both contracts, two viewers | Both contracts verified set replacement, nested object merge, and a literal dotted key. The 0.2.100 same-session race resolved to the second submitted value and preserved disjoint changes. | Existing `set` plus conflict detection |
| Snapshot pending writes and cache metadata | Both contracts, two viewers | Native snapshot metadata and cross-account sync observed. The fixed 0.2.103 panel converged in two same-field write trials without reloading. Offline recovery remains open. | Keep pending projection separate and read back affected documents |
| User ID, write rights, profiles | Owner, editor, commenter, viewer | Fixed 0.2.103 panel verified with Owner, invited Editor, Commenter, and Viewer. Editor saved and restricted roles started read-only. | Read-only panel and explicit denied-state UX |
| `sample` streaming, JSON, tools, abort | Both contracts | 0.2.100 verified consent, one onText delta and final response, JSON schema, a page tool, quick tier and cancellation. Multi-chunk delivery, 0.2.103 calls and consent denial are open. | Existing inference calls and graceful disable |
| `comments` anchor, composer, handoff | Both contracts | 0.2.100 anchorFor/openComposer succeeded, and the private host thread received a Claude reply. Direct sendToClaude returned Sent and saved the scratch request on 0.2.103. The native CLI read back the matching reply on the resolved scratch thread. The handling session was not identified. | Preserve current comment entry points |
| `canSendToClaude` outside user gesture | Both contracts | Returned available during render and on a click in both owner probes. | User-initiated send action |
| Adjacent JS chunks, dynamic import, workers | Both contracts | Adjacent module and worker, classic blob worker and module blob worker passed on both contracts. | Self-contained inline bundle |
| `srcdoc` access to parent host | Both contracts | Owned same-origin frame saw the capability function. An opaque-origin sandbox blocked property access. | Origin isolation or message-only preview |
| Document/collection size, quota, rate limits | Both contracts | Up to 64 KiB round-tripped. Provider docs report 256 KiB/document and 25,000 documents/Artifact. Quota and rate ceilings were not exercised. | Smaller additive documents, queue and backoff |
| Built-in Artifact and ArtifactData operations | Agent environment with built-in tools | Native mod read, publish, and read-back verification passed on the owner-only scratch Artifact after the publisher read the target in its own session. | Legacy workflows where available |
| `claude-artifacts` MCP and `$.tool.call()` | Agent environment with MCP | Blocked on local provider availability. Claude web tool access exercised separately. | Delegate to agent with tool access |
| Old/new panel PM data round trip and fold | Scratch Artifact, 0.11.0 + new page | Two-way hosted phase round trip and both local fold implementations verified. Other mutations and React open. | Only additive fields until a migration is approved |
| Publication preserves database and file hashes | Scratch Artifact | 0.2.103 scratch record survived edit. Current page build ID and all companion hashes matched. One real PM phase survived both panel swaps. Broader PM and cross-session cases open. | Restore previous publish and verify hashes |

## Local evidence and limits

### 2026-12-05 page host boundary

The legacy panel now acquires the database, user, inference, and comment services through `apps/panel/src/platform/hosts/claude.ts`. Its classic-script bundle is generated as `tool/panel/fm-host.js` and inlined in built Artifacts. The same port is injected by development and browser tests through `FeatureMapPanel.connectWith()`, without assigning a synthetic `window.claude` global. The page no longer accesses `window.claude` directly.

The database port forwards collection subscriptions and document operations while retaining native snapshot metadata and errors. The local adapter tests cover snapshots, method binding, writes, reads, native errors, optional services, inference streaming, and comments. The page still owns optimistic writes and conflict resolution. Local adapter tests do not establish host semantics. The hosted observations and remaining gaps are recorded in the compatibility matrix above, and unverified behaviors must be checked with scratch Artifacts before changing persistence behavior or permission fallbacks.

### 2026-12-14 host capability validation

The Claude adapter now accepts an identity service only when both `id()` and `can()` are callable. This matches the observed 0.2.103 contract. The permission method was callable for the tested roles, returning `true` for Owner and `null` for invited Editor, Commenter, and Viewer. `canEdit()` distinguished the invited Editor. The panel grants write controls only for an explicit Owner or Editor result, including the observed `null` plus Editor case. A missing method, explicit denial, rejected permission check, or incomplete role evidence leaves the panel read-only. The provider remains authoritative for each write.

Optional `document.get()`, `document.update()`, `collection.get()`, `user.profiles()`, and `comments.openComposer()` methods are exposed only when the native property is a function. Missing profile lookup does not invalidate an otherwise complete identity service. Failures in optional inference and comment services remain independent of database availability. Unit and browser-integration regressions cover malformed optional properties, profileless identities, independent capability failures, and the Owner/Editor/read-only permission cases.

The committed 0.11.0-derived browser tests exercise fake collection snapshots, write/error states, and UI functionality. They are **simulations**, not claims about the Claude host. Compatibility must be checked with a scratch Artifact created from a copy of Psyght's public build data. Do not edit the live Psyght Artifact or source designs.

### 2026-12-05 local provider discovery

The local Claude Code CLI is version 2.1.337 and reports an authenticated Claude.ai session. Its MCP registry reports `codegraph` as connected and has no `claude-artifacts` server configured. The Browser connector retry from Codex desktop returned `Browser access requires the originating browser context. Open ChatGPT in the browser with the connected extension and try again.` The existing Chrome profile showed the local `Acme Feature Map` preview and a `https://claude.ai/` tab whose title remained `Just a moment...` after 15 seconds. CLI authentication does not establish access to a hosted Artifact page session. No scratch Artifact was created, and no hosted compatibility-matrix row is marked verified.

### 2026-12-05 disposable build preparation

A disposable copy of Psyght's local public build data was built with the current `tool/bind.mjs` and `tool/panel/panel.html`. The copy contains 97 feature records, including one quality requirement, eight flows, 21 screens, and 12 boards. The build reports 87 of 96 product features bound, 67 walkthroughs, and 251 bindings. Its project URL is blank and its storage key is unique, so the generated page cannot target the live map URL or reuse its local UI state. The scratch build ID is `b0da7efed715ee0c`.

The scratch project's `doctor` and `check` commands passed. `render-check` passed all seven generated board files. The page SHA-256 is `01209ee2a9b4ba40fd9fbd28dcdbac7104803b12fcff6b41296eddd7df6b1f58`. The asset SHA-256 values are `908a129c59b3f60a37c469aedef0f1dc51178bd77a76e21c7450bc8fa51ca93e` for `boards/application-iii.json`, `3df781c16af4ed224035dcc3247673f7b2988b5bde1b4c95a4a5966c3fd18ef4` for `boards/prototype.json`, and `c60c49083997f51a592df118c0068475337afd20b8cfd8e1cd9d5eb0c7e254f6` for `dc-runtime.js`. Both source repositories remained clean. This is local packaging evidence only. Hosted publication and every hosted compatibility check remain pending.

## Exit conditions

Record tested Claude contract version, date, user role, test inputs, observed outputs, and errors for each row above. Demonstrate data exchange with the 0.11.0 panel and `bind.mjs fold` before changing the production persistence mechanism. Phase 2 migration is gated on review of these findings, per the plan. That review was accepted on 2026-12-08 (see the [Phase 0 review packet](../modernization/evidence/phase-0-baseline-20261206/README.md)).
