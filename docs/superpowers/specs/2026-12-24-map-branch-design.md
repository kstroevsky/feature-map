# The feature map on a branch of its own

Status: approved on 24 December. Nothing is built yet. The [implementation plan](../plans/2026-12-24-map-branch.md) changes
a few details, listed there under "Decisions this plan adds to the design". Checked on 24 December against the code, the real
data, new trials and how other tools solve the same problem ([Prior art](#prior-art)).

## Why

A project has one product and many code branches. Today the map is a folder in the code, so it belongs to whichever
branch it was committed on, and what it says about the app does not say which code was read. In Spokodrums:

- none of the four branches compared (`main` and three `feat/` ones) holds the map; it lives on `feature-map-setup`,
  apart from all of them;
- the map says "310 of 332 features are in the app" on every one of them, although on
  `feat/drumsheet-visual-import` none of the code cited for 15 of those features exists;
- none of the 185 answers recorded after reading the code names the commit it was read at.

**What we want:** one map per project, the same from every branch, that knows which code each answer is about.

## Goals

1. One copy of the map, reachable from any branch, without merging anything into the code.
2. Every "is it built" answer records where it was checked, and is trusted only while the code it cites is the same.
3. No edit is lost or silently overwritten, with several checkouts and sessions open.
4. The published map always describes one named branch, whoever publishes it and from wherever.

**Not goals:** several branches side by side on the published page; editing by several people without a shared remote;
moving Psyght. **It has failed if** a commit in the code makes someone check most of the map again, or if a person has to
think about the map while working on the code.

## Decided

- The map lives on its own branch. It shares no history with the code and is never merged.
- A commit is a record of where something was checked. A fingerprint of the cited code decides whether it still holds.
- The designs in Claude stay read-only, and the product manager's calls stay in the map's database, as now.

## Approaches

| Where the map is kept | For | Against |
|---|---|---|
| **Its own branch (chosen)** | One copy; normal Git history; readable on GitHub | A code pull request does not show map changes |
| In the code, on every branch | Map and code change together | A copy per branch, merged by hand: the problem we have |
| Git notes on commits | Tied to commits exactly | Not fetched by default, hard to read, and a rebase drops them unless Git is set up to copy them |
| A Git ref per record | Two saves never compete | Not visible on GitHub, cannot be opened as a folder; meant for thousands of records |
| A repository of its own | Its own access rights | A second thing to clone, and the map cannot tell which code it sits beside |

| Where its files are while you work | For | Against |
|---|---|---|
| **A hidden folder in each checkout, `.feature-map/` (proposed)** | Today's paths and commands keep working; each checkout sees its own code | About 5 MB per checkout; checkouts must be kept up to date |
| One shared folder per computer | One copy on disk | Outside the folder a session may write to; two sessions edit the same files |
| No files, only Git commands | Nothing on disk | Every command, agent and hand edit would need rewriting |

## Tried on a throwaway clone of Spokodrums

| Question | Result |
|---|---|
| Does a map built from its own branch equal today's? | Yes: same content id, all 18 page files identical, with the tool as it is |
| Does it work over other code branches? | `check` and `build` pass on all four |
| Can two checkouts have it open at once? | Yes, when each is detached from the branch name |
| Does the code's Git see it? | No: `status`, `add -A`, `stash -a`, `clean -fdx` and switching branches leave it alone. `clean -ffdx` deletes it |
| Two saves at the same moment, merged by Git line by line? | Kept when they change answers that exist. **A conflict every time** when each adds a feature or a binding, and in about 9 of 10 cases when each edits 20 features |
| The same, merged record by record? | All 600 random pairs kept both sides. The same record changed twice stops |
| Do the code's hooks run on a save? | Commit hooks not with `git commit-tree`. `post-checkout` and `reference-transaction` still do, unless hooks are turned off for the command |
| Does it work from inside one of the code's hooks? | **Not by itself.** In a linked checkout Git's own variables point every command at the code instead of the map |
| Is the branch there in a `--depth 1` clone? | No, and a plain `git fetch` does not bring it. Naming the branch does |
| Can it be merged by accident? | Git refuses unrelated histories unless `--allow-unrelated-histories` is given |
| Would an out-of-date copy overwrite the remote one? | No, a normal push is refused |
| Can a page be published from the hidden folder? | Yes: the plugin's publisher agent put a private test page and a file beside it on Claude straight from `.feature-map/dist/`, unchanged (24 December; then deleted). It used the desktop app's publishing tool; the terminal's own was not tried |

Four dangers it showed, all handled below:

- Deleting a code checkout deletes the map folder in it **without a warning**, unsaved edits included.
- If a code branch still tracks a folder of the same name, switching to it **silently replaces** the map's files. Hence a
  name no branch tracks: `.feature-map/`, not `feature-map/`.
- A save stopped by a conflict is held only by its checkout. Once that is deleted, Git's clean-up **removes the commit**.
- If someone checks the branch out by name, the next save elsewhere makes that checkout look like an edit that **undoes the
  save**, ready to be committed.

## Design

### 1. The branch

`feature-map`, starting from a commit with no parent. It holds what `feature-map/` holds today, plus `design/` (the design
copies), `tool/` (the project's copy of the tool), `.feature-map.json` (the marker) and a `.gitignore` for `.cache/` and
`dist/`. It holds no app code.

Git cannot hold both a branch `feature-map` and branches named `feature-map/…`. If the second kind exists, the command that
makes the branch says so and stops.

The tool copy goes with the map so that one upgrade reaches every branch and the code needs nothing at all.
`log/app.json` and `log/evidence.json` are no longer committed: they describe one state of the code, every build makes
them again, and they are almost half of the map's own data. They move to `.cache/`.

### 2. Finding it

The plugin and the tool look in this order:

1. `.feature-map.json` in the code: a project with the map in its code works as before.
2. `.feature-map/` in the checkout.
3. A branch named `feature-map`, local or already fetched, that has `.feature-map.json` at its root: the plugin checks it
   out into `.feature-map/`, detached, and adds that folder to `.git/info/exclude`, which covers every checkout.

It does not ask the network in a repository that shows no sign of a map. In a clone of one branch (CI, cloud sessions) the
branch has to be named once: `git fetch origin feature-map:refs/remotes/origin/feature-map`.

So code branches need no pointer file, old ones included. Without the plugin (in Codex, or in a fresh checkout an agent
makes) it takes `git worktree add --detach .feature-map feature-map`, once the exclude entry is there. Without that entry
`git add -A` in the code would pick the folder up.

**The tool on the branch is code that the plugin runs, and no pull request reviews it.** So the plugin runs that copy only
if its files are those of a release it knows. Otherwise it names the changed files and asks. It keeps such a list for
0.11.0 today; each release adds its own.

Paths such as `../apps/mobile/src` keep their meaning, because the folder sits where `feature-map/` did. One reader has to
change: the evidence reader takes the folder holding `.feature-map.json` for the project, which would now be the map's own
folder. For a map in `.feature-map/`, the project is the folder above it.

### 3. Saving

- Every command that changes the map's files saves at once: one commit, with the command's own result as its message
  (`ed-15: partial · bow only`). `bind.mjs save "<message>"` does the same for edits made by hand; the plugin calls it
  after each sync and when a session ends. A hand edit nothing has saved yet is still lost with its checkout.
- A save moves the branch only if it is where the checkout last saw it (`git update-ref` with the old value). If it has
  moved, the two are merged and the save is tried again. Today's fixed-branch mode does not check this.
- **The merge goes by record, not by line.** A record is an entry with an id (feature, answer, flow, question), a binding
  (known by its place on the design, which is unique for all 300 today), a build log entry or one setting. A record that
  one side changed is taken. Records are never mixed: Git joins two people's edits of one answer into an answer nobody gave.
- Other files (design copies, the tool, `reference.html`) are taken when one side changed them. For generated files
  (`FEATURES.md`, `DESIGNS.md`) the branch's version is taken and the next build writes them again.
- The merged files must pass `doctor`'s checks before the branch moves. The merge happens in Git's storage and does not
  touch the files in the folder.
- If both changed the same record or file, the save stops and names it. The commit is kept under
  `refs/feature-map/unsaved/<checkout>`, so it outlives the checkout; `sources` lists such saves until they are resolved.
  `save --mine` or `save --branch`, with the named records, says which version to keep.
- Saves are made with `git commit-tree`. Every Git command for the map names its folder, runs with hooks off
  (`core.hooksPath`) and drops the variables Git sets inside a hook (`git rev-parse --local-env-vars`).
- If a checkout has the branch out by name, the save stops before moving it and prints the command that detaches it.
- Before a command reads the map, a checkout with nothing unsaved moves forward to the branch. One with unsaved edits
  stays where it is, and its next save is merged.
- **One session syncs at a time, per repository.** The plugin's lock is a file in the map's cache, so with a map in every
  checkout two sessions would pull and publish the same thing. It becomes a ref that all checkouts
  share, taken with the same check on the old value. That ref is in a small repository of the tool's own inside the Git
  directory: among the code's refs, `git gc` can delete what it names, and then the code's own `git fetch` fails.
- The tool never rewrites or deletes the branch, and never pushes unless `"push": true` is set. `sources` says how many
  saves the remote does not have. With `push`, it fetches first and never forces.

### 4. Answers

An answer in `plan/app.json` gets optional fields; older answers stay valid without them.

| Field | Holds |
|---|---|
| `commit` | The code commit it was checked at; with `+` when the cited files had uncommitted changes |
| `code` | Two fingerprints per cited place, spaces ignored: the cited line with eight lines on each side, which decides, and the line alone, which explains. The whole file when no line is given |
| `match` | What the automatic check said at that moment (`none`, `mention`, `code`, `ui`, from weakest to strongest) |
| `also` | Answers for other lines of development, in the same form |

On any code, an answer is in one of three states:

| State | When | What the map uses |
|---|---|---|
| Checked here | The fingerprints match and the commit is in this branch's history | The answer |
| Carried over | The fingerprints match and the commit is not in its history | The answer, marked with where it was checked |
| Check again | A cited place changed, moved to another file or is gone | The automatic check; the old answer is shown beside it and listed by `app --todo` |

- **Why it reopened** is part of the list: "the line is still there, the code around it changed" (usually a quick look) or
  "the line is gone".
- **Only a person or agent who looked renews a fingerprint:** with a new answer, or with `app --confirm <feature>` when the
  old one still holds. No build or upgrade does it.
- **After a squash or a rebase** the recorded commit may be in no branch, or gone from Git. That is not an error: the
  answer is carried over.
- **"Not built" answers** often cite nothing (7 of 19). Such an answer holds until the automatic check finds
  something stronger than `match`, or until the code it does cite changes.
- **Two branches may disagree.** A feature can be built on one and missing on another. A new answer replaces the one
  whose commit is in this branch's history or in no branch any more, and joins `also` otherwise. The newest one that holds
  is used.
- **Expected effort**, measured on the 178 answers that cite code: 157 to 163 hold on each of the four branches (88–92%).
  Of the last 300 commits of the audio-import branch, 6 reopen an answer, 2 at most. (An earlier draft said 1.9 per commit;
  that counted every answer whose file was touched.) Code that is still being written is different: of 29 answers that can
  be placed in the visual-import branch of 8 November, 22 would have been reopened since.
- **Limit:** a fingerprint sees the cited lines only. If a function they call changes, the answer still looks valid. "Checked
  here" therefore means "nothing changed there since someone looked", and the drawer says it in those words.

How much code has to stay the same is a choice. Answers to check again after 300 commits:

| What must stay the same | Audio import | Structure v3 |
|---|---|---|
| The cited line | 1 of 167 | 1 of 161 |
| Three lines on each side | 5 | 12 |
| **Eight lines on each side (chosen)** | 9 | 15 |
| The whole function or component, found by indentation | 41 | 47 |
| The whole file | 46 | 53 |

Tools that bind documentation to code compare the whole function. Here that is three to five times the work, because one
component is often a whole screen, and it needs a parser per language, which the tool, having no dependencies, cannot carry.

### 5. Which code is read

- **The published map** reads the branch named in `import.app.ref`, always, wherever the build runs. That covers every
  path that leaves the map's folder: the app, the documents, the checklist and the tests. Today only the app's code
  follows `ref`. If a map on its own branch names none, the plugin builds but does not publish, and says why.
- **Local or remote copy of that branch?** Whichever contains the other; the remote one if they have parted. The page names
  the commit it read. This matters: today `main` has 26 commits, and `feat/drumsheet-visual-import` 8, that are not pushed.
- **Your checkout:** `build --here` makes a local page from the code in front of you, uncommitted changes included. It is
  never published. What agents ask (`context`, `search`, `query`) is answered from this code too, and names the commit.

- **Several branches of one product** (added on the owner's word, 24 December: "there're different features across
  different branches but it's the same product"). `import.app.branches` lists branches to read beside `ref`, which stays
  the main line and comes first. A feature counts as in the app only when the main line has it; otherwise the page says
  which branch has it, and counts it apart. The checklist and the documents come from the main line. An answer about one
  branch never changes which answer another uses. A listed branch that is gone is left out, with a note.

### 6. Protection

GitHub refuses branch rules for the Spokodrums repository, which is private, on the current plan ("Upgrade to GitHub
Pro"). So the tool does what it can: it only adds commits, the remote copy is a backup, and every checkout holds the
history. If the branch is gone and a checkout still has it, the tool says so and prints the command that restores it.
`doctor` warns when a code branch contains the map's first commit, which means someone merged it.

## Moving Spokodrums

`bind.mjs branch <config>` shows what it would do; `--write` does it:

1. Make the first commit from the last committed map, naming the commit it came from.
2. Check it out in `.feature-map/`, with the paths to the designs and the tool rewritten in that first commit.
3. Build old and new from the same code and compare the content ids. If they differ, remove the new branch and stop.
4. Fill in `commit` and `code` for existing answers from the code they were read in. The 13 features whose paths name
   another branch get that branch's commit.

`feature-map-setup` is not changed or deleted. Once the new map is approved it is history, and is never merged into `main`.

## Compatibility

- A project with the map in its code (Psyght) keeps working and is not moved.
- C3: the tool copy may live in `tool/` on the map branch; `upgrade` follows the marker's `tool`. C11: the new answer
  fields are optional; an older tool copy rejects them in `doctor`, so the copy is upgraded first. No change to the
  database (C2) or the page's contracts.
- `"commit": "<branch>"` starts its branch from the code's history, so it could be merged. It keeps working, and `doctor`
  suggests moving to the new form. `"commit": true` is unchanged.

## Order of work

Each step is useful alone and can be the last one.

1. **Answers know their code:** the new fields, the three states, `app --todo`, `app --confirm`, the drawer's
   wording.
2. **One branch for the published map:** everything read from the project follows `import.app.ref`; `build --here`.
3. **The map branch:** finding, checking out, merging by record, saving, `branch`, `doctor` and `sources`.
4. **The plugin** uses it: checks it out at the start, saves after a sync and at the end.
5. **Move Spokodrums.**

Tests run on throwaway repositories: every row of the trial table, all four dangers, a squash and a rebase, a conflict, a
missing remote, two sessions wanting the lock, a blocking hook, a save started from a hook, random pairs of saves merged by
record, a changed tool copy, and an answer that differs on two branches.

## Prior art

| Who | What they do | What we take |
|---|---|---|
| [git-annex](https://git-annex.branchable.com/internals/) | Data on a branch not connected to the code; commits prepared outside the working files; files made to be merged without conflicts | The unconnected branch, and a merge that knows the data |
| [Entire](https://docs.entire.com/guides/checkpoints/checkpoint-storage.md) | Agent sessions beside the code. Began with one shared branch; new projects now get a ref per record. The gain it names: agents saving at once do not compete for the branch | Not the refs: a map has few saves, and people read it on GitHub. The competing is handled by the check on the old value |
| [Entire on Git notes](https://docs.entire.com/cli/faq) | Rejects notes because they hang on commit ids, which rebases change | A commit is a record, never the proof |
| [beads](https://raw.githubusercontent.com/steveyegge/beads/v0.30.0/docs/PROTECTED_BRANCHES.md) | Closest to this design: issues on their own branch through a hidden checkout. Its [change log](https://raw.githubusercontent.com/steveyegge/beads/v0.47.0/CHANGELOG.md) lists repeated fixes for old copies overwriting new data, and it was [later removed](https://github.com/steveyegge/beads/commit/ff7244b) in favour of a versioned database | The warning. It kept the data twice (database and file) and copied between them. Here the files on the branch are the only copy, and there is no background process |
| [Doorstop](https://doorstop.readthedocs.io/en/latest/reference/item.html) | A link keeps the fingerprint of what it points to; a change makes it "suspect" until reviewed | "Check again", and `--confirm` |
| [Surface](https://github.com/Connorrmcd6/surface), [docref](https://docs.rs/docref) | Tie statements in documents to a function's fingerprint; only a person renews it | The rule that nothing renews by itself, and the honest wording |
| [SonarQube](https://docs.sonarsource.com/sonarqube-community-build/user-guide/issues/solution-overview) | Follows an issue through renames, then by the line's fingerprint, then by weaker signs | Two strengths of fingerprint. Following a renamed file can come later, if it proves common |
| [towncrier](https://towncrier.readthedocs.io/en/stable/) | One small file per change, because one shared file produces conflicts | The reason, not the form: merging by record gives the same without hundreds of files |
| [Git on hooks](https://git-scm.com/docs/githooks) | Tells hooks to clear Git's variables before working on another repository | Done for every command |

## Left to the builder

The hash and its length, cache file names, how the project's tree at `ref` is unpacked (it is 30–74 MB in Spokodrums, so
leave out what the reader skips), and the wording of messages.

## Open for the owner

Settled on 24 December: the published Spokodrums map reads `main` as the main line, and beside it
`feat/structure-v3-design`, `feat/drumsheet-audio-import` and `feat/drumsheet-visual-import`. None of the three contains
another.
