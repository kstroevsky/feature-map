# ADR 0006 — The other tabs show what is left first, and the first load may weigh 4,000 bytes more

- **Status:** Accepted
- **Date:** 2026-12-29
- **Changes:** the raw cap of the first load from ADR 0003

## Context

Roadmap, Flows, Decisions, Boards and Reference listed everything they had, in the order it was written. On a map of a few hundred features, three things followed:

- What still needs work was far down the page: a roadmap of finished phases was dozens of screens long.
- On a phone, tables and flows were wider than the screen, and the header hid the tab that was open.
- Some of it said nothing or said something wrong: Reference was empty when the project had written nothing, and a board described by its files alone counted no features.

## Decision

- Each tab puts what is left, or what waits for a call, first. The rest stays on the page behind one button that says how much there is: "120 built", "5 settled", "40 screens without features". The button is the same component everywhere (`FoldButton`).
- A board without a canvas of its own counts the features drawn on its files. A file name that two canvases share belongs to the canvas that holds most of the board's files.
- Reference explains the map's own phases, marks and sources in `#v-map`, below what the project wrote. The project's own markup in `reference.html` is left as it is (C4).
- On a phone a table row is a block with its column names beside the values, and the header scrolls to the tab that is open.

## Consequences

- No contract changes: routes, saved fields, keys and PM data stay as they were. Which folds are open is not saved.
- Every feature is still reachable: a filter on the roadmap opens what matches it.

## Page weight

Code that two tabs had in common was merged first. What remains is new text, rules for narrow screens and the Reference section.

| Cap        | Before (raw / gzip) | Now (raw / gzip)  | Measured (raw / gzip) |
| ---------- | ------------------- | ----------------- | --------------------- |
| Page       | 423,500 / 131,500   | 423,500 / 131,500 | 420,922 / 131,362     |
| Islands    | 150,500 / 45,000    | 150,500 / 45,000  | 150,303 / 44,851      |
| First load | 568,000 / 176,000   | 572,000 / 176,000 | 571,225 / 175,643     |

Only the raw cap of the first load goes up, by 0.7%. The gzip cap, which is what a browser downloads, stays, and the page and the islands keep their own caps.
