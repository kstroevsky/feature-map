import assert from "node:assert/strict";
import { test } from "node:test";
import { schemaOf, validate } from "../lib/validation.mjs";

const schema = schemaOf("pm-documents");
assert.ok(schema?.definitions, "PM document schema is available");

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

test("PM design-match schema describes accepted matches and their feature", () => {
  const definition = schema.definitions.pmHeal;
  assert.deepEqual(
    validate(
      definition,
      { accepted: true, feature: "feature-1" },
      "pmHeal",
    ),
    [],
  );
  assert.deepEqual(validate(definition, {}, "pmHeal"), []);
  assert.match(
    validate(
      definition,
      { accepted: "yes", feature: 42 },
      "pmHeal",
    ).join("\n"),
    /pmHeal\.accepted: expected boolean, found string/,
  );
  assert.match(
    validate(definition, { feature: 42 }, "pmHeal").join("\n"),
    /pmHeal\.feature: expected string, found number/,
  );
});
