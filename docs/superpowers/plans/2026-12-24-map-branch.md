# The Feature Map on a Branch of Its Own: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One map per project, the same from every branch, that knows which code each "is it built" answer is about.

**Architecture:** The zero-dependency tool (`tool/`) gets one way to read the project at a commit (`code-view`), answers with fingerprints of the code they cite (`answers`), and a map kept on a parentless branch in `.feature-map/` (`tool/lib/map/`). The plugin (`hooks/`) stays thin: it runs the tool's commands and never handles the branch itself. The panel only shows what the build puts on the page.

**Tech Stack:** Node ≥ 22.12, ESM with JSDoc types, Git plumbing through `execFileSync`; TypeScript and Preact in the panel; `node --test`, Vitest, `claude plugin test`.

**Spec:** `docs/superpowers/specs/2026-12-24-map-branch-design.md`

## Global Constraints

- Work in this worktree, on `feature/app-progress`. The main checkout is shared with Codex: do not touch it.
- Commits are local, by the repository's Git user, with `Feature:`, `Fix:`, `Testing:`, `Docs:` subjects and no mention of Claude. A task's test is written first and committed right after its code, in its own `Testing:` commit (`Testing: …` below means "cover" and what the task added); every commit passes the tests. Nothing is pushed, published or merged without the owner's word.
- `tool/` has no dependencies, passes `tsc --checkJs --strict`, and imports nothing from `apps/`, `packages/`, `hooks/`. `hooks/` imports nothing from `tool/`: it runs it. `apps/panel/src/` does not import `tool/`. No circular imports.
- Files stay near 250–300 lines. `tool/lib/` already has 32 files, so everything about the branch goes to `tool/lib/map/`; the copying and the checks of the tool's files already cover subfolders, and `check:legacy-types` gets `tool/lib/map/*.mjs`. New commands go to `tool/lib/map/commands.mjs`, not into `bind.mjs`. A new flag without a value (`--confirm` takes one; `--here`, `--checkout`, `--no-save`, `--drop`, `--trust` do not) is added to the list in `parseArgs`.
- Contracts C1–C12 hold. New fields are optional. No PM collection changes. The designs in Claude are only read.
- `tool/panel/*` is rebuilt with `pnpm build`, never edited. Budgets: page 435,000 raw / 135,000 gzip (now 421,612 / 132,492), islands 139,000 / 41,500 (now 135,552 / 40,441), first load 568,000 / 176,000 (now 557,164 / 172,387).
- A project with its map in its code (`feature-map/`) behaves as today, except for the answer fields and `import.app.ref`.
- From the design, verbatim: branch `feature-map`; folder `.feature-map/`; marker `.feature-map.json`; refs `refs/feature-map/unsaved/<checkout>`; the locks are in repositories of the tool's own, not among the code's refs; **eight** lines on each side of a cited line; never rewrite or delete the branch; push only with `"push": true`, fetch first, never force.
- Every Git call goes through `tool/lib/git.mjs`: it names the folder, sets `core.hooksPath=/dev/null` and `core.fsmonitor=false` (which can name a hook too), drops the variables listed by `git rev-parse --local-env-vars`, and sets `GIT_OPTIONAL_LOCKS=0` and `GIT_TERMINAL_PROMPT=0`. The tool needs Git 2.29 (`worktree repair`) and the tests 2.32 (`GIT_CONFIG_GLOBAL`); the README says so. Everything here was tried on 2.50.1 only.
- New test files are added to `test:cli` in `package.json`. Test repositories do not see the developer's Git settings (`GIT_CONFIG_GLOBAL=/dev/null`, a name and address in the repository's own config).
- **The full check** (last step of Tasks 4, 6, 12 and 17): `pnpm build && pnpm check:template && pnpm check:budget && pnpm typecheck && pnpm check:legacy-types && pnpm lint && pnpm format:check && pnpm check:architecture && pnpm test:unit && pnpm test:cli && pnpm test:cdp && pnpm test:browser && pnpm check:reproducibility && git diff --check && claude plugin validate . && claude plugin test .`

## Decisions this plan adds to the design

The design is silent on these, or needs a small change. Each is pinned by a test.

1. **An answer read on this code beats one carried over, even a newer one** (the design says the newest that holds). Otherwise "missing" recorded on one branch would hide "built" recorded on the branch you are on.
2. **The tool's own logs never stop a save.** If both sides changed `log/*.json`, `decisions/snapshot.json` or `bindings/fixes.json`, the branch's version of that record is taken, as for `FEATURES.md`; the next build or sync writes it again.
3. **A save stops if a changed JSON file does not parse.** After a merge, `doctor` stops it only for problems neither side had before, so one old problem does not block every save.
4. **`branch` puts the tool that runs it on the branch**, not the project's older copy, which could not read the new fields.
5. **The project must be the repository's top folder, with the map's folder directly in it.** Otherwise the paths in the config would change meaning, so `branch` says so and stops.
6. **One plugin sync is one commit.** Its commands run with `--no-save`, then one `save`.
7. **An unknown tool copy** is accepted for this repository with `/designs trust`, kept in local Git config and not on the branch. The plugin checks the copy before every sync, not only at the start: moving forward can replace it.
8. **The map's branch wins over a copy of the map in the code** (the design looks in the code first). Both exist only after `branch` has moved the map, and the old copy must not be synced or published again. With no such branch, nothing changes for a map in the code.
9. **One command at a time in each folder.** In a trial, 20 commands at once lost up to 4 answers: two commands in one folder read the same file, and the second to write it drops the first one's answer. With a lock per folder none was lost in 192.
10. **The page is published only from a folder that is saved and level with its branch.** A folder with a stopped save stays behind, and its build would replace a newer map: today's publishing compares builds but not their age.
11. **The branch has a `.gitattributes` with `* -text`.** Otherwise a person's `core.autocrlf` rewrites line ends, and the design copies are no longer the bytes in Claude.
12. **`branch` names the ignore files of other tools.** Git's exclude list hides `.feature-map/` from Git only: Prettier and ESLint read it when run on the whole project, and Expo's build upload follows `.easignore` instead.
13. **An answer describes the code in front of whoever gives it**, unless `--ref` names a branch. `import.app.ref` decides what the published map reads, not what someone has just looked at.
14. **An automatic check leaves unsaved edits alone.** While the folder has unsaved edits that no sync began, a scheduled or session-start check pulls, builds, saves and publishes nothing, and says why.
15. **Postponed:** the lock between sessions (Task 15) and pushing the map's branch (Task 12). Until then one session at a time syncs a map, and a person pushes.

## Review Focus

1. The map moves forward while its own tool copy is running: the command must restart on the new copy, not mix two versions (Task 10).
2. A checkout with an old `dist/` opens a session: the old build must not be published over a newer map (Task 16).
3. Two commands at once in one folder, as when several agents record answers: every answer is kept (Task 10).
4. A file edited while a save is running: the edit stays, is saved next, and does not clash with that same save (Task 10).
5. File names with spaces, brackets or Cyrillic, which Git quotes by default: read, cited and merged like any other (Tasks 1 and 8).

## Files

| File | Responsibility | Task |
|---|---|---|
| `tool/lib/git.mjs` (new; replaces `app-ref.mjs`) | Run Git safely; find a repository and a commit | 1 |
| `tool/lib/code-view.mjs` (new) | The project's files in the checkout or at a commit | 1, 5 |
| `tool/lib/answers.mjs` (new) | Fingerprints, the three states, choosing and replacing answers. Pure | 2 |
| `tool/lib/answer-record.mjs` (new) | Make an answer from the code it cites; confirm an old one | 3 |
| `apps/panel/src/app/app-answer.ts` (new) | The drawer's sentences about an answer | 4 |
| `tool/lib/map/merge-records.mjs` (new) | Merge one file record by record. Pure | 8 |
| `tool/lib/map/branch.mjs` (new) | Find the branch, check it out, move it forward | 9 |
| `tool/lib/map/save.mjs` (new) | Save, stop, keep and resolve | 10 |
| `tool/lib/map/commands.mjs` (new) | `where`, `save`, `branch`, `lock`; move forward before a command and save after it | 9–16 |
| `tool/lib/map/move.mjs` (new) | Make the branch from a map in the code | 11 |
| `tool/lib/map/remote.mjs` (new) | Join the fetched branch; push | 12 |
| `tool/lib/map/releases.mjs` (new) | Which tool copies are known releases | 13 |
| `hooks/runtime/map.ts` (new) | Open the map's folder; lock; save; reasons not to publish | 14–16 |
| `tool/test/helpers/repo.mjs` (new) | Throwaway repositories, from `project()` in `sources.test.mjs` | 1, 9 |

---

### Task 0: Start from a clean tree

**Files:** the uncommitted `tool/bind.mjs`, `tool/README.md`, `tool/test/sources.test.mjs`, `docs/superpowers/`

- [ ] **Step 1:** Run `node --test tool/test/sources.test.mjs && pnpm check:legacy-types && pnpm format:check`. Expected: 6 pass, no other output.
- [ ] **Step 2:** Commit three slices: `Fix: a look at another branch replaces the project's saved app report` (`bind.mjs`, `README.md`), `Testing: cover a look at other code leaving the report alone`, `Docs: design and plan of the map on its own branch`.

---

## Step 1 of the design: answers know their code

### Task 1: One way to read the project at a commit

**Files:**
- Create: `tool/lib/git.mjs`, `tool/lib/code-view.mjs`, `tool/test/helpers/repo.mjs`, `tool/test/code-view.test.mjs`
- Modify: `tool/lib/app.mjs:1041-1060` (`readApp`), `tool/lib/evidence.mjs:98` and `tool/lib/paths.mjs` (`evidenceRoot` moves to `paths.mjs`, re-exported), `tool/lib/sources.mjs:9`, `tool/lib/types.d.ts`, `tool/test/sources.test.mjs` (use the helper), `package.json`
- Delete: `tool/lib/app-ref.mjs`

