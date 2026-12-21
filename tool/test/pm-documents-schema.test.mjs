import assert from "node:assert/strict";
import { test } from "node:test";
import { schemaOf, validate } from "../lib/validation.mjs";

const schema = schemaOf("pm-documents");
assert.ok(schema?.definitions, "PM document schema is available");

test("PM feature schema accepts additive approvedAt timestamp and preserves 0.11.0 records", () => {
  const definition = schema.definitions.pmFeatures;
  assert.deepEqual(
    validate(
      definition,
      { cond: "approved", approvedAt: "2026-03-10T12:00:00.000Z" },
      "pmFeatures",
    ),
    [],
  );
  assert.deepEqual(
    validate(definition, { cond: "approved", approvedAt: null }, "pmFeatures"),
    [],
  );
  assert.deepEqual(
    validate(definition, { cond: "approved" }, "pmFeatures"),
    [],
  );
  assert.match(
    validate(
      definition,
      { cond: "approved", approvedAt: 42 },
      "pmFeatures",
    ).join("\n"),
    /pmFeatures\.approvedAt: expected string or null, found number/,
  );
});

test("PM idea schema describes the fields written by workspace commands", () => {
  const definition = schema.definitions.pmIdeas;
  const record = {
    f: "feature-1",
    kind: "idea",
    text: "A useful idea",
    done: false,
    created: "2026-12-13T12:00:00.000Z",
    deleted: false,
  };

  assert.deepEqual(validate(definition, record, "pmIdeas"), []);
  assert.deepEqual(validate(definition, {}, "pmIdeas"), []);
  assert.match(
    validate(definition, { ...record, done: "yes" }, "pmIdeas").join("\n"),
    /pmIdeas\.done: expected boolean, found string/,
  );
});

test("PM flow schema describes persisted review notes", () => {
  const definition = schema.definitions.pmFlows;
  assert.deepEqual(
    validate(
      definition,
      { status: "changes", note: "Clarify this step" },
      "pmFlows",
    ),
    [],
  );
  assert.match(
    validate(definition, { note: 42 }, "pmFlows").join("\n"),
    /pmFlows\.note: expected string, found number/,
  );
});

test("PM task schema describes durable agent task records", () => {
  const definition = schema.definitions.pmTasks;
  const record = {
    id: "task-1",
    featureIds: ["feature-1"],
    instruction: "Implement the export feature",
    context: { feature: { id: "feature-1", name: "Export" } },
    status: "running",
    assignee: "Claude",
    result: { summary: "Implementation complete", proposalIds: ["proposal-1"] },
    createdAt: "2026-12-19T00:00:00.000Z",
    updatedAt: "2026-12-19T00:05:00.000Z",
    dispatchedAt: "2026-12-19T00:01:00.000Z",
    by: "user-1",
    at: "2026-12-19T00:00:00.000Z",
  };

  assert.deepEqual(validate(definition, record, "pmTasks"), []);
  assert.match(
    validate(
      definition,
      { ...record, featureIds: "feature-1" },
      "pmTasks",
    ).join("\n"),
    /pmTasks\.featureIds: expected array, found string/,
  );
  assert.match(
    validate(definition, { ...record, status: 42 }, "pmTasks").join("\n"),
    /pmTasks\.status: expected string, found number/,
  );
});

test("PM design-match schema describes accepted matches and their feature", () => {
  const definition = schema.definitions.pmHeal;
  assert.deepEqual(
    validate(definition, { accepted: true, feature: "feature-1" }, "pmHeal"),
    [],
  );
  assert.deepEqual(validate(definition, {}, "pmHeal"), []);
  assert.match(
    validate(definition, { accepted: "yes", feature: 42 }, "pmHeal").join("\n"),
    /pmHeal\.accepted: expected boolean, found string/,
  );
  assert.match(
    validate(definition, { feature: 42 }, "pmHeal").join("\n"),
    /pmHeal\.feature: expected string, found number/,
  );
});

test("suggestions schema preserves improve/add and accepts additive agent proposals", () => {
  const suggestionsSchema = schemaOf("suggestions");
  assert.ok(suggestionsSchema, "suggestions schema is available");

  const valid = [
    {
      id: "legacy-improve",
      kind: "improve",
      title: "Tighten export validation",
      features: ["export-pdf"],
      problem: "Blank filename allowed",
      proposal: "Require a non-empty filename",
    },
    {
      id: "legacy-add",
      kind: "add",
      title: "CSV export",
      area: "Export",
      phase: 2,
      proposal: "Add CSV download beside PDF",
    },
    {
      id: "agent-change",
      kind: "feature-change",
      title: "Move export to Phase 1",
      features: ["export-pdf"],
      problem: "Users ask for exports during onboarding",
      proposal: "Promote export-pdf to Phase 1",
      taskId: "task-42",
      proposedBy: "claude-code",
      createdAt: "2026-12-20T18:00:00.000Z",
      changes: { phase: "1", priority: "must" },
    },
    {
      id: "agent-rel",
      kind: "relationship",
      title: "Export depends on auth",
      features: ["export-pdf", "sign-in"],
      relation: { from: "export-pdf", to: "sign-in", kind: "depends_on" },
      taskId: "task-42",
      proposedBy: "claude-code",
    },
    {
      id: "agent-dec",
      kind: "decision",
      title: "Use async export queue",
      decisionId: "dec-export-mode",
      features: ["export-pdf"],
      proposal: "Queue large exports on a background worker",
    },
  ];
  assert.deepEqual(validate(suggestionsSchema, valid, "suggestions"), []);

  const invalidKind = validate(
    suggestionsSchema,
    [{ id: "bad", kind: "delete-all", title: "Invalid" }],
    "suggestions",
  );
  assert.match(invalidKind.join("\n"), /suggestions\[0\]\.kind/);

  const invalidExtra = validate(
    suggestionsSchema,
    [{ id: "bad-extra", kind: "improve", title: "Extra", unknownField: true }],
    "suggestions",
  );
  assert.match(invalidExtra.join("\n"), /unknownField/);
});
