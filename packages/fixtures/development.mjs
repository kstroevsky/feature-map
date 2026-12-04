// A synthetic, disposable project for the standalone development server.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { init } from "../../tool/lib/setup.mjs";

export function developmentFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-dev-fixture-"));
  try {
    const { dir, cfg } = init("feature-map", {
      name: "Sample product",
      root,
      phases: ["Ready", "Later"],
      canvases: [{ id: "sample", kind: "html", title: "Sample design", url: "https://example.invalid/design" }]
    });
    const boardDir = path.join(root, "design/sample");
    fs.mkdirSync(boardDir, { recursive: true });
    fs.writeFileSync(path.join(boardDir, "Sample.html"), `<!doctype html><html><body>
      <header><h1>Sample product</h1></header>
      <main><button type="button">Explore feature map</button></main>
    </body></html>`);

    const configFile = path.join(dir, "config.json");
    const configuration = JSON.parse(fs.readFileSync(configFile, "utf8"));
    configuration.canvases[0].boards = [{ file: "Sample.html", title: "Sample screen", w: 800, h: 500 }];
    fs.writeFileSync(configFile, JSON.stringify(configuration, null, 2));
    fs.writeFileSync(path.join(dir, cfg.features.file), JSON.stringify([
      { name: "Explore feature map", area: "Onboarding", phase: "ready", status: "drawn" },
      { name: "Review a feature", area: "Planning", phase: "later", status: "planned" },
      { name: "Connect related features", area: "Planning", phase: "later", status: "planned" }
    ], null, 2));
    return { configFile, dispose: () => fs.rmSync(root, { recursive: true, force: true }) };
  } catch (error) {
    fs.rmSync(root, { recursive: true, force: true });
    throw error;
  }
}
