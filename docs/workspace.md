# Workspace: a feature relationship and decision workspace

The fourth way the Features view shows a product, beside Graph, Overview and Table, which all stay. It is a place to
work, not a report: see how features relate, decide what each one needs, and keep exact orders of work.

## 1. What exists (inspected before designing)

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

## 2. Three directions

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
| View state | each viewer | this browser (layout kind, expanded areas, layers, zoom, node positions per layout) | feature data: a position is never written to a feature |
| Session state | this page | memory: selection, focused list, open panels, undo history | stored data |

One store holds the session and view state and derives everything else from the data and the calls; the graph,
the lists rail, the filters, the selection bar and the panels read from it and send actions to it. An action that
changes calls is a command with its inverse, which is what undo and redo replay.

## 4. Statuses (design and decision maturity, not code)

| Status | Computed when | Mark |
|---|---|---|
| Approved / implementation-ready | designed, nothing open, in a phase | filled green when you approved it; green ring when only computed |
| Needs decision | an open question, conflict, way to choose or suggestion to triage | filled accent |
| Needs refinement | not designed yet, or its design changed under it | hollow, dark outline |
| Experimental | not in a phase, or marked so | amber diamond |

Your override always wins and is marked "set by you". Won't-do and retired features are left out unless a filter
asks for them.

## 5. Relationship types (layers)

| Layer | Meaning | Direction | Edge |
|---|---|---|---|
| Flow | consecutive steps of a user flow | yes | solid, ink, arrow |
| Decision | touched by the same question, conflict or suggestion | no | undirected lines between every affected feature pair |
| Screen | bound on the same board | no | outline by default; optional dotted minimum-spanning-tree path |
| Needs | the PM's "A needs B" | yes | thick ink, arrow |
| Related | the PM's "related" | no | thick ink, no arrow |

Each layer switches on its own (keys `1`–`5` while the workspace has focus). A shared question connects every pair of
features it touches. The Screen layer outlines the other visible features on the same board. Its optional Screen lines
control draws a minimum spanning tree over those visible features. Between collapsed areas, edges of a layer are
aggregated into one, as thick as their count, labelled with it. Every edge stays inspectable: pointing names it,
clicking pins a card listing each connection, with links to its features.

## 6. Interaction specification

### Layout of the screen (≥1280 px)

