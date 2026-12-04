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

The committed 0.11.0-derived browser tests exercise fake collection snapshots, write/error states, and UI functionality. They are **simulations**, not claims about the Claude host. Compatibility must be checked with a scratch Artifact created from a copy of Psyght's public build data. Do not edit the live Psyght Artifact or source designs.

## Exit conditions

Record tested Claude contract version, date, user role, test inputs, observed outputs, and errors for each row above. Demonstrate data exchange with the 0.11.0 panel and `bind.mjs fold` before changing the production persistence mechanism. Phase 2 migration is gated on review of these findings, per the plan.
