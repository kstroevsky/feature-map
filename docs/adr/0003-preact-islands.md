# ADR 0003 — Preact instead of React for the panel's views

- **Status:** Accepted
- **Date:** 2026-12-22
- **Replaces:** the "Framework decision" in `docs/modernization/plan.md` §3, which chose React

## Context

`tool/panel/fm-islands.js` was 339 KB, most of it React DOM. After 0.12.0 the first load had 552 gzip bytes left under its cap (232,448 of 233,000), so the next feature did not fit. Reading that one file also costs a Claude session about 194,000 tokens.

The plan chose React for its ecosystem. Of the libraries it named, none is used: the graph runs on AntV G6, the state on `zustand/vanilla`, and `@base-ui/react` was installed but never imported.

## Decision

Render the views with Preact core, `preact` 11.3.0. Contracts C1–C12 stay as they are.

- `apps/panel/src/entries/islands/host.tsx` stays the one place where views are mounted.
- `apps/panel/src/ui/shared/preact-runtime.ts` holds the few React conveniences the views use (`flushSync`, `useSyncExternalStore` and event types), on Preact's public API.
- `preact-render-to-string` 6.8.4 is a development dependency for the specs.

Alternatives:

| Alternative            | Why not                                                                          |
| ---------------------- | -------------------------------------------------------------------------------- |
| Stay on React          | Every new feature would need savings elsewhere or a higher cap                   |
| `preact/compat`        | About 2 KB gzip larger, and it installs global hooks that rewrite event names    |
| Preact 10              | `createPortal` is only in compat there, and it has had no release since 11.0     |
| Svelte or another tool | Every view would be rewritten; Preact keeps the components and needs small edits |
| One view at a time     | Both libraries would ship at once, which does not fit under the cap              |

## Package review

Reviewed on 2026-12-22, before installation. Both packages are published by the Preact project's own release pipeline, and have no install scripts, dependencies or known advisories. Their source files match the public repositories; the minified files were not rebuilt to compare. The lockfile pins the reviewed checksums. Another version needs its own review.

## Consequences

- The interface file shrinks by about 60%, and the first load by about 27%.
- Preact 11 is young: 11.0 came out on 2026-09-30. If 11.3.0 proves unsuitable, the fallback is the latest 10.29.x with `createPortal` from compat. Reverting the switch commit returns to React; no saved data changes either way.
- A library made for React (Base UI, React Flow, TanStack Table) needs an alias to `preact/compat` and its own tests.
- `pnpm dev` reloads the page after a view edit instead of replacing the component in place.
- React stays in the lockfile as an optional peer of Zustand, for development only. None of it ships.

Rules for new views:

- Use `useLayoutEffect` for cleanup that matters, such as saving a draft. Preact runs `useEffect` cleanup after the next paint.
- Use `onInput` for text fields, and `onFocusIn`/`onFocusOut` when focus events must bubble.
- Write SVG attributes as SVG spells them (`stroke-width`, `tabindex`), and give positions their `px`.
- Read `event.isComposing` directly; Preact events have no `nativeEvent`.