**Interfaces — Produces:**

```ts
// git.mjs
git(dir: string, args: string[], o?: { input?: string | Buffer, env?: Record<string, string> }): string   // trimmed
gitBytes(dir, args, o?): Buffer
repositoryOf(folders: string[]): { root: string, paths: string[] } | null      // unchanged
commitOf(root: string, ref: string): string                                    // unchanged
unpackTree(root: string, treeish: string, dest: string, keep?: (f: { path: string, size: number }) => boolean): void
// types.d.ts
interface CodeView {
  root: string;    // the project's folder in the checkout; answers and evidence give paths from here
  dir: string;     // where this view's files are on disk: `root`, or the same folder of the unpacked commit
  commit: string;  // in full; "" outside git
  branch: string;  // "" when there is no name for it
  at(path: string): string;     // an absolute path in the checkout -> the same file in this view
  real(path: string): string;   // the reverse
  read(file: string): string | null;     // by its path from `root`
  changed(files: string[]): boolean;     // uncommitted changes; always false for a commit
  has(commit: string): boolean;          // in this code's history; takes a plain hash
  onABranch(commit: string): boolean;    // held by some branch, local or fetched
}
// code-view.mjs
codeView(cfg: WorkspaceConfig, o?: { ref?: string }): CodeView
SOURCE_EXT, DOC_EXT, CODE_EXT   // moved here from app.mjs and evidence.mjs
// helpers/repo.mjs
project(): { root, put(rel, body), git(...args), commit(message), load(), edit(change), run(...args): string }
```

- [ ] **Step 1: Write the failing tests** in `tool/test/code-view.test.mjs`:

```js
test("a commit is read without touching the checkout, whatever its files are called", () => {
  const p = project();
  p.git("checkout", "-q", "feat/next");
  p.put("app/src/[id]/Экран звука.tsx", "one\n");
  p.put("docs/notes.sql", "select 1\n");
  p.commit("names");
  p.git("checkout", "-q", "main");
  const v = codeView(p.load(), { ref: "feat/next" });
  assert.equal(v.commit, p.git("rev-parse", "feat/next").trim());
  assert.equal(v.read("app/src/[id]/Экран звука.tsx"), "one\n");
  assert.equal(v.read("docs/notes.sql"), "select 1\n"); // not unpacked: read from Git
  assert.equal(v.read("app/src/None.tsx"), null);
  assert.equal(v.real(v.at(path.join(p.root, "app/src/Mixer.tsx"))), path.join(p.root, "app/src/Mixer.tsx"));
  assert.equal(p.git("status", "--porcelain"), "");
});
test("links in a commit are left out: they could point outside the folder", () => {
  // a symlink app/src/out -> /etc committed on feat/next
  assert.equal(fs.existsSync(codeView(p.load(), { ref: "feat/next" }).at(path.join(p.root, "app/src/out"))), false);
});
test("history: held here, held elsewhere, gone after a squash", () => {
  const next = p.git("rev-parse", "feat/next").trim();
  const v = codeView(p.load());
  assert.deepEqual([v.has(next), v.onABranch(next)], [false, true]);
  p.git("branch", "-D", "feat/next");
  assert.deepEqual([codeView(p.load()).has(next), codeView(p.load()).onABranch(next)], [false, false]);
  assert.equal(codeView(p.load()).has("0".repeat(40)), false); // not an error, nor is a clone made with --depth 1
  assert.equal(codeView(shallow.load()).has(firstCommit), false);
});
test("started inside a hook of another checkout, it still reads its own repository", () => {
  // env GIT_DIR, GIT_INDEX_FILE and GIT_WORK_TREE point at a second repository
  assert.equal(codeView(p.load()).commit, p.git("rev-parse", "HEAD").trim());
});
test("outside git there is no commit, and files are still read", () => {
  assert.deepEqual([v.commit, v.branch, v.read("app/src/Mixer.tsx") !== null], ["", "", true]);
});
```

- [ ] **Step 2:** Run `node --test tool/test/code-view.test.mjs`. Expected: FAIL, `Cannot find module …/code-view.mjs`.
- [ ] **Step 3: Implement.**
  - `unpackTree`: `ls-tree -r -l -z --full-tree`, keep modes `100644` and `100755` only; then `read-tree` into a temporary `GIT_INDEX_FILE` and `checkout-index -z --stdin --prefix=<dest>/` with `-c filter.lfs.smudge= -c filter.lfs.required=false`. (Tried on Spokodrums: 792 files, 8.6 MB, 0.2 s.)
  - `codeView` with `ref` unpacks into `<cache>/ref/<sha 12>-<hash of the kept folders>/`, through a `.part-<pid>` folder and a rename; it keeps the three newest and removes older ones. Kept: files up to 2 MB with a known extension, and everything under `import.app.code`. The two error messages of `codeAt` stay word for word.
  - `has` and `onABranch` use one `rev-list <commit>` and one `rev-list --branches --remotes` as sets, made on first use.
- [ ] **Step 4:** Run `node --test tool/test/code-view.test.mjs tool/test/sources.test.mjs tool/test/app.test.mjs tool/test/evidence.test.mjs && pnpm check:legacy-types && pnpm check:architecture`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: read a project's files at any commit through one module`, then `Testing: …`.

### Task 2: Fingerprints and the three states

**Files:**
- Create: `tool/lib/answers.mjs`, `tool/test/answers.test.mjs`
- Modify: `tool/lib/types.d.ts`, `tool/schemas/app.schema.json`, `package.json`

**Interfaces — Consumes:** `CodeView` (Task 1), `shortHash` (`fingerprint.mjs`). **Produces:**

```ts
interface AppVerdict {            // moves from app.mjs to types.d.ts
  state: "in" | "partial" | "missing" | "removed"; note?: string; files?: string[]; by?: string; at?: string;
  commit?: string;                // 40 hex, "+" added when the cited files had uncommitted changes
  code?: Record<string, string>;  // cited place -> fingerprint
  match?: "none" | "mention" | "code" | "ui";
  also?: AppVerdict[];            // newest first; no `also` inside
}
type Why = "around" | "gone" | "file" | "stronger" | "uncited";
interface Standing { state: "here" | "carried" | "again"; why?: Why; files: string[] }  // files: places with today's line numbers
citedPlace(text: string): { ref: string, path: string, line: number }        // line 0: the whole file
printOf(text: string, line: number): string                                  // RangeError outside the file
comparePrint(print: string, text: string | null, line: number): { holds: boolean, line: number, why?: Why }
standingOf(answer: AppVerdict, o: { auto: string, view: CodeView }): Standing
pickAnswer(answer: AppVerdict, o: { auto: string, view: CodeView }): { answer: AppVerdict, standing: Standing | null }
replaceAnswer(previous: AppVerdict | undefined, next: AppVerdict, view: CodeView): AppVerdict
WHY_TEXT: Record<Why, string>
```

- [ ] **Step 1: Write the failing tests** (`view` is a small literal object: `read` from a map, `has` and `onABranch` from sets):

```js
test("a cited place: branch, path and line", () => {
  assert.deepEqual(citedPlace("src/a.ts:12"), { ref: "", path: "src/a.ts", line: 12 });
  assert.deepEqual(citedPlace("feat/x:src/a.ts:12"), { ref: "feat/x", path: "src/a.ts", line: 12 });
  assert.deepEqual(citedPlace("docs/a.md"), { ref: "", path: "docs/a.md", line: 0 });
});
test("eight lines on each side decide; spaces and lines added above do not", () => {
  const file = lines(1, 40);                       // "l1" … "l40"
  const print = printOf(file, 20);
  assert.deepEqual(comparePrint(print, "new\nnew\n" + file.replaceAll("l", "  l"), 20), { holds: true, line: 22 });
  assert.equal(comparePrint(print, file.replace("l12\n", "changed\n"), 20).why, "around"); // 8 above
  assert.equal(comparePrint(print, file.replace("l11\n", "changed\n"), 20).holds, true);   // 9 above
  assert.equal(comparePrint(print, file.replace("l20\n", ""), 20).why, "gone");
  assert.equal(comparePrint(print, null, 20).why, "file");
});
test("a line near the start or the end of a file, and one that repeats", () => {
  assert.deepEqual(comparePrint(printOf("a\nb\nc\n", 1), "x\ny\na\nb\nc\nz\n", 1), { holds: true, line: 3 });
  const twice = lines(1, 12) + "}\n" + lines(20, 40) + "}\n" + lines(50, 60);
  assert.deepEqual(comparePrint(printOf(twice, 13), "new\n" + twice, 13), { holds: true, line: 14 });
  assert.throws(() => printOf("a\n", 5), RangeError);
});
test("the three states", () => {
  const at = (commit, text) => standingOf({ state: "in", files: ["a.ts:20"], code, commit }, { auto: "none", view: viewOf(text) }).state;
  assert.deepEqual([at(A, same), at(A + "+", same), at(B, same), at(GONE, same), at(A, changed)], ["here", "here", "carried", "carried", "again"]);
});
test("'not built' holds until the check finds more than it did, or until the code it cites changes", () => {
  const no = { state: "missing", match: "mention", commit: A };
  assert.equal(standingOf(no, { auto: "mention", view }).state, "here");
  assert.equal(standingOf(no, { auto: "code", view }).why, "stronger");
});
test("'built' that cites nothing holds only where it was read", () => {
  assert.equal(standingOf({ state: "in", commit: B }, { auto: "none", view }).why, "uncited");
});
test("two branches disagree: the answer read on this code wins over a newer one carried over", () => {
  const built = { state: "in", files: ["a.ts:1"], code, commit: A, at: "2026-12-01" };
  const both = { state: "missing", match: "none", commit: B, at: "2026-12-20", also: [built] };
  assert.equal(pickAnswer(both, { auto: "none", view: onA }).answer.state, "in");
  assert.equal(pickAnswer(both, { auto: "none", view: onB }).answer.state, "missing");
});
test("a new answer replaces the one of this history or of no branch, and stands beside another branch's", () => {
  assert.equal(replaceAnswer(fromHere, next, view).also, undefined);
  assert.equal(replaceAnswer(fromNoBranch, next, view).also, undefined);
  assert.equal(replaceAnswer(older, next, view).also, undefined);            // no `commit`
  assert.deepEqual(replaceAnswer(elsewhere, next, view).also, [elsewhere]);
});
test("an older answer without the new fields is used as before", () => {
  assert.equal(pickAnswer({ state: "in", files: ["a.ts:1"] }, { auto: "none", view }).standing, null);
});
```

