import { featureConnections } from "../graph/feature-connections";
import { decisionGroups, screenGroups } from "../graph/relationships";
import { matchesRow } from "../features/feature-filter";
import { createQueryExecutors } from "./runtime";

export const DEFAULT_QUERY_CORE = {
  featureConnections,
  decisionGroups,
  screenGroups,
  matchesRow,
};

const defaultExecutors = createQueryExecutors(DEFAULT_QUERY_CORE);

export const queryProjectContext = defaultExecutors.queryProjectContext;
export const queryFeature = defaultExecutors.queryFeature;
export const querySearchFeatures = defaultExecutors.querySearchFeatures;
export const queryRelationships = defaultExecutors.queryRelationships;
export const queryUserFlows = defaultExecutors.queryUserFlows;
export const queryDecisions = defaultExecutors.queryDecisions;
export const queryDesignEvidence = defaultExecutors.queryDesignEvidence;
