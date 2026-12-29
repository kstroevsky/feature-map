# Workspace: a feature relationship and decision workspace

The fourth way the Features view shows a product, beside Graph, Overview and Table, which all stay. It is a place to
work, not a report: see how features relate, decide what each one needs, and keep exact orders of work.

Since revision 4 it is a **tile map**: every feature is one small tile in a fixed place. §§3–7 describe what is built.
§§1–2 and 8–9 are the history of the graph it replaced, and §10 says what changed and why.

## 1. What existed (history: inspected before the first design)

**Data, read-only in the page** (built from the project's files):

| Concept | Source | Shape in the page |
|---|---|---|
| Feature | `product/features.json` | `feats[]`: id, area, name, desc, phase, design status (raised by bindings), quality, retired |
| Bindings | `bindings/bindings.json` + designs | `FBD.bindings[id] = [{canvas, board, order, step, variant, view}]` |
| User flows | `plan/flows.json` | `FLOWS[]`: steps with screens and feature ids |
| Open questions, conflicts, suggestions | `plan/decisions.json`, `conflicts.json`, `suggestions.json` | `DEC`, `CONF`, `SUG` with feature ids |
| Phases, statuses, priorities, platforms | `product/project.json` | `PHASES`, `STATUS`, `PRIO`, `PLATS` |

**Calls, read and written by the page** (the map's database, shared by everyone with edit access, each write with
`by`/`at` and a trail in `pmLog`): `pmFeatures` (priority, phase move, note, confirmed, and since the Graph view:
`cond`, `rank`, `links`), `pmSuggestions`, `pmDecisions`, `pmFlows`, `pmIdeas` (per-feature notes and questions:
the comments), `pmVariants`, `pmHeal`, `pmLists`.

**Views today:** Graph (area bubbles with feature dots, layers drawn by hand in SVG, queue, lists), Overview (one
square per feature, areas by phases), Table (facets, readiness strip), plus Roadmap, Flows, Decisions, Boards. One
page state object (`st`), one store of calls (`PM`), one detail drawer, one facet filter (`match`).

**What the Graph view could not do:** zoom and pan, collapse an area, a hierarchical layout, an order per list,
undo, a docked drawer, filters by status or list.

## 2. Three directions (history: the graph, replaced in revision 4)

**A. Atlas: areas first, features on demand.** The workspace opens on one cluster per area, sized by its features,
with its status mix and the typed connections between areas (thickness = how many). Expanding an area (a click on it,
or because a search, a list or a selection points into it) shows its features as nodes inside the cluster, with
their own typed edges; collapsed areas keep receiving those edges at their border. Expand all for a feature-level map.

**B. Constellation: every feature from the start.** All features as nodes inside expanded area clusters, a
force layout, typed edges dimmed until focus, labels by zoom level. Lasso and bulk work immediately.

**C. Decision lanes.** Lanes by status (Needs decision → Needs refinement → Experimental → Approved), features as
nodes in lanes, a hierarchical layout, relationships drawn across lanes. Moving a feature between lanes is the
decision.

| | A. Atlas | B. Constellation | C. Lanes |
|---|---|---|---|
| First glance (3 s) | 13 clusters, each with its status mix: where the product is unsettled | 97 dots: shape of the whole, few readable labels | how many features wait in each state |
| Information density | low at first, high on demand | high at once | medium |
| Scales to 275 features (Spokodrums) | yes: still 1 cluster per area | crowded: 275 nodes, labels only on zoom | lanes grow long, edges cross every lane |
| Clutter control | structural (collapse) + focus | focus and zoom only | none for edges |
| Relationship exploration | strong at area level, strong once expanded | strongest | weak (lanes break proximity) |
| Bulk work | after expanding, or through lists and search, which expand for you | immediate | immediate within a lane |
| Interaction complexity | medium (expand / collapse is one more verb) | low verbs, high visual load | low, but status is the only axis |

**Decision: A, with intent-driven expansion.** The early question (an area overview that expands, or features in
clusters from the start) is answered by the data and by the complaint that started this ("it's so big"): 97
features today, 275 in the next project. An area-level first glance answers "where is the product unsettled?";
features appear when the reader asks for them, and anything that targets features (search, a filter, a list, a
feature link, a selection from the table) expands exactly the clusters that hold them, so bulk work never starts
with manual expanding. B is one keystroke away (`E` expands every area) for whoever wants the full map. C's
strength, status as the axis, is kept as the **Hierarchy layout**, which ranks features by flow order and "needs"
links inside each area, and as the status filter.

## 3. Domain model (separate concepts)

| Concept | Owner | Stored | Never mixed with |
|---|---|---|---|
| Feature | the project's files | read-only rows | positions, status overrides |
| Relationship | derived: flows, decisions, screens; the PM's links | links in `pmFeatures.links` | layout |
| Status | derived from the map; the PM's override | override in `pmFeatures.cond` | priority, order |
| Priority (Must…Won't) | the PM | `pmFeatures.priority` | order |
| List | the PM's own, or computed | `pmLists/<id> {title, ids}`; computed lists are code | membership of other lists |
| Order within a list | the PM | manual list: the order of `ids`; computed list: `pmLists/smart:<key>.order`; Your queue: `pmFeatures.rank` | other lists' orders |
| View state | each viewer | this browser (kinds of links, left column, key; the graph's own fields stay as stored) | feature data |
| Session state | this page | memory: selection, open list, spotlight, open area, open card and menu, undo history | stored data |

One store holds the session and view state and derives everything else from the data and the calls; the map,
the left column, the row above the map, the card and the menus read from it and send actions to it. An action that
changes calls is a command with its inverse, which is what undo and redo replay.

## 4. Statuses (design and decision maturity, not code)

| Status | When | Tile |
|---|---|---|
| Ready | designed, nothing open, in a phase | green outline and dot |
| You approved | a person approved it | filled green |
| Needs decision | an open question or conflict, or a way to choose | filled amber, with the number of open items and `?` |
| Idea | nothing blocks it; a suggestion about it waits | amber outline, `+` |
| Update | the same, and every suggestion is a change of a feature | amber outline, lines |
| Needs refinement | not designed yet, or its design changed under it | dashed violet outline |
| Experimental | not in a phase, or marked so | blue circle |
| Left out | won't do or retired | very faint; not counted |

A person's choice always wins and the card says "Set by you"; choosing "From the map" there gives the status back to
the map. The rules are in `packages/core/src/tile-map/status.ts`.

Three more marks go on any tile: a square dot is a quality of the product, not a feature; the size of the dot is how
many links the feature has (none, 1–5, 6 or more); a small dot in the corner says it is new since the last visit. An
approved tile gets a dashed amber border when its design changed after the approval.

## 5. Kinds of links

| Key | Kind | Meaning | Direction | On at first |
|---|---|---|---|---|
| `1` | Flow | consecutive steps of a user flow | yes | yes |
| `2` | Decision | touched by the same question, conflict or suggestion | no | yes |
| `3` | Screen | bound on the same board | no | no |
| `4` | Needs | the PM's "A needs B" | yes | yes |
| `5` | Related | the PM's "related" | no | yes |

The map draws no lines at rest. Lines appear for one feature (pointed at or open) or one user flow (its steps numbered
in order, one path). Pointing at an area names how it is linked with the others. The card lists every link with its
reason, and removes the PM's own.

## 6. Interaction specification

### Layout of the screen

```
┌ Workspace | Graph | Overview | Table · what is lit (✕) · Filters · Links: 4 of 5 · Undo · Redo · Lists ┐
│ Your lists     │ Decide first: #1 · #2 · #3        (or: N selected · what to do with them)   │          │
│ Smart lists    ├──────────────────────────────────────────────────────────────────────────────┤ docked   │
│ User flows     │ ┌ area 35/44 ─────────┐ ┌ area 26/28 ────┐                                   │ drawer   │
│ (open list:    │ │ ▢ ▢ ▣ ▢ ▢ ▢ ▢ ▢ ▢ │ │ ▢ ▢ ▢ ▢ ▢ ▢   │   ┌ card ─┐                       │ (when    │
│  its order)    │ │ ▢ ▢ ▢ ▢ ▢ ▢ ▢ ▢   │ │ ▢ ▢ ▢ ▢ ▢     │   │       │                       │ details  │
│ Key            │ └─────────────────────┘ └────────────────┘   └───────┘                       │ are open)│
└────────────────┴──────────────────────────────────────────────────────────────────────────────┴──────────┘
```

| Width | What changes |
|---|---|
| 901 px and up | the left column stays; the drawer docks and the map scrolls just enough to keep the open feature in sight |
| up to 1100 px | the summary of an open area goes under its list |
| up to 900 px | the left column opens over the map; "Decide first" shows one item; the actions of a selection take two lines |
| up to 700 px | the card is a sheet at the bottom |

**Nothing moves the tiles.** The same features and the same width always give the same map. Links, lists, filters,
spotlights and changes of status only light and dim tiles. The row above the map has one height whatever it shows, so
choosing a feature never pushes the map from under the pointer.

### The map

| Trigger | Result |
|---|---|
| point at a tile | its name under it (after 90 ms; 15 ms from one tile to the next), and its links once the pointer rests for 280 ms |
| point at the dot in a tile | the dot turns into the number of linked features, and the words under the tile say what links them (after 120 ms, with the lines); beside the dot the tile answers as above. The dot answers within 16 px whatever its size. `1?`, `+` and lines are not dots and give no number, nor does any dot while all links are hidden. The same number is in the card, for keys and touch |
| point at the title of an area | the areas and features it is linked with (after 160 ms) |
| click a tile | its card opens beside it, with its links drawn |
| Shift, ⌘ or Ctrl + click a tile | adds it to the selection or takes it out |
| double-click a tile | the docked drawer |
| click the title of an area | the area as a list of names |
| Shift + click the title of an area | selects its lit features |
| drag on empty space | a frame that selects the lit features in it; Shift, ⌘ or Ctrl adds to the selection |
| click on empty space | closes the menu or the card; with neither open, clears the selection |

### An area as a list

The names of its features in one or two columns, tabs by status, and a summary: what waits here and which areas it is
linked with. The other areas stay above as small bars, one click away. A selection's actions lie over the first line of
those bars. "All areas", `E` and `Esc` lead back to the map.

### The card

Name and area; status, priority and phase, each changed in place; its place in the open list; the description; what it
waits on and the open items about it; the note; its links with their reasons; the user flows and screens it is in.
Buttons: Approve (`A`), To the top (`T`), Add note (`N`), Comment (`C`), Add to list (`L`), See the design (`S`),
Details (`Enter`). Closes on `Esc` and when the drawer opens.

### The docked drawer

The existing details drawer, docked to the right so the map stays usable: structured facts, how it looks (a live
preview of its board with its elements outlined), the walkthrough (the prototype), relationships by type with the
PM's links (add, remove), comments (`pmIdeas`) and the note. Next and previous go through the area, then to the next one.

### The left column

| Section | Contents |
|---|---|
| Your lists | Your queue and the PM's own lists; find a list; `+ New` |
| Smart lists | Ready or approved; Needs decision; Ideas & updates; Needs refinement; Experimental; the current phase; new since the last visit; with notes; not on the design |
| User flows | each flow; opening one draws its path |
| Key | every mark as the map draws it; a row lights its features |

Pointing at a list previews it on the map. A click opens it: its features stay lit and numbered, its members stand in
order beside the map, and order commands act on it. Another click closes it. Shift + click selects its features. Members
reorder by drag, `Alt ↑/↓`, or a position number (`P`).

### The row above the map

Without a selection: the first three open items, and a menu with all of them. Decisions come before suggestions, then
the item that most features wait for. A click lights the features that wait for the item; "Open it" goes to the
decision.

With a selection: `N selected` · Approve (`A`) · Status (`M`) · Priority (`Shift 1–4`, `Shift 0`) · Phase · Add to
list (`L`, also makes a new list) · Remove from the list (when one is open) · Position (`P`) · To the top (`T`) · Note
(`N`) · Comment (`C`) · Link (`X`, two selected) · Table · ✕ (`Esc`). On a narrow screen the row scrolls sideways, and
✕ stays in sight.

### Undo and redo

Every change made in Workspace to status, priority, phase, list membership, list order, queue, links, notes,
comments, or variant decisions (choose, reject or restore, clear, rationale) is one command. `⌘Z` undoes it by
writing back what it replaced, `⇧⌘Z` redoes. The Undo button names the next undo in its tooltip. History
lasts for the page session; the change trail in `pmLog` keeps everything regardless.

### Filters (behind a button)

Search, status, area, phase, list membership, design status, priority, ready to build, flags, user flow. Features
that do not match dim. The button shows how many filters are on, and the toolbar says how many features match, with ✕
to clear them.

### Keyboard map

| Key | Action | Key | Action |
|---|---|---|---|
| arrows | nearest feature that way | `Space` | add it to the selection, or take it out |
| `Enter` | card, then details | `Esc` | close one thing: menu, card, selection, spotlight, list, area |
| `1`–`5` | a kind of link on or off | `E` | the area as a list, and back |
| `A` | approve | `M` | status |
| `Shift 1–4`, `0` | priority | `T` | to the top of the open list, or of your queue |
| `Alt ↑/↓` | one place up or down | `P` | position… |
| `L` | add to a list | `N` | note |
| `C` | comment | `X` | link two |
| `⌘A` | select every lit feature | `⌘Z`, `⇧⌘Z`, `⌘Y` | undo, redo |
| `/` | search | `.` | filters |

`A`, `M`, `T`, `P`, `L`, `N`, `C` and `X` act on the selection, or on the feature that is open. The page's own `1`–`6`
keys work in the other views; here digits switch links. `F`, `H`, `0`, `+` and `-` did something only on the graph.

### States

| State | Shown |
|---|---|
| no features | "No features yet." |
| nothing matches the filters | every tile dim, "No features match these filters." in the toolbar with ✕ |
| nothing to decide | "No open items" in the row above the map |
| view only / not connected | everything can be read; the card and the lists leave their actions out, and an action from the row or a key says why nothing was saved |
| saving / failed save | the page's sync chip; a failed command is dropped from undo |

### Accessibility

Every action works from the keyboard, and Tab reaches one tile, from which the arrows go on. A tile is read out with
its feature's name, status, number of open items and marks, and a move by arrow is announced. Status is a shape and a
mark as well as a color. Focus is always visible, also in forced colors, and motion follows `prefers-reduced-motion`.

## 7. Engineering

- **Rules** (`packages/core/src/tile-map/`): pure functions for places, links, statuses, curves and labels. The same
  features and the same width give the same map, whatever is lit.
- **Wiring** (`apps/panel/src/app/workspace/`): turns the project's data, the calls and the session into plain props, and
  runs commands. `keys.ts` is the keyboard map.
- **Drawing** (`apps/panel/src/ui/workspace/`): Preact components; tiles are HTML buttons, lines are one SVG over them.
- A tile is 30 px with 7 px between tiles. Areas pack into rows for a width between 280 and 1500 px. Titles are
  measured in the page's font, so the map is placed again once the font has arrived.
- A long title may break into two or three lines, so its box can be as narrow as its tiles. The map is placed with
  titles of one, two and three lines, and the lowest one wins: titles break only where that saves a row, and a row with
  room to spare keeps them whole. On a very narrow screen a title takes as many lines as it needs and is never cut. All
  tiles of a row start at one height. The count stays with the last word, and a dash with the word before it.
- Pointing at things changes only what is lit. It never goes through the store or redraws the page around the map.
- AntV G6 is not loaded any more. [ADR 0005](adr/0005-tile-map-workspace.md) has the reasons; if anything loads it again,
  it is 5.1.1 with its verified hash, never 5.2.1 or 5.3.1 (malicious, MAL-2026-3982).

## 8. Revision 2 (history: the graph, after review on the live map)

What changed, and why:

| Feedback | Change |
|---|---|
| Hover made unrelated features vanish, abruptly | Pointing fades unrelated features to 42% after a 70 ms intent delay (leaving waits 160 ms, so moving between neighbours does not flicker); opening a feature fades them to 10%. Node style changes animate over 220 ms (G6 element update animation on opacity, fill, stroke); everything is instant under reduced motion. Areas never fade with focus. |
| A plain click selected | A plain click opens the feature's card only. Shift, ⌘ or Ctrl with a click toggles it in the selection; a Shift-drag lassoes. The selection bar appears only for a real selection. |
| Opening an area showed a box of features | Semantic zoom. Zoomed out (below 62%), each area is a glyph on its territory; a click anywhere on the territory flies the camera into it (zoom and pan, 420 ms), and the areas become background territories with every feature on them. Zooming out by wheel, `0`, `e` or the Areas/Features switch goes back. Glyphs and features cross-fade at the threshold. |
| Lines between areas were many and meaningless | Off by default ("Between areas", `7`). When on, only zoomed out: one line per pair of areas, labelled with what it carries ("5 flow steps · 2 decisions"), as thick as its count, with an arrow when flow steps run one way; the 10 strongest pairs at most. Clicking one lists every connection it stands for. |
| Feature connections matter more | Drawn for the feature in focus (pointed at, opened or selected), each labelled: the flow's name, the decision's question, "needs", "related". "All lines" (`6`) draws every one faintly. A shared screen outlines the other features on the board by default. "Screen lines" optionally adds a dotted minimum-spanning-tree path (a board can hold 60). Decisions are drawn as lines between the features one question touches; hubs are gone. |
| Colour and shape were spent on counts | Colour goes to what needs attention (focal plus grey): needs decision is warm amber (with the number of open calls inside when more than one); approved stays quiet, a green ring, filled once you approve it; needs refinement is a dashed outline; experimental is the accent. Size is how connected a feature is (13–32 px). A square is a quality of the product, not a screen. Zoomed out, an area shows its feature count, its progress as one green arc, and "N to decide" in amber. |
| Less mess | G6's auto-adapt-label hides overlapping labels, most-connected first; edge labels appear only on lines in focus; territories are a base layer: an SVG under the transparent G6 canvas, kept in step with the camera, like a map's land under its data. (As G6 combos, then as G6 nodes, they were drawn over some of their own features: G6 reassigns z-order on every update.) |

Skills applied this round: node-link-and-diagram-layout (clustered graph explored by neighbourhood: overview plus focused detail, never every edge at once; stable layout), dataviz-colour (focal plus grey; semantic warm for attention; hue never alone: shape, fill and outline also differ), interaction-design (intent delays, motion durations of 120–420 ms, reduced motion), dashboard-design (quiet until something needs attention; one obvious path: areas → an area → a feature → its details).

**The key.** Pinned under the lists in the left rail (floating on the stage only when the rail is hidden), so it never
covers the graph and takes none of its width. It draws every mark as the graph draws it: for areas (feature count, the
green arc of progress, "to decide" and "to refine" badges, the territory) and for features (each status with its count,
open calls inside, size, the square of a quality, the list-position and "new" badges). The relationship chips above the
graph are the key to its lines (the Screen chip is a ring: same-screen features are outlined by default, with an optional
dotted path). The section
for the level on screen is open and the other folds to a header; a status row is also a filter (the Workspace status
facet). It folds to a "Key" row, remembered per viewer.

**Fitting.** G6 5.1.1's fitView takes padding only from the graph's options, and its bounds leave out the territories
(drawn under the canvas), so the workspace fits and flies with its own aim: the territories' box, zoomed and centred in
the stage (beside the key when it floats).


## 9. Revision 3 (history: the graph of 0.11.0)

| Change | What it does |
|---|---|
| Areas zoomed out | Each area is an organic territory with a ring of progress and one dot per feature in its status mark; a dot can be pointed at and opened from the overview. |
| Layout | Force packs each area's features in rings around its centre (labels wrap to three lines); the layout is cached while membership is the same, so lists and layers never move anything. |
| Flows | A flow picker shows one user flow: its steps are numbered on the features, its links stay traced, other features fade. |
| Screen | Optional dotted lines between features on the same board (a minimum spanning tree per board), beside the outline. |
| Between areas | One summary line per pair and layer, coloured as the layer, with a wide hit area. |
| Focus | With a feature opened or selected, only its direct neighbours preview further relationships on hover. |
| Lists | "Lists" opens a searchable popover (select, add to the selection, delete your own lists with a second press); "Order" shows or hides the rail with the list order. Bulk "Move to phase". |
| Motion | Camera and state changes are instant; only changed element states are written; the scene redraws only when its inputs change. |

## 10. Revision 4: the tile map

| Problem with the graph | Change |
|---|---|
| Links could not be read from the first view | Pointing at an area names the areas it is linked with; a feature or a user flow draws only its own lines, with the reasons in the card |
| Most of the screen was empty space | Every feature is a 30 px tile: 336 features take 1,169 × 1,207 px in a window 1,440 px wide, with nothing to zoom |
| Places moved when an area opened | Places depend only on the features and the width |
| One status covered both "blocked" and "someone suggested something" | "Needs decision" only holds what blocks a feature; suggestions are ideas and updates |
| What to do first was not said anywhere | "Decide first" puts decisions before suggestions, then ranks by how many features wait |

Left out on purpose: the Force and Hierarchy layouts, dragging features, Re-arrange, zoom, the mini-map, "Between areas",
"All lines" and "Screen lines". Choices saved for the graph stay in the browser as they were.

Changed meaning: a row of the key lights its status for now, where it used to set a filter; the status filter is behind
the Filters button. Features left out stay on the map, very faint, where they used to be hidden.
