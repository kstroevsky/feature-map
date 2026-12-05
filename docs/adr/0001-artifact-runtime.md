# ADR 0001 — Claude Artifact runtime verification

- Status — **Pending hosted compatibility verification**
- Date — 2026-12-04
- Plan — `docs/modernization/plan.md` §7.4 and C1–C12

## Context

The existing page uses `window.claude.use()` for shared database, identity, inference and comments. The plugin also uses agent-side Artifact access. These two surfaces can differ across Claude environments, and local mocks cannot establish actual hosted behavior.

## Decision

Keep the current page API, published file layout, G6 5.1.1, and agent workflows during the migration. Isolate future implementations behind capability-detected ports after a scratch-host test establishes their real behavior. Preserve the legacy 0.11.0 panel as a compatibility reference.

## Compatibility matrix (awaiting scratch Artifacts)

| Check | Contract/runtime | Current result | Fallback if unsupported |
|---|---|---|---|
| Inline module scripts, imports, fonts, G6 SRI | Claude contract 0.2.100 and current | Unverified | Inline classic scripts and CSS |
| Database get/set/update merge semantics | Both contracts, two viewers | Unverified | Existing `set` plus conflict detection |
| Snapshot pending writes and cache metadata | Both contracts, two viewers | Unverified | Keep pending projection separate |
| User ID, write rights, profiles | Owner, editor, commenter, viewer | Unverified | Read-only panel and explicit denied-state UX |
| `sample` streaming, JSON, tools, abort | Both contracts | Unverified | Existing inference calls and graceful disable |
| `comments` anchor, composer, handoff | Both contracts | Unverified | Preserve current comment entry points |
| `canSendToClaude` outside user gesture | Both contracts | Unverified | User-initiated send action |
| Adjacent JS chunks, dynamic import, workers | Both contracts | Unverified | Self-contained inline bundle |
| `srcdoc` access to parent host | Both contracts | Unverified | Origin isolation or message-only preview |
| Document/collection size, quota, rate limits | Both contracts | Unverified | Smaller additive documents, queue and backoff |
| Built-in Artifact and ArtifactData operations | Agent environment with built-in tools | Unverified | Legacy workflows where available |
| `claude-artifacts` MCP and `$.tool.call()` | Agent environment with MCP | Unverified | Delegate to agent with tool access |
| Old/new panel PM data round trip and fold | Scratch Artifact, 0.11.0 + new page | Unverified | Only additive fields until a migration is approved |
| Publication preserves database and file hashes | Scratch Artifact | Unverified | Restore previous publish and verify hashes |

## Local evidence and limits

### 2026-12-05 page host boundary

The legacy panel now acquires the database, user, inference, and comment services through `apps/panel/src/platform/hosts/claude.ts`. Its classic-script bundle is generated as `tool/panel/fm-host.js` and inlined in built Artifacts. The same port is injected by development and browser tests through `FeatureMapPanel.connectWith()`, without assigning a synthetic `window.claude` global. The page no longer accesses `window.claude` directly.

The database port forwards collection subscriptions and document operations while retaining native snapshot metadata and errors. The local adapter tests cover snapshots, method binding, writes, reads, native errors, optional services, inference streaming, and comments. The page still owns optimistic writes and conflict resolution. All hosted runtime semantics in the compatibility matrix remain unverified and must be checked with scratch Artifacts before normalizing persistence behavior or changing permission fallbacks.

The committed 0.11.0-derived browser tests exercise fake collection snapshots, write/error states, and UI functionality. They are **simulations**, not claims about the Claude host. Compatibility must be checked with a scratch Artifact created from a copy of Psyght's public build data. Do not edit the live Psyght Artifact or source designs.

### 2026-12-05 local provider discovery

The local Claude Code CLI is version 2.1.337 and reports an authenticated Claude.ai session. Its MCP registry reports `codegraph` as connected and has no `claude-artifacts` server configured. The Browser connector retry from Codex desktop returned `Browser access requires the originating browser context. Open ChatGPT in the browser with the connected extension and try again.` The existing Chrome profile showed the local `Acme Feature Map` preview and a `https://claude.ai/` tab whose title remained `Just a moment...` after 15 seconds. CLI authentication does not establish access to a hosted Artifact page session. No scratch Artifact was created, and no hosted compatibility-matrix row is marked verified.

### 2026-12-05 disposable build preparation

A disposable copy of Psyght's local public build data was built with the current `tool/bind.mjs` and `tool/panel/panel.html`. The copy contains 97 feature records, including one quality requirement, eight flows, 21 screens, and 12 boards. The build reports 87 of 96 product features bound, 67 walkthroughs, and 251 bindings. Its project URL is blank and its storage key is unique, so the generated page cannot target the live map URL or reuse its local UI state. The scratch build ID is `b0da7efed715ee0c`.

The scratch project's `doctor` and `check` commands passed. `render-check` passed all seven generated board files. The page SHA-256 is `01209ee2a9b4ba40fd9fbd28dcdbac7104803b12fcff6b41296eddd7df6b1f58`. The asset SHA-256 values are `908a129c59b3f60a37c469aedef0f1dc51178bd77a76e21c7450bc8fa51ca93e` for `boards/application-iii.json`, `3df781c16af4ed224035dcc3247673f7b2988b5bde1b4c95a4a5966c3fd18ef4` for `boards/prototype.json`, and `c60c49083997f51a592df118c0068475337afd20b8cfd8e1cd9d5eb0c7e254f6` for `dc-runtime.js`. Both source repositories remained clean. This is local packaging evidence only. Hosted publication and every hosted compatibility check remain pending.

## Exit conditions

Record tested Claude contract version, date, user role, test inputs, observed outputs, and errors for each row above. Demonstrate data exchange with the 0.11.0 panel and `bind.mjs fold` before changing the production persistence mechanism. Phase 2 migration is gated on review of these findings, per the plan.
