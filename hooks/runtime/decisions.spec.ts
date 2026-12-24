import { describe, expect, it, vi } from "vitest";
import { applyAcceptedFixes, foldInto } from "./decisions";
import * as project from "./project";
import type { Ctx } from "./project";

const digest = (letter: string) => letter.repeat(64);
const healFile = "/proj/feature-map/heal.json";
const bindingsFile = "/proj/feature-map/bindings.json";

type Offer = { key: string; feature: string; proposalHash: string };
type Decision = {
  accepted: boolean;
  feature: string;
  proposalHash: string;
};

function harness(options: {
  offers: Offer[];
  decisions: Record<string, Decision>;
  healExit?: number;
  buildExit?: number;
  keepPending?: boolean;
}) {
  const files: Record<string, string> = {
    [healFile]: JSON.stringify(options.offers),
    [bindingsFile]: "original bindings",
  };
  const calls: string[][] = [];
  const $ = {
    fs: {
      exists: vi.fn(async (path: string) => path in files),
      read: vi.fn(async (path: string) => files[path]),
      write: vi.fn(async (path: string, text: string) => {
        files[path] = text;
      }),
    },
    tool: {
      call: vi.fn(async () => ({
        result: {
          db_read: {
            docs: Object.entries(options.decisions).map(([id, data]) => ({
              id,
              data,
            })),
          },
        },
      })),
    },
    process: {
      run: vi.fn(async (argv: string[]) => {
        calls.push(argv);
        if (argv[2] === "heal") {
          if (options.healExit) {
            return {
              exitCode: options.healExit,
              stdout: "",
              stderr: "heal failed",
            };
          }
          files[bindingsFile] = "applied bindings";
          const count = String(argv[5] || "").split(",").length;
          return {
            exitCode: 0,
            stdout: `${count} rule(s) updated in bindings.json`,
            stderr: "",
          };
        }
        if (argv[2] === "build") {
          if (!options.keepPending) files[healFile] = "[]";
          else files[healFile] = JSON.stringify(options.offers);
          return {
            exitCode: options.buildExit || 0,
            stdout:
              "12 of 14 features bound\nbuild id: abc123\npublish files: {}",
            stderr: options.buildExit ? "build failed" : "",
          };
        }
        if (argv[2] === "fold") {
          return {
            exitCode: 0,
            stdout: "snapshot of the map's calls written to pm-snapshot.json",
            stderr: "",
          };
        }
        throw new Error(`unexpected command ${argv[2]}`);
      }),
    },
    agent: {
      spawn: vi.fn(async () => ({ agentId: "publisher-1" })),
    },
  };
  const c: Ctx = {
    root: "/proj",
    own: false,
    home: "/proj",
    mk: { config: "feature-map/.feature-map.json", map: "https://map.invalid" },
    cfgPath: "/proj/feature-map/config.json",
    cfgDir: "/proj/feature-map",
    cfg: { heal: "heal.json", rules: "bindings.json", out: "dist" },
    tool: "/proj/tool/bind.mjs",
    pullDir: "/proj/feature-map/.pull",
    canvases: [],
  };
  return { $, c, files, calls };
}

const offer = (key: string, letter: string): Offer => ({
  key,
  feature: `feature-${key}`,
  proposalHash: digest(letter),
});
const decision = (item: Offer): Decision => ({
  accepted: true,
  feature: item.feature,
  proposalHash: item.proposalHash,
});

