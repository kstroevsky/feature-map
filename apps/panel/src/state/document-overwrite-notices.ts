import type { DocumentFields } from "../../../../packages/core/src/persistence/document-operation";
import type { DocumentWriteFailure } from "../../../../packages/core/src/persistence/write-failures";
import type { LocalDocumentVersionStore } from "./local-document-versions";
import type { PendingWriteQueue } from "./pending-writes";
import type { RecentDocumentWriteStore } from "./recent-document-writes";

const RECENT_WRITE_WINDOW_MS = 5 * 60 * 1000;

export type DocumentOverwriteNoticeAction =
  | { type: "clearRecentWrite"; key: string }
  | { type: "changed"; id: string; by: unknown }
  | { type: "deleted"; id: string };

export interface DocumentOverwriteNoticeDependencies {
  recentDocumentWrites: Pick<RecentDocumentWriteStore, "get">;
  pendingWrites: Pick<PendingWriteQueue, "has">;
  localVersions: Pick<LocalDocumentVersionStore, "get">;
  getWriteFailures(
    key: string,
  ): readonly Pick<DocumentWriteFailure, "deleted" | "operationId">[];
}

/** Plan the existing overwrite and remote-deletion notices for a snapshot. */
export function createDocumentOverwriteNoticePlanner(
  dependencies: DocumentOverwriteNoticeDependencies,
) {
  return function planDocumentOverwriteNotices(
    kind: string,
    documents: Record<string, DocumentFields>,
    previous: Record<string, DocumentFields> | undefined,
    currentUserId: string | null,
    now: () => number = Date.now,
  ): DocumentOverwriteNoticeAction[] {
    const actions: DocumentOverwriteNoticeAction[] = [];

    Object.keys(documents).forEach((id) => {
      const key = `${kind}/${id}`;
      const mine = dependencies.recentDocumentWrites.get(key);
      const document = documents[id];
      if (!mine || !document || dependencies.pendingWrites.has(key)) return;

      if (now() - Date.parse(mine.at) > RECENT_WRITE_WINDOW_MS) {
        actions.push({ type: "clearRecentWrite", key });
        return;
      }

      if (document.operationId === mine.operationId) return;

      actions.push({ type: "clearRecentWrite", key });
      if (document.by === currentUserId) return;

      actions.push({ type: "changed", id, by: document.by });
    });

    Object.keys(previous || {}).forEach((id) => {
      if (documents[id]) return;

      const key = `${kind}/${id}`;
      const mine = dependencies.recentDocumentWrites.get(key);
      const localVersion = dependencies.localVersions.get(key);
      if (
        !mine ||
        dependencies.pendingWrites.has(key) ||
        (localVersion && localVersion._deleted)
      ) {
        return;
      }

      const failedDelete = dependencies
        .getWriteFailures(key)
        .some(
          (failed) => failed.deleted && failed.operationId === mine.operationId,
        );
      if (failedDelete) {
        actions.push({ type: "clearRecentWrite", key });
        return;
      }

      if (now() - Date.parse(mine.at) > RECENT_WRITE_WINDOW_MS) {
        actions.push({ type: "clearRecentWrite", key });
        return;
      }

      actions.push({ type: "clearRecentWrite", key });
      actions.push({ type: "deleted", id });
    });

    return actions;
  };
}
