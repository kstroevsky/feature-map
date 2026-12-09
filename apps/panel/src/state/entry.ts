import { bindPanelNavigation } from "./panel-navigation";
import { bindPmDatabase } from "./pm-database";
import { bindWorkspaceSession } from "./workspace-session";
import { createWorkspaceHistory } from "./workspace-history";
import { createWorkspaceSelection } from "./workspace-selection";
import { createWorkspaceViewer } from "./workspace-viewer";
import { createPendingWriteQueue } from "./pending-writes";
import { createWriteRetrier } from "./write-retry";

const state = Object.freeze({
  createWorkspaceSelection,
  createWorkspaceViewer,
  createWorkspaceHistory,
  createPendingWriteQueue,
  createWriteRetrier,
  bindPanelNavigation,
  bindPmDatabase,
  bindWorkspaceSession,
});

(window as unknown as Window & { FMState: typeof state }).FMState = state;
