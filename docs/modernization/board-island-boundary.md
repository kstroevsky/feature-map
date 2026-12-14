# Board summary React migration boundary

The legacy panel continues to own navigation, filters, database subscriptions,
write coordination and host capabilities. The first React island renders only
the **All boards** table body. It receives a read-only `BoardSummary[]` and a
`onSelectBoard(id)` callback from the owning controller. The pure
`projectBoardSummaries` function lives in `packages/core` and is shared by the
legacy table and React view.

## View comparison

| View | Existing behavior | Migration risk |
| --- | --- | --- |
| Reference | Project-supplied HTML inserted during publishing; legacy routing only controls visibility. | External arbitrary reference markup has no common typed view model. Migrating it would need a separate reference-document contract. |
| Boards | Mirror and coverage read bindings; All boards summarizes read-only project/design data. Its feature-count button updates local filters and navigation. | Low for the summary table, higher for mirror/coverage and embedded design viewer. |
| Decisions | Review statuses, activity, suggestions, decisions and conflicts. Commands modify persisted records through coordinated writes. | High because of history, write semantics, permissions and focus state. |
| User flows | Flow selection, design playback, review status and notes with persisted commands. | High because of viewer control, feedback/playback lifecycle and coordinated writes. |

## Activation and constraints

Use `FEATURE_MAP_DEV_REACT_BOARDS=1 pnpm dev` with a configured
`FEATURE_MAP_DEV_CONFIG` to exercise the new table through the Vite legacy
preview. Its module bootstrap registers `FeatureMapIslands` and refreshes the
active route. Without this opt-in, the legacy table renders normally. The
published Artifact has no React bundle yet.

The production React IIFE currently exceeds the existing page budget by itself.
Including it requires a deliberate packaging and size strategy. The component
is staged in the Artifact entry for reuse, and no new host/database access is
exposed to it.

Next migrations should follow the same contract of pure projection, typed
view props, owner-provided action callbacks, lifecycle cleanup and parity
tests before removing a legacy renderer.
