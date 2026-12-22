# Feature Map 0.12.0 release qualification — 2026-12-22

Replaces the [2026-12-09 record](release-candidate-20261209.md), whose candidate predates the panel's move to TypeScript and React. This one covers `2f51b07` plus the changes committed with this file: two regressions fixed, one README correction and the release notes.

## Checks

| Check                                                        | Result                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------ |
| Unit tests                                                   | 818 passed                                                         |
| Map in headless Chrome                                       | 140 passed                                                         |
| Development host, preview and 0.11.0 parity                  | 52 passed                                                          |
| CLI                                                          | 139 passed, 1 skipped (needs a real project; run separately below) |
| CLI on the Psyght copy, before the two fixes                 | 59 passed                                                          |
| Chrome DevTools, plugin validation and plugin tests          | Passed                                                             |
| Types, lint, format, architecture, template, reproducibility | Passed                                                             |
| First load (sample project)                                  | 756,686 bytes raw, 232,448 gzip; the cap is 770,000 and 233,000    |

Not run: GitHub Actions on these commits, which are not pushed, and `/designs upgrade` inside Claude Code.

## Upgrade of a Psyght copy

Exported from Psyght `8d6aafc`; the real project was only read.

- Upgraded from 0.11.0 without `--force`. `doctor` passes and the same 87 of 96 features are bound.
- Two builds gave the same id, and the change summary reads "No change to any feature".
- Restoring the saved 0.11.0 folder rebuilt the live build id, `fe9a89629957f748`. Upgrading again gave the same tool.
- A copy edited by hand is refused, and nothing is replaced.
- The old and new maps show the same text in all nine views and the feature panel, with the same sample decisions loaded. The one difference is the new "Approval outdated" filter.
- A first visit downloads about 268 KB compressed instead of 161 KB, boards not included.

## Regressions found and fixed

- Roadmap cards showed "2 steps" instead of the short "2", which wrapped onto extra lines and made cards taller.
- Graph lines between areas curved less, because the bend was measured between the circles' edges instead of their centers.

Both now have browser tests that compare the page with 0.11.0.

## Left before the release

1. Push the branch and get a green run on GitHub.
2. Merge to `main`.
3. Update the installed plugin, then run `/designs upgrade` in Psyght.
4. Update the live map and check its build id and file hashes.