- [ ] **Step 2:** Run `node --test tool/test/answers.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** A line is compared as `replace(/\s+/g, " ").trim()`. A fingerprint is `<lines>.<near>.<own>`: the number of lines in the window (17, fewer at the start or end of a file), the hash of the window, the hash of the line; a whole file is one hash. Hashes are `shortHash`. `comparePrint` looks for the window anywhere in the file and takes the match nearest the old line. The branch in a cited place says where it was read; it is always compared with the same path in this view. An answer whose `code` lacks a cited place is `again` / `around`. Outside git, a match is `here`. The `+` of a commit is dropped before the history is asked. `missing` and `removed` count as "not built", `in` and `partial` as "built". Add the four fields to `app.schema.json` as optional (`also` items: the same object without `also`).
- [ ] **Step 4:** Run the test and `pnpm check:legacy-types`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: tell whether the code an answer cites is still the same`, then `Testing: …`.

### Task 3: Recording, confirming and using answers

**Files:**
- Create: `tool/lib/answer-record.mjs`
- Modify: `tool/lib/app.mjs:146` (`writeVerdict`), `:1181-1430` (`gatherApp`), `:1520` (`pageApp`), `tool/bind.mjs:282` (flags), `:1384-1411`, `:1590`, `:1633-1655`, `tool/lib/discover-report.mjs:60-105`, `tool/lib/coverage.mjs:213`, `tool/lib/agent.mjs:322-370`
- Test: `tool/test/app.test.mjs`, `tool/test/discover.test.mjs`, `tool/test/agent-cli.test.mjs`

**Interfaces — Consumes:** Tasks 1, 2. **Produces:**

```ts
// answer-record.mjs
makeAnswer(cfg, fields: { state, note?, files?, by?, at }, o: { ref?: string, auto?: string }): AppVerdict
confirmAnswer(cfg, id: string, o: { ref?: string, auto: string, by?: string, at: string }): AppVerdict
// AppFeature (app.mjs)
verdict?: AppVerdict;   // only while it holds, so every reader that knows only `verdict` stays right
standing?: Standing;    // of `verdict`, or why `earlier` no longer holds
earlier?: AppVerdict;   // the answer to check again
// the page: data.app.by[id]
v: { s, n, by, at, f, st?: "here" | "carried", c?: string /* 7 hex */ }
e?: { s, n, by, at, w: Why }
```

- [ ] **Step 1: Write the failing tests:**

```js
test("an answer records the code it was read in, and says when that code changed", () => {
  // project in git; Mixer.tsx has 30 lines; the feature is mx-01
  assert.match(p.run("app", cfg, "--verdict", "mx-01", "--state", "partial", "--note", "bow only", "--files", "app/src/Mixer.tsx:12"), /^mx-01: partial · bow only/);
  const saved = verdict("mx-01");
  assert.equal(saved.commit, head());
  assert.match(saved.code["app/src/Mixer.tsx:12"], /^17\.[0-9a-f]{12}\.[0-9a-f]{12}$/);
  change(line 14); p.commit("around");
  assert.match(p.run("app", cfg, "--todo"), /to look at again \(1\)[\s\S]*mx-01[\s\S]*partial · bow only[\s\S]*Mixer\.tsx:12: the line is still there, the code around it changed/);
  assert.equal(gatherApp(p.load()).byFeature["mx-01"].verdict, undefined);
  assert.equal(gatherApp(p.load()).byFeature["mx-01"].earlier.state, "partial");
  p.run("app", cfg, "--confirm", "mx-01");
  assert.equal(gatherApp(p.load()).byFeature["mx-01"].standing.state, "here");
  assert.equal(verdict("mx-01").note, "bow only");
});
test("uncommitted changes in the cited file are marked, and other files do not matter", () => {
  assert.match(verdict("mx-01").commit, /^[0-9a-f]{40}\+$/);
});
test("a confirmed line that moved gets its new number; one that is gone needs a new answer", () => {
  assert.deepEqual(verdict("mx-01").files, ["app/src/Mixer.tsx:15"]);
  assert.throws(() => p.run("app", cfg, "--confirm", "mx-01"), /the cited line is gone.*--verdict/);
});
test("a place on another branch is read there, and the answer names that branch's commit", () => {
  // --files feat/next:app/src/Mixer.tsx:1
  assert.equal(verdict("mx-01").commit, p.git("rev-parse", "feat/next").trim());
});
test("an answer describes the code that was looked at: this checkout, or the branch named with --ref", () => {
  // import.app.ref is feat/next, the checkout is main, and the cited line differs between them
  record("app/src/Mixer.tsx:1"); assert.equal(verdict("mx-01").commit, head("main"));
  record("app/src/Mixer.tsx:1", "--ref", "feat/next"); assert.equal(verdict("mx-01").commit, head("feat/next"));
  assert.match(p.run("app", cfg, "--todo"), /read them at feat\/next[\s\S]*--ref feat\/next/);
});
test("a file or a line that is not there is refused", () => {
  assert.throws(() => record("app/src/Nope.tsx:1"), /not in the code being read: app\/src\/Nope\.tsx/);
  assert.throws(() => record("app/src/Mixer.tsx:900"), /has 30 lines/);
});
test("a rebase and a squash carry the answer over; a build renews nothing", () => {
  assert.equal(standing(), "carried");
  p.run("build", cfg);
  assert.equal(fs.readFileSync(appJson, "utf8"), before);
});
test("agents are not told an answer that no longer holds", () => {
  const e = JSON.parse(p.run("context", cfg, "mx-01", "--json")).appEvidence;
  assert.match(e.verdictNote, /^out of date \(the line is still there, the code around it changed\): bow only$/);
  assert.notEqual(e.status, "partial");
});
```

- [ ] **Step 2:** Run `node --test tool/test/app.test.mjs tool/test/agent-cli.test.mjs`. Expected: the new tests FAIL (`commit` is undefined, `missing value for --confirm` or unknown output).
- [ ] **Step 3: Implement.**
  - `--verdict` and `--confirm` read this checkout, the code in front of whoever answers; `--ref <branch>` reads that branch. `import.app.ref` does not change this: an answer must never carry the fingerprint of code nobody looked at. If the published map reads another branch where a cited place differs, the command says so.
  - The lists (`app`, `--todo`, `discover`) read `--ref`, else `import.app.ref`, else the checkout; `--here` forces the checkout. A list made from another branch names it and prints the `--ref` to answer with. `discover --add` records against the code its list was made from.
  - A `branch:` prefix wins for its place; if a place has one, `commit` is that branch's, and an answer that names two branches is refused.
  - `match` is `gatherApp`'s `auto` for the feature; without `import.app` it is left out.
  - `writeVerdict(cfg, id, v, view)` goes through `replaceAnswer`. `rowFromCode` checks its files with `view.read` and records with `makeAnswer`.
  - `--todo` prints "to look at again" first, then today's list. After it: `N answers do not say which code they were read in; app <config> --confirm <feature> records it`.
