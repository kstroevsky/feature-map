import { bindPanelNavigation } from "./panel-navigation";
import { bindPmDatabase } from "./pm-database";
import { bindWorkspaceSession } from "./workspace-session";
import { createWorkspaceHistory } from "./workspace-history";
import { createWorkspaceSelection } from "./workspace-selection";
import { createWorkspaceViewer } from "./workspace-viewer";
import { createPendingWriteQueue } from "./pending-writes";
import { createWriteRetrier } from "./write-retry";
import { createDocumentWriteScheduler } from "./write-scheduler";
import { reconcileCollectionSnapshot } from "./snapshot-reconciliation";
import { createDocumentWriteFailureStore } from "./document-write-failures";

const state = Object.freeze({
  createDocumentWriteFailureStore,
  createWorkspaceSelection,
  createWorkspaceViewer,
  createWorkspaceHistory,
  createPendingWriteQueue,
  createWriteRetrier,
  createDocumentWriteScheduler,
  reconcileCollectionSnapshot,
  bindPanelNavigation,
  bindPmDatabase,
  bindWorkspaceSession,
});

(window as unknown as Window & { FMState: typeof state }).FMState = state;