```
┌ mode switch · layout (Force | Hierarchy) · layers 1-5 · Filters (n) · Undo Redo ───────────┐
│ Lists rail │ graph canvas (zoom, pan, minimap)                         │ docked drawer    │
│ (240 px)   │   clusters / nodes / typed edges                          │ (on open, 440px) │
│            │   quick-preview card beside the focused node              │                  │
│            │                       selection bar (bottom, contextual)  │                  │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

900–1280 px: the rail folds to its toggle, the drawer overlays. Under 900 px: the canvas takes the width; the rail and
filters open as sheets; the table stays the recommended place for bulk work on a phone.

### Canvas

| Trigger | Result | Feedback |
|---|---|---|
| drag on empty canvas | pan | cursor grab |
| wheel / pinch, `+` `-` | zoom at the pointer | zoom % in the corner |
| `0` | fit everything visible | animated 250 ms (instant with reduced motion) |
| Shift + drag on empty canvas | lasso; selects visible features inside (adds) | lasso path, count in the bar |
| click on empty canvas | clears the preview; selection stays | — |
| `Esc` | closes the top layer: menu → preview → selection | — |

### Area cluster

| Trigger | Result |
|---|---|
| hover | tooltip: name, count, status mix |
| click | expands it: its features appear and the view moves to them |
| Shift-click | selects the area's visible features (adds) |
| double-click an expanded area | collapses it |
| `E` | expand all; again collapses all |

### Feature node

| Trigger | Result | Feedback |
|---|---|---|
| hover (or keyboard focus) | neighbours on the active layers light up, others dim to 20% | 120 ms fade |
| click | selects it alone and opens the quick preview beside it | ring + card |
| Shift / ⌘ click | adds or removes it from the selection | ring; count in the bar |
| double-click, `Enter` | opens the docked drawer on it | drawer slides in 220 ms |
| `Space` | toggles it in the selection | — |
| arrows | focus moves to the nearest node in that direction | focus ring |

### Quick preview (without leaving the graph)

Name, area · phase, status (with "set by you"), position in the focused list, priority, design status with
"Show on the design", what it waits on, its relationships by type, a note line. Buttons: Details (`Enter`), Approve
(`A`). Closes on `Esc`, on click elsewhere, or when the drawer opens.

### Docked drawer

The existing details drawer, docked to the right so the graph stays usable: structured facts, how it looks (a live
preview of its board with its elements outlined), the walkthrough (the prototype), relationships by type with the
PM's links (add, remove), comments (`pmIdeas`) and the note. It follows the selection when pinned.

### Lists rail

| Section | Contents |
|---|---|
| Your lists | the PM's own, in their order; `+ New list` |
| Smart lists | Your queue; each status; current phase; new since last visit; with notes; not on the design; each user flow |

Click a list: it becomes the **focused list**: its features light up (their clusters expand), the rail shows its
members in order with their position numbers, and order commands act on it. Shift-click selects its features.
Members reorder by drag, `Alt ↑/↓`, or "Move to position…" (`P`, a number). Removing from a manual list is in the
member's menu and the selection bar.

### Selection bar (contextual, bottom centre, when one or more features are selected)

`N selected` · Approve (`A`) · Status ▾ (`M`) · Priority ▾ (`Shift 1–4`, `Shift 0`) · Add to list ▾ (`L`, also makes a
new list) · Remove from the focused list · Position… (`P`) · To the top (`T`) · Note (`N`) · Comment (`C`) · Link (`X`,
two selected) · Table · ✕ (`Esc`).

### Undo and redo

Every change made in Workspace to status, priority, phase, list membership, list order, queue, links, notes,
comments, or variant decisions (choose, reject or restore, clear, rationale) is one command. `⌘Z` undoes it by
writing back what it replaced, `⇧⌘Z` redoes. The toolbar names the next undo ("Undo: approve 3 features"). History
lasts for the page session; the change trail in `pmLog` keeps everything regardless.

### Filters (collapsed by default, independent of layers)

Search, status, area, phase, list membership, design status, priority, ready to build, flags, user flow. Features
that do not match dim; their clusters show "3 of 9 match". The count of active filters stays on the button.

### Keyboard map (workspace focused)

| Key | Action | Key | Action |
|---|---|---|---|
| `1`–`5` | layer on / off | `E` | expand / collapse all |
| `F` | Force layout | `H` | Hierarchy layout |
| `0` | fit | `+` `-` | zoom |
| `A` | approve selection | `M` | status menu |
| `Shift 1–4`, `0` | priority | `T` | to top of the focused list |
| `Alt ↑/↓` | one place up / down | `P` | move to position… |
| `L` | add to list | `N` | note |
| `C` | comment | `X` | link two |
| `⌘A` | select every visible feature | `⌘Z`, `⇧⌘Z` | undo, redo |
| `/` | search | `.` | filters |
| `Enter` | preview, then details | `Esc` | close the top layer |
| arrows | nearest feature that way | `Space` | toggle it in the selection |

(The page's own `1`–`6` view keys stay outside the workspace canvas; inside it digits switch layers, as the help
says.)

### States

| State | Shown |
|---|---|
| graph library loading | the canvas skeleton with "Loading the graph…" (it loads only when the workspace opens) |
| library failed (offline, blocked) | "The graph could not load here" with Overview and Table as the way on |
| no features | empty state with the way to add them |
| nothing matches the filters | the clusters dim, a bar says so with Clear |
| view only / not connected | actions disabled with the reason in their tooltip |
| saving / failed save | the page's sync chip; a failed command is dropped from undo |

### Accessibility

Every action is reachable by keyboard; the canvas has a text alternative (the focused list and the table), status is
shape plus colour plus label, focus is always visible, motion follows `prefers-reduced-motion`.

## 7. Engineering

- **G6 5.1.1** from jsDelivr, pinned with a subresource-integrity hash, loaded only when the workspace opens.
  5.2.1 and 5.3.1 are malicious (MAL-2026-3982) and must never be used.
- Expanded areas are G6 combos (rounded boxes); collapsed areas are donut nodes with aggregated edges computed by the
  workspace, so what an edge means never depends on the library's rerouting.
- Layouts are computed by the workspace and handed to G6 as positions; G6 draws, animates, zooms, pans and reports
  pointer events. G6's own combo layouts were tried first: combo-combined made expanded areas overlap and dagre with
  combos collapsed into one column. Force packs areas as boxes, starting from where each was last, so expanding one
  nudges its neighbours; Hierarchy ranks features by flow order and "needs" links (cycle-safe) in a lane per area,
  three wide. A node the PM drags keeps its place until Re-arrange; positions are view state, never feature data.
- The lasso is drawn by the workspace over the canvas (G6's lasso behaviour did not report a selection in 5.1.1).
- Tests run the workspace against a local copy of the verified library file, so they run offline.

## 8. Revision 2 (after review on the live map)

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


## 9. Revision 3 (0.11.0)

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
