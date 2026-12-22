import { relationshipDegree } from "../relationships";

export interface WorkspaceGraphNodeFeatureInput {
  id: string;
  name: string;
  area: string;
  status: string;
  setBy: boolean;
  calls: number;
  quality: boolean;
  isNew: boolean;
}

export interface WorkspaceGraphNodeFlowStep {
  n: number;
  features: readonly string[];
}

export interface WorkspaceGraphNodeInput {
  areas: readonly string[];
  features: readonly WorkspaceGraphNodeFeatureInput[];
  relationships: readonly { a: string; b: string }[];
  activeFlowSteps: readonly WorkspaceGraphNodeFlowStep[] | null;
  listActive: boolean;
  listIds: readonly string[];
  hasFilters: boolean;
  matchingFeatureIds: readonly string[];
  selectedFeatureAreas: readonly string[];
}

export interface WorkspaceGraphFeatureNode
  extends WorkspaceGraphNodeFeatureInput {
  degree: number;
  listPosition: number;
  highlighted: boolean;
  flowSteps: number[];
}

export interface WorkspaceGraphAreaNode {
  area: string;
  features: WorkspaceGraphFeatureNode[];
  count: number;
  statusCounts: Record<string, number>;
  approvedCount: number;
  highlightedCount: number;
  selectedCount: number;
}

export interface WorkspaceGraphNodeProjection {
  highlighting: boolean;
  areas: WorkspaceGraphAreaNode[];
}

/** Project ordered semantic area and feature nodes independently of the graph renderer. */
export function projectWorkspaceGraphNodes(
  input: WorkspaceGraphNodeInput,
): WorkspaceGraphNodeProjection {
  const degree = relationshipDegree(input.relationships);
  const flowStepsByFeature = new Map<string, number[]>();
  input.activeFlowSteps?.forEach((step) => {
    step.features.forEach((id) => {
      const steps = flowStepsByFeature.get(id) || [];
      steps.push(step.n);
      flowStepsByFeature.set(id, steps);
    });
  });

  const listPositions = new Map<string, number>();
  input.listIds.forEach((id, index) => listPositions.set(id, index + 1));

  const selectedCounts = new Map<string, number>();
  input.selectedFeatureAreas.forEach((area) => {
    selectedCounts.set(area, (selectedCounts.get(area) || 0) + 1);
  });

  const matchingFeatureIds = new Set(input.matchingFeatureIds);
  const hasActiveFlow = input.activeFlowSteps !== null;
  const highlighting = input.hasFilters || input.listActive || hasActiveFlow;
  const areas: WorkspaceGraphAreaNode[] = [];

  input.areas.forEach((area) => {
    const rows = input.features.filter((feature) => feature.area === area);
    if (!rows.length) return;

    const features = rows.map((feature) => {
      const listPosition = listPositions.get(feature.id) || 0;
      const flowSteps = flowStepsByFeature.get(feature.id) || [];
      const highlighted =
        (!input.hasFilters || matchingFeatureIds.has(feature.id)) &&
        (!input.listActive || listPosition > 0) &&
        (!hasActiveFlow || flowStepsByFeature.has(feature.id));
      const hasDegree = Object.prototype.hasOwnProperty.call(
        degree,
        feature.id,
      );

      return {
        ...feature,
        degree: hasDegree ? degree[feature.id]! : 0,
        listPosition,
        highlighted,
        flowSteps: [...flowSteps],
      };
    });

    const statusCounts = new Map<string, number>();
    features.forEach((feature) => {
      statusCounts.set(
        feature.status,
        (statusCounts.get(feature.status) || 0) + 1,
      );
    });
    const statusCountRecord = Object.fromEntries(statusCounts);

    areas.push({
      area,
      features,
      count: features.length,
      statusCounts: statusCountRecord,
      approvedCount: statusCountRecord.approved || 0,
      highlightedCount: highlighting
        ? features.filter((feature) => feature.highlighted).length
        : features.length,
      selectedCount: selectedCounts.get(area) || 0,
    });
  });

  return { highlighting, areas };
}
