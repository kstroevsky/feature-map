# ADR 0004 — The map on a Git branch of its own

- **Status:** Accepted
- **Date:** 2026-12-24
- **Design:** [the map on a branch of its own](../superpowers/specs/2026-12-24-map-branch-design.md)

## Context

A project has one product and many code branches. A map kept in the code belongs to the branch it was committed on. Other branches do not have it, or have an old copy, and copies are merged by hand.

## Decision

A map can live on the branch `feature-map`. The branch has no parent and is never merged. Each checkout of the code opens it, detached, in the hidden folder `.feature-map/`, which the code's Git does not see.

- The map, its design copies and its copy of the tool are on the branch. The code needs no pointer file.
- A command that changes the map saves it as one commit. The branch moves only if it is where the checkout last saw it.
- Saves are merged record by record. A record changed twice stops the save, and a person chooses.
- The plugin runs the branch's copy of the tool only if it is a known release or a person accepted it.
- A map in the code keeps working. `bind.mjs branch` moves one, on request.

Alternatives:

| Alternative | Why not |
| --- | --- |
| Keep the map in the code, on every branch | A copy per branch, merged by hand: the problem we have |
| Git notes on commits | Not fetched by default, hard to read, and a rebase drops them unless Git is set up to copy them |
| A Git ref per record | Not visible on GitHub, cannot be opened as a folder, and meant for thousands of records |
| A repository of its own | A second thing to clone, and the map cannot tell which code it sits beside |
| One shared folder per computer | Outside the folder a session may write to, and two sessions edit the same files |
| No files, only Git commands | Every command, agent and hand edit would need rewriting |
| Git's line merge for saves | Joins two edits of one answer into an answer nobody gave, and conflicts when two saves each add a record |

## Consequences

- One map for all branches. A code pull request no longer shows map changes.
- Each checkout holds its own copy of the map's files.
- Deleting a code checkout deletes its `.feature-map/` without a warning. What is not saved is lost.
- Tools other than Git do not know the folder is hidden.
- The tool on the branch is code that no pull request reviews, hence the check above.
- The tool needs Git 2.29 or newer; its tests need 2.32.

## Postponed

- **A remote copy kept in step.** The tool does not push, and does not merge what another computer pushed. `git push origin feature-map` is run by hand.
- **A lock between sessions.** Commands in one folder take turns. Two Claude sessions can still sync the same map at once.