- [ ] **Step 4:** Run `pnpm test:cli && pnpm check:legacy-types`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: an answer about the app says which code it was read in`, `Feature: list answers whose code changed, and confirm those that still hold`, then `Testing: …`.

### Task 4: The drawer says it

**Files:**
- Create: `apps/panel/src/app/app-answer.ts`, `apps/panel/src/app/app-answer.spec.ts`
- Modify: `apps/panel/src/app/project-data.ts:19`, `apps/panel/src/app/drawer-controller.ts:1019-1065`, `apps/panel/src/ui/drawer/feature-drawer-evidence.tsx:181-238`, `apps/panel/src/ui/drawer/feature-drawer-sections.spec.tsx:195`, `tool/panel/i18n/ru.json`, `docs/data-contracts.md` (C11), `tool/README.md`, `skills/feature-map/SKILL.md`

**Interfaces — Consumes:** the page's `v.st`, `v.c`, `e` (Task 3). **Produces:** `answerStanding(v): string | null`, `earlierAnswer(e, labelOf): { label, by, note, why } | null`; `DrawerAppEvidence` props `standing: string | null` and `earlier: … | null`.

| English | Russian |
|---|---|
| Nothing has changed in the cited code since someone looked. | С тех пор как код читали, в указанных местах ничего не изменилось. |
| Read at 3f2a91c, on other code; the cited code is the same here. | Прочитано на 3f2a91c, в другом коде; указанные места здесь такие же. |
| Earlier answer, to check again | Прежний ответ, проверьте снова |
| The line is still there, but the code around it changed. | Строка на месте, но код вокруг неё изменился. |
| The cited line is gone. | Указанной строки больше нет. |
| The cited file changed or is gone. | Указанный файл изменился или удалён. |
| The app check now finds it in the code. | Теперь проверка приложения находит это в коде. |
| It cites no code, and it was read elsewhere. | Ответ не указывает на код, а читали его в другом месте. |

- [ ] **Step 1: Write the failing tests:** `answerStanding({ s: "in", st: "here" })` and `({ s: "in", st: "carried", c: "3f2a91c" })` give the first two sentences, and `({ s: "in" })` gives `null`; `earlierAnswer({ s: "partial", w: "around", … }, …)` gives the label, the note and the fourth sentence. In the sections spec, a render with `earlier` contains "Earlier answer, to check again" and its note, and a render with `earlier: null` does not. A test over `ru.json` finds every string of the table.
- [ ] **Step 2:** Run `pnpm test:unit`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** The old state is its own tag, `t(label)`, so it is translated by itself.
- [ ] **Step 4:** Update C11 (fields, "optional; an older copy rejects them in `doctor`"), the README's `app` section (`--confirm`, `--here`, the states) and the skill's app-check section.
- [ ] **Step 5:** Run **the full check**, then open `pnpm dev` and look at the drawer in all three states, in both languages.
- [ ] **Step 6: Commit** `Feature: the drawer says whether the code behind an answer changed`, `Testing: …`, `Docs: answers that know their code`.

---

## Step 2 of the design: one branch for the published map

### Task 5: Everything read from the project follows `import.app.ref`

**Files:**
- Modify: `tool/lib/code-view.mjs`, `tool/lib/evidence.mjs:264` (`gatherEvidence`), `tool/lib/build.mjs:784-812`, `tool/bind.mjs:931-1065` (import) and `:1254` (evidence), `tool/lib/journeys.mjs:973`, `tool/lib/coverage.mjs:154-185`, `tool/lib/sources.mjs` (`newerBranches`)
- Test: `tool/test/code-view.test.mjs`, `tool/test/evidence.test.mjs`, `tool/test/sources.test.mjs`

**Interfaces — Produces:** `refOf(cfg): string`; `resolveRef(root, ref): { commit: string, name: string } | null`; `sourceAt(cfg, view, path): string` (a path inside the map's folder stays as it is); `gatherEvidence(cfg, o?: { view?: CodeView })`, by default the view of `refOf(cfg)`.

- [ ] **Step 1: Write the failing tests:**

```js
test("the local or the remote copy of a branch: whichever holds the other, the remote one if they parted", () => {
  assert.equal(resolveRef(root, "feat/next").name, "feat/next");          // local is ahead
  assert.equal(resolveRef(root, "feat/next").name, "origin/feat/next");   // remote is ahead
  assert.equal(resolveRef(root, "feat/next").name, "origin/feat/next");   // parted
  assert.equal(resolveRef(root, "only-remote").name, "origin/only-remote");
  assert.equal(resolveRef(root, sha).commit, sha);
});
test("documents, the checklist and test runs are read from the named branch", () => {
  // list.md, docs/spec.md and runs/ differ between main (checked out) and feat/next (named)
  assert.equal(gatherEvidence(p.load()).byFeature["mx-01"].docs[0].path, "docs/spec.md");
  assert.match(p.run("import", cfg, "--write"), /checklist: 2 items/);     // feat/next has two, main one
  assert.equal(p.git("status", "--porcelain", "--", "list.md", "docs"), "");
});
test("a source the branch does not have is said and leaves the data as it was", () => {
  assert.match(p.run("import", cfg, "--write"), /! not on feat\/next: runs/);
  assert.equal(fs.readFileSync(checks, "utf8"), before);
});
test("the map's own folder on that branch is not read as a document of the project", () => {
  assert.equal(gatherEvidence(p.load()).scanned.docs.some((d) => d.startsWith("feature-map/")), false);
});
```

- [ ] **Step 2:** Run the three files. Expected: FAIL (`resolveRef` is not exported; one checklist item instead of two).
- [ ] **Step 3: Implement.** Report paths stay relative to `view.root`; the folders `gatherEvidence` skips are mapped with `view.at`. A file named on the command line (`import <config> checklist <file>`) is read as given.
- [ ] **Step 4:** Run `pnpm test:cli`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: read documents, the checklist and test runs from the branch the map describes`, then `Testing: …`.

### Task 6: The page names its commit, `build --here`, agents get this checkout

**Files:**
- Modify: `tool/lib/build.mjs:380-390`, `:784-830`, `:900-915`, `:1000-1035`, `tool/bind.mjs:2066-2190`, `tool/lib/agent.mjs:137-160`, `:869`, `apps/panel/src/app/views-controller.ts:1217`, `apps/panel/src/ui/overview/feature-overview.tsx:300-328`, `tool/panel/i18n/ru.json`, `docs/data-contracts.md`, `tool/README.md`, `skills/feature-map/SKILL.md`
- Test: `tool/test/sources.test.mjs`, `tool/test/agent-cli.test.mjs`, the overview's spec

**Interfaces — Produces:** `build(cfg, { out?, dry?, here? })`; `window.FEATURE_BIND.code: { branch, commit, at, here?: true, changed?: true } | null`; `build.json` gets `code: { branch, commit }`; agent results get `code: { branch, commit, changed }`; `FeatureOverviewProps.codeNote: string | null`.

- [ ] **Step 1: Write the failing tests:**

```js
test("the page names the commit it read, and a new commit that changes nothing shown is no new content", () => {
  const a = built(); p.git("commit", "--allow-empty", "-qm", "nothing"); const b = built();
  assert.equal(page(a).code.commit, shaBefore); assert.equal(page(b).code.commit, shaAfter);
  assert.equal(a.contentId, b.contentId); assert.notEqual(a.buildId, b.buildId);
});
test("build --here shows the code in front of you and never looks like a build to publish", () => {
  const out = p.run("build", cfg, "--here");
  assert.match(out, /local page: .*\.cache\/here\/index\.html/);
  assert.doesNotMatch(out, /publish files:/);
  assert.equal(fs.readFileSync(distBuild, "utf8"), before);        // dist/, the logs and FEATURES.md untouched
  assert.equal(page.code.here, true);
});
test("agents are answered from this checkout's code, whatever the published map reads", () => {
  // import.app.ref is feat/next; the checkout is main with an uncommitted change
  const r = JSON.parse(p.run("context", cfg, "mx-01", "--json"));
  assert.deepEqual(r.code, { branch: "main", commit: head, changed: true });
  assert.equal(r.appEvidence.status, "none");
});
```

- [ ] **Step 2:** Run them. Expected: FAIL (`code` is undefined; `build --here` still writes `dist/`).
- [ ] **Step 3: Implement.** `code` is put in with the sync record, after the content id is computed. Its `branch` is the name in the config and its `at` the commit's date, so two builds of one state are the same bytes. The snapshot for agents calls `gatherApp` for the checkout when `import.app` is set (0.8 s on Spokodrums) and otherwise reads the saved report as today. The overview shows `Read from <branch> at <commit>, <date>` / `Прочитано из <branch> на <commit>, <date>`, or `Local page of this checkout, not the published map` / `Локальная страница этой копии кода, не опубликованная карта`.
- [ ] **Step 4:** Update the README, the skill and C11, then run **the full check**.
- [ ] **Step 5: Commit** `Feature: the map names the commit it read`, `Feature: build a local page from the code in front of you`, `Feature: answer agents from the code they are working on`, `Testing: …`, `Docs: …`.

---

## Step 3 of the design: the map branch

### Task 7: Can a page be published from a hidden folder?

**Yes.** With the owner's OK, the `feature-map:publisher` agent published a private test page from a linked hidden checkout on 24 December, with one file beside it. Both came back unchanged, and the page was deleted. The desktop app's publishing tool was used; the terminal's own was not tried.

- [x] **So `OUT = "dist"`** in Tasks 9 and 11. If a publishing tool ever refuses the folder, the map's `out` can name `../feature-map-dist` and the exclude entry a second folder; nothing else depends on it.

### Task 8: Merging one file record by record

**Files:** Create `tool/lib/map/merge-records.mjs`, `tool/test/merge-records.test.mjs`; modify `package.json`

**Interfaces — Consumes:** `featureRowsJson` (`layout.mjs`). **Produces:**

```ts
interface Sides { base: string | null; mine: string | null; branch: string | null }   // null: no such file
mergeFile(file: string, sides: Sides, keep?: (record: string) => "mine" | "branch" | null): { text: string | null, clashes: string[] }
bindingKey(rule: object): string    // canvas, file, view, find, live
```

A record is: an entry of `features` in `plan/app.json`; a rule in `bindings/bindings.json`; an item with an `id` in `product/features.json` or a `plan/*.json` list; an entry by `at`, and each key of `prints`, `rows`, `boards`, `marks` and `notes`, in `log/changelog.json`; a key inside each part of `plan/coverage.json`; in any other JSON object, one top-level key. Any other file is one record named `""`.

- [ ] **Step 1: Write the failing tests:**

```js
test("each side's records are kept", () => {
  const r = mergeFile("plan/app.json", { base, mine: with_("a", 1), branch: with_("b", 2) });
  assert.deepEqual([r.clashes, JSON.parse(r.text).features.a, JSON.parse(r.text).features.b], [[], 1, 2]);
});
test("two edits of one record stop, even in different fields; nothing is mixed", () => {
  assert.deepEqual(mergeFile("plan/app.json", { base, mine: noteChanged, branch: byChanged }).clashes, ["ed-15"]);
});
test("removed on one side and changed on the other stops; removed on both is removed", () => {
  assert.deepEqual(mergeFile("plan/app.json", { base, mine: without("ed-15"), branch: noteChanged }).clashes, ["ed-15"]);
  assert.equal("ed-15" in JSON.parse(mergeFile("plan/app.json", { base, mine: without("ed-15"), branch: without("ed-15") }).text).features, false);
});
test("a new feature stands where its side put it, and the file keeps its form", () => {
  // mine adds "x" after "ed-02"; the branch adds "y" at the end
  assert.deepEqual(ids(r.text), ["ed-01", "ed-02", "x", "ed-03", "y"]);
  assert.equal(r.text, featureRowsJson(JSON.parse(r.text)));
});
test("logs and generated files take the branch's record instead of stopping", () => {
  for (const f of ["FEATURES.md", "DESIGNS.md", "log/sync.json", "log/changelog.json", "decisions/snapshot.json", "bindings/fixes.json"])
    assert.deepEqual(mergeFile(f, clashing(f)).clashes, []);
});
test("two entries with one id make the whole file one record", () => {
  assert.deepEqual(mergeFile("product/features.json", twins).clashes, [""]);
});
test("a named record is kept as asked", () => {
  assert.equal(JSON.parse(mergeFile("plan/app.json", s, () => "mine").text).features["ed-15"].note, "mine");
});
test("200 random pairs: every change of either side is there", () => {
  // seeded generator; answers, feature rows and bindings; 1–20 disjoint edits and additions a side; names in Cyrillic
});
```

