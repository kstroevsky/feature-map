import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

export function writeEdgeRichRelationships(
  cfg,
  size,
  { decisionGroupSize = 10, coverAllFeatures = true } = {},
) {
  const planDir = path.resolve(cfg.__dir, cfg.plan);
  const featureIds = Array.from(
    { length: size },
    (_, index) => `scale-${index + 1}`,
  );
  assert.ok(
    Number.isInteger(decisionGroupSize) && decisionGroupSize >= 2,
    "decision groups must contain at least two features",
  );
  const flows = [];
  for (let start = 0; start < featureIds.length; start += 25) {
    const features = featureIds.slice(start, start + 25);
    flows.push({
      id: `scale-flow-${flows.length + 1}`,
      title: `Synthetic flow ${flows.length + 1}`,
      persona: "Synthetic user",
      goal: "Exercise connected Workspace graph rendering",
      steps: features.map((feature, index) => ({
        title: `Step ${index + 1}`,
        does: `Use ${feature}`,
        screen: "",
        features: [feature],
      })),
    });
  }
  const decisions = [];
  const decisionStarts = coverAllFeatures
    ? Array.from(
        { length: Math.ceil(featureIds.length / decisionGroupSize) },
        (_, index) => index * decisionGroupSize,
      )
    : [0];
  for (const start of decisionStarts) {
    const features = featureIds.slice(start, start + decisionGroupSize);
    if (features.length < 2) continue;
    decisions.push({
      id: `scale-decision-${decisions.length + 1}`,
      question: `Synthetic decision ${decisions.length + 1}`,
      features,
    });
  }
  fs.writeFileSync(
    path.join(planDir, "flows.json"),
    JSON.stringify(flows, null, 2) + "\n",
  );
  fs.writeFileSync(
    path.join(planDir, "decisions.json"),
    JSON.stringify(decisions, null, 2) + "\n",
  );
  return {
    flowEdges: flows.reduce(
      (count, flow) => count + Math.max(0, flow.steps.length - 1),
      0,
    ),
    decisionEdges: decisions.reduce(
      (count, group) =>
        count + (group.features.length * (group.features.length - 1)) / 2,
      0,
    ),
    flowGroups: flows.length,
    decisionGroups: decisions.length,
    decisionGroupSizes: decisions.map((group) => group.features.length),
    maxDecisionGroupSize: Math.max(
      0,
      ...decisions.map((group) => group.features.length),
    ),
  };
}
