# ADR 0005 — The Workspace is a tile map drawn by the panel, not a graph drawn by AntV G6

- **Status:** Accepted
- **Date:** 2026-12-28
- **Changes:** the way contract C12 applies, and the page and island caps of ADRs 0002 and 0003

## Context

The Workspace opened on a force-directed graph. Three things about it did not work for the people who use it:

- Connections could not be read from the first view. Areas were joined by summary lines, and the features behind a line showed only after zooming in.
- It was not compact. Most of the screen was empty space between circles.
- Places moved. Expanding an area pushed its neighbours, so nobody could remember where a feature is.

## Decision

Every feature is one small tile in a fixed grid, grouped by area. The rules that place tiles, links and user flows are pure functions in `packages/core/src/tile-map/`: the same features and the same width always give the same map. `apps/panel/src/ui/workspace/` draws it with HTML and SVG, and `apps/panel/src/app/workspace/` connects it to the panel's data and commands.

- The map shows no lines until someone points at a feature, opens it or picks a user flow.
- Status is a fill, a border and a mark, never colour alone.
- The page no longer loads AntV G6.

Alternatives:

| Alternative                                 | Why not                                                                      |
| ------------------------------------------- | ---------------------------------------------------------------------------- |
| Keep G6 and give it fixed positions         | The browser still downloads and runs 1.38 MB of script to draw a grid        |
| Keep both, with a switch                    | Two sets of keys, tests and saved positions, and both would not fit the caps |
| Three separate views (score, wall, answers) | Tried as a design first; it was too complicated to read                      |

## Consequences

- The Workspace opens without a request to jsDelivr, so it also works where that site is blocked. The "graph could not load" state is gone.
- Force and Hierarchy layouts, Re-arrange, zoom, the mini-map and "All lines" are gone. The keys `F`, `H`, `0`, `+` and `-` do nothing in the Workspace now, and `E` opens one area as a list.
- C12 still holds: if anything loads G6 again, it is 5.1.1 with the verified hash, never 5.2.1 or 5.3.1. Only the measuring scripts of phase 0 still name it.
- C5: every saved Workspace field stays readable and is written back as it was, also the ones only the graph used (`layout`, `layers`, `apos`, `mpos`, `lines`, `areaLinks`, `screenLines`, `flow`). Which kinds of links are on is a new field, `links`, because its defaults differ from those of `layers`. Going back to the graph loses nothing.
- C6: `wsGraph()` stays and returns `null`. `ws.pos`, `ws.level`, `ws.boxes` and `ws.busy` keep working.
- PM data (C2) does not change.

## Page weight

Drawing moved from page code to the islands. The first load did not grow, so its cap stays.

| Cap        | Before (raw / gzip) | Now (raw / gzip)  |
| ---------- | ------------------- | ----------------- |
| Page       | 435,000 / 135,000   | 423,500 / 131,500 |
| Islands    | 139,000 / 41,500    | 150,500 / 45,000  |
| First load | 568,000 / 176,000   | 568,000 / 176,000 |

The page cap went down by exactly what the islands cap went up.
