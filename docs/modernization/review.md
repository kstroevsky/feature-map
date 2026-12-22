# Review of the modernization plan

This review compares Revision 1 of the plan, kept unchanged in [plan-revision-1.md](plan-revision-1.md), with the code at `5cf2831` (tool 0.11.0), the live Psyght map and the decisions from the "Map fit, minimap, and commit" work. The corrected plan is [plan.md](plan.md) (Revision 2).

## In short

The plan points the right way. It keeps one app for three environments, hides the Claude runtime behind adapters, keeps Claude in the product, adds contracts and tests first, and never runs a big-bang rewrite. As written, though, it would break the app in several places:

- It builds a second application beside the panel and switches over at the end. That is a big-bang cutover under another name.
- It does not name the interfaces that projects, published maps and the mod depend on: the page template, the PM database, routes, viewer storage and the test hook.
- It calls the page's `window.claude.use` API "legacy". It is the current API. The Claude surface most at risk is on the agent side, which the plan does not cover.
- It sends task status back through comments, which a page cannot read.
- It names agent tools with dots, which the Claude API rejects.
- It would drop the fixes and decisions of tools 0.10.0 and 0.11.0, including the G6 5.1.1 workarounds and the version pin.

Revision 2 fixes each of these by editing the original plan, not by rewriting it. It also adds sections 2.3 (contracts), 2.4 (behaviors to carry over) and 15.4 (build hardening), and turns the roadmap into a strangler migration with a release gate after every phase.

## Findings

Severity:
- **Breaks**: the original plan, followed as written, breaks projects, published maps, the mod or the tests.
- **Major**: it loses data or a decision, or costs a lot of rework.
- **Minor**: it is inaccurate or adds weight for nothing.

"Original" points to sections of [plan-revision-1.md](plan-revision-1.md). "Fixed in" points to [plan.md](plan.md).

### Would break the app

