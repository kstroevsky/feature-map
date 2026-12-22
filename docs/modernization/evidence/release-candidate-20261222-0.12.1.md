# Feature Map 0.12.1 release qualification — 2026-12-22

Covers Preact instead of React for the panel's views ([ADR 0003](../../adr/0003-preact-islands.md)) and the fix for the keyboard focus and cursor in the feature panel.

## Checks

| Check                                        | Result                                                                            |
| -------------------------------------------- | --------------------------------------------------------------------------------- |
| Unit tests                                   | 818 passed                                                                        |
| Browser tests                                | 197 of 198 passed; the other, a Workspace note test, then passed 28 of 28 repeats |
| CLI                                          | 139 passed, 1 skipped (needs a real project; run separately below)                |
| Chrome DevTools, plugin validation and tests | Passed                                                                            |
| Types, lint, format, architecture, template  | Passed                                                                            |
| First load (sample project)                  | about 170,700 bytes gzip, was 232,447; the cap is now 176,000                     |

## Upgrade of a Psyght copy, 0.12.0 to 0.12.1

- Upgraded without `--force`. Four tool files change. `doctor` passes and the same 87 of 96 features are bound.
- Two builds gave the same id. In the published map, only `app/fm-islands.js`, `app/fm-panel.js` and the page change.
- All 59 project tests pass.
- Text and screenshots of nine views and the feature panel are identical to the 0.12.0 build, with the same sample decisions loaded.
- None of the 25 kinds of control tried in the feature panel loses the keyboard when the panel redraws.

## Known limits

- 0.12.0 was released the same day, and nobody had saved a decision in a real map with it yet.
- Not tested: browsers not based on Chromium, screen readers, and input methods such as Japanese or Chinese.
