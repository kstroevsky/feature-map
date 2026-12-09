import { bindPanelNavigation } from "./panel-navigation";
import { bindPmDatabase } from "./pm-database";
import { bindWorkspaceSession } from "./workspace-session";
import { createWorkspaceHistory } from "./workspace-history";
import { createWorkspaceSelection } from "./workspace-selection";
import { createWorkspaceViewer } from "./workspace-viewer";

const state = Object.freeze({
  createWorkspaceSelection,
  createWorkspaceViewer,
  createWorkspaceHistory,
  bindPanelNavigation,
  bindPmDatabase,
  bindWorkspaceSession,
});

(window as unknown as Window & { FMState: typeof state }).FMState = state;
