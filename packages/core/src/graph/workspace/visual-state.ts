import { screenMates } from "../relationships";
import type { WorkspaceLevel } from "./geometry";

export interface WorkspaceVisualNode {
  readonly id: string;
}

export interface WorkspaceVisualEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly data: {
    readonly kind: string;
    readonly layer?: string;
  };
}

export interface WorkspaceElementStateOptions {
  readonly level: WorkspaceLevel;
  readonly hoveredFeatureId: string;
  readonly pinnedFeatureIds: readonly string[];
  readonly selectedFeatureIds: readonly string[];
  readonly peekFeatureId: string;
  readonly focusedFeatureId: string;
  readonly activeFlow: boolean;
  readonly screenLayerEnabled: boolean;
  readonly showAllLines: boolean;
  readonly screenGroups: ReadonlyArray<{ readonly ids: readonly string[] }>;
}

function featureIdFromNodeId(nodeId: string): string {
  return nodeId && nodeId.slice(0, 2) === "f:" ? nodeId.slice(2) : "";
}

/** With a pinned focus, only direct neighbors and screen mates can be previewed. */
export function canHoverWorkspaceNode(
  nodeId: string,
  pinnedFeatureIds: readonly string[],
  edges: readonly WorkspaceVisualEdge[],
  screenLayerEnabled: boolean,
  screenGroups: ReadonlyArray<{ readonly ids: readonly string[] }>,
): boolean {
  const featureId = featureIdFromNodeId(nodeId);
  if (
    !featureId ||
    !pinnedFeatureIds.length ||
    pinnedFeatureIds.includes(featureId)
  ) {
    return true;
  }

  if (
    screenLayerEnabled &&
    screenMates(screenGroups, pinnedFeatureIds)[featureId]
  ) {
    return true;
  }

  return edges.some(
    (edge) =>
      (edge.source === nodeId &&
        pinnedFeatureIds.includes(featureIdFromNodeId(edge.target))) ||
      (edge.target === nodeId &&
        pinnedFeatureIds.includes(featureIdFromNodeId(edge.source))),
  );
}

/** Compute graph element states without depending on the graph renderer or browser state. */
export function computeWorkspaceElementStates(
  nodes: readonly WorkspaceVisualNode[],
  edges: readonly WorkspaceVisualEdge[],
  options: WorkspaceElementStateOptions,
): Record<string, string[]> {
  const {
    level,
    hoveredFeatureId,
    pinnedFeatureIds,
    selectedFeatureIds,
    peekFeatureId,
    focusedFeatureId,
    activeFlow,
    screenLayerEnabled,
    showAllLines,
    screenGroups,
  } = options;
  const micro = level === "micro";
  const focusFeatureIds = pinnedFeatureIds.length
    ? pinnedFeatureIds
    : hoveredFeatureId
      ? [hoveredFeatureId]
      : [];
  const inFocus = new Set(focusFeatureIds);
  const previewFeatureId =
    pinnedFeatureIds.length &&
    hoveredFeatureId &&
    !inFocus.has(hoveredFeatureId)
      ? hoveredFeatureId
      : "";
  const near = new Set<string>();
  const extra = new Set<string>();
  const elementStates = new Map<string, string[]>();

  edges.forEach((edge) => {
    if (edge.data.kind === "area") {
      elementStates.set(edge.id, micro ? [] : ["lod"]);
      return;
    }

    const sourceFeatureId = featureIdFromNodeId(edge.source);
    const targetFeatureId = featureIdFromNodeId(edge.target);
    const hit =
      micro && (inFocus.has(sourceFeatureId) || inFocus.has(targetFeatureId));
    const peek =
      micro &&
      !!previewFeatureId &&
      (sourceFeatureId === previewFeatureId ||
        targetFeatureId === previewFeatureId);

    if (hit) {
      near.add(sourceFeatureId);
      near.add(targetFeatureId);
    }
    if (peek) {
      extra.add(sourceFeatureId);
      extra.add(targetFeatureId);
    }

    const trace =
      micro &&
      ((activeFlow && edge.data.layer === "flow") ||
        (!focusFeatureIds.length && edge.data.layer === "screen"));
    const state = hit
      ? ["shown"]
      : peek
        ? ["preview"]
        : trace
          ? ["trail"]
          : micro && showAllLines
            ? ["faint"]
            : [];
    elementStates.set(edge.id, state);
  });

  const mates = new Set(
    screenLayerEnabled && focusFeatureIds.length
      ? Object.keys(screenMates(screenGroups, focusFeatureIds))
      : [],
  );
  const previewMates = new Set(
    screenLayerEnabled && previewFeatureId
      ? Object.keys(screenMates(screenGroups, [previewFeatureId]))
      : [],
  );
  const selected = new Set(selectedFeatureIds);

  nodes.forEach((node) => {
    const featureId = featureIdFromNodeId(node.id);
    if (!featureId) {
      elementStates.set(node.id, []);
      return;
    }

    const state: string[] = [];
    const isMate = mates.has(featureId);
    const isPreviewMate = previewMates.has(featureId);
    if (selected.has(featureId)) state.push("selected");
    if (peekFeatureId === featureId) state.push("peek");
    if (focusedFeatureId === featureId) state.push("kfocus");

    const inFocusNow = inFocus.has(featureId) || near.has(featureId) || isMate;
    if (near.has(featureId) || inFocus.has(featureId) || extra.has(featureId)) {
      state.push("near");
    }
    if (isMate || isPreviewMate) state.push("mate");
    if (
      focusFeatureIds.length &&
      !inFocusNow &&
      !extra.has(featureId) &&
      !isPreviewMate
    ) {
      state.push(peekFeatureId ? "ghost" : "dim");
    }
    if (pinnedFeatureIds.length && !inFocusNow) state.push("hover-off");

    elementStates.set(node.id, state);
  });

  return Object.fromEntries(elementStates);
}
