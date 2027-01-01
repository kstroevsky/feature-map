# ADR 0007 — A map can be shared from one's own server

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

A shared map needed a Claude Artifact, so everyone who decides in it needed a Claude account in the same organization. The other way to open a map, the standalone page, keeps decisions in one browser.

The panel already talks to its host through ports (`apps/panel/src/ports/`): a database, an identity, an inference service. Another host can therefore be added without touching the panel.

## Decision

- **A package of its own, `apps/server`.** It imports nothing from the panel, the tool or the core, and nothing imports it; dependency-cruiser checks both. The tool stays free of dependencies (C3). The plugin does not start the server and does not need it.
- **The page's side is a separate script**, `apps/panel/src/platform/hosts/server/`, built into `page.js`. The server adds it to the map as it serves the page. The built map and its size caps (ADR 0006) do not change. `page.js` has its own cap of 40,000 bytes, checked by `scripts/build-server.test.mjs`.
- **Files, not a database.** One JSON file for each kind of document, replaced whole with a rename, and a log of changes that starts anew at 50 MB. A map has some hundreds of documents and a team's worth of changes a day. One process holds the folder with a lock.
- **Server-sent events, not WebSockets.** Changes go one way; writes are ordinary requests. Each event has a number and a write answers with the number of its change. The page waits for that number before it calls the write finished, so an older change cannot undo a newer one on the screen.
- **The server signs changes.** The page says who made a change, as it does in an Artifact; the server writes the name of the person who signed in over it.
- **Names and passwords, by invitation.** No mail server and no outside sign-in service is needed. Passwords are kept as scrypt hashes, links and sessions as SHA-256 hashes. Requests that change something must come from the map's own address.
- **Asking Claude goes through the server** with the official SDK. The tools run in the browser that asked, on the map that is open there, as they do in an Artifact, so the server needs no second copy of the map's logic. It is off unless asked for, limited by person and by day, and closed to viewers.
- **Comments are new.** An Artifact brings its own; here they are threads tied to the page's address after `#`. They are not PM data: no PM collection or field was added (C2), and `fold` does not see them.

## Consequences

- No contract changes. The server accepts the collections in `PM_COLLECTIONS`, and its export is the file that `fold --pm` reads.
- What belongs to Claude Code stays there: following the designs, folding by itself, and tasks handed to Claude.
- Designs run in sandboxed frames without an address of their own (`PREVIEW_SANDBOX` in `packages/design-preview`), so a design's script cannot read the map, use the person's sign-in, or reach the page around it. The map's own scripts can: a map is built from the team's project and is trusted.
- Every answer carries `Cross-Origin-Resource-Policy: same-origin`. Without it another site on the same domain could load the map's data files with the person's cookie, since `SameSite=Lax` does not stop a site on the same domain. The map page has no script policy of its own, because the design frames would inherit it.
- The server has a dependency, `@anthropic-ai/sdk`, pinned to one version and bundled into `server.mjs`.

## Not done

Several maps on one server, signing in with a company account, notifications about comments, and taking a new build over the network. Each can be added when someone needs it.
