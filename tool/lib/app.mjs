// @ts-check
// The app check: which features the app itself has, read from its source and, when given, from what a built app
// showed. The canvas says how a feature is drawn; the app says whether it exists. A feature is matched by its code
// (`ED-04` in a comment, a test or a device flow), by the labels its description quotes, by the words of the design
// elements bound to it, and by the app's own strings whose words its description contains. Each match keeps its file,
// line and screen. What someone decided after reading the code (plan/app.json) wins over the match.

import fs from "node:fs";
import path from "node:path";
import { pageAnswer, placesHeld, readAnswer } from "./answers.mjs";
import { replaceAnswer } from "./answers-kept.mjs";
import { compareLimits } from "./app-limits.mjs";
import { rel } from "./canvas.mjs";
import { SOURCE_EXT, codeView } from "./code-view.mjs";
import { notThere, sourceAt } from "./ref.mjs";
import { loadFeatures, scan } from "./project.mjs";
import { liveNorm, shownTexts } from "./html.mjs";
import {
  codePattern,
  codesIn,
  featureCode,
  quotedLabels,
} from "./evidence.mjs";
import { TOOL_DIR, evidenceRoot, inside, isOwnMap } from "./paths.mjs";
import { SKIP_DIRS } from "./project-files.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").BindingIndex} BindingIndex */
/** @typedef {"ui" | "code" | "partial" | "mention" | "missing" | "removed" | "none"} AppState */
/** @typedef {"in" | "partial" | "missing" | "removed"} VerdictState */
/**
 * One match. code: the feature's code in source; test: in a test or device flow; label: a label its description
 * quotes; bound: the words of a design element bound to it; phrase: an app string whose words its description holds;
 * term: a technical word of its description in the code; ui: one of these seen in a built app's screen.
 * @typedef {{ kind: "code" | "test" | "label" | "bound" | "phrase" | "term" | "ui", path: string, line: number, text: string, neg?: boolean }} AppHit
 */
/** @typedef {import("./types.js").AppVerdict} AppVerdict */
/** @typedef {import("./types.js").Standing} Standing */
/**
 * verdict: the answer of someone who read the code, only while it holds; standing: of the verdict, or why `earlier` no
 * longer holds (an answer made before answers recorded their code has none); earlier: the answer to check again.
 * With several branches read (app-branches.mjs), only: the branch it is on, when the main line does not have it, and
 * main: what was found there then; on: the branches whose state differs from the main line's.
 * @typedef {{ state: AppState, auto: AppState, screens: string[], hits: AppHit[], related: string[], verdict?: AppVerdict, standing?: Standing, earlier?: AppVerdict, limits?: import("./app-limits.mjs").Limit[], only?: string, main?: AppState, on?: Array<[branch: string, state: AppState]> }} AppFeature
 */
/**
 * @typedef {object} AppReport
 * @property {string[]} dirs  the folders read, relative to the project
 * @property {{ source: number, tests: number, dicts: number }} files
 * @property {string[]} screens
 * @property {Array<{ name: string, path: string, texts: number }>} ui  built-app screens read
 * @property {string[]} [missing]  what to say about folders and saved screens that the branch being read does not have
 * @property {Record<string, AppFeature>} byFeature
 * @property {Record<AppState, number> & { inApp: number, features: number, checked: number, words: number, main?: number, elsewhere?: number }} counts  words: in the app by its words only,
 *   with nobody having read the code and no built screen showing it; main and elsewhere: on the main line, and only on
 *   another branch, when several are read
 * @property {Array<{ branch: string, commit: string, at: string } | { branch: string, missing: true }>} [branches]  the
 *   other branches the config lists, as they were read
 */
/** @typedef {import("./types.js").AppOptions} AppOptions */

const MARKUP_EXT = new Set([".html", ".htm", ".xml", ".vue", ".svelte"]);
const JS_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const TEST_RE =
  /(^|\/)(tests?|__tests__|__mocks__|mocks?|__fixtures__|fixtures?|e2e|\.maestro|androidTest|testing|spec|stories)(\/|$)|\.(test|spec|stories|e2e)\.[a-z]+$/i;
const DICT_RE =
  /(^|\/)(i18n|l10n|locales?|lang|langs|translations?)(\/|$)|(^|\/)values(-[\w-]+)?\/strings\.xml$|\.(strings|po|arb|xliff|resx)$/i;
const SCREEN_RE = /^(.+?)(Screen|Page|Activity|Fragment|ViewController)$/;
const NEGATIVE_RE =
  /\b(removed|deprecated|unsupported|not (yet )?(supported|implemented|available)|won'?t do|todo|fixme)\b|удал[её]н|не поддерж|не реализ|убран/i;
// Words that say nothing about a feature, in the languages feature lists are written in.
const STOP = new Set(
  (
    "the and for with from that this when then than into onto over under upon each every all any some not but are was " +
    "were has have had its it's can may must should will would could also only just via per one two use uses used using " +
    "show shows allow allows let lets make makes keep keeps give gives get gets set sets user users app screen button " +
    "который которая которые чтобы через после перед только также если или для при без под над все всех всем это этот " +
    "эта эти его её их как что где когда она оно они был была были быть есть нет может можно нужно каждый каждая " +
    "позволять позволяет показывать показывает поддерживать поддерживает давать дает использовать использует"
  ).split(" "),
);
const MAX_FILES = 8000,
  MAX_BYTES = 1024 * 1024;
const IN_APP = new Set(["ui", "code", "partial"]);

/** True when the state says the feature exists in the app. @param {string | undefined | null} s */
export function inApp(s) {
  return IN_APP.has(String(s));
}

/**
 * The app check's settings: `import.app` in the config, its paths relative to the config's folder. Without `code`
 * there is nothing to read and the check is off.
 * @param {WorkspaceConfig} cfg
 * @returns {AppOptions | null}
 */
export function appOptions(cfg) {
  const o = cfg.import && /** @type {any} */ (cfg.import).app;
  if (!o || !Array.isArray(o.code) || !o.code.length) return null;
  const branches = Array.isArray(o.branches)
    ? [...new Set(o.branches.map(String))].filter((b) => b !== o.ref)
    : [];
  return {
    code: o.code.map((/** @type {string} */ p) => rel(cfg, p)),
    ui: (o.ui || []).map((/** @type {string} */ p) => rel(cfg, p)),
    phase: typeof o.phase === "string" ? o.phase : "",
    exclude: Array.isArray(o.exclude) ? o.exclude.map(String) : [],
    ...(typeof o.ref === "string" && o.ref ? { ref: o.ref } : {}),
    ...(branches.length ? { branches } : {}),
    ...(Array.isArray(o.skipRefs) ? { skipRefs: o.skipRefs.map(String) } : {}),
  };
}

/**
 * Where the last check is kept. It is about one state of the code, so a map on a branch of its own does not commit it.
 * @param {WorkspaceConfig} cfg
 */
export function appPath(cfg) {
  if (isOwnMap(cfg)) return rel(cfg, ".cache/app.json");
  return rel(cfg, (cfg.layout || 1) >= 2 ? "log/app.json" : "app.json");
}

/** Where the decisions made after reading the code are kept: Claude's drafts, beside the other plan files. @param {WorkspaceConfig} cfg */
export function verdictsPath(cfg) {
  return cfg.plan
    ? path.join(rel(cfg, cfg.plan), "app.json")
    : rel(cfg, "app-verdicts.json");
}

/** @param {WorkspaceConfig} cfg @returns {Record<string, AppVerdict>} */
export function readVerdicts(cfg) {
  const f = verdictsPath(cfg);
  if (!fs.existsSync(f)) return {};
  const raw = JSON.parse(fs.readFileSync(f, "utf8"));
  return (raw && raw.features) || {};
}

/** @param {string} p */
const realPath = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};