| ID | Problem | Evidence | Fixed in |
|---|---|---|---|
| F-01 | The roadmap builds a new application beside the old one and switches over in Phase 10, keeping the old one "as a temporary rollback option". The Phase 3 exit, "All product-changing operations go through the command layer", cannot be met while the old interface still does the writing. | Original §16, Phases 3 and 10 | §16: a strangler migration. Shared logic first (FMCore inside the legacy panel), then stores and the write path, then views as islands, the workspace last, and the shell flip only after parity. Every phase ships as a normal tool release and passes a release gate. |
| F-02 | The compiled application has to stay a **template** that `bind.mjs build` fills for each project. The original plan has it build its own self-contained bundle. That would break the build in every project and the vendored copy. | `tool/lib/build.mjs` 280–351 (markers, globals, `@inline` relative to the template, build id at 345); `config.json` `page` = `../tools/feature-bind/panel/panel.html` | §2.3 C1; §15.1: a generated, committed template, rebuilt byte for byte in CI |
| F-03 | The PM database is not named as a contract. Command names and models invent new fields: `feature.approve`, `setPriority`, `moveToPhase`, and Must/Should/Could/Won't as the priority scale. Published maps, `fold` and `snapshot.json` all read the existing fields, and every project configures its own scales. | `panel.html` `COL` (1471) and `write()` (5216); `hooks/register.ts` `PM_CALLS` (223); `project.json` `priorities`, `phases`, `statuses` | §2.3 C2 (additive only, documents readable by the 0.11 panel and by `fold`); §5.1 mapping table; §5.2 scales from configuration; §6.2 commands named after the stored fields |
| F-04 | It calls `window.claude.use("db" \| "user" \| "sample" \| "comments")` a set of "legacy APIs". It is the current, documented page contract: the live map runs 0.2.100, and 0.2.101 is current. The plan also treats design sources and publishing as page capabilities, when the tool and the mod do those. | Original §7, Claude Artifact adapter: "Important: … these legacy APIs"; the live map's declaration (db, user with profile, sample, comments) | §7: `PageHost` and `ArtifactPort`, host rules, and a capability table |
| F-05 | The plan does not cover the agent side. The mod calls the built-in `Artifact` and `ArtifactData` tools by name. During this session those tools were withdrawn and replaced by the `claude-artifacts` MCP server, which is exactly the break a decoupling plan has to absorb. | `hooks/register.ts` 61, 147, 151, 331, 336, 343, 397, 435 (calls) and 659 (the `tool.call` guard) | §2.3 C10; §7 agent-side `ArtifactPort`; §7.4 items 10–11 |
| F-06 | Task handoff and status go through anchored comments. A page may call the comment actions only during a user gesture, and it never lists threads, so status cannot come back that way. | Runtime contract: comment actions only during a gesture, and no way to list threads | §8: tasks in a `pmTasks` collection in the database; comments carry outbound handoff only |
| F-07 | Agent tools are named `feature_map.get_feature`, `feature_map.propose_decision` and so on. MCP allows dots (SEP-986), but the Claude API's tool-name pattern `^[a-zA-Z0-9_-]{1,64}$` does not. | Original §8.3 | §8: names without dots, one tool registry feeding the CLI, the page's `sample` tools and an optional MCP server |
| F-08 | Today people sometimes edit the vendored panel inside a project: the 0.11.0 changes were made in Psyght's copy and then moved back. Once the panel is compiled, such an edit would be lost silently, because `vendor()` deletes and recopies the folder without checking. | `tool/lib/setup.mjs` 40–43 | §15.3: develop with `--project`; the upgrade checks a manifest and refuses to overwrite local edits |
| F-09 | The original plan does not list the 0.10/0.11 behaviors, so a rewrite would lose them. They include fading on hover to 0.42 and ghosting to 0.1, `ZMICRO` = 0.744, instant transitions, and the key in the rail. They also include the G6 5.1.1 workarounds: our own aim because `fitView` ignores padding, the wrapped minimap, the SVG territory underlay, our own lasso, and real input for pointer tests. | `panel.html` 3331, 3631, 3640, 3893, 3895; `docs/workspace.md` §3–5, §7, §9 | §2.4, each item a parity test before its code moves; §9.2 renderer interface with camera, `fitBoxes` and layers |
| F-10 | "Exact package versions should be selected … based on the latest stable releases". For G6 that is dangerous: 5.2.1 and 5.3.1 are malicious (MAL-2026-3982). | `panel.html` `G6_URL` and `G6_SRI` (3139–3141) | §2.3 C12; §3 dependency policy (pinned versions, SRI, a minimum release age) |
| F-11 | Translation is a `MutationObserver` that matches whole text nodes. React splits `{n} features` into separate text nodes, so the patterns stop matching in React views. | `tool/panel/i18n/translate.js` 39; `build.mjs` 336 inlines it | §2.3 C7; Phase 4: render-time `t()` over the same dictionaries; Phase 8 removes the observer and keeps the file |
| F-12 | The 41 page tests depend on `window.FeatureMapPanel` and the `data-fkey` hooks (set in about 100 places). The plan writes new tests in a new location, so the existing tests would not check the new build. | `panel.html` 5464; `tool/test/ui.test.mjs` | §2.3 C6; §14: the same tests run against both builds, plus golden files and screenshots |

### Major

| ID | Problem | Evidence | Fixed in |
|---|---|---|---|
| F-13 | When a write fails as `unavailable`, the retry calls `write(kind, id, {})`. That writes whatever is in memory at the time. A snapshot may have replaced the whole collection in the meantime, so the change can be lost while the map shows "Saved", and `pmLog` gets an empty entry. | `panel.html` 5220, 5228, 5235, 5279 | §10.2, Phase 3: retry the original operation, with a test |
| F-14 | Every write sends the whole document with `set`. When two people change different fields of one feature, only the last writer's fields survive. | `panel.html` 5220 and 5228 | §10.2: write only the patch with `update`, once Phase 0 confirms that `update` merges fields |
| F-15 | The plan promises revision checks and conflict detection, but the host offers no transactions or compare-and-swap. | Runtime contract (`db`) | §10.2: promise only what the host supports; detect conflicts afterwards from `by` and `at` |
| F-16 | Undo writes `before` back without checking that nobody changed the document since. | `panel.html` 3257–3262 | §6.2: undo checks the current value first |
| F-17 | The build escapes only `</script` when it puts project data into the page. The runtime contract asks for every `<` to be escaped. | `build.mjs` 322–326 | §15.4: escape `<` as `<` in the JSON payloads, with a test. Raw older scripts and the trusted project HTML are left as they are and documented as trusted. |
| F-18 | Moving the board previews into sandboxed frames during the migration would mean rewriting `viewer.js` (1,079 lines), because the viewer measures and clicks into same-origin frames. | Original §11.1; `tool/viewer.js` | §11.1: measure the risk first (§7.4 item 7), add cheap hardening early, isolate the frames in Phase 10 |
| F-19 | The repository layout is split too finely: top-level `adapters/` and `integrations/`, separate `domain`, `application` and `graph-core` packages, and a top-level `tests/`. It duplicates folders and moves the page tests away from the tool. | Original §4 | §4: `apps/panel` (with `legacy/`, `islands/`, `platform/hosts`), packages `contracts`, `core` and `fixtures`, and the generated template |
| F-20 | "Migrate `tool/lib/` to TypeScript" adds a build step to code that every project runs from its vendored copy. | Original §2.1 | §2.1: type checking through JSDoc and Node's type stripping (default since 22.18), with no build step |
| F-21 | The original plan names no performance baseline or page budget. Today's page is 636 KB before compression. | Psyght `feature-map/dist/index.html` | §13: measure 0.11 first; a regression against that baseline blocks a release |
| F-22 | Proposals get a new pipeline, although one already exists: `plan/` drafts, then triage, then `fold`. | `tool/lib/layout.mjs`; the project's `plan/` folder | §8: proposals reuse `plan/` → triage → `fold` |

