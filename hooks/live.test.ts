import { expect, test } from "claude-code/testing";
import {
  listingFrom,
  savedFrom,
  docsFrom,
  FormatError,
  tierFor,
  buildParts,
  joinBuilds,
  callsIn,
  settleStep,
  publishProblems,
  changedRows,
  RUNTIME_PATHS,
} from "./live";

const H = "ab".repeat(32);

test("a listing is read from the typed record, limited to the design root", async () => {
  const r = {
    result: {
      file_list: {
        url: "u",
        ver: "17-ab",
        files: [
          {
            path: "project/B1.dc.html",
            content_type: "text/html",
            size_bytes: 10,
            sha256: H,
          },
          {
            path: "index.html",
            content_type: "text/html",
            size_bytes: 10,
            sha256: H,
          },
        ],
      },
    },
    text: "ignored",
  };
  expect(listingFrom(r, "project/")).toEqual({
    version: "17-ab",
    files: { "project/B1.dc.html": H },
    via: "record",
  });
});

test("without a record, the text answer still reads", async () => {
  const text =
    'Files of x (version 17-ab)\n- "project/B1.dc.html" text/html 10 bytes sha256 ABCDEF0123456789\n';
  expect(listingFrom({ text }, "project/")).toEqual({
    version: "17-ab",
    files: { "project/B1.dc.html": "abcdef0123456789" },
    via: "text",
  });
});

test("an answer it cannot read for certain stops the check instead of looking like a change", async () => {
  expect(() =>
    listingFrom({ text: "Something new\n* B1.dc.html, 10 B" }, "project/"),
  ).toThrow(FormatError);
  expect(() =>
    listingFrom({ result: { file_list: { ver: "1", files: [] } } }, "project/"),
  ).toThrow(FormatError);
  expect(() =>
    listingFrom(
      {
        result: {
          file_list: {
            ver: "1",
            files: [{ path: "project/a", sha256: "base64==" }],
          },
        },
      },
      "project/",
    ),
  ).toThrow(FormatError);
});

test("a read gives where the file was saved, and the database list gives its documents", async () => {
  expect(
    savedFrom(
      { result: { file_read: { saved_to: "/tmp/x/B1.dc.html", sha256: H } } },
      "/fallback",
    ),
  ).toEqual({ path: "/tmp/x/B1.dc.html", sha: H });
  expect(savedFrom({ text: "saved" }, "/fallback")).toEqual({
    path: "/fallback",
    sha: "",
  });
  expect(
    docsFrom({
      result: {
        db_read: {
          op: "list",
          collection: "pmHeal",
          docs: [{ id: "k1", data: { accepted: true } }],
        },
      },
    }),
  ).toEqual({ k1: { accepted: true } });
  expect(
    docsFrom({ text: '{"id":"k2","data":{"accepted":false}}\nnot json' }),
  ).toEqual({ k2: { accepted: false } });
});

// The build's output, as the tool prints it (tool/test/bind.test.mjs checks the tool still prints these shapes).
const BUILD = [
  "12 of 14 features bound · 5 with a walkthrough · 30 bindings on 2 boards",
  "  ✗ binding lost: export:2 share on B1.dc.html · Cancel",
  "  ! binding may point elsewhere: audit-log on B2.dc.html · Log (2 matches now)",
  "  + B1.dc.html: button “Print”",
  "  − B1.dc.html: button “Cancel”",
  "  ~ fix offered: export:2 share on B1.dc.html: “Cancel” → <button> “Close” (0.91)",
  "news recorded: 1 feature changed on the design",
  "  · changed on the design: export",
  "summary:",
  "  » Changed on the design: Export",
  "  » Bindings lost: Export (B1.dc.html · Cancel)",
  "build id: 0123456789abcdef",
  "wrote feature-map/dist/index.html",
  'publish files: {"boards/app.json":"feature-map/dist/boards/app.json"}',
].join("\n");

test("a rebuilt map goes to the tier its problems need", () => {
  const clean = BUILD.split("\n")
    .filter((l) => !/^\s+[✗!~]/.test(l))
    .join("\n");
  expect(tierFor(clean)).toBe("publisher");
  expect(tierFor(BUILD)).toBe("fixer"); // every lost binding has a fix offered
  expect(tierFor(BUILD.replace(/^\s+~ fix offered.*$/m, ""))).toBe("analyst"); // a lost binding with none needs judgment
  expect(
    tierFor(
      clean + "\n  ◦ variant no longer on the design: export~a on B1.dc.html",
    ),
  ).toBe("fixer");
});

test("the parts of a build the hand-off carries", () => {
  const p = buildParts(BUILD);
  expect(p.summary).toContain("12 of 14");
  expect(p.affected).toEqual(["  · changed on the design: export"]);
  expect(p.changes.length).toBe(2);
  expect(p.drift.length).toBe(3);
  expect(JSON.parse(p.files)).toEqual({
    "boards/app.json": "feature-map/dist/boards/app.json",
  });
  expect(
    callsIn(
      "Published.\n NEEDS DECISION: export:2 — Close or Dismiss?\nneeds decision: rename?",
    ),
  ).toEqual([
    "NEEDS DECISION: export:2 — Close or Dismiss?",
    "needs decision: rename?",
  ]);
});

