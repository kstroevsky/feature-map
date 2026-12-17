// The data a built map gives its panel, read the way the browser does: the data files the page links beside it, then
// the build's own fields the page adds. Tests use it instead of picking JSON out of the page.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const DATA =
  /<script src="(data\/[^"]+)"><\/script>|<script>(Object\.assign\(window\.FEATURE_BIND,[\s\S]*?)<\/script>/g;

/**
 * The page's data scripts in page order: [served path or null, code].
 * @param {string} html
 * @param {(served: string) => string} read
 * @returns {Array<[string | null, string]>}
 */
export function dataScripts(html, read) {
  return [...html.matchAll(DATA)].map((m) =>
    m[1] ? [m[1], read(m[1])] : [null, m[2]],
  );
}

/**
 * window.PROJECT, FEATURE_ROWS, PM_DATA and FEATURE_BIND as the page leaves them, as plain values.
 * @param {string} html
 * @param {(served: string) => string} read
 */
export function pageData(html, read) {
  return run(dataScripts(html, read).map(([, code]) => code));
}

/**
 * pageData for a page served over HTTP, its files fetched beside it.
 * @param {string} html
 * @param {(served: string) => Promise<string>} fetchText
 */
export async function servedData(html, fetchText) {
  return run(
    await Promise.all(
      [...html.matchAll(DATA)].map((m) =>
        m[1] ? fetchText(m[1]) : Promise.resolve(m[2]),
      ),
    ),
  );
}

/**
 * pageData for a build's output folder.
 * @param {string} out
 */
export function builtData(out) {
  return pageData(fs.readFileSync(path.join(out, "index.html"), "utf8"), (k) =>
    fs.readFileSync(path.join(out, k), "utf8"),
  );
}

/**
 * Runs the data scripts. The reference's script puts its markup before itself in the page; here that markup is kept
 * as window.__reference.
 * @param {string[]} codes
 */
function run(codes) {
  /** @type {Record<string, unknown>} */
  const window = {};
  const context = vm.createContext({
    window,
    document: {
      currentScript: {
        /** @param {string} _where @param {string} html */
        insertAdjacentHTML(_where, html) {
          window.__reference = html;
        },
      },
    },
  });
  for (const code of codes) vm.runInContext(code, context);
  return JSON.parse(JSON.stringify(window));
}
