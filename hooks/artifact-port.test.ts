import { expect, test } from "claude-code/testing";
import { builtInArtifactPort } from "./artifact-port";

const MAP = "https://claude.ai/artifact/map";

test("built-in adapter preserves the list/read/database request contracts", async () => {
  const requests: Record<string, unknown>[] = [];
  const answer = {
    result: { file_list: { ver: "v1", files: [] } },
    text: "ok",
  };
  const port = builtInArtifactPort(async (request) => {
    requests.push(request);
    return answer;
  });
  expect(await port.listFiles(MAP)).toBe(answer);
  expect(await port.readFile(MAP, "project/B1.dc.html", "/tmp/design")).toBe(
    answer,
  );
  expect(await port.listCollection(MAP, "pmFeatures")).toBe(answer);
  expect(requests).toEqual([
    { tool: "Artifact", action: "list", scope: "files", url: MAP },
    {
      tool: "Artifact",
      action: "read",
      url: MAP,
      path: "project/B1.dc.html",
      out_dir: "/tmp/design",
    },
    {
      tool: "ArtifactData",
      action: "list",
      url: MAP,
      collection: "pmFeatures",
      query: { limit: 1000 },
    },
  ]);
});

test("publishing keeps the existing page and companion-files arguments and stored capabilities", async () => {
  const requests: Record<string, unknown>[] = [];
  const port = builtInArtifactPort(async (request) => {
    requests.push(request);
    return { text: "Published" };
  });
  const files = { "boards/app.json": "/tmp/dist/boards/app.json" };
  expect(await port.publish(MAP, "/tmp/dist/index.html", files)).toEqual({
    text: "Published",
  });
  expect(requests).toEqual([
    {
      tool: "Artifact",
      action: "publish",
      url: MAP,
      file_path: "/tmp/dist/index.html",
      files,
    },
  ]);
  await expect(
    port.publish(MAP, "/tmp/dist/index.html", files, "v1"),
  ).rejects.toThrow("version preconditions");
  expect(requests).toHaveLength(1);
});

test("the adapter does not hide permission errors, tool failures or changed response shapes", async () => {
  const denial = {
    deny: "not granted",
    isError: true,
    text: "Permission denied",
  };
  const port = builtInArtifactPort(async () => denial);
  expect(await port.listFiles(MAP)).toBe(denial);
  expect(await port.readFile(MAP, "index.html", "/tmp/out")).toBe(denial);
  expect(await port.listCollection(MAP, "pmFeatures")).toBe(denial);
  const failing = builtInArtifactPort(async () => {
    throw new Error("Artifact is unavailable");
  });
  await expect(failing.listFiles(MAP)).rejects.toThrow(
    "Artifact is unavailable",
  );
});