/**
 * Where the file of answers finds its schema: as it says, else in the project's own copy of the tool. A copy outside
 * the project, as the plugin's, is on one computer only.
 * @param {WorkspaceConfig} cfg
 * @param {string} f  the file
 * @returns {string | undefined}
 */
function schemaLine(cfg, f) {
  const said = fs.existsSync(f)
    ? JSON.parse(fs.readFileSync(f, "utf8"))?.$schema
    : undefined;
  const dir = realPath(path.dirname(f));
  const home = realPath(
    (!isOwnMap(cfg) && evidenceRoot({ ...cfg, import: undefined })) ||
      cfg.__dir,
  );
  if (
    typeof said === "string" &&
    (/^[a-z][a-z\d+.-]+:/i.test(said) || inside(home, path.resolve(dir, said)))
  )
    return said;
  const own = path.join(realPath(TOOL_DIR), "schemas", "app.schema.json");
  return inside(home, own)
    ? path.relative(dir, own).split(path.sep).join("/")
    : said;
}

/**
 * Records a decision about one feature (or clears it with state null), in a stable order.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {AppVerdict | null} v
 * @param {import("./types.js").CodeView} [view]  the code it is about: the answers of other branches stay beside it
 * @param {import("./answers-kept.mjs").Listed} [listed]  the branches the map reads, when there are several
 */
export function writeVerdict(cfg, id, v, view, listed) {
  const all = readVerdicts(cfg);
  if (v) all[id] = view ? replaceAnswer(all[id], v, view, listed) : v;
  else delete all[id];
  /** @type {Record<string, AppVerdict>} */
  const sorted = {};
  for (const k of Object.keys(all).sort()) sorted[k] = all[k];
  const f = verdictsPath(cfg);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(
    f,
    JSON.stringify(
      {
        $schema: schemaLine(cfg, f),
        features: sorted,
      },
      null,
      1,
    ) + "\n",
  );
}

// ---------- reading source ----------

/** @param {string} src @param {number} start @param {'"' | "'"} quote */
function skipQuoted(src, start, quote) {
  let i = start + 1;
  while (i < src.length) {
    if (src[i] === "\\") {
      i += src[i + 1] === "\r" && src[i + 2] === "\n" ? 3 : 2;
      continue;
    }
    if (src[i] === quote) return i + 1;
    if (src[i] === "\n" || src[i] === "\r") return i;
    i++;
  }
  return src.length;
}

/** @param {string} src @param {number} at */
function regexMayStart(src, at) {
  let previous = at - 1;
  while (previous >= 0 && /\s/.test(src[previous])) previous--;
  if (previous < 0) return true;
  if ("([{=,:;!?&|+-*%^~>".includes(src[previous])) return true;
  return /\b(?:return|throw|case|delete|void|typeof|instanceof|in|of|yield|await|else|do)\s*$/.test(
    src.slice(Math.max(0, previous - 24), previous + 1),
  );
}

/** @param {string} src @param {number} start */
function skipRegexLiteral(src, start) {
  let i = start + 1;
  let inClass = false;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "\n" || ch === "\r") return i;
    if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    else if (ch === "/" && !inClass) {
      i++;
      while (/[a-z]/i.test(src[i] ?? "")) i++;
      return i;
    }
    i++;
  }
  return src.length;
}

/** @param {string} src @param {number} start */
function skipTemplateExpression(src, start) {
  let depth = 1;
  let i = start;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === '"' || ch === "'") {
      i = Math.max(i + 1, skipQuoted(src, i, ch));
      continue;
    }
    if (ch === "`") {
      i = Math.max(i + 1, skipTemplate(src, i));
      continue;
    }
    if (ch === "/" && next === "/") {
      const end = src.indexOf("\n", i + 2);
      i = end < 0 ? src.length : end + 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end < 0 ? src.length : end + 2;
      continue;
    }
    if (ch === "/" && regexMayStart(src, i)) {
      i = Math.max(i + 1, skipRegexLiteral(src, i));
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return i;
    i++;
  }
  return src.length;
}

/** @param {string} src @param {number} start */
function skipTemplate(src, start) {
  let i = start + 1;
  while (i < src.length) {
    if (src[i] === "\\") {
      i += src[i + 1] === "\r" && src[i + 2] === "\n" ? 3 : 2;
      continue;
    }
    if (src[i] === "`") return i + 1;
    if (src[i] === "$" && src[i + 1] === "{") {
      const end = skipTemplateExpression(src, i + 2);
      if (end >= src.length) return src.length;
      i = end + 1;
      continue;
    }
    i++;
  }
  return src.length;
}

/** @param {string} src @param {number} at */
function readEscape(src, at) {
  const next = src[at + 1];
  if (next === undefined) return { text: "", end: at + 1 };
  if (next === "\r" && src[at + 2] === "\n") return { text: "", end: at + 3 };
  if (next === "\n" || next === "\r") return { text: "", end: at + 2 };
  if ("nrtvf".includes(next)) return { text: " ", end: at + 2 };
  if (next === "u") {
    if (src[at + 2] === "{") {
      const close = src.indexOf("}", at + 3);
      if (close >= 0) {
        const point = Number.parseInt(src.slice(at + 3, close), 16);
        if (Number.isInteger(point) && point >= 0 && point <= 0x10ffff)
          return { text: String.fromCodePoint(point), end: close + 1 };
      }
    } else {
      const hex = src.slice(at + 2, at + 6);
      if (/^[\da-f]{4}$/i.test(hex))
        return {
          text: String.fromCharCode(Number.parseInt(hex, 16)),
          end: at + 6,
        };
    }
  }
  if (next === "x") {
    const hex = src.slice(at + 2, at + 4);
    if (/^[\da-f]{2}$/i.test(hex))
      return {
        text: String.fromCharCode(Number.parseInt(hex, 16)),
        end: at + 4,
      };
  }
  return { text: next, end: at + 2 };
}

/**
 * A source file's string literals with their offsets, and its text with strings and comments blanked (newlines kept),
 * for languages with C-style comments and quotes. An apostrophe that never closes on its line is text, not a string.
 * @param {string} src
 * @param {{ regex?: boolean }} [options]
 * @returns {{ code: string, strings: Array<{ text: string, at: number, end: number }> }}
 */