test("settling: wait while the files to pull change, go when they hold still or the cap is reached", () => {
  const cap = 30 * 60000;
  let s = { sig: "", since: 0 };
  let r = settleStep(s, "a", 0, cap);
  expect(r.wait).toBe(true);
  s = r.next;
  r = settleStep(s, "a", 5 * 60000, cap);
  expect(r.wait).toBe(false);
  expect(r.next).toEqual({ sig: "", since: 0 });
  s = { sig: "", since: 0 };
  for (let k = 0; k < 6; k++) {
    r = settleStep(s, "x" + k, k * 5 * 60000, cap);
    expect(r.wait).toBe(true);
    s = r.next;
  }
  expect(settleStep(s, "y", 30 * 60000, cap).wait).toBe(false);
});

test("the tool's summary and build id are read from the build; a publish is compared file by file", () => {
  const p = buildParts(BUILD);
  expect(p.report).toEqual([
    "Changed on the design: Export",
    "Bindings lost: Export (B1.dc.html · Cancel)",
  ]);
  expect(p.id).toBe("0123456789abcdef");
  const b = {
    buildId: "0123456789abcdef",
    files: {
      "boards/a.json": "ab".repeat(32),
      "dc-runtime.js": "cd".repeat(32),
    },
  };
  expect(
    publishProblems(
      b,
      { "boards/a.json": "ab".repeat(16), "dc-runtime.js": "cd".repeat(32) },
      'x "buildId":"0123456789abcdef" y',
    ),
  ).toEqual([]);
  expect(
    publishProblems(b, { "boards/a.json": "ef".repeat(32) }, "old page"),
  ).toEqual([
    "boards/a.json on the map is not this build's",
    "dc-runtime.js is not on the map",
    "the map's page is not build 0123456789abcdef",
  ]);
});

test("the design's runtime is kept in its listing, outside the design root", () => {
  const r = {
    result: {
      file_list: {
        ver: "1",
        files: [
          { path: "project/B1.dc.html", sha256: "ab".repeat(32) },
          { path: "artifact-type/dc-runtime.js", sha256: "cd".repeat(32) },
          { path: "artifact-type/app.js", sha256: "ef".repeat(32) },
        ],
      },
    },
  };
  expect(Object.keys(listingFrom(r, "project/", RUNTIME_PATHS).files)).toEqual([
    "project/B1.dc.html",
    "artifact-type/dc-runtime.js",
  ]);
  expect(Object.keys(listingFrom(r, "project/").files)).toEqual([
    "project/B1.dc.html",
  ]);
});

test("a page of another build that shows the same content passes the publish check", () => {
  const files = { "boards/a.json": "ab".repeat(32) };
  const b = {
    buildId: "1111111111111111",
    contentId: "c0c0c0c0c0c0c0c0",
    files,
  };
  const live = { "boards/a.json": "ab".repeat(32) };
  expect(
    publishProblems(
      b,
      live,
      'x "buildId":"2222222222222222","contentId":"c0c0c0c0c0c0c0c0" y',
    ),
  ).toEqual([]);
  expect(
    publishProblems(
      b,
      live,
      'x "buildId":"2222222222222222","contentId":"d1d1d1d1d1d1d1d1" y',
    ),
  ).toEqual(["the map's page is not build 1111111111111111"]);
  expect(
    publishProblems(
      { buildId: b.buildId, files },
      live,
      'x "contentId":"c0c0c0c0c0c0c0c0" y',
    ),
  ).toEqual(["the map's page is not build 1111111111111111"]);
  expect(
    publishProblems(
      b,
      { "boards/a.json": "ef".repeat(32) },
      '"contentId":"c0c0c0c0c0c0c0c0"',
    ),
  ).toEqual(["boards/a.json on the map is not this build's"]);
});

test("only the feature rows a fold or import added or changed are handed on", () => {
  const before =
    '[\n {"name":"A","phase":"1"},\n {"name":"B","phase":"1"}\n]\n';
  const after =
    '[\n {"name":"A","phase":"1"},\n {"name":"B","phase":"2"},\n {"name":"C","phase":"1"}\n]\n';
  expect(changedRows(before, after)).toEqual([
    '{"name":"B","phase":"2"}',
    '{"name":"C","phase":"1"}',
  ]);
  expect(changedRows(after, after)).toEqual([]);
  expect(changedRows(before, '[{"name":"A",\n"phase":"1"}]')).toBeNull();
});

test("two builds in a row are told as one: the later one's state, and what either changed", () => {
  const later = [
    "12 of 14 features bound",
    "  · moved to another phase: Print",
    "summary:",
    "  » Moved to another phase: Print (1 → 2)",
    "build id: fedcba9876543210",
    'publish files: {"boards/b.json":"x"}',
  ].join("\n");
  const both = joinBuilds(BUILD, later);
  const [p, first, last] = [both, BUILD, later].map(buildParts);
  expect([p!.summary, p!.id, p!.files]).toEqual([
    last!.summary,
    last!.id,
    last!.files,
  ]);
  expect(p!.affected).toEqual([...first!.affected, ...last!.affected]);
  expect(p!.changes).toEqual(first!.changes);
  // The lost binding of the first is found no more.
  expect(p!.drift).toEqual([]);
  expect(tierFor(both)).toBe("publisher");
  expect(p!.report).toEqual([
    "Changed on the design: Export",
    "Moved to another phase: Print (1 → 2)",
  ]);
  const same = joinBuilds(BUILD, "12 bound\n  » No change to any feature.");
  expect(buildParts(same).report).toEqual(["Changed on the design: Export"]);
  expect(joinBuilds("", later)).toBe(later);
});