### Minor

| ID | Problem | Evidence | Fixed in |
|---|---|---|---|
| F-23 | The plan says `tool/runtime/` holds "verified runtime versions". It holds the Claude Design board runtime; G6 comes from jsDelivr. | `tool/runtime/` | §2.1 |
| F-24 | The project layout in §2.2 does not match a real project. Schemas live in the vendored tool, and the data files point to them through `$schema`. | Psyght `feature-map/` | §2.2 |
| F-25 | Out-of-date stack facts. Vite 8 has used Rolldown as its only bundler since March 2026. Base UI 1.x is published as `@base-ui/react`. Several libraries have no present need. | Sources below | §3, with libraries deferred until an ADR asks for them |
| F-26 | The original plan does not say which screens it targets. The workspace is designed for 1280 px and wider, and there are fallbacks below 900 px and 880 px. | `panel.html` 254, 947, 5439 | §1.1, §12 |
| F-27 | The `--e-*` emotion colours are defined but never used. | `panel.html` 17–18; there is no `var(--e-` | §12: drop them, don't port them |
| F-28 | `PM.canWrite` is `can !== false`, then set to read-only on `invalid_argument` or `revoked`. A capability check alone does not capture that. | `panel.html` 5233, 5269, 5288 | §7.2 |
| F-29 | Changing the rule that turns an approval "outdated" changes product behavior in the middle of a migration. | Original §5.2 | §5: moved to the backlog after parity |
| F-30 | Two instruction files would drift apart. | Original §8.4 | §8.4: `CLAUDE.md` imports `@AGENTS.md` |

## What stays as it was

These parts are unchanged or only extended, never weakened:
- the vision;
- the single-application, three-environment decision;
- adapters and capability detection;
- the explicit statement that Claude is a release gate;
- the test pyramid;
- operation logging;
- section 19.

In the roadmap the content of every original phase is kept but reordered. Each phase appears in the change register below.

## Change register

Lines added and removed per section, measured between Revision 1 (1,626 lines) and Revision 2 (1,671 lines):

| Section | Revision 1 | Revision 2 | Added | Removed |
|---|---|---|---|---|
| 1 Vision and principles | 63 | 71 | 20 | 12 |
| 2 What exists (with new 2.3 and 2.4) | 64 | 108 | 69 | 25 |
| 3 Technology stack | 45 | 56 | 37 | 26 |
| 4 Repository structure | 132 | 50 | 29 | 111 |
| 5 Domain model | 127 | 150 | 37 | 14 |
| 6 State and commands | 71 | 75 | 5 | 1 |
| 7 Claude integration | 137 | 159 | 75 | 53 |
| 8 Agent integration | 107 | 110 | 33 | 30 |
| 9 Graph and rendering | 107 | 122 | 28 | 13 |
| 10 Persistence and concurrency | 89 | 94 | 8 | 3 |
| 11 Preview security | 52 | 54 | 3 | 1 |
| 12 UI and design system | 62 | 66 | 4 | 0 |
| 13 Performance | 41 | 43 | 3 | 1 |
| 14 Testing | 65 | 76 | 14 | 3 |
| 15 Build and packaging (with new 15.4) | 59 | 62 | 15 | 12 |
| 16 Roadmap, opening and release gate | 4 | 18 | 14 | 0 |
| 16 Phases 0–10 | 226 | 159 | 89 | 156 |
| 17 Risks | 26 | 36 | 10 | 0 |
| 18 Definition of done | 59 | 65 | 13 | 7 |
| 19 | 37 | 37 | 0 | 0 |
| 20 Rules | 46 | 52 | 11 | 5 |

