import type {
  DecisionGroup,
  FeatureLink,
  FeatureWithId,
  ScreenGroup,
} from "./relationships";

export interface FeatureConnectionFlow {
  id: string;
  title: string;
  steps: ReadonlyArray<{
    n: number;
    features: readonly string[];
  }>;
}

export interface FeatureConnectionFeature extends FeatureWithId {
  name: string;
}

export interface FeatureConnectionInput {
  featureId: string;
  flows: ReadonlyArray<FeatureConnectionFlow>;
  decisionGroups: ReadonlyArray<DecisionGroup>;
  screenGroups: ReadonlyArray<ScreenGroup>;
  features: ReadonlyArray<FeatureConnectionFeature>;
  linksByFeature: Readonly<
    Record<string, { links?: ReadonlyArray<FeatureLink> }>
  >;
  isFeature: (id: string) => boolean;
}

export interface FlowFeatureConnection {
  layer: "flows";
  flowId: string;
  title: string;
  stepNumbers: number[];
  totalSteps: number;
  firstStepNumber: number;
  relatedFeatureIds: string[];
}

export interface DecisionFeatureConnection {
  layer: "decisions";
  group: DecisionGroup;
  relatedFeatureIds: string[];
}

export interface ScreenFeatureConnection {
  layer: "screens";
  group: ScreenGroup;
  relatedFeatureIds: string[];
}

export interface OutgoingLinkFeatureConnection {
  layer: "links";
  direction: "outgoing";
  kind: string;
  otherFeatureId: string;
}

export interface IncomingLinkFeatureConnection {
  layer: "links";
  direction: "incoming";
  kind: string;
  otherFeatureId: string;
  otherFeatureName: string;
}

export type FeatureConnection =
  | FlowFeatureConnection
  | DecisionFeatureConnection
  | ScreenFeatureConnection
  | OutgoingLinkFeatureConnection
  | IncomingLinkFeatureConnection;

/** Project every relationship that the feature card shows, in display order. */
export function featureConnections(
  input: FeatureConnectionInput,
): FeatureConnection[] {
  const connections: FeatureConnection[] = [];

  input.flows.forEach((flow) => {
    const matchingSteps = flow.steps.filter((step) =>
      step.features.includes(input.featureId),
    );
    if (!matchingSteps.length) return;

    const firstIndex = flow.steps.findIndex((step) =>
      step.features.includes(input.featureId),
    );
    const adjacentFeatureIds = [
      ...(firstIndex > 0 ? flow.steps[firstIndex - 1]!.features : []),
      ...(flow.steps[firstIndex + 1]?.features || []),
    ];
    const seen = new Set<string>();
    const relatedFeatureIds = adjacentFeatureIds.filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return id !== input.featureId && input.isFeature(id);
    });

    connections.push({
      layer: "flows",
      flowId: flow.id,
      title: flow.title,
      stepNumbers: matchingSteps.map((step) => step.n),
      totalSteps: flow.steps.length,
      firstStepNumber: matchingSteps[0]!.n,
      relatedFeatureIds,
    });
  });

  input.decisionGroups.forEach((group) => {
    if (!group.ids.includes(input.featureId)) return;
    connections.push({
      layer: "decisions",
      group,
      relatedFeatureIds: group.ids.filter((id) => id !== input.featureId),
    });
  });

  input.screenGroups.forEach((group) => {
    if (!group.ids.includes(input.featureId)) return;
    connections.push({
      layer: "screens",
      group,
      relatedFeatureIds: group.ids.filter((id) => id !== input.featureId),
    });
  });

  (input.linksByFeature[input.featureId]?.links || []).forEach((link) => {
    if (!input.isFeature(link.to)) return;
    connections.push({
      layer: "links",
      direction: "outgoing",
      kind: link.kind,
      otherFeatureId: link.to,
    });
  });

  input.features.forEach((feature) => {
    (input.linksByFeature[feature.id]?.links || []).forEach((link) => {
      if (link.to !== input.featureId) return;
      connections.push({
        layer: "links",
        direction: "incoming",
        kind: link.kind,
        otherFeatureId: feature.id,
        otherFeatureName: feature.name,
      });
    });
  });

  return connections;
}