export function lex(src, { regex = true } = {}) {
  /** @type {Array<{ text: string, at: number, end: number }>} */
  const strings = [];
  const out = src.split("");
  const n = src.length;
  /** @param {number} a @param {number} b */
  const blank = (a, b) => {
    for (let k = a; k < b; k++)
      if (out[k] !== "\n" && out[k] !== "\r") out[k] = " ";
  };
  let i = 0;
  while (i < n) {
    const c = src[i],
      d = src[i + 1];
    if (c === "/" && d === "/" && src[i - 1] !== ":" && src[i - 1] !== "\\") {
      const e = src.indexOf("\n", i);
      const end = e < 0 ? n : e;
      blank(i, end);
      i = end;
      continue;
    }
    if (c === "/" && d === "*") {
      const e = src.indexOf("*/", i + 2);
      const end = e < 0 ? n : e + 2;
      blank(i, end);
      i = end;
      continue;
    }
    if (regex && c === "/" && regexMayStart(src, i)) {
      const end = skipRegexLiteral(src, i);
      blank(i, end);
      i = end;
      continue;
    }
    if (c === "`") {
      let j = i + 1;
      let segmentAt = i;
      let buf = "";
      const parts = [];
      let closed = false;
      while (j < n) {
        const ch = src[j];
        if (ch === "\\") {
          const escaped = readEscape(src, j);
          buf += escaped.text;
          j = escaped.end;
          continue;
        }
        if (ch === "`") {
          parts.push({ text: buf, at: segmentAt, end: j + 1 });
          closed = true;
          break;
        }
        if (ch === "$" && src[j + 1] === "{") {
          parts.push({ text: buf, at: segmentAt, end: j });
          const expressionEnd = skipTemplateExpression(src, j + 2);
          if (expressionEnd >= n) {
            j = n;
            break;
          }
          j = expressionEnd + 1;
          segmentAt = j;
          buf = "";
          continue;
        }
        buf += ch;
        j++;
      }
      if (closed) {
        strings.push(...parts);
        blank(i, j + 1);
        i = j + 1;
      } else {
        blank(i, n);
        i = n;
      }
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let buf = "";
      let closed = false;
      while (j < n) {
        const ch = src[j];
        if (ch === "\\") {
          const escaped = readEscape(src, j);
          buf += escaped.text;
          j = escaped.end;
          continue;
        }
        if (ch === c) {
          closed = true;
          break;
        }
        if (ch === "\n" || ch === "\r") break;
        buf += ch;
        j++;
      }
      if (closed) {
        strings.push({ text: buf, at: i, end: j + 1 });
        blank(i, j + 1);
        i = j + 1;
      } else i++;
      continue;
    }
    i++;
  }
  return { code: out.join(""), strings };
}

/** Line starts, for turning offsets into line numbers. @param {string} src */
function lineIndex(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === "\n") starts.push(i + 1);
  /** @param {number} at */
  return (at) => {
    let lo = 0,
      hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

/** @param {string} src @param {number} at */
function readMarkupTag(src, at) {
  if (src[at] !== "<") return null;
  let i = at + 1;
  let closing = false;
  if (src[i] === "/") {
    closing = true;
    i++;
  }
  if (!/[a-z]/i.test(src[i] ?? "")) return null;
  const nameStart = i;
  while (/[\w:-]/.test(src[i] ?? "")) i++;
  const name = src.slice(nameStart, i).toLowerCase();
  let quote = "";
  while (i < src.length) {
    const ch = src[i];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ">")
      return {
        name,
        closing,
        selfClosing: !closing && src.slice(at, i).trimEnd().endsWith("/"),
        end: i + 1,
        closed: true,
      };
    i++;
  }
  return { name, closing, selfClosing: false, end: src.length, closed: false };
}

/** @param {string} src @param {number} at */
function skipMarkupDeclaration(src, at) {
  let i = at + 2;
  let quote = "";
  let brackets = 0;
  while (i < src.length) {
    const ch = src[i];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "[") brackets++;
    else if (ch === "]" && brackets) brackets--;
    else if (ch === ">" && !brackets) return i + 1;
    i++;
  }
  return src.length;
}

/** @param {string} src @param {string} name @param {number} from */
function findClosingMarkupTag(src, name, from) {
  const lower = src.toLowerCase();
  const needle = `</${name}`;
  let at = lower.indexOf(needle, from);
  while (at >= 0) {
    if (/[\s/>]/.test(src[at + needle.length] ?? "")) return at;
    at = lower.indexOf(needle, at + 1);
  }
  return -1;
}

/**
 * Find markup comments and raw script/style blocks without interpreting tag-like text inside attributes or comments.
 * HTML raw-text blocks end at the first matching close tag, even when that sequence appears in a script string.
 * @param {string} src
 * @param {boolean} rawText
 */
function scanMarkup(src, rawText) {
  /** @type {Array<{ start: number, end: number }>} */
  const comments = [];
  /** @type {Array<{ start: number, end: number, kind: "script" | "style" }>} */
  const blocks = [];
  let i = 0;
  while (i < src.length) {
    if (src.startsWith("<!--", i)) {
      const close = src.indexOf("-->", i + 4);
      const end = close < 0 ? src.length : close + 3;
      comments.push({ start: i, end });
      i = end;
      continue;
    }
    if (src.startsWith("<![CDATA[", i)) {
      const close = src.indexOf("]]>", i + 9);
      i = close < 0 ? src.length : close + 3;
      continue;
    }
    if (src.startsWith("<!", i) || src.startsWith("<?", i)) {
      i = skipMarkupDeclaration(src, i);
      continue;
    }
    const tag = readMarkupTag(src, i);
    if (!tag) {
      i++;
      continue;
    }
    i = tag.end;
    if (!tag.closed) break;
    if (
      rawText &&
      !tag.closing &&
      !tag.selfClosing &&
      (tag.name === "script" || tag.name === "style")
    ) {
      const close = findClosingMarkupTag(src, tag.name, i);
      const end = close < 0 ? src.length : close;
      blocks.push({ start: tag.end, end, kind: tag.name });
      if (close < 0) break;
      const closingTag = readMarkupTag(src, close);
      i = closingTag?.end ?? close + tag.name.length + 3;
    }
  }
  return { comments, blocks };
}

/** @param {string} src @param {Array<{ start: number, end: number }>} ranges */
function blankMarkupComments(src, ranges) {
  const out = src.split("");
  for (const { start, end } of ranges)
    for (let i = start; i < end; i++)
      if (out[i] !== "\n" && out[i] !== "\r") out[i] = " ";
  return out.join("");
}

/** @param {Array<{ start: number, end: number, kind: "script" | "style" }>} blocks @param {number} at */
function markupBlockAt(blocks, at) {
  let low = 0;
  let high = blocks.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const block = blocks[mid];
    if (at < block.start) high = mid - 1;
    else if (at >= block.end) low = mid + 1;
    else return block.kind;
  }
  return null;
}

/**
 * Does a literal read as words a person sees? Text in another alphabet does; ASCII text does when it has two words or
 * is one capitalised word, and never when it reads as a path, an identifier, a style value or markup.
 * @param {string} s
 */