- [ ] **Step 2:** Run `node --test tool/test/merge-records.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** Equal records are not a change. A list keeps the branch's order; a record only mine has goes after the nearest record before it in mine that is in the result; if only mine reordered the list, mine's order is taken. JSON is written with the branch file's indentation; `product/features.json` with `featureRowsJson`.
- [ ] **Step 4:** Run it with `pnpm check:legacy-types`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: merge two versions of a map file record by record`, then `Testing: …`.

### Task 9: Finding the map and checking it out

**Files:**
- Create: `tool/lib/map/branch.mjs`, `tool/lib/map/folder.mjs`, `tool/lib/map/lock.mjs`, `tool/lib/map/store.mjs`, `tool/lib/map/commands.mjs`, `tool/test/map-branch.test.mjs`, `tool/test/map-folder.test.mjs`
- Modify: `tool/lib/paths.mjs` (`isOwnMap`, `evidenceRoot`), `tool/lib/app.mjs:121` (`appPath`), `tool/lib/evidence.mjs:607` (`evidencePath`), `tool/lib/layout.mjs:660-690` (`doctor`), `tool/bind.mjs:501-600` (dispatch, default config), `tool/test/helpers/repo.mjs` (`ownMap(p)`), `package.json`

**Interfaces — Produces:**

```ts
MAP_BRANCH = "feature-map"; MAP_DIR = ".feature-map"; MAP_REF = "refs/heads/feature-map";
isOwnMap(cfg): boolean                       // paths.mjs: the config's folder is `.feature-map` and holds the marker
interface MapStatus { kind: "code" | "own" | "none"; root: string; dir: string; config: string; made: boolean; moved: boolean; toolChanged: boolean; notes: string[] }
findMap(root: string, o?: { checkout?: boolean }): MapStatus
forward(dir: string): { moved: boolean, toolChanged: boolean, notes: string[] }
treeOf(dir: string): string                  // the folder's files as a tree, through a copy of its index
makeStore(store: string): void                   // store.mjs; a small bare repository that holds locks and nothing else
swapLock(store: string, ref: string, mine: string, free: (held: string) => boolean): boolean   // store.mjs; false: someone holds it; `mine` is never the same twice
freeLock(store: string, ref: string, mine: string): void
withFolderLock<T>(dir: string, run: () => T | Promise<T>): Promise<T>   // lock.mjs; holds until `run` has finished; waits up to two minutes, then names the holder
runMapCommand(cmd, pos, opts): Promise<boolean>   // commands.mjs: true when it was one of its commands
// command: where [root] [--checkout] [--json]
```

- [ ] **Step 1: Write the failing tests** (`ownMap(p)` makes the branch with plumbing: map files at the root, `design/`, `tool/`, marker, `.gitignore`, `.gitattributes`):

