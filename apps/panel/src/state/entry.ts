import { bindPanelNavigation } from "./panel-navigation";
import { resolvePanelRoute } from "./panel-routing";
import { bindFeatureFilters } from "./feature-filters";
import { bindPanelViewState } from "./panel-view-state";
import { bindPanelGraphInteraction } from "./panel-graph-interaction";
import { bindPanelDisclosureState } from "./panel-disclosure-state";
import { bindPanelAssistantState } from "./panel-assistant-state";
import {
  canCancelAgentTask,
  createAgentTaskController,
  createFeatureTaskRequest,
  featureTaskHistory,
} from "./agent-task-controller";
import {
  bindPmDatabase,
  createPmDatabaseState,
  PM_COLLECTIONS,
  PM_COLLECTION_KINDS,
} from "./pm-database";
import { bindWorkspaceSession } from "./workspace-session";
import { createWorkspaceHistory } from "./workspace-history";
import { createWorkspaceSelection } from "./workspace-selection";
import { createWorkspaceViewer } from "./workspace-viewer";
import { createWorkspacePositions } from "./workspace-positions";
import { createPendingWriteQueue } from "./pending-writes";
import { createWriteRetrier } from "./write-retry";
import { createDocumentWriteScheduler } from "./write-scheduler";
import { reconcileCollectionSnapshot } from "./snapshot-reconciliation";
import { createDocumentWriteFailureStore } from "./document-write-failures";
import { createWorkspaceHistoryController } from "./workspace-history-controller";
import { createWorkspaceCommandController } from "./workspace-command-controller";
import { createWorkspaceListCommandController } from "./workspace-list-command-controller";
import { createDocumentOperationClock } from "./document-operation-clock";
import { createRecentDocumentWriteStore } from "./recent-document-writes";
import { createLocalDocumentVersionStore } from "./local-document-versions";
import { createServerDocumentCacheStore } from "./server-document-cache";
import { createDocumentSnapshotRefreshStore } from "./document-snapshot-refreshes";
import { createDocumentSnapshotRefreshController } from "./document-snapshot-refresh-controller";
import { createQueuedWriteBaseRefresher } from "./queued-write-base-refresh";
import { createDocumentWriteCoordinator } from "./document-write-coordinator";
import { createDocumentOverwriteNoticePlanner } from "./document-overwrite-notices";
import { createWorkspaceSceneController } from "./workspace-scene-controller";
import { createWorkspaceGraphAdapter } from "./workspace-graph-adapter";
import { createWorkspaceG6Styles } from "./workspace-g6-styles";
import {
  applyWorkspaceG6Placement,
  createWorkspaceG6Scene,
} from "./workspace-g6-scene";
import { createCollectionSnapshotApplier } from "./collection-snapshot-applier";
import { createCollectionSubscriptionController } from "./collection-subscription-controller";
import { createWorkspaceGraphRuntime } from "./workspace-graph-runtime";
import { createWorkspaceForceLayoutCache } from "./workspace-force-layout-cache";
import { createWorkspaceGraphLibrary } from "./workspace-graph-library";
import { createWorkspaceGraphLibraryController } from "./workspace-graph-library-controller";
import { createWorkspaceGraphLibraryLoader } from "./workspace-graph-library-loader";
import { createWorkspaceGraphLayers } from "./workspace-graph-layers";

const state = Object.freeze({
  createDocumentOperationClock,
  createRecentDocumentWriteStore,
  createLocalDocumentVersionStore,
  createServerDocumentCacheStore,
  createDocumentSnapshotRefreshStore,
  createDocumentSnapshotRefreshController,
  createQueuedWriteBaseRefresher,
  createDocumentWriteCoordinator,
  createDocumentOverwriteNoticePlanner,
  createWorkspaceSceneController,
  createWorkspaceGraphAdapter,
  createWorkspaceG6Styles,
  createWorkspaceG6Scene,
  applyWorkspaceG6Placement,
  createWorkspaceForceLayoutCache,
  createWorkspaceGraphRuntime,
  createWorkspaceGraphLibrary,
  createWorkspaceGraphLibraryController,
  createWorkspaceGraphLibraryLoader,
  createWorkspaceGraphLayers,
  createCollectionSnapshotApplier,
  createCollectionSubscriptionController,
  createDocumentWriteFailureStore,
  createWorkspaceHistoryController,
  createWorkspaceCommandController,
  createWorkspaceListCommandController,
  createWorkspaceSelection,
  createWorkspaceViewer,
  createWorkspacePositions,
  createWorkspaceHistory,
  createPendingWriteQueue,
  createWriteRetrier,
  createDocumentWriteScheduler,
  reconcileCollectionSnapshot,
  bindPanelNavigation,
  resolvePanelRoute,
  bindFeatureFilters,
  bindPanelViewState,
  bindPanelGraphInteraction,
  bindPanelDisclosureState,
  bindPanelAssistantState,
  createAgentTaskController,
  canCancelAgentTask,
  createFeatureTaskRequest,
  featureTaskHistory,
  bindPmDatabase,
  createPmDatabaseState,
  PM_COLLECTIONS,
  PM_COLLECTION_KINDS,
  bindWorkspaceSession,
});

(window as unknown as Window & { FMState: typeof state }).FMState = state;