export function looksShown(s) {
  const t = s.trim();
  if (t.length < 2 || t.length > 400) return false;
  const letters = t.match(/\p{L}/gu);
  if (!letters || letters.length < 2) return false;
  if (/[<>{}]|=>|^\W*(https?:|\.{0,2}\/|@\/|#[0-9a-f]{3})/i.test(t))
    return false;
  if (/[^\x00-\x7f]/.test(t)) return true;
  if (/^[\w$.:/#@-]+$/.test(t)) return /^[A-Z][a-z]+$/.test(t) && t.length >= 3;
  if (/[;=]/.test(t)) return false;
  return /[A-Za-z]{2,}\s+\S*[A-Za-z]/.test(t);
}

/** The words of an identifier: `tapTempo_window` → tap, tempo, window. @param {string} code */
function identifierWords(code) {
  /** @type {Set<string>} */
  const out = new Set();
  for (const m of code.matchAll(/[A-Za-z_$][\w$]*/g))
    for (const w of m[0]
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
      .split(/[\s_$]+/))
      if (w.length >= 3) out.add(w.toLowerCase());
  return out;
}

/**
 * @typedef {object} SourceFile
 * @property {string} abs
 * @property {string} path  relative to the project
 * @property {"source" | "test" | "dict"} kind
 * @property {Array<{ n: string, text: string, line: number }>} strings
 * @property {Array<{ code: string, line: number, neg: boolean, text: string }>} codes
 * @property {Array<{ id: string, line: number }>} ids
 * @property {Array<[string, string]>} pairs  dictionary entries: shown text by key
 * @property {Set<string>} words
 * @property {string[]} imports  absolute paths
 * @property {string} [screen]
 */

/**
 * Reads one file: its shown strings, element ids, feature codes, dictionary entries and imports.
 * @param {string} abs
 * @param {string} relPath
 * @param {RegExp | null} codeRe
 * @returns {SourceFile | null}
 */
export function readSource(abs, relPath, codeRe) {
  const ext = path.extname(abs).toLowerCase();
  let src;
  try {
    if (fs.statSync(abs).size > MAX_BYTES) return null;
    src = fs.readFileSync(abs, "utf8");
  } catch {
    return null;
  }
  const lineOf = lineIndex(src);
  /** @type {SourceFile} */
  const f = {
    abs,
    path: relPath,
    kind: TEST_RE.test(relPath)
      ? "test"
      : DICT_RE.test(relPath)
        ? "dict"
        : "source",
    strings: [],
    codes: [],
    ids: [],
    pairs: [],
    words: new Set(),
    imports: [],
  };
  if (codeRe)
    src.split(/\r?\n/).forEach((line, i) => {
      const cs = codesIn(line, codeRe);
      if (!cs.length) return;
      const neg = NEGATIVE_RE.test(line);
      const text = line.trim().slice(0, 200);
      for (const code of cs) f.codes.push({ code, line: i + 1, neg, text });
    });
  // Device flows and other YAML are tests: only their codes count.
  if (ext === ".yaml" || ext === ".yml") {
    f.kind = "test";
    return f;
  }
  /** @param {string} text @param {number} at */
  const push = (text, at) => {
    const t = text.replace(/\s+/g, " ").trim();
    if (!looksShown(t)) return;
    f.strings.push({ n: liveNorm(t), text: t, line: lineOf(at) });
  };
  const markup = MARKUP_EXT.has(ext) ? scanMarkup(src, ext !== ".xml") : null;
  const source = markup ? blankMarkupComments(src, markup.comments) : src;
  const { code, strings } = lex(source, {
    regex: JS_EXT.has(ext) || MARKUP_EXT.has(ext),
  });
  /** @param {number} at */
  const blockAt = (at) => (markup ? markupBlockAt(markup.blocks, at) : null);
  if (ext === ".json") {
    // Only dictionaries: a locale file's values are shown text, its keys what the code names them by.
    if (f.kind !== "dict") return null;
    try {
      /** @param {unknown} v @param {string} key */
      const walk = (v, key) => {
        if (typeof v === "string") {
          if (key) f.pairs.push([key, v]);
        } else if (v && typeof v === "object")
          for (const [k, x] of Object.entries(v))
            walk(x, key ? key + "." + k : k);
      };
      walk(JSON.parse(src), "");
    } catch {
      return null;
    }
    return f;
  }
  if (ext === ".strings") {
    for (const m of source.matchAll(
      /"((?:\\.|[^"\\])*)"\s*=\s*"((?:\\.|[^"\\])*)"\s*;/g,
    ))
      f.pairs.push([m[1], m[2]]);
    f.kind = "dict";
    return f;
  }
  if (MARKUP_EXT.has(ext)) {
    if (ext === ".xml") {
      for (const m of source.matchAll(
        /<((?:[\w.-]+:)?string)(?=[\s>])([^>]*)>([^<]*)<\/\1\s*>/gi,
      )) {
        const name = m[2].match(/(?:^|\s)name\s*=\s*(['"])(.*?)\1/i);
        if (name) f.pairs.push([name[2], m[3]]);
      }
      if (f.pairs.length) f.kind = "dict";
    }
    for (const m of code.matchAll(/>([^<>{}]*\p{L}[^<>{}]*)</gu))
      push(m[1], /** @type {number} */ (m.index) + 1);
    for (const m of source.matchAll(
      /\s(?:text|title|label|placeholder|aria-label|alt|content-desc|android:text|android:hint|android:contentDescription|android:title)="([^"]+)"/g,
    ))
      if (!/^@/.test(m[1])) push(m[1], /** @type {number} */ (m.index));
    for (const m of source.matchAll(/@string\/([\w.]+)/g)) {
      const at = /** @type {number} */ (m.index);
      const block = blockAt(at);
      if (block === "style" || (block === "script" && code[at] !== source[at]))
        continue;
      f.strings.push({
        n: "@string/" + m[1],
        text: m[1],
        line: lineOf(at),
      });
    }
    for (const m of source.matchAll(
      /android:id\s*=\s*(['"])@(?:\+)?id\/([\w.-]+)\1/g,
    )) {
      const at = /** @type {number} */ (m.index);
      const block = blockAt(at);
      if (block === "style" || (block === "script" && code[at] !== source[at]))
        continue;
      f.ids.push({ id: m[2], line: lineOf(at) });
    }
    for (const m of source.matchAll(
      /\b(?:testID|nativeID|testTag|accessibilityIdentifier|data-testid|data-test-id|(?<!:)id)\s*=\s*(['"])([^'"]+)\1/g,
    )) {
      const at = /** @type {number} */ (m.index);
      const block = blockAt(at);
      if (block === "style" || (block === "script" && code[at] !== source[at]))
        continue;
      f.ids.push({ id: m[2], line: lineOf(at) });
    }
    if (ext === ".xml") return f;
  }
  for (const s of strings) push(s.text, s.at);
  // Dictionary entries: 'key': 'shown text' pairs. A file of mostly such pairs is a dictionary, not a place in the app.
  for (let k = 0; k + 1 < strings.length; k++)
    if (/^\s*:\s*$/.test(source.slice(strings[k].end, strings[k + 1].at)))
      f.pairs.push([strings[k].text, strings[k + 1].text]);
  if (
    f.kind === "source" &&
    f.pairs.length >= 20 &&
    f.pairs.length * 2 >= strings.length * 0.6
  )
    f.kind = "dict";
  // Text between tags (JSX, templates) that is not code.
  for (const m of code.matchAll(/>([^<>{}]*\p{L}[^<>{}]*)</gu)) {
    const t = m[1];
    if (/&&|\|\||=|;|\breturn\b|\bconst\b|\(\s*\)/.test(t)) continue;
    push(t, /** @type {number} */ (m.index) + 1);
  }
  if (!MARKUP_EXT.has(ext))
    for (const m of source.matchAll(
      /\b(?:testID|nativeID|testTag|accessibilityIdentifier|data-testid|data-test-id)\s*(?:=|:|\()\s*\{?\s*(['"`])([^'"`]+)\1/g,
    )) {
      const at = /** @type {number} */ (m.index);
      if (code[at] !== source[at]) continue;
      f.ids.push({ id: m[2], line: lineOf(at) });
    }
  for (const m of source.matchAll(/\bR\.string\.(\w+)/g)) {
    const at = /** @type {number} */ (m.index);
    if (code[at] !== source[at]) continue;
    if (MARKUP_EXT.has(ext) && blockAt(at) !== "script") continue;
    f.strings.push({
      n: "@string/" + m[1],
      text: m[1],
      line: lineOf(at),
    });
  }
  f.words = identifierWords(code);
  for (const m of source.matchAll(
    /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)(['"])([^'"\n]+)\1/gm,
  )) {
    const at = /** @type {number} */ (m.index);
    if (code[at] !== source[at]) continue;
    if (MARKUP_EXT.has(ext) && blockAt(at) !== "script") continue;
    f.imports.push(m[2]);
  }
  return f;
}

/**
 * Every file under the app's folders, in a stable order. Hidden folders are skipped except device flows (.maestro).
 * @param {string[]} dirs
 * @param {string[]} exclude
 */
function listSources(dirs, exclude) {
  /** @type {string[]} */
  const out = [];
  /** @param {string} p */
  const excluded = (p) =>
    exclude.some((x) => p.split(path.sep).join("/").includes(x));
  /** @param {string} dir */
  const walk = (dir) => {
    if (out.length > MAX_FILES) return;
    /** @type {fs.Dirent[]} */
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (excluded(p)) continue;
      if (e.isDirectory()) {
        if (
          (e.name.startsWith(".") && e.name !== ".maestro") ||
          SKIP_DIRS.has(e.name) ||
          (/^(ios|android)$/.test(e.name) &&
            fs.existsSync(path.join(dir, "package.json")))
        )
          continue;
        walk(p);
      } else if (e.isFile()) {
        const ext = path.extname(e.name).toLowerCase();
        if (!SOURCE_EXT.has(ext) || /\.(min\.js|d\.ts)$/.test(e.name)) continue;
        out.push(p);
      }
    }
  };
  for (const d of dirs)
    if (fs.existsSync(d) && fs.statSync(d).isDirectory()) walk(d);
    else if (fs.existsSync(d)) out.push(d);
  return [...new Set(out)];
}

const RESOLVE_EXT = [
  "",
  ".tsx",
  ".ts",
  ".jsx",
  ".js",
  ".mjs",
  ".vue",
  ".svelte",
  "/index.tsx",
  "/index.ts",
  "/index.jsx",
  "/index.js",
];

// ---------- what a built app showed ----------

/**
 * Reads one saved screen of a built app: a Maestro or other JSON hierarchy, an Android uiautomator XML dump, a saved
 * web page, or plain text (one shown text per line).
 * @param {string} file
 * @returns {{ texts: Set<string>, ids: Set<string> }}
 */
export function readUiDump(file) {
  return readUiSource(
    fs.readFileSync(file, "utf8"),
    path.extname(file).toLowerCase(),
  );
}

/** @param {string} src @param {string} ext @returns {{ texts: Set<string>, ids: Set<string> }} */
export function readUiSource(src, ext) {
  /** @type {Set<string>} */
  const texts = new Set(),
    ids = new Set();
  /** @param {unknown} t */
  const add = (t) => {
    const n = liveNorm(String(t || ""));
    if (n && /\p{L}/u.test(n)) texts.add(n);
  };
  if (ext === ".json") {
    const TEXT = new Set([
      "text",
      "accessibilityText",
      "accessibilityLabel",
      "hintText",
      "hint",
      "title",
      "label",
      "value",
      "placeholder",
      "contentDescription",
      "content-desc",
      "texts",
    ]);
    const ID = new Set([
      "resource-id",
      "resourceId",
      "id",
      "testID",
      "testId",
      "identifier",
      "accessibilityIdentifier",
      "ids",
    ]);
    /** @param {unknown} v @param {string} key */
    const walk = (v, key) => {
      if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (v && typeof v === "object")
        for (const [k, x] of Object.entries(v)) walk(x, k);
      else if (typeof v === "string") {
        if (TEXT.has(key)) add(v);
        else if (ID.has(key) && v) ids.add(v.replace(/^[\w.]+:id\//, ""));
      }
    };
    walk(JSON.parse(src), "");
  } else if (ext === ".xml") {
    for (const m of src.matchAll(/\s(text|content-desc|hint)="([^"]*)"/g))
      add(m[2].replace(/&amp;/g, "&").replace(/&quot;/g, '"'));
    for (const m of src.matchAll(/\sresource-id="([^"]+)"/g))
      ids.add(m[1].replace(/^[\w.]+:id\//, ""));
  } else if (ext === ".html" || ext === ".htm") {
    for (const t of shownTexts(src)) if (/\p{L}/u.test(t)) texts.add(t);
    for (const m of src.matchAll(/\s(?:id|data-testid)="([^"]+)"/g))
      ids.add(m[1]);
  } else
    for (const line of src.split(/\r?\n/)) {
      // An accessibility tree printed one element a line (`Button 12,40,80,44 "Save" ="on"`): its quoted parts are the
      // texts. Any other line is one shown text.
      if (/^\s*[\w-]+\s+-?[\d.]+(,-?[\d.]+){3}(\s|$)/.test(line))
        for (const m of line.matchAll(/"((?:\\.|[^"\\])*)"/g))
          add(m[1].replace(/\\(.)/g, "$1"));
      else add(line);
    }
  return { texts, ids };
}

/** @param {string[]} paths @returns {string[]} */
export function listDumps(paths) {
  /** @type {string[]} */
  const out = [];
  for (const p of paths) {
    if (!fs.existsSync(p)) continue;
    if (fs.statSync(p).isDirectory())
      for (const n of fs.readdirSync(p).sort())
        if (/\.(json|xml|html?|txt)$/i.test(n)) out.push(path.join(p, n));
    if (fs.statSync(p).isFile()) out.push(p);
  }
  return [...new Set(out)];
}

/**
 * Saves what a web build shows (headless Chrome): its visible texts, labels and element ids, for the app check to read.
 * @param {string} url
 * @param {string} file
 * @param {{ wait?: number }} [options]
 * @returns {Promise<{ texts: number, ids: number } | null>}  null without Chrome
 */
export async function captureWeb(url, file, { wait = 1500 } = {}) {
  const { findChrome, launch } = await import("../cdp.mjs");
  const chrome = findChrome();
  if (!chrome) return null;
  const page = await launch(chrome);
  try {
    await page.goto(url);
    await new Promise((r) => setTimeout(r, wait));
    const got = /** @type {{ texts: string[], ids: string[] }} */ (
      await page.eval(`(() => {
      const texts = new Set(), ids = new Set();
      const seen = (el) => { const s = getComputedStyle(el); return s.display !== "none" && s.visibility !== "hidden"; };
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const t = n.nodeValue.replace(/\\s+/g, " ").trim();
        if (t && n.parentElement && seen(n.parentElement)) texts.add(t);
      }
      for (const el of document.querySelectorAll("[aria-label],[title],[placeholder],[alt],[id],[data-testid]")) {
        for (const a of ["aria-label", "title", "placeholder", "alt"]) { const v = el.getAttribute(a); if (v) texts.add(v.trim()); }
        for (const a of ["id", "data-testid"]) { const v = el.getAttribute(a); if (v) ids.add(v); }
      }
      return { texts: [...texts].sort(), ids: [...ids].sort() };
    })()`)
    );
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify({ source: url, texts: got.texts, ids: got.ids }, null, 1) +
        "\n",
    );
    return { texts: got.texts.length, ids: got.ids.length };
  } finally {
    await page.close();
  }
}

// ---------- matching ----------

/** Content words of a text: no stop words, numbers or short words. @param {string} n normalized */
export function contentWords(n) {
  return n
    .split(" ")
    .filter((w) => w.length >= 3 && /\p{L}/u.test(w) && !STOP.has(w));
}

/** Two words are one when their first five letters agree and their lengths are close (a crude stem for inflected languages). @param {string} a @param {string} b */
export function sameWord(a, b) {
  // A short word ("аудио") is one with a much longer one ("аудиовыход") only as an inflection, not a compound.
  if (Math.min(a.length, b.length) <= 5 && Math.abs(a.length - b.length) > 3)
    return false;
  const x = a.slice(0, 5),
    y = b.slice(0, 5);
  return x.length <= y.length ? y.startsWith(x) : x.startsWith(y);
}

/**
 * The code the app is read in. The folders asked for, which `--code` may have named, are the app's here.
 * @param {WorkspaceConfig} cfg
 * @param {AppOptions} opts
 */
export function appView(cfg, opts) {
  const asked = { ...cfg.import, app: { ...cfg.import?.app, code: opts.code } };
  return codeView({ ...cfg, import: asked }, { ref: opts.ref });
}

/**
 * Reads the app once: every file under its folders with its shown texts, element ids, feature codes, dictionary
 * entries and imports; the dictionaries as aliases; the import graph; and the screens each file is part of.
 * @param {WorkspaceConfig} cfg
 * @param {AppOptions} opts
 */
export function readApp(cfg, opts) {
  const view = appView(cfg, opts);
  const { root } = view;
  const code = opts.code.map(view.at);
  // Saved screens the config names are where the code is; those of `--ui` are read as given.
  const named = opts.uiTyped ? [] : opts.ui;
  const ui = opts.uiTyped ? opts.ui : named.map((p) => sourceAt(cfg, view, p));
  const missing = notThere(cfg, view, [...opts.code, ...named]);
  /** @param {string} p */
  const relp = (p) => {
    const [from, to] = [root, view.real(p)].map(cfg.__moved || ((f) => f));
    return path.relative(from, to).split(path.sep).join("/");
  };
  const features = loadFeatures(cfg);
  /** @type {Map<string, string>} */
  const byCode = new Map();
  for (const f of features) {
    const c = featureCode(f);
    if (c && !byCode.has(c)) byCode.set(c, f.id);
  }
  const codeRe = byCode.size
    ? codePattern([...new Set([...byCode.keys()].map((c) => c.split("-")[0]))])
    : null;

  // Read the app.
  /** @type {SourceFile[]} */
  const files = [];
  for (const abs of listSources(code, opts.exclude)) {
    const f = readSource(abs, relp(abs), codeRe);
    if (f) files.push(f);
  }
  const byAbs = new Map(files.map((f) => [f.abs, f]));
  // Dictionaries: a shown text and the key the code names it by are one text, in either direction.
  /** @type {Map<string, Set<string>>} */
  const alias = new Map();
  /** @param {string} a @param {string} b */
  const link = (a, b) => {
    if (!a || !b || a === b) return;
    (alias.get(a) || alias.set(a, new Set()).get(a))?.add(b);
    (alias.get(b) || alias.set(b, new Set()).get(b))?.add(a);
  };
  for (const f of files)
    for (const [k, v] of f.pairs) {
      link(liveNorm(k), liveNorm(v));
      if (/^[\w.]+$/.test(k)) link("@string/" + k, liveNorm(v));
    }
  /** @param {string} n @returns {string[]} */
  const variants = (n) => [n, ...(alias.get(n) || [])];
  // One-word entries translate words: a description in the app's source language finds code named in English.
  /** @type {Map<string, Set<string>>} */
  const lexicon = new Map();
  for (const f of files)
    for (const [k, v] of f.pairs) {
      const a = liveNorm(k),
        b = liveNorm(v);
      if (a.includes(" ") || b.includes(" ") || a === b) continue;
      const [src, en] =
        /^[a-z]+$/.test(b) && !/^[a-z]+$/.test(a)
          ? [a, b]
          : /^[a-z]+$/.test(a) && !/^[a-z]+$/.test(b)
            ? [b, a]
            : ["", ""];
      if (!src || en.length < 3) continue;
      const k5 = src.slice(0, 5);
      (lexicon.get(k5) || lexicon.set(k5, new Set()).get(k5))?.add(en);
    }

  // Imports and screens.
  /** @type {Map<string, Set<string>>} */
  const importers = new Map();
  for (const f of files) {
    for (const spec of f.imports) {
      /** @type {string[]} */
      const bases = [];
      if (spec.startsWith("."))
        bases.push(path.resolve(path.dirname(f.abs), spec));
      else if (/^[@~]\//.test(spec))
        for (const d of code)
          bases.push(
            path.join(d, spec.slice(2)),
            path.join(d, "src", spec.slice(2)),
          );
      for (const b of bases) {
        const hit = RESOLVE_EXT.map((e) => b + e).find((p) => byAbs.has(p));
        if (hit) {
          (importers.get(hit) || importers.set(hit, new Set()).get(hit))?.add(
            f.abs,
          );
          break;
        }
      }
    }
    const stem = path.basename(f.abs).replace(/\.[^.]+$/, "");
    const m = SCREEN_RE.exec(stem);
    if (f.kind === "source" && (m || /(^|\/)(screens|pages)\//.test(f.path)))
      f.screen = m ? m[1] : stem;
  }
  /** @type {Map<string, string[]>} */
  const screenCache = new Map();
  /** @param {SourceFile} f @returns {string[]} */
  const screensOf = (f) => {
    if (f.screen) return [f.screen];
    const cached = screenCache.get(f.abs);
    if (cached) return cached;
    /** @type {Set<string>} */
    const found = new Set();
    const seen = new Set([f.abs]);
    let front = [f.abs];
    for (let depth = 0; depth < 10 && front.length; depth++) {
      /** @type {string[]} */
      const next = [];
      for (const p of front)
        for (const up of importers.get(p) || []) {
          if (seen.has(up)) continue;
          seen.add(up);
          const u = byAbs.get(up);
          if (u && u.screen) found.add(u.screen);
          else next.push(up);
        }
      front = next;
    }
    const list = [...found].sort();
    screenCache.set(f.abs, list);
    return list;
  };
  return {
    view,
    root,
    relp,
    ui,
    missing,
    features,
    byCode,
    codeRe,
    files,
    byAbs,
    alias,
    variants,
    lexicon,
    importers,
    screensOf,
  };
}

const STRONG = new Set(["code", "test", "label", "bound", "phrase"]);

/** What the matches alone say. @param {AppHit[]} hits @returns {AppState} */
function matchOf(hits) {
  if (hits.some((h) => h.kind === "ui")) return "ui";
  if (hits.some((h) => STRONG.has(h.kind) && !h.neg)) return "code";
  return hits.some((h) => h.kind === "term") ? "mention" : "none";
}

/**
 * Runs the app check.
 * @param {WorkspaceConfig} cfg
 * @param {{ options?: AppOptions | null, bindings?: BindingIndex, limit?: number, app?: ReturnType<typeof readApp> }} [given]
 *   limit: how many places to keep per feature; app: the app, when it was already read
 * @returns {AppReport | null}  null when the check is off
 */
export function gatherApp(cfg, given = {}) {
  const opts = given.options === undefined ? appOptions(cfg) : given.options;
  if (!opts) return null;
  const {
    view,
    relp,
    ui,
    missing,
    features,
    byCode,
    files,
    variants,
    lexicon,
    screensOf,
  } = given.app || readApp(cfg, opts);

  // Where each shown text is used: source and tests, not dictionaries.
  /** @type {Map<string, Array<{ f: SourceFile, line: number, text: string }>>} */
  const uses = new Map();
  for (const f of files)
    if (f.kind !== "dict")
      for (const s of f.strings) {
        const list = uses.get(s.n) || [];
        if (!list.some((x) => x.f === f))
          list.push({ f, line: s.line, text: s.text });
        uses.set(s.n, list);
      }
  /** @param {string} n */
  const usesOf = (n) => {
    /** @type {Array<{ f: SourceFile, line: number, text: string }>} */
    const out = [];
    for (const v of variants(n))
      for (const u of uses.get(v) || [])
        if (!out.some((x) => x.f === u.f)) out.push(u);
    return out;
  };
  const sourceFiles = files.filter((f) => f.kind === "source").length || 1;
  /** A text used across much of the app ("Done", "Cancel") says nothing about one feature. @param {ReturnType<typeof usesOf>} list */
  const genericUse = (list) =>
    list.filter((u) => u.f.kind === "source").length >
    Math.max(6, sourceFiles * 0.08);

  // Built-app screens.
  const dumps = listDumps(ui).map((p) => ({
    path: p,
    name: path.basename(p).replace(/\.[^.]+$/, ""),
    ...readUiDump(p),
  }));
  /** @param {string} n */
  const dumpsShowing = (n) =>
    dumps.filter((d) => variants(n).some((v) => d.texts.has(v)));

  // What each feature is called: labels its description quotes, and the words of the design elements bound to it.
  const bindings = given.bindings || scan(cfg).bindings;
  /** @type {Map<string, { quoted: string[], bound: string[], words: string[], latin: string[] }>} */
  const terms = new Map();
  /** @type {Map<string, Set<string>>} */
  const labelOwners = new Map();
  for (const f of features) {
    const text = [f.name, f.desc].filter(Boolean).join(" · ");
    const quoted = [...new Set(quotedLabels(text).map(liveNorm))].filter(
      (n) => (n.match(/\p{L}/gu) || []).length >= 2,
    );
    const bound = [
      ...new Set(
        (bindings[f.id] || [])
          .map((b) => liveNorm(b.label))
          .filter((n) => (n.match(/\p{L}/gu) || []).length >= 3),
      ),
    ];
    const n = liveNorm(text);
    const words = contentWords(n);
    const latin = [
      ...new Set([
        ...words.filter((w) => /^[a-z]+$/.test(w)),
        ...words.flatMap((w) =>
          /^[a-z]+$/.test(w) ? [] : [...(lexicon.get(w.slice(0, 5)) || [])],
        ),
      ]),
    ].filter((w) => w.length >= 3 && !STOP.has(w));
    terms.set(f.id, { quoted, bound, words, latin });
    for (const l of new Set([...quoted, ...bound]))
      (labelOwners.get(l) || labelOwners.set(l, new Set()).get(l))?.add(f.id);
  }
  const nFeatures = features.length || 1;
  // How many features' descriptions use each technical word.
  /** @type {Map<string, number>} */
  const latinFreq = new Map();
  for (const t of terms.values())
    for (const w of t.latin) latinFreq.set(w, (latinFreq.get(w) || 0) + 1);
  /** @type {Map<string, number>} */
  const wordFiles = new Map();
  for (const f of files)
    if (f.kind === "source")
      for (const w of f.words) wordFiles.set(w, (wordFiles.get(w) || 0) + 1);

  /** @type {Record<string, AppFeature>} */
  const byFeature = {};
  /** @param {string} id */
  const rec = (id) =>
    (byFeature[id] ||= {
      state: "none",
      auto: "none",
      screens: [],
      hits: [],
      related: [],
    });
  /** @param {string} id @param {AppHit} h */
  const hit = (id, h) => {
    const r = rec(id);
    if (
      !r.hits.some(
        (x) => x.kind === h.kind && x.path === h.path && x.text === h.text,
      )
    )
      r.hits.push(h);
  };
  for (const f of features) rec(f.id);

  // Codes in source, tests and device flows.
  for (const f of files)
    if (f.kind !== "dict")
      for (const c of f.codes) {
        const id = byCode.get(c.code);
        if (id)
          hit(id, {
            kind: f.kind === "test" ? "test" : "code",
            path: f.path,
            line: c.line,
            text: c.text,
            ...(c.neg ? { neg: true } : {}),
          });
      }
  // Labels: quoted by the description, or shown by a bound design element, that the app shows too.
  for (const f of features) {
    const t = /** @type {NonNullable<ReturnType<typeof terms.get>>} */ (
      terms.get(f.id)
    );
    for (const [
      kind,
      list,
    ] of /** @type {Array<["label" | "bound", string[]]>} */ ([
      ["label", t.quoted],
      ["bound", t.bound],
    ]))
      for (const l of list) {
        if ((labelOwners.get(l)?.size || 0) > 3) continue;
        const u = usesOf(l);
        if (!u.length || genericUse(u)) continue;
        for (const x of u.slice(0, 4))
          hit(f.id, { kind, path: x.f.path, line: x.line, text: x.text });
        for (const d of dumpsShowing(l))
          hit(f.id, { kind: "ui", path: relp(d.path), line: 0, text: l });
      }
  }
  // Phrases: an app text of two to six words, every one of them in the feature's description, held by at most three.
  /** @type {Map<string, string[]>} */
  const phraseOwners = new Map();
  const featureList = features.map((f) => ({
    id: f.id,
    words: /** @type {NonNullable<ReturnType<typeof terms.get>>} */ (
      terms.get(f.id)
    ).words,
  }));
  // How many descriptions use each word (by its stem): two common words ("last bar") make no phrase.
  /** @type {Map<string, number>} */
  const stemFreq = new Map();
  for (const x of featureList)
    for (const st of new Set(x.words.map((w) => w.slice(0, 5))))
      stemFreq.set(st, (stemFreq.get(st) || 0) + 1);
  const rareStem = Math.max(4, nFeatures * 0.03);
  /** @param {string} n */
  const ownersOf = (n) => {
    let v = phraseOwners.get(n);
    if (v) return v;
    const w = contentWords(n);
    const telling =
      w.length >= 3 ||
      w.some((a) => (stemFreq.get(a.slice(0, 5)) || 0) <= rareStem);
    v =
      telling && w.length >= 2 && w.length <= 6
        ? featureList
            .filter((x) => w.every((a) => x.words.some((b) => sameWord(a, b))))
            .map((x) => x.id)
        : [];
    phraseOwners.set(n, v);
    return v;
  };
  for (const [n, list] of uses) {
    // A text that is a feature's own label belongs to that feature, not to others whose words it shares.
    if (labelOwners.has(n)) continue;
    const owners = ownersOf(n);
    if (!owners.length || owners.length > 3 || genericUse(list)) continue;
    for (const id of owners)
      for (const x of list.slice(0, 3))
        hit(id, { kind: "phrase", path: x.f.path, line: x.line, text: x.text });
  }
  for (const d of dumps)
    for (const n of d.texts) {
      const owners = ownersOf(n);
      if (owners.length && owners.length <= 3)
        for (const id of owners)
          hit(id, { kind: "ui", path: relp(d.path), line: 0, text: n });
    }
  // Technical words (BPM, MIDI, humanize) the description uses and the code names: a hint, not a match.
  for (const f of features) {
    const t = /** @type {NonNullable<ReturnType<typeof terms.get>>} */ (
      terms.get(f.id)
    );
    const rare = t.latin.filter(
      (w) =>
        w.length >= 4 &&
        (latinFreq.get(w) || 0) <= Math.max(3, nFeatures * 0.03),
    );
    for (const w of rare) {
      const n = wordFiles.get(w) || 0;
      if (!n || n > Math.max(4, sourceFiles * 0.2)) continue;
      const at = files
        .filter((x) => x.kind === "source" && x.words.has(w))
        .slice(0, 2);
      for (const x of at)
        hit(f.id, { kind: "term", path: x.path, line: 0, text: w });
    }
  }

  // States, screens and the features that share the app's files.
  const verdicts = readVerdicts(cfg);
  /** @type {Map<string, ReturnType<typeof readAnswer>>} */
  const answers = new Map();
  for (const [id, r] of Object.entries(byFeature)) {
    r.auto = matchOf(r.hits);
    answers.set(id, readAnswer(verdicts[id], { auto: r.auto, view }));
  }
  /** @type {Map<string, Set<string>>} */
  const inFile = new Map();
  const fileByPath = new Map(files.map((f) => [f.path, f]));
  const limits = compareLimits(
    features,
    (id) => [
      ...byFeature[id].hits.filter((h) => !h.neg),
      ...placesHeld(answers.get(id)),
    ],
    files,
  );
  for (const [id, l] of limits) byFeature[id].limits = l;
  for (const [id, r] of Object.entries(byFeature)) {
    const strong = r.hits.filter((h) => STRONG.has(h.kind) && !h.neg);
    const { verdict: v } = Object.assign(r, answers.get(id));
    // An answer to check again counts for nothing: the feature is judged as if nobody had answered.
    if (v)
      r.state = v.state === "in" ? (r.auto === "ui" ? "ui" : "code") : v.state;
    else r.state = r.auto;
    /** @type {Set<string>} */
    const scr = new Set();
    for (const h of strong) {
      const f = fileByPath.get(h.path);
      if (!f || f.kind !== "source") continue;
      // A file most screens use (state, a shell) says nothing about where the feature is.
      const on = screensOf(f);
      if (on.length <= 3) for (const s of on) scr.add(s);
      (inFile.get(h.path) || inFile.set(h.path, new Set()).get(h.path))?.add(
        id,
      );
    }
    r.screens = [...scr].sort().slice(0, 6);
    // Order: strongest first, then by file and line, so the page shows the best places.
    const rank = {
      code: 0,
      test: 1,
      ui: 2,
      label: 3,
      bound: 4,
      phrase: 5,
      term: 6,
    };
    r.hits.sort(
      (a, b) =>
        (a.neg ? 1 : 0) - (b.neg ? 1 : 0) ||
        rank[a.kind] - rank[b.kind] ||
        (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line),
    );
    r.hits = r.hits.slice(0, given.limit ?? 12);
  }
  /** @type {Map<string, Map<string, number>>} */
  const pairs = new Map();
  for (const ids of inFile.values()) {
    if (ids.size < 2 || ids.size > 15) continue;
    for (const a of ids)
      for (const b of ids)
        if (a !== b) {
          const m = pairs.get(a) || pairs.set(a, new Map()).get(a);
          m?.set(b, (m.get(b) || 0) + 1);
        }
  }
  for (const [id, m] of pairs)
    byFeature[id].related = [...m.entries()]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, 8)
      .map(([x]) => x);

  return {
    dirs: opts.code.map(relp),
    files: {
      source: files.filter((f) => f.kind === "source").length,
      tests: files.filter((f) => f.kind === "test").length,
      dicts: files.filter((f) => f.kind === "dict").length,
    },
    screens: [
      ...new Set(files.flatMap((f) => (f.screen ? [f.screen] : []))),
    ].sort(),
    ui: dumps.map((d) => ({
      name: d.name,
      path: relp(d.path),
      texts: d.texts.size,
    })),
    ...(missing.length ? { missing } : {}),
    byFeature,
    counts: countStates(byFeature, features.length),
  };
}

/**
 * @param {Record<string, AppFeature>} byFeature
 * @param {number} features  how many the list has
 * @returns {AppReport["counts"]}
 */
export function countStates(byFeature, features) {
  const counts = {
    ui: 0,
    code: 0,
    partial: 0,
    mention: 0,
    missing: 0,
    removed: 0,
    none: 0,
    inApp: 0,
    features,
    checked: 0,
    words: 0,
  };
  for (const r of Object.values(byFeature)) {
    counts[r.state]++;
    if (r.state === "code" && !r.verdict) counts.words++;
    if (inApp(r.state)) counts.inApp++;
    if (r.verdict) counts.checked++;
  }
  return counts;
}

/**
 * What the page shows: per feature its state, how it was reached, screens, best places and related features.
 * @param {AppReport} r
 */
export function pageApp(r) {
  /** @type {Record<string, { s: AppState, a: AppState, w: string[], h: Array<[string, string, number, string, number]>, r: string[], o?: string, m?: AppState, on?: AppFeature["on"] } & ReturnType<typeof pageAnswer>>} */
  const by = {};
  for (const [id, x] of Object.entries(r.byFeature)) {
    if (
      x.state === "none" &&
      !x.hits.length &&
      !x.verdict &&
      !x.earlier &&
      !x.on
    )
      continue;
    by[id] = {
      s: x.state,
      a: x.auto,
      w: x.screens,
      h: x.hits
        .slice(0, 8)
        .map((h) => [
          h.kind,
          h.path,
          h.line,
          h.text.slice(0, 160),
          h.neg ? 1 : 0,
        ]),
      r: x.related,
      ...pageAnswer(x),
      ...(x.only ? { o: x.only } : {}),
      ...(x.only && x.main ? { m: x.main } : {}),
      ...(x.on ? { on: x.on } : {}),
    };
  }
  return { by, dirs: r.dirs, ui: r.ui.map((u) => u.name), counts: r.counts };
}

/**
 * Places the features the app has and the list leaves without a phase, when the project names a phase for them
 * (`import.app.phase`): on the page only, marked as coming from the app check; the list itself is unchanged. What only
 * another branch has is not in the app yet.
 * @param {Array<{ id: string, phase: string, phaseFrom?: string }>} rows
 * @param {AppReport} r
 * @param {string} phase
 * @returns {string[]}  ids placed
 */
export function placeByApp(rows, r, phase) {
  if (!phase) return [];
  /** @type {string[]} */
  const placed = [];
  for (const row of rows)
    if (
      row.phase === "-" &&
      inApp(r.byFeature[row.id]?.state) &&
      !r.byFeature[row.id].only
    ) {
      row.phase = phase;
      row.phaseFrom = "app";
      placed.push(row.id);
    }
  return placed;
}