```js
test("the folder, then the branch, then a map in the code", () => {
  const s = findMap(p.root, { checkout: true });
  assert.deepEqual([s.kind, s.made], ["own", true]);
  assert.equal(findMap(p.root, { checkout: true }).made, false);
  assert.equal(findMap(inCode.root).kind, "code");
  assert.equal(findMap(inCodeAndMoved.root).kind, "own");      // the old copy is not used
  assert.equal(findMap(empty.root, { checkout: true }).kind, "none");
});
test("the code's Git leaves the folder alone, in every checkout, and the branch stays free", () => {
  for (const repo of [p, other]) {                             // other: a linked checkout with its own .feature-map/
    repo.git("add", "-A"); repo.git("clean", "-fdxq"); repo.git("checkout", "-q", "--detach", "feat/next");
    assert.equal(repo.git("status", "--porcelain"), "");
    assert.equal(fs.existsSync(path.join(repo.root, ".feature-map/config.json")), true);
    assert.equal(repo.git("-C", ".feature-map", "rev-parse", "--abbrev-ref", "HEAD").trim(), "HEAD");
  }
});
test("a clone that fetched only the remote copy gets the branch from it", () => {
  assert.equal(findMap(clone.root, { checkout: true }).kind, "own");
  assert.equal(clone.git("rev-parse", "feature-map"), clone.git("rev-parse", "origin/feature-map"));
});
test("not a map: a branch without the marker, and one that holds the code too (today's `commit: \"feature-map\"`)", () => {
  assert.deepEqual([findMap(plain.root).kind, findMap(fixedBranch.root).kind], ["none", "code"]);
});
test("a code branch that tracks files in .feature-map/ is named, and nothing is checked out over them", () => {
  assert.match(findMap(tracks.root, { checkout: true }).notes.join(), /feat\/next tracks \.feature-map\//);
  assert.equal(tracks.git("status", "--porcelain"), "");
});
test("a folder deleted by hand is checked out again, and the code's checkout hooks do not run", () => {
  fs.rmSync(path.join(p.root, ".feature-map"), { recursive: true });
  assert.equal(findMap(p.root, { checkout: true }).made, true);
  assert.equal(fs.existsSync(hookRan), false);                 // post-checkout and reference-transaction write this file
});
test("the project's folder was renamed on disk: the map opens again", () => {
  fs.renameSync(p.root, renamed); assert.equal(findMap(renamed, { checkout: true }).kind, "own");
  assert.equal(git(path.join(renamed, ".feature-map"), ["status", "--porcelain"]), "");
});
test("the project of a map in .feature-map/ is the folder above; its reports go to .cache/", () => {
  assert.equal(evidenceRoot(cfg), p.root);
  assert.deepEqual([appPath(cfg), evidencePath(cfg)].map((f) => path.relative(cfg.__dir, f)), [".cache/app.json", ".cache/evidence.json"]);
  assert.deepEqual(doctor(cfg), []);
});
test("forward: a clean folder moves to the branch; one with edits stays", () => {
  assert.deepEqual([forward(clean).moved, head(clean) === tip()], [true, true]);
  assert.deepEqual([forward(edited).moved, head(edited) === before], [false, true]);
});
test("the branch is gone and this folder still has it: the restoring command is printed", () => {
  assert.match(notes, new RegExp(`git branch feature-map ${sha}`));
});
```

- [ ] **Step 2:** Run it. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** The exclude entry goes to `git rev-parse --git-path info/exclude` (shared by all checkouts) **before** `git worktree add --detach .feature-map <commit>`. `--force` is used only when Git lists the missing folder already. If the folder is there and Git cannot open it, its own two links are written again, never with `git worktree repair`: that also redirects every other checkout the repository lists, and in a copied project those are the original's. Everything `checkout: true` does holds one lock for this checkout of the code: a ref that holds a blob with the process id and the time, replaced by `swapLock` only with the right old value, when it is free or its process is gone. The ref is in a small bare repository of the tool's own at `git rev-parse --git-path feature-map-lock`, not among the code's refs: there, deleting it takes `packed-refs.lock`, and a value that `git gc` removes breaks the code's own `git fetch`. (Not a lock file: after a crash, two waiting commands took one over together in 3 of 25 rounds; with the ref in none. Without a lock, two first checkouts at once left no usable folder in 11 of 25.) A missing local branch is created at the fetched commit with an all-zero old value. `forward` moves only when `treeOf(dir)` equals `HEAD`'s tree. A map branch has `config.json` at its root and a marker whose `config` is `config.json`. No network calls.
- [ ] **Step 4:** Run `pnpm test:cli`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: find a map that has a branch of its own, and check it out`, then `Testing: …`.

### Task 10: Saving

**Files:**
- Create: `tool/lib/map/save.mjs`, `tool/test/map-save.test.mjs`
- Modify: `tool/lib/map/commands.mjs`, `tool/bind.mjs:282` (flags `no-save`; `mine` and `branch` may repeat) and its last lines (the runner), `package.json`

**Interfaces — Consumes:** `mergeFile`, `treeOf`, `forward`, `unpackTree`, `doctor`; `withFolderLock` (`lock.mjs`) and `marked` (`cut.mjs`) of Task 9. **Produces:**

```ts
interface SaveResult { state: "nothing" | "saved" | "stopped"; commit: string; clashes: Array<{ file: string, record: string }>; problems: string[]; text: string }
saveMap(dir: string, message: string, o?: { mine?: string[], branch?: string[], from?: string }): SaveResult
mergeCommits(dir: string, sides: { base: string, mine: string, branch: string }, keep?): { tree: string, clashes: SaveResult["clashes"], problems: string[] }
unsavedSaves(dir: string): Array<{ name: string, commit: string, at: string, message: string }>
withMap(argv: string[], run: () => Promise<void>): Promise<void>     // commands.mjs
// command: save "<message>" [--mine <file>#<record>]… [--branch <file>#<record>]… [--from <name>]   ("all" is allowed)
```

`saveMap`, in this order (tried on a throwaway repository, including edits made during the save):

1. A checkout has the branch out by name (`worktree list --porcelain`): stop, print `git -C "<folder>" checkout --detach`.
2. Read `HEAD` once. Copy the folder's index, `add -A` and `write-tree` on the copy. The same tree as `HEAD`, and the branch holds `HEAD`: `nothing`. The same tree, but `HEAD` is a commit made by hand that the branch lacks: `mine = HEAD`, go to step 4. A changed `*.json` that does not parse: `stopped`.
3. `mine = commit-tree <tree> -p HEAD -m <message>`. If Git does not know who is saving (CI, a new container): `stopped`, with Git's own two commands; the edits stay in the folder.
4. Up to five times: if `HEAD` holds the branch (it is there, or commits made by hand stand on it), `next = mine`. Otherwise merge with `git merge-base HEAD <branch>` as the base, and `next = commit-tree <merged> -p <branch> -p mine -m <message>`: an ordinary merge. (Both parents matter. If step 5 was refused last time, `HEAD` is a save the branch holds as a parent, so it is the base and the next edit does not clash with it; for a commit made by hand the base is the branch's own commit under it, so that commit's change counts as mine. Tried.) No common commit: `stopped`. `doctor` reads the merged result, and the two sides only if it finds something, to see what is new (one run takes up to 2.6 s on Spokodrums). Clashes or new problems: `update-ref refs/feature-map/unsaved/<name> mine`, `stopped`; `HEAD` and the files stay, so the next save covers everything again. Then `update-ref refs/heads/feature-map <next> <branch>`; if Git refuses, go round again.
5. Put the index copy in place, `update-ref --no-deref HEAD mine <old HEAD>`, `checkout -q --detach --no-overwrite-ignore <next>`. If the checkout is refused, a file was edited meanwhile, or an ignored file stands in the way: it stays, and the next save merges it.
6. Delete the `unsaved` ref this folder made, if any.

`<name>` is the code folder's name and six characters of its path's hash. The folder keeps the name of the ref it made in its own Git directory (`rev-parse --git-path unsaved-name`), which goes when the checkout goes. A ref that exists without that file is another checkout's, once at the same path: the new one gets `-2`. `--from <name>` merges that ref's commit, with the base of step 4 (`git merge-base <that commit> <branch>`).

- [ ] **Step 1: Write the failing tests:**

```js
test("a command that changes the map is one commit with its result; one that reads makes none", () => {
  p.run("app", cfg, "--verdict", "mx-01", "--state", "partial", "--note", "bow only");
  assert.equal(log(1), "mx-01: partial · bow only");
  const at = tip(); p.run("check", cfg); assert.equal(tip(), at);
});
test("JSON on stdout stays JSON when the command also saves", () => {
  const r = spawn("propose", cfg, "--kind", "improve", "--title", "Louder click", "--feature", "mx-01", "--write", "--json");
  assert.doesNotThrow(() => JSON.parse(r.stdout)); assert.match(r.stderr, /saved [0-9a-f]{7}/);
});
test("two checkouts save different records at once: both are on the branch, and both folders have them", () => {
  // both start from one tip; run with Promise.all; then `where` in each moves it forward
  for (const at of ["feature-map", headOf(one), headOf(two)]) assert.deepEqual(answers(at), ["mx-01", "mx-02"]);
});
test("twelve commands at once in one folder: every answer is on the branch and in the folder", () => {
  assert.equal(answers("feature-map").length, 12); assert.equal(answersIn(folder).length, 12);
});
test("the folder is held until an async command has finished; a lock left by a process that is gone is taken over", () => {
  holdFolder(folder, goneProcess); assert.equal(answersAfter(sixCommandsAtOnce).length, 6);
});
test("Git does not know who is saving: nothing moves, the edits stay, and the commands are printed", () => {
  assert.equal(save(nobody).state, "stopped"); assert.match(save(nobody).text, /git config .*user\.email/);
  assert.equal(tip(), before); assert.equal(note(folder, "mx-01"), "first");
});
test("an edit made while a save runs stays, is saved next, and does not clash with that save", () => {
  // the folder as step 5 leaves it when the checkout is refused: HEAD at the first save, mx-01 edited again
  assert.equal(note(folder, "mx-01"), "second"); assert.equal(note("feature-map", "mx-01"), "first");
  assert.equal(saveMap(dir, "again").state, "saved"); assert.equal(note("feature-map", "mx-01"), "second");
});
test("the same record twice stops, names it, keeps the save after the checkout is gone, and is resolved by name", () => {
  assert.match(text, /plan\/app\.json#mx-01/);
  removeCheckout(other); p.git("gc", "--prune=now");
  assert.equal(unsavedSaves(dir).length, 1);
  saveMap(dir, "settle", { from: name, mine: ["plan/app.json#mx-01"] });
  assert.equal(unsavedSaves(dir).length, 0);
});
test("a checkout made again at the same path does not overwrite the save the first one left", () => {
  assert.deepEqual(unsavedSaves(dir).map((u) => u.name), [name, name + "-2"]);
});
test("a half-written JSON file: the branch does not move, and the file is named", () => {
  p.put(".feature-map/plan/flows.json", '[{"id": "a",');
  assert.match(save().text, /plan\/flows\.json/); assert.equal(tip(), before);
});
test("a merge that would name a feature the other side removed stops; an old problem does not", () => {
  // the branch removes feature mx-02 while this folder adds a flow step that names it
  assert.deepEqual([r.state, /mx-02/.test(r.problems.join())], ["stopped", true]);
  assert.equal(saveMap(withOldProblem, "x").state, "saved");
});
test("the branch checked out by name: nothing moves, and the command that detaches it is printed", () => {
  assert.match(save().text, /git -C ".*" checkout --detach/); assert.equal(tip(), before);
});
test("a save started from the code's pre-commit hook in a linked checkout goes to the map, and no hook runs", () => {
  // the code's pre-commit runs `save`; commit-msg and post-commit would exit 1 for the map
  assert.equal(tip(), saved); assert.equal(filesOf("feature-map").includes("app/src/Mixer.tsx"), false);
  assert.equal(other.git("log", "-1", "--format=%s").trim(), "the code's own commit");
});
test("the tool in the folder changes while moving forward: the command runs once, on the new copy", () => {
  // the branch's newer tool/bind.mjs prints another VERSION; the old checkout runs `build`
  assert.equal(count(out, /build id:/g), 1); assert.match(out, /NEW TOOL/);
});
test("20 random pairs of saves from two checkouts keep both sides", () => {
  // the generator of Task 8, through real repositories
  assert.deepEqual(answers("feature-map"), answersOf(base, one, two));
});
test("a map in the code makes no commit", () => {
  record(inCode, "mx-01"); assert.equal(inCode.git("rev-parse", "HEAD"), before);
});
```

- [ ] **Step 2:** Run it. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `saveMap` as above. `withFolderLock` of Task 9 is the same lock that opening the folder takes: a ref in a store of the tool's own, in the Git directory of the code's checkout. `withMap`: take it, then look with `findMap(<the code's checkout>, { checkout: true })`, which opens, finishes or moves the folder forward, and go on only when it answers `kind: "own"` with a `config`; if that changed the files of the copy that is running, release the lock and run the same command line again in a new process with `FEATURE_MAP_RESTARTED=1` and end with its exit code; note `treeOf`, run with `console.log` copied, and save if the tree changed. With `--no-save` it takes the lock but neither moves forward nor saves. `where`, `save`, `branch` and `lock` do not go through it; `where --checkout` and `save` take the lock themselves. The message is the only line printed; for several, the first `  » ` line, else the first line, with up to 20 more in the body. A stopped save sets exit code 1.
- [ ] **Step 4:** Run `pnpm test:cli`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: save every change of the map to its branch, merged by record`, then `Testing: …`.

### Task 11: Making the branch from a map in the code

**Files:** Create `tool/lib/map/move.mjs`, `tool/test/map-move.test.mjs`; modify `tool/lib/map/commands.mjs`, `tool/lib/layout.mjs:192` (`layoutReadme` names both places of the tool), `package.json`

**Interfaces — Consumes:** `findMap`, `saveMap`, `makeAnswer`, `resolveRef`, `build`, `OUT` (Task 7). **Produces:** `planMove(cfg): { from: string, files: number, stops: string[], answers: { filled: number, left: string[] } }`; `moveMap(cfg): { commit: string, answersCommit: string }`; command `branch <config> [--write]`.

- [ ] **Step 1: Write the failing tests:**

```js
test("without --write nothing changes, and it says what it would do", () => {
  const before = [refs(), p.git("status", "--porcelain"), fs.readdirSync(p.root)];
  assert.match(p.run("branch", cfg), /dry run: add --write/);
  assert.deepEqual([refs(), p.git("status", "--porcelain"), fs.readdirSync(p.root)], before);
});
test("the branch starts with no parent, from the last committed map, and builds the same page", () => {
  p.run("branch", cfg, "--write");
  assert.equal(p.git("rev-list", "--max-parents=0", "feature-map").trim(), first);
  assert.match(p.git("log", "-1", "--format=%B", first), new RegExp(p.git("rev-parse", "main").trim()));
  for (const f of [".feature-map.json", ".gitattributes", ".gitignore", "config.json", "design", "plan", "product", "tool"]) assert.equal(top(first).includes(f), true, f);
  for (const f of ["app", "tools", "feature-map", ".cache", "dist"]) assert.equal(top(first).includes(f), false, f);
  assert.equal(p.git("ls-tree", "-r", "--name-only", first).includes("log/app.json"), false);
  assert.equal(contentId(own), contentId(inCode));
  assert.equal(p.git("status", "--porcelain"), "");       // the code's branch is as it was
});
test("another content id: the branch and the folder are removed again, and the likely reason is named", () => {
  // log/app-ui/ holds a captured screen the page uses, and Git ignores it, so the branch does not have it
  assert.throws(() => p.run("branch", cfg, "--write"), /builds a different page[\s\S]*not in Git: log\/app-ui\//);
  assert.deepEqual([refs(), fs.existsSync(path.join(p.root, ".feature-map"))], [before, false]);
});
test("the design copies keep their bytes, whatever this person's Git is set to", () => {
  // core.autocrlf is "input" and a board has CRLF line ends
  assert.deepEqual(gitBytes(p.root, ["cat-file", "blob", `${first}:design/app/board.html`]), fs.readFileSync(board));
});
test("the ignore files of other tools are named, not edited", () => {
  // the project has .easignore, .dockerignore and eslint.config.mjs
  assert.match(out, /add \.feature-map\/ to \.dockerignore, \.easignore, eslint\.config\.mjs/);
  assert.equal(p.git("status", "--porcelain"), "");
});
test("it stops and says why", () => {
  for (const [repo, why] of [[hasFeatureMapX, /feature-map\/x/], [hasBranch, /already/], [uncommitted, /plan\/app\.json/], [oldLayout, /migrate/], [inPackages, /top folder/], [branchDeleted, /git branch feature-map/]])
    assert.throws(() => repo.run("branch", repo.cfg, "--write"), why);
});
test("old answers get the commit they were read at, by their date and their branch", () => {
  assert.equal(answer("mx-01").commit, lastCodeCommitBefore("2026-01-03"));
  assert.equal(answer("mx-02").commit, lastCommitOf("feat/next", "2026-01-03"));   // cites feat/next:…
  assert.match(out, /1 answer cites code that was not there then: mx-03/);
});
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** The first commit is laid out in a temporary folder from the tracked files on disk, which have no uncommitted changes (so files kept in Git LFS arrive as themselves), and added with a temporary index: `.gitattributes` with `* -text`, the map's folder at the root, each canvas's folder as `design/<id>`, and the running tool's files (`ownedFiles`) with their manifest as `tool/`. Paths into those folders are rewritten in `config.json` and in every `$schema`. To compare, build both with `dry`, the old config reading the panel and runtime of the running tool; if they differ, name the page files that do and the map's files that Git ignores, `.cache/` and `dist/` aside. An answer's commit is `rev-list -1 --before=<at>T23:59:59 <HEAD or its branch> -- <import.app.code>`; `match` is filled only for "not built" answers. Answers go into a second commit, so the first is a pure move. The branch's ref is made last, so an interrupted run leaves a folder without a branch. The next run removes that folder only if it is clean and its commit has no parent; any other is a map whose branch was deleted, and the run stops with the command that restores it.
- [ ] **Step 4:** Run `pnpm test:cli`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: move a map from the code to a branch of its own`, then `Testing: …`.

### Task 12: The remote copy, `sources` and `doctor`

**Files:** Create `tool/lib/map/remote.mjs`, `tool/test/map-remote.test.mjs`; modify `tool/lib/map/branch.mjs` (`forward`), `tool/lib/map/save.mjs`, `tool/lib/sources.mjs`, `tool/bind.mjs:1094-1123`, `tool/lib/types.d.ts` (`SourceWarning.kind` gets `"map"`), `docs/data-contracts.md` (C3, C11), `tool/README.md`, `tool/SYNC.md`, `package.json`

**Interfaces — Produces:** `joinFetched(dir): { joined: number, clashes }`; `sendMap(dir): { sent: number, note: string }`; `mapWarnings(cfg): SourceWarning[]`.

- [ ] **Step 1: Write the failing tests** (the remote is a bare repository beside the project):

```js
test("without push nothing is sent, and sources says how many saves the remote lacks", () => {
  assert.match(p.run("sources", cfg), /2 saves of the map are not on origin/);
});
test("with push each save is sent; a remote that moved is fetched and joined first, never overwritten", () => {
  assert.equal(isAncestor(remoteBefore, remoteAfter), true);
  assert.deepEqual(answersOnRemote(), ["mx-01", "mx-02"]);
});
test("no remote, or one that does not answer: saved here, and said", () => {
  for (const url of [null, "/nowhere.git"]) assert.deepEqual([save(url).state, /not sent/.test(save(url).text)], ["saved", true]);
});
test("the same record changed on another computer: local work goes on, and it can be settled with save --from origin", () => {
  assert.equal(saveMap(dir, "more").state, "saved");
  assert.equal(saveMap(dir, "settle", { from: "origin", branch: ["plan/app.json#mx-01"] }).state, "saved");
  assert.equal(isAncestor("origin/feature-map", "feature-map"), true);
});
test("sources lists stopped saves; doctor names a merge and advises on the old `commit` mode, without failing", () => {
  assert.match(p.run("sources", cfg), /1 save stopped[\s\S]*plan\/app\.json#mx-01/);
  assert.match(p.run("doctor", cfg), /! the map was merged into feat\/next/);
  assert.match(fixedBranch.run("doctor", fixedBranch.cfg), /! .*`branch` moves the map to a branch of its own/);
});
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** `sendMap` fetches `+refs/heads/feature-map:refs/remotes/origin/feature-map`, joins, pushes without force; 20 s limit a call. A join is one commit with both parents. A clash with the remote is kept as `refs/feature-map/unsaved/origin`. `doctor` finds a merge with `branch -a --contains <first commit>`; this and the advice are `!` lines, not problems, printed by the command in `bind.mjs`. `sources.mjs` imports `remote.mjs`, never the reverse.
- [ ] **Step 4:** Document the branch, the folder, saving and resolving in the README and `SYNC.md`; C3 (the copy may live in `tool/` on the branch) and C11; `docs/adr/0004-map-branch.md`, a page that points to the design and lists the decisions above. Run **the full check**.
- [ ] **Step 5: Commit** `Feature: keep the map's branch in step with its remote copy`, `Feature: say what is unsaved, unsent or merged by mistake`, `Testing: …`, `Docs: a map on its own branch`.

---

## Step 4 of the design: the plugin uses it

### Task 13: Known copies of the tool, and upgrading one on the branch

**Files:** Create `tool/lib/map/releases.mjs`, `scripts/release-digest.mjs`, `tool/test/releases.test.mjs`; modify `tool/lib/setup.mjs:97-200` (`vendor` takes the folder), `tool/bind.mjs:549-566` (`upgrade`), `tool/lib/map/commands.mjs` (`where`), `package.json`

**Interfaces — Produces:** `RELEASES: Record<string, string>` (version → digest of its files); `toolCheck(dir, o?: { root?: string }): { version: string, known: boolean, trusted: boolean, changed: string[] }`; `where --json` gets `tool`; `where --trust`.

- [ ] **Step 1: Write the failing tests:**

```js
test("this copy and the stored 0.11.0 one are known; one changed file is named", () => {
  assert.deepEqual(toolCheck(copyOfThis).changed, []); assert.equal(toolCheck(copyOfThis).known, true);
  fs.appendFileSync(path.join(copy, "lib/build.mjs"), "\n//\n");
  assert.deepEqual([toolCheck(copy).known, toolCheck(copy).changed], [false, ["lib/build.mjs"]]);
});
test("a manifest rewritten to match the change does not help", () => { assert.equal(toolCheck(forged).known, false); });
test("trust is for these exact files and this repository, and is not on the branch", () => {
  p.run("where", p.root, "--trust"); assert.equal(toolCheck(copy, { root: p.root }).trusted, true);
  assert.equal(toolCheck(copy, { root: clone.root }).trusted, false);
  edit(copy); assert.equal(toolCheck(copy, { root: p.root }).trusted, false);
});
test("upgrade follows the marker's tool, in the code or on the branch", () => {
  assert.equal(versionAt(path.join(p.root, ".feature-map/tool")), VERSION);
  assert.equal(fs.existsSync(path.join(p.root, "tools")), false);
});
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** The digest is the SHA-256 of the sorted `path sha256` lines of `ownedFiles`. A manifest is believed only if its own digest is a known release; it then gives the changed names. The running tool's own files are always known, so a release never has to contain its own digest; `scripts/release-digest.mjs <commit>` prints the line for a release; add 0.12.0 (`75a454e`) and 0.12.1 (`dc1b12a`). (Checked: Psyght's installed copy has the same digest as `dc1b12a`.) 0.11.0 uses `legacyVendorHashes`. The message for an unknown copy also offers updating the plugin, which may simply be older than the copy. Trust is `git config --local feature-map.trusted-tool <digest>`.
- [ ] **Step 4:** Run `pnpm test:cli`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: recognise the released copies of the tool`, then `Testing: …`.

### Task 14: The plugin opens the map

**Files:** Create `hooks/runtime/map.ts`; modify `hooks/runtime/project.ts` (`context`, `node`, `Marker`, `Ctx`), `hooks/register.ts:475-510` and the command switch, `hooks/runtime/maintenance.ts` (`upgradeTool`, `selfCheck`), `hooks/runtime/git.ts` (`historyText`), `hooks/sync.test.ts`, `hooks/runtime/tasks.spec.ts`

**Interfaces — Consumes:** `where [root] --checkout --json`, always run from the **plugin's** `tool/bind.mjs`. **Produces:** `Ctx` gets `own: boolean` and `home: string` (the marker's folder; `cfgPath` and `tool` start there, `root` stays the code); `Marker` gets `push?: boolean`; `openMap($): Promise<MapStatus | null>`; command `/designs trust`.

- [ ] **Step 1: Write the failing tests** in `hooks/sync.test.ts` (`world(on, { own: true })` puts the marker, config and tool under `/proj/.feature-map/` and answers `where`; the harness also gets `where` and `timers`):

```ts
test("a project whose map has its own branch is checked out and synced", async ($, on) => {
  await start($); await designs($);
  expect(ran(w, "where")[0]).toEqual(["node", expect.stringContaining("/tool/bind.mjs"), "where", ROOT, "--checkout", "--json"]);
  expect(ran(w, "status")[0]![1]).toBe(`${ROOT}/.feature-map/tool/bind.mjs`);
});
test("an unknown copy of the tool is not run: its changed files are named, and /designs trust accepts it", async ($, on) => {
  expect(w.procs.some((p) => p[1] === `${ROOT}/.feature-map/tool/bind.mjs`)).toBe(false);
  expect(w.prompts.join()).toContain("lib/build.mjs");
});
test("the copy is checked again before each sync: one that changed since the start is not run", async ($, on) => {
  w.where.tool = { known: false, trusted: false, changed: ["lib/build.mjs"] };
  const before = w.procs.length; await designs($);
  expect(w.procs.slice(before).some((p) => p[1] === `${ROOT}/.feature-map/tool/bind.mjs`)).toBe(false);
});
test("a project without a map starts nothing; without git it is not even asked", async ($, on) => {
  expect(w.procs.map((p) => p[2])).toEqual(["where"]);      // and [] when /proj/.git is absent
  expect(w.timers).toEqual([]);
});
test("a map in the code works as before; once it has moved, its old copy is neither synced nor published", async ($, on) => {
  expect(ran(w, "status")[0]![1]).toBe(`${ROOT}/tools/feature-bind/bind.mjs`);       // where: { kind: "code" }
  expect(ran(moved, "status")[0]![1]).toBe(`${ROOT}/.feature-map/tool/bind.mjs`);    // where: { kind: "own" }
});
```

- [ ] **Step 2:** Run `claude plugin test .`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `openMap` runs at the start and before each sync, when `<root>/.git` exists. `context` looks for `.feature-map/.feature-map.json` first, then the marker in the code, and starts no process. `/designs log` reads the branch's history for such a map.
- [ ] **Step 4:** Run `claude plugin test . && pnpm test:unit && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: the plugin opens a map that has its own branch`, then `Testing: …`.

### Task 14b: The map reads several branches (added 24 December)

The owner's word: several branches hold different features of one product. `import.app.branches` beside `import.app.ref`; `tool/lib/app-branches.mjs` reads each, says which one has a feature, and keeps the main line's record first. The page counts "only on a branch" apart from what is in the app: in the readiness, the phases and the text for agents too. An answer about one branch never changes which answer another uses.

### Task 15: One session syncs, and one sync is one commit

**Files:** Modify `tool/lib/map/commands.mjs` (`lock`), `hooks/runtime/map.ts`, `hooks/runtime/git.ts` (`holdLock`, `dropLock`, `commitSync`), `hooks/runtime/maintenance.ts:111`, `hooks/register.ts:86`, `:292`, `:355`, `:684`, `tool/test/map-save.test.mjs`, `hooks/sync.test.ts`

**Interfaces — Produces:** `takeLock(root: string, id: string, o?: { now?: number }): "held" | "busy"` and `dropLock(root, id): void`; command `lock <config> --id <id> [--drop]` prints the result.

- [ ] **Step 1: Write the failing tests:**

```js
// tool/test/map-save.test.mjs
test("two sessions want the lock: one gets it; after 15 minutes without a refresh the other may take it", () => {
  assert.deepEqual([lock("a"), lock("b"), lock("a")], ["held", "busy", "held"]);
  assert.equal(lock("b", { now: later }), "held");
});
```

```ts
// hooks/sync.test.ts
test("a sync of such a map is saved once, with what changed, after its commands ran unsaved", async ($, on) => {
  expect(ran(w, "pull")[0]).toContain("--no-save");
  expect(ran(w, "save")).toHaveLength(1);
  expect(ran(w, "save")[0]!.join(" ")).toContain("feature-map: the designs changed");
});
test("a computer that slept through its lock does not publish what another session has taken over", async ($, on) => {
  // lock answers held at the start of the sync and busy before publishing
  expect(w.spawns).toEqual([]);
});
test("the end of a session saves edits made by hand and lets the lock go", async ($, on) => {
  expect(ran(w, "save")).toHaveLength(1); expect(ran(w, "lock").at(-1)).toContain("--drop");
});
test("a stopped save is told to Claude with the records to choose between", async ($, on) => {
  expect(w.prompts.join()).toContain("plan/app.json#mx-01"); expect(w.spawns).toEqual([]);
});
```

- [ ] **Step 2:** Run `node --test tool/test/map-save.test.mjs` and `claude plugin test .`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** The lock is a blob `{ id, at }` behind a ref in a store like the one of Task 9 (`store.mjs`), here in the **common** Git directory, so that all checkouts share it; it is taken with `swapLock` (tried: two at once never both got it in 40 rounds). Nothing of it is among the code's refs. It is taken again right before publishing. It saves double work; what keeps edits safe is the check on the old value in `saveMap`. A map in the code keeps its `sync.lock` file.
- [ ] **Step 4:** Run both again, then `pnpm test:unit && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: one session at a time keeps a shared map in step`, then `Testing: …`.

### Task 16: Only the right build is published

**Files:** Modify `tool/lib/map/commands.mjs` (`where` gets `build` and `hold`), `tool/lib/build.mjs` (`build.json` gets `from`), `tool/bind.mjs` (build output), `hooks/runtime/map.ts`, `hooks/runtime/publishing.ts:463` (`ensurePublished`), `hooks/runtime/agents.ts:179` (`handOff`, which `decisions.ts` and `maintenance.ts` also call), `tool/test/map-save.test.mjs`, `hooks/sync.test.ts`

**Interfaces — Produces:** `build.json.from: { map: string /* treeOf after the build */, code: string }`; `where --json` gets `build` and `hold`:

| Value | What decides it |
|---|---|
| `build: "none"` | There is no `dist/build.json` |
| `build: "current"` | `from.map` is `treeOf(dir)` and `from.code` is the commit `import.app.ref` stands at |
| `build: "old"` | Anything else |
| `hold: "<reason>"` | `import.app.ref` names no branch, or the folder has unsaved edits, or `HEAD` is not at the map's branch |
| `hold: ""` | None of these |

- [ ] **Step 1: Write the failing tests:**

```js
// tool/test/map-save.test.mjs
test("a map on its own branch that names no code branch builds, says so, and offers nothing to publish", () => {
  assert.match(out, /not for publishing: import\.app\.ref names no branch/); assert.doesNotMatch(out, /publish files:/);
});
test("a folder that is behind the map's branch, or has unsaved edits, is held; one that is level is not", () => {
  assert.match(where(afterStoppedSave).hold, /1 save stopped/); assert.match(where(edited).hold, /unsaved/);
  assert.equal(where(level).hold, "");
});
test("a new commit on the named branch makes the build old", () => {
  assert.deepEqual([where(built).build, (commitOn("feat/next"), where(built).build)], ["current", "old"]);
});
test("the same map and code built in two checkouts on different branches give one build id", () => {
  assert.equal(built(p).buildId, built(other).buildId);
});
```

```ts
// hooks/sync.test.ts
test("an old build in this checkout is rebuilt before the live map is compared with it", async ($, on) => {
  const at = (what: string) => w.log.findIndex((x) => x.includes(what));   // w.log: processes and tool calls in order (new in the harness)
  expect(at(" build ")).toBeLessThan(at("Artifact list"));
  expect(w.spawns).toEqual([]);                       // after the rebuild the map is already right
});
test("held: built, not published, and the reason is in /designs status", async ($, on) => {
  expect(w.spawns).toEqual([]); expect(await designs($, "status")).toContain("import.app.ref");
});
test("held with a lost binding: the fixer still repairs it, and is told not to publish and why", async ($, on) => {
  expect(w.spawns[0].subagentType).toBe("feature-map:fixer");
  expect(w.spawns[0].prompt).toContain("Do not publish: import.app.ref"); expect(w.spawns[0].prompt).not.toContain("Files map:");
});
```

- [ ] **Step 2:** Run both suites. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `ensurePublished` and `handOff` ask `where` first for such a map: `old` or `none` rebuilds and saves. With `hold`, no publisher starts; a fixer or an analyst does, because its work is not only publishing, with `Do not publish: <reason>` in place of the page, the map and the files. A project without app code names its branch with `"app": { "code": [], "ref": "<branch>" }`, and the message says so.
- [ ] **Step 4:** Run both suites. Expected: PASS.
- [ ] **Step 5: Commit** `Feature: publish only a build of the named branch and the newest map`, then `Testing: …`.

### Task 17: Documents and version 0.13.0

**Files:** `agents/*.md`, `skills/feature-map/SKILL.md`, `docs/workspace.md`, `AGENTS.md` (the table's `tool/` row), `docs/releases/0.13.0.md`, the versions in `tool/bind.mjs` and `.claude-plugin/plugin.json`

- [ ] **Step 1:** The agents and the skill: `.feature-map/`, `save`, `--confirm`, resolving a stopped save, `git worktree add` for Codex. A search from the project's root skips the folder, so they name it: `rg <words> .feature-map`.
- [ ] **Step 2:** Set the version to `0.13.0` in both places and write the release notes.
- [ ] **Step 3:** Run **the full check**.
- [ ] **Step 4: Commit** `Docs: 0.13.0`.

---

## Step 5 of the design: move Spokodrums

### Task 18: Move the map

**Needs from the owner first:** which branch the published map describes (`feat/structure-v3-design`, `feat/drumsheet-audio-import` or `feat/drumsheet-visual-import`); whether saves may be pushed (`"push": true`; default no); whether `.feature-map/` may be added to `.easignore`, a file of the team. By Expo's documentation a build uploads untracked files and, when there is an `.easignore`, looks at no `.gitignore`; `.easignore` does not list this folder, and `eas.json` does not set `requireCommit`. `eas build:inspect` shows what would be uploaded.

- [ ] **Step 1:** Rehearse on a throwaway clone with the 0.13.0 tool from this worktree: `branch <config>`, then `--write`. Expected: equal content ids; 185 answers, 13 of them with another branch's commit; every answer it could not place is listed.
- [ ] **Step 2:** Show the owner the rehearsal's output and wait for a yes.
- [ ] **Step 3:** Run `branch feature-map/config.json --write` in `spoko_drums/.claude/worktrees/feature-map`. Check that `git status` there is empty and `feature-map-setup` is still at `9e4be38e`.
- [ ] **Step 4:** In `.feature-map/config.json`, set `import.app.ref`, build, and compare with today's map: how many features are in the app, and every feature whose state changed, with the reason. Read ten changed features against the code before trusting the numbers.
- [ ] **Step 5:** In a second checkout on another branch, run `where --checkout` and `build`. Expected: the same build id.
- [ ] **Step 6:** Show the owner the local page. Publishing is a separate decision.

To undo before anything is published: `git worktree remove --force .feature-map` in each checkout, then `git branch -D feature-map`. `feature-map-setup` still has everything.
