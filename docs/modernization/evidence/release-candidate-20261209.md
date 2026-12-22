# Feature Map 0.12.0 release qualification — 2026-12-09

## Scope and status

The 0.12.0 candidate retains the legacy panel while shipping the refactored
architecture, area grouping, and a safer tool upgrade path. The code-qualified
revision is `c2f10ef938d97e41aef057b73f2ab0f5334fae55`. The evidence record
itself was added in a subsequent documentation-only commit.

Phase 0 approval was recorded on 2026-12-08 in
`phase-0-baseline-20261206/README.md`. The first Artifact integration uses the
native Claude Code provider.

Release, remote tag publication, and live Psyght adoption remain pending.

## Checks completed

| Check | Result |
| --- | --- |
| CLI suite | 110 passed, 1 skipped |
| Unit tests | 141 passed across 37 files |
| Historical vendor tests | 6 passed |
| Browser tests | 90 passed across UI (83), development host (1), preview (2), and historical parity (4) |
| Hook tests in an installed plugin, Claude Code 2.1.337 | 40 passed |
| Plugin validation with Claude Code 2.1.337 | Passed |
| TypeScript and strict legacy JavaScript checks | Passed |
| ESLint, Prettier, architecture checks | Passed, 176 modules and 546 dependencies inspected |
| Build, template, HTML budget, reproducibility | Passed, 13 reproducibility fixtures |
| `git diff --check` | Passed |

The browser suite completed before the historical vendor repair and rollback
regression were committed. Those commits changed the vendoring helper, the
historical hash registry, and CLI tests. The browser-facing panel and browser
test suite were unchanged.

## Clean plugin installation

The committed code revision was exported with `git archive HEAD` into a
disposable source directory. Claude Code 2.1.337 installed it in an isolated
`CLAUDE_CONFIG_DIR` using the plugin's marketplace manifest. A recursive file
comparison of the installed plugin and the archive source found no differences.

The pre-evidence-document installation contained **235 files** totaling
**3,816,093 logical bytes**. This includes development-only material copied
from the repository. The historical 0.11.0 installed baseline had 47 files and
1,077,755 logical bytes. Package reduction should be pursued through a
verified distribution mechanism. Development artifacts remain included until
the actual installer can be tested against a proposed change.

Standard plugin validation passed. Directory-submission validation additionally
reports a missing license and icon. A directory submission therefore needs a
separate metadata and authorization decision.

## Forward upgrade and rollback

A pristine 0.11.0 vendored tool lacks `.feature-map-vendor.json`. Before the
compatibility fix it was incorrectly classified as locally edited against the
current version. The 0.12.0 vendoring helper now checks manifestless 0.11.0
files against the original release's SHA-256 registry.

Qualification covered a real 0.11.0 disposable consumer upgraded to 0.12.0
without `--force`, preserving its user-managed product and plan files. Tests
also cover local edits, unexpected and missing files, unrecognized legacy
versions, correct new manifest creation, and repeated upgrades.

The supported rollback for this candidate is to restore a **complete saved
0.11.0 `tools/feature-bind` directory**, including its original absence of a
vendor manifest, alongside restoration of the previous Claude plugin version.
Save that directory before upgrading. In an isolated consumer, restoring the
old directory allowed the original CLI to build successfully while preserving
project notes, and upgrading it again to 0.12.0 succeeded. Do not use the
0.11.0 `vendor()` operation as a partial overwrite of a 0.12.0 tool, because
it does not remove a newer vendor manifest.

Rollback has been tested with unchanged user-managed project data. If a newer
release or subsequent edits introduce incompatible project data, restore a
matching project-data backup before running the older CLI. The live `/designs
upgrade` host workflow still needs a release-environment check.

## Read-only Psyght compatibility check

Two current-source dry builds from the existing
`/Users/kstroevsky/Desktop/dev/psyght/feature-map/config.json` reproduced:

- Build ID `332688ddaf9c3577`.
- HTML size 693,180 bytes.
- HTML SHA-256 `01316ce7a2a4d54f3b7dbb6fd0e30fc6f036df8eadc08907a2936adb9736d05f`.

Both builds wrote their output only to temporary directories. Psyght's Git
working tree remained clean. This check is local build compatibility evidence.
It does not establish that the released panel was published or verified on the
hosted Artifact.

## Remaining release gates

1. Reconcile this candidate with any concurrent branch changes, then approve
   the exact release commit for publication. Keep the existing untracked
   `scripts/.phase-0-profile.mjs` outside release commits.
2. Obtain authorization for remote merge/tag publication and for installing
   or modifying live Psyght. Back up the current vendored tool and project data.
3. Use the normal marketplace/plugin version-management path to install the
   approved release. Verify `/designs upgrade` in the actual Claude host.
4. Build and publish the Psyght panel, then verify the hosted build ID, served
   file hashes, and interactive behavior against the approved local output.
5. Record the deployment revision, rollback references, and acceptance evidence.