Every changed section opens with a **Revision 2** note that says what changed and why. A line-by-line scan of everything Revision 2 removed found items that had been dropped by accident. All of them were put back:
- storage limits;
- `agentTasks` on `PageHost`;
- the context and proposal tools;
- the preview module;
- migrations;
- formatting rules;
- the local-dev exit;
- the optimistic-update and conflict states;
- the provider list;
- "wrap existing Claude functionality";
- graph styling and viewport controls;
- structured results with human approval;
- the screenshot, performance and scratch-artifact steps of the release gate;
- and others.

## My own double-check

I checked my own revision against the code and corrected these points before publishing it:

- **C1.** It now names the template path that projects use and says that `viewer.js`, `viewer.css` and `i18n/translate.js` are inlined from paths relative to the template (`panel.html` 1204–1205, `build.mjs` 318 and 336).
- **C6.** Phase 0 freezes only the fields the tests actually read, not every field of `state`, `ws` and `pm`. The hook count was corrected from "about 110" to "set in about 100 places": `data-fkey` appears 102 times in the source.
- **C7.** The build inlines `translate.js` as well as the dictionary, and `T()` uses `FeatureMapI18n.tr` for canvas text. So Phase 8 removes only the observer and keeps the file.
- **The build-id step in the release gate was wrong.** It said "an unchanged build id when nothing visible changed", but the id changes with every template change. It is now a determinism check: building Psyght twice gives the same id.
- **§15.4 escaping.** It now applies only to the JSON payloads. The raw older scripts `project.js` and `pm-data.js` are code and keep only the `</script` escape.
- **Line number.** `setup.mjs` lines 39–43 corrected to 40–43.
- **§7.4 item 11.** I added the question of whether the mod can call an MCP tool through `$.tool.call`.

## Open questions for Phase 0

These cannot be settled by reading code. Phase 0's compatibility spike (§7.4) answers them on a scratch artifact, never on the live map:

1. Does `db.update` merge fields? F-14 depends on it.
2. Does a snapshot include this viewer's pending writes? F-13 is worse if it does not.
3. Can the mod call an MCP tool through `$.tool.call`? This decides how F-05 is fixed.
4. May `canSendToClaude` run outside a gesture? The panel calls it during render.
5. Can a script in a `srcdoc` board reach `parent.claude.use`? This sizes F-18.
6. What are the limits on document size, collection size and rate?

## How this was checked

- **Original plan.** [plan-revision-1.md](plan-revision-1.md) is the text as pasted, sha256 `a0ada03af7034e9fc8ae021ef2fe2855e7d3e1d63a619b7526085aea147b74ee`. Revision 2 was made by targeted edits to a copy of it, not by rewriting it.
- **Revision 2.** sha256 `c8e831d4a091539c81dbb78588115dcd0c93838d87750178ebaca468780f2ae1`. Every table has a consistent column count, every code fence is closed, and sections 1–20 and Phases 0–10 are all present in order.
- **Code.** Every file and line reference above was read at `5cf2831`, and CI for "Merge v0.11.0" is green. The test counts of 41 page, 45 tool and 34 plugin tests come from the 0.11.0 run.
- **Live map.** Version 33, build `fe9a89629957f748`, runtime contract 0.2.100. Its capabilities were read from the Artifact declaration.
- **Not verified.** The six open questions above. No code was changed and nothing was committed.

## Sources

- [Announcing Vite 8](https://vite.dev/blog/announcing-vite8)
- [Base UI v1.0.0 release notes](https://base-ui.com/react/overview/releases/v1-0-0)
- [pnpm: supply-chain security](https://pnpm.io/supply-chain-security), [pnpm 10.16 release](https://pnpm.io/blog/releases/10.16)
- [Node.js v22.18.0 release](https://nodejs.org/en/blog/release/v22.18.0)
- [Claude Code plugins reference](https://code.claude.com/docs/en/plugins-reference), [Claude Code MCP](https://code.claude.com/docs/en/mcp)
- [MCP SEP-986: format for tool names](https://modelcontextprotocol.io/seps/986-specify-format-for-tool-names)