describe("accepted design match application", () => {
  it("applies an unchanged proposal by its recorded fingerprint and verifies the rebuild", async () => {
    const item = offer("binding-1", "a");
    const h = harness({
      offers: [item],
      decisions: { [item.key]: decision(item) },
    });

    await expect(applyAcceptedFixes(h.$, h.c)).resolves.toContain(
      "1 accepted fix(es) applied",
    );
    expect(h.calls.map((call) => call[2])).toEqual(["heal", "build"]);
    expect(h.calls[0]?.[5]).toBe(`${item.key}=${item.proposalHash}`);
    expect(h.files[bindingsFile]).toBe("applied bindings");
    expect(JSON.parse(h.files[healFile]!)).toEqual([]);
  });

  it("applies multiple accepted proposals with their separate fingerprints", async () => {
    const first = offer("binding-1", "a");
    const second = offer("binding-2", "b");
    const h = harness({
      offers: [first, second],
      decisions: {
        [first.key]: decision(first),
        [second.key]: decision(second),
      },
    });

    await expect(applyAcceptedFixes(h.$, h.c)).resolves.toContain(
      "2 accepted fix(es) applied",
    );
    expect(h.calls[0]?.[5]).toBe(
      `${first.key}=${first.proposalHash},${second.key}=${second.proposalHash}`,
    );
  });

  it("ignores stale database approvals", async () => {
    const current = offer("binding-1", "a");
    const stale = { ...decision(current), proposalHash: digest("b") };
    const h = harness({
      offers: [current],
      decisions: { [current.key]: stale },
    });

    await expect(applyAcceptedFixes(h.$, h.c)).resolves.toBeNull();
    expect(h.calls).toEqual([]);
    expect(h.files[bindingsFile]).toBe("original bindings");
  });

  it("does not rebuild after a failed CLI application", async () => {
    const item = offer("binding-1", "a");
    const h = harness({
      offers: [item],
      decisions: { [item.key]: decision(item) },
      healExit: 1,
    });

    await expect(applyAcceptedFixes(h.$, h.c)).rejects.toThrow(
      "accepted design matches could not be applied: heal failed",
    );
    expect(h.calls.map((call) => call[2])).toEqual(["heal"]);
    expect(h.files[bindingsFile]).toBe("original bindings");
    expect(h.files[healFile]).toBe(JSON.stringify([item]));
  });

  it("rolls bindings and the reviewed proposal back when rebuilding fails", async () => {
    const item = offer("binding-1", "a");
    const h = harness({
      offers: [item],
      decisions: { [item.key]: decision(item) },
      buildExit: 1,
    });

    await expect(applyAcceptedFixes(h.$, h.c)).rejects.toThrow(
      "build after accepted design matches failed: build failed",
    );
    expect(h.files[bindingsFile]).toBe("original bindings");
    expect(h.files[healFile]).toBe(JSON.stringify([item]));
  });

  it("rolls back if an accepted proposal remains pending after a successful build", async () => {
    const item = offer("binding-1", "a");
    const h = harness({
      offers: [item],
      decisions: { [item.key]: decision(item) },
      keepPending: true,
    });

    await expect(applyAcceptedFixes(h.$, h.c)).rejects.toThrow(
      "accepted design matches remain pending after rebuild",
    );
    expect(h.files[bindingsFile]).toBe("original bindings");
    expect(h.files[healFile]).toBe(JSON.stringify([item]));
  });
});

describe("PM call folding", () => {
  it("includes durable agent tasks in the project snapshot export", async () => {
    const h = harness({ offers: [], decisions: {} });
    const task = {
      id: "task-1",
      featureIds: ["feature-1"],
      instruction: "Implement the export feature",
      status: "completed",
      result: { summary: "Implementation complete" },
      createdAt: "2026-12-19T00:00:00.000Z",
      updatedAt: "2026-12-19T00:05:00.000Z",
    };
    const readCollection = vi
      .spyOn(project, "readCollection")
      .mockImplementation(async (_$, _c, collection) =>
        collection === "pmTasks" ? { "task-1": task } : {},
      );

    try {
      await expect(foldInto(h.$, h.c)).resolves.toMatchObject({
        snapshot: true,
      });
      expect(readCollection).toHaveBeenCalledWith(h.$, h.c, "pmTasks");
      const exported = JSON.parse(
        h.files[`${h.c.pullDir}/pm-export.json`] || "{}",
      );
      expect(exported.pmTasks).toEqual({ "task-1": task });
    } finally {
      readCollection.mockRestore();
    }
  });
});
