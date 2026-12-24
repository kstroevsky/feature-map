// @ts-check
// Journeys: how people move through the app, read from what the project already runs or describes. Device flows
// (Maestro), UI tests that press controls in order, and the flowcharts of its docs. Each step is resolved through the
// control it acts on (an element id or a label) to the element in the app's code, the words it shows, the screen and
// sheet it sits on, the features it belongs to and the design element that draws it, so a journey can be replayed on
// the design. Consecutive steps on one screen become one step of a proposed user flow; what no journey reaches is
// listed, so the flows can be completed where the app is not yet exercised.

import fs from "node:fs";
import path from "node:path";
import {
  appOptions,
  gatherApp,
  inApp,
  lex,
  looksShown,
  readApp,
} from "./app.mjs";
import { evidenceRoot } from "./paths.mjs";
import { projectFiles } from "./project-files.mjs";
import { readHere } from "./ref.mjs";
import { liveNorm } from "./html.mjs";
import { flowProblems, loadPlan } from "./layout.mjs";
import { loadCanvas, rel } from "./canvas.mjs";
import { check, loadFeatures, scan } from "./project.mjs";
import { schemaOf, validate } from "./validation.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").BindingIndex} BindingIndex */
/** @typedef {import("./app.mjs").AppReport} AppReport */
/** @typedef {"tap" | "long" | "type" | "see" | "gone" | "scroll" | "swipe" | "back" | "run" | "open"} Action */
/** @typedef {{ id?: string, text?: string }} Target */
/**
 * @typedef {object} RawStep
 * @property {Action} action
 * @property {Target} [target]
 * @property {string} [value]  what is typed, or the flow a step runs
 * @property {string} [note]  the comment written above it
 * @property {number} line
 * @property {boolean} [optional]  inside a conditional block, or marked optional
 */
/**
 * @typedef {object} Place
 * @property {string} path
 * @property {number} line
 * @property {string[]} labels  the words the element shows
 * @property {string[]} screens
 * @property {string} [sheet]
 */
/**
 * @typedef {RawStep & { at: Place | null, features: string[], play: string[], boards: string[] }} Step
 * @typedef {{ id: string, title: string, kind: "device" | "test", path: string, line: number, helper: boolean, steps: Step[] }} Journey
 * @typedef {{ title: string, screen?: string, surface: string, sheet?: string, actions: string[], features: string[], play: string[], from: string }} FlowStep
 * @typedef {{ id: string, title: string, from: string, steps: FlowStep[] }} FlowProposal
 * @typedef {{ from: string, to: string, via?: string }} NavEdge
 */

const SHEET_RE = /^[A-Z]\w*[a-z0-9](Sheet|Modal|Dialog|Menu|Popover|Drawer)$/;
const UI_TEST_RE = /\.(test|spec)\.(tsx|jsx|ts|js)$/;
const MAX_STEPS = 400;

// ---------- device flows (Maestro) ----------

/** @param {string} v */
const unquote = (v) =>
  v
    .trim()
    .replace(/^(["'])([\s\S]*)\1$/, "$2")
    .trim();

/** Maestro commands and what a person does with each. @type {Record<string, Action>} */
const MAESTRO = {
  tapOn: "tap",
  doubleTapOn: "tap",
  longPressOn: "long",
  inputText: "type",
  eraseText: "type",
  assertVisible: "see",
  assertNotVisible: "gone",
  extendedWaitUntil: "see",
  scrollUntilVisible: "scroll",
  scroll: "scroll",
  swipe: "swipe",
  back: "back",
  pressKey: "back",
  runFlow: "run",
  launchApp: "open",
  openLink: "open",
};

/**
 * Reads a Maestro flow: its header comment and its commands in order, with the comment above each. Commands inside a
 * conditional `runFlow` block are steps too, marked optional; the condition itself is not a step.
 * @param {string} src
 * @returns {{ title: string, steps: RawStep[] }}
 */
export function parseMaestro(src) {
  const lines = src.split(/\r?\n/);
  /** @type {string[]} */
  const head = [];
  let i = 0;
  for (; i < lines.length && !/^---\s*$/.test(lines[i]); i++) {
    const c = /^\s*#\s?(.*)$/.exec(lines[i]);
    if (c && c[1].trim()) head.push(c[1].trim());
  }
  if (i >= lines.length) i = 0;
  /** @type {RawStep[]} */
  const steps = [];
  /** @type {string[]} */
  let note = [];
  /** Indents of conditional blocks still open. @type {number[]} */
  const when = [];
  for (let k = i; k < lines.length && steps.length < MAX_STEPS; k++) {
    const line = lines[k];
    const c = /^\s*#\s?(.*)$/.exec(line);
    if (c) {
      if (c[1].trim()) note.push(c[1].trim());
      continue;
    }
    if (!line.trim()) {
      continue;
    }
    const m = /^(\s*)-\s+([A-Za-z]+)\s*(?::\s*(.*))?$/.exec(line);
    if (!m) continue;
    const indent = m[1].length;
    while (when.length && indent <= when[when.length - 1]) when.pop();
    const action = MAESTRO[m[2]];
    if (!action) {
      note = [];
      continue;
    }
    const value = m[3] == null ? "" : m[3];
    /** @type {RawStep} */
    const step = { action, line: k + 1 };
    if (note.length) step.note = note.join(" ");
    note = [];
    if (when.length) step.optional = true;
    // The command's own block: the lines indented deeper than it, up to the next command at its depth or above.
    /** @type {string[]} */
    const block = [];
    for (let j = k + 1; j < lines.length; j++) {
      const l = lines[j];
      if (!l.trim() || /^\s*#/.test(l)) continue;
      const ind = /** @type {RegExpExecArray} */ (/^(\s*)/.exec(l))[1].length;
      if (ind <= indent) break;
      if (/^\s*-\s/.test(l) && ind > indent + 2) break;
      block.push(l);
    }
    /** @param {string} key */
    const field = (key) => {
      // Keys under a condition (`when:`, `visible:`) describe when, not what.
      let skip = -1;
      for (const l of block) {
        const ind = /** @type {RegExpExecArray} */ (/^(\s*)/.exec(l))[1].length;
        if (skip >= 0 && ind > skip) continue;
        skip = -1;
        if (/^\s*(when|visible|notVisible|commands)\s*:/.test(l)) {
          skip = ind;
          continue;
        }
        const f = new RegExp(`^\\s*${key}\\s*:\\s*(.+)$`).exec(l);
        if (f) return unquote(f[1]);
      }
      return "";
    };
    if (action === "run") {
      const file = value ? unquote(value) : field("file");
      if (file) step.value = file;
      if (block.some((l) => /^\s*when\s*:/.test(l))) when.push(indent);
      if (!file) continue;
    } else if (action === "type") {
      step.value = value ? unquote(value) : field("text");
    } else if (value && !/^\{/.test(value.trim())) {
      if (action !== "back" && action !== "open")
        step.target = { text: unquote(value) };
    } else {
      const id = field("id"),
        text = field("text");
      if (id) step.target = { id };
      else if (text) step.target = { text };
    }
    if (field("optional") === "true") step.optional = true;
    steps.push(step);
  }
  return { title: head.join(" "), steps };
}

// ---------- UI tests ----------

const QUERY_RE =
  /\b(?:get|getAll|find|findAll|query|queryAll)By(TestId|Text|LabelText|PlaceholderText|DisplayValue|Role)\(\s*(['"`])((?:\\.|(?!\2)[^\n])+)\2/g;

/**
 * Reads UI tests: each test (`it('…')`, `test('…')`) whose body presses, types or long-presses at least twice becomes a
 * journey of the controls it acts on, in order, with what it checks between them.
 * @param {string} src
 * @returns {Array<{ title: string, line: number, steps: RawStep[] }>}
 */
export function parseUiTests(src) {
  const lineAt = (/** @type {number} */ at) =>
    src.slice(0, at).split("\n").length;
  /** @type {Array<{ title: string, at: number }>} */
  const tests = [];
  for (const m of src.matchAll(
    /\b(?:it|test)(?:\.only)?\(\s*(['"`])((?:\\.|(?!\1)[^\n])+)\1/g,
  ))
    tests.push({ title: m[2], at: /** @type {number} */ (m.index) });
  /** @type {Array<{ title: string, line: number, steps: RawStep[] }>} */
  const out = [];
  tests.forEach((t, n) => {
    const end = n + 1 < tests.length ? tests[n + 1].at : src.length;
    const body = src.slice(t.at, end);
    /** @type {RawStep[]} */
    const steps = [];
    for (const m of body.matchAll(QUERY_RE)) {
      const at = /** @type {number} */ (m.index);
      const before = body.slice(Math.max(0, at - 60), at);
      /** @type {Action | null} */
      let action = null;
      if (/(changeText|\.type|\.clear)\(\s*(?:screen\.|\w+\.)?$/.test(before))
        action = "type";
      else if (
        /longPress\w*\(\s*(?:screen\.|\w+\.)?$|fireEvent\([^)]*$/.test(
          before,
        ) &&
        /longPress/.test(before)
      )
        action = "long";
      else if (
        /(press|click|tap)\w*\(\s*(?:screen\.|\w+\.)?$|fireEvent\(\s*(?:screen\.|\w+\.)?$/.test(
          before,
        )
      )
        action = "tap";
      else if (/expect\(\s*(?:await\s+)?(?:screen\.|\w+\.)?$/.test(before))
        action = /^[^;\n]{0,80}?\)\s*\.(not\.|toBeNull\(|toBeFalsy\()/.test(
          body.slice(at + m[0].length),
        )
          ? "gone"
          : "see";
      if (!action) continue;
      let text = m[3];
      if (m[1] === "Role") {
        const nm = /name\s*:\s*(['"`])((?:\\.|(?!\1)[^\n])+)\1/.exec(
          body.slice(at, at + 160),
        );
        if (!nm) continue;
        text = nm[2];
      }
      /** @type {RawStep} */
      const step = {
        action,
        line: lineAt(t.at + at),
        target: m[1] === "TestId" ? { id: text } : { text },
      };
      if (action === "type") {
        const v = /,\s*(['"`])((?:\\.|(?!\1)[^\n])*)\1/.exec(
          body.slice(at + m[0].length, at + m[0].length + 120),
        );
        if (v) step.value = v[2];
      }
      steps.push(step);
    }
    if (
      steps.filter((s) => s.action !== "see" && s.action !== "gone").length >= 2
    )
      out.push({ title: t.title, line: lineAt(t.at), steps });
  });
  return out;
}

// ---------- the docs' flowcharts ----------

/**
 * Edges of the Mermaid flowcharts in a Markdown document: which screen leads to which, with the edge's own words.
 * @param {string} src
 * @returns {NavEdge[]}
 */
export function mermaidEdges(src) {
  /** @type {NavEdge[]} */
  const out = [];
  for (const block of src.matchAll(/```mermaid\s*\n([\s\S]*?)```/g)) {
    /** @type {Map<string, string>} */
    const names = new Map();
    const node =
      /([A-Za-z_][\w-]*)\s*(?:\[\[?([^\]]*)\]\]?|\(\(?([^)]*)\)\)?|\{([^}]*)\})?/y;
    /** @param {string} s */
    const parseNode = (s) => {
      node.lastIndex = 0;
      const m = node.exec(s.trim());
      if (!m) return "";
      const label = (m[2] || m[3] || m[4] || "").replace(/^"|"$/g, "").trim();
      if (label) names.set(m[1], label);
      return m[1];
    };
    for (const raw of block[1].split("\n")) {
      const line = raw.trim();
      if (
        !line ||
        /^(flowchart|graph|subgraph|end|classDef|class|style|%%)/.test(line)
      )
        continue;
      const parts = line.split(
        /\s*(-{2,3}>|-\.->|={2,3}>|-{3})\s*(?:\|([^|]*)\|\s*)?/,
      );
      if (parts.length < 4) {
        parseNode(line);
        continue;
      }
      for (let k = 0; k + 3 < parts.length; k += 3) {
        const a = parseNode(parts[k]),
          b = parseNode(parts[k + 3]);
        if (a && b)
          out.push({
            from: a,
            to: b,
            ...(parts[k + 2] ? { via: parts[k + 2].trim() } : {}),
          });
      }
    }
    for (const e of out) {
      e.from = names.get(e.from) || e.from;
      e.to = names.get(e.to) || e.to;
    }
  }
  return out;
}

// ---------- resolving a control to the app, the features and the design ----------

/**
 * The element a position in JSX belongs to: from its opening `<Tag` to its closing tag (or the end of a self-closing
 * one), in code whose strings are blanked, so a `>` inside a string or an arrow function does not end it.
 * @param {string} code
 * @param {number} at
 */
function elementAround(code, at) {
  let start = -1;
  for (let k = at; k >= 0 && at - k < 1500; k--) {
    if (code[k] === "<" && /[A-Za-z]/.test(code[k + 1] || "")) {
      start = k;
      break;
    }
    if (code[k] === ">" && code[k - 1] !== "=") return null;
  }
  if (start < 0) return null;
  const name = /** @type {RegExpExecArray} */ (
    /^<([\w.]+)/.exec(code.slice(start))
  )[1];
  let depth = 0,
    k = at;
  for (; k < code.length && k - at < 3000; k++) {
    const c = code[k];
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth <= 0 && code[k - 1] !== "=") break;
  }
  if (code[k - 1] === "/") return { start, open: k + 1, end: k + 1 };
  const close = code.indexOf("</" + name, k);
  return {
    start,
    open: k + 1,
    end: close > 0 && close - k < 2500 ? close : k + 1,
  };
}

/**
 * Resolves journeys' controls: by element id (a literal, or a template such as `tab-${id}`) or by the words shown.
 * @param {ReturnType<typeof readApp>} model
 * @param {AppReport} report
 * @param {BindingIndex} bindings
 */
function resolver(model, report, bindings) {
  const sources = model.files.filter((f) => f.kind === "source");
  /** @type {Map<string, Array<{ f: (typeof sources)[number], line: number }>>} */
  const ids = new Map();
  /** @type {Array<{ re: RegExp, f: (typeof sources)[number], line: number, fixed: number, open: boolean }>} */
  const patterns = [];
  for (const f of sources) {
    /** @type {Array<{ id: string, line: number }>} */
    const extra = [];
    let raw = "";
    try {
      raw = fs.readFileSync(f.abs, "utf8");
    } catch {}
    raw.split("\n").forEach((l, k) => {
      for (const m of l.matchAll(
        /\b(?:testID|nativeID|data-testid)\s*=\s*\{[^`\n]*?`([^`\n]*\$\{[^`\n]+)`/g,
      ))
        if (!f.ids.some((x) => x.id === m[1]))
          extra.push({ id: m[1], line: k + 1 });
      // `'score-scan-staff-' + staff.page`: a prefix joined to a value.
      for (const m of l.matchAll(
        /\b(?:testID|nativeID|data-testid)\s*=\s*\{\s*(['"])([^'"\n]+)\1\s*\+/g,
      ))
        extra.push({ id: m[2] + "${x}", line: k + 1 });
    });
    for (const x of [...f.ids, ...extra]) {
      if (x.id.includes("${")) {
        const parts = x.id.split(/\$\{[^}]*\}/);
        // `${prefix}-${value}` fits any hyphenated id: a template needs words of its own to say which it is.
        const fixed = parts.join("").replace(/[^A-Za-z0-9]/g, "").length;
        if (fixed < 3) continue;
        const re = new RegExp(
          "^" +
            parts
              .map((p) => "(" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")")
              .join("(.+)") +
            "$",
        );
        patterns.push({ re, f, line: x.line, fixed, open: parts[0] === "" });
      } else
        (ids.get(x.id) || ids.set(x.id, []).get(x.id))?.push({
          f,
          line: x.line,
        });
    }
  }
  /** @type {Map<string, Array<{ f: (typeof sources)[number], line: number }>>} */
  const texts = new Map();
  for (const f of sources)
    for (const s of f.strings)
      (texts.get(s.n) || texts.set(s.n, []).get(s.n))?.push({
        f,
        line: s.line,
      });
  /** Bound design elements by the words they show. @type {Map<string, Array<{ id: string, step: number | null, order: number, board: string }>>} */
  const drawn = new Map();
  for (const [id, list] of Object.entries(bindings))
    for (const b of list) {
      const n = liveNorm(
        String(/** @type {{ label?: string }} */ (b).label || ""),
      );
      if (!n) continue;
      (drawn.get(n) || drawn.set(n, []).get(n))?.push({
        id,
        step: b.step ?? null,
        order: b.order,
        board: b.board,
      });
    }
  /** Features found in a file, by line. @type {Map<string, Array<{ id: string, line: number, kind: string }>>} */
  const found = new Map();
  for (const [id, r] of Object.entries(report.byFeature))
    for (const h of r.hits)
      if (h.kind !== "term" && h.kind !== "ui" && !h.neg)
        (found.get(h.path) || found.set(h.path, []).get(h.path))?.push({
          id,
          line: h.line,
          kind: h.kind,
        });
  /** @type {Map<string, string>} */
  const rawCache = new Map();
  /** @param {string} abs */
  const rawOf = (abs) => {
    let c = rawCache.get(abs);
    if (c == null) {
      try {
        c = fs.readFileSync(abs, "utf8");
      } catch {
        c = "";
      }
      rawCache.set(abs, c);
    }
    return c;
  };
  /** Words a piece of source shows: its strings, placeholders (`{bar}`) kept as a gap. @param {string} src */
  const shownIn = (src) =>
    lex(src)
      .strings.map((x) =>
        x.text
          .replace(/\{\{?\s*\w+\s*\}?\}/g, "…")
          .replace(/\s+/g, " ")
          .trim(),
      )
      .filter((t) => looksShown(t.replace(/…/g, "")));
  /**
   * Words a parent passes in: `accessibilityLabel={label}` inside `function BpmField` reads `label=` where
   * `<BpmField` is used, in the same file or a file that imports it.
   * @param {(typeof sources)[number]} f
   * @param {string} tag  the element's opening tag
   * @param {number} at  where the element starts
   */
  const passedWords = (f, tag, at) => {
    const props = [
      ...tag.matchAll(
        /\b(?:accessibilityLabel|aria-label|label|title|placeholder)\s*=\s*\{\s*(?:props\.)?([A-Za-z_$][\w$]*)\s*\}/g,
      ),
    ].map((m) => m[1]);
    if (!props.length) return [];
    let comp = "";
    for (const m of codeOf(f.abs)
      .slice(0, at)
      .matchAll(
        /(?:function\s+([A-Z][\w$]*)|(?:const|let)\s+([A-Z][\w$]*)\s*[:=])/g,
      ))
      comp = m[1] || m[2];
    if (!comp) return [];
    /** @type {string[]} */
    const out = [];
    for (const abs of [f.abs, ...(model.importers.get(f.abs) || [])]) {
      const code = codeOf(abs),
        raw = rawOf(abs);
      for (const m of code.matchAll(new RegExp("<" + comp + "\\b", "g"))) {
        const el = elementAround(code, /** @type {number} */ (m.index) + 1);
        if (!el) continue;
        const use = raw.slice(el.start, el.open);
        for (const prop of props) {
          const pm = new RegExp("\\b" + prop + "\\s*=").exec(use);
          if (pm)
            out.push(
              ...shownIn(use.slice(pm.index).split(/\n\s*[A-Za-z][\w-]*=/)[0]),
            );
        }
      }
    }
    return out;
  };
  /** @type {Map<string, string>} */
  const srcCache = new Map();
  /** @param {string} abs */
  const codeOf = (abs) => {
    let c = srcCache.get(abs);
    if (c == null) {
      try {
        c = lex(fs.readFileSync(abs, "utf8")).code;
      } catch {
        c = "";
      }
      srcCache.set(abs, c);
    }
    return c;
  };
  /** @type {Map<string, string>} */
  const sheetCache = new Map();
  /** The sheet, dialog or menu a file is part of: itself, or the nearest component of that kind that imports it. @param {(typeof sources)[number]} f */
  const sheetOf = (f) => {
    const hit = sheetCache.get(f.abs);
    if (hit != null) return hit;
    const nameOf = (/** @type {string} */ abs) =>
      path.basename(abs).replace(/\.[^.]+$/, "");
    let res = "";
    if (SHEET_RE.test(nameOf(f.abs))) res = nameOf(f.abs);
    else {
      let front = [f.abs];
      const seen = new Set(front);
      for (let d = 0; d < 3 && !res && front.length; d++) {
        /** @type {string[]} */
        const next = [];
        /** @type {Set<string>} */
        const sheets = new Set();
        for (const p of front)
          for (const up of model.importers.get(p) || []) {
            if (seen.has(up)) continue;
            seen.add(up);
            const u = model.byAbs.get(up);
            if (u && u.screen) continue;
            if (SHEET_RE.test(nameOf(up))) sheets.add(nameOf(up));
            else next.push(up);
          }
        if (sheets.size === 1) res = [...sheets][0];
        else if (sheets.size > 1) break;
        front = next;
      }
    }
    sheetCache.set(f.abs, res);
    return res;
  };

  /**
   * @param {Target} target
   * @returns {{ at: Place | null, features: string[], play: string[], boards: string[] }}
   */
  return (target) => {
    /** @type {Array<{ f: (typeof sources)[number], line: number }>} */
    let where = [];
    /** @type {string[]} */
    let labels = [];
    if (target.id) {
      where = ids.get(target.id) || [];
      if (!where.length) {
        const id = String(target.id);
        const fits = patterns
          .filter((p) => p.re.test(id))
          .sort((a, b) => b.fixed - a.fixed);
        // `${testID}-inc` with "editor-jump-inc": the control is the one its parent names "editor-jump".
        for (const p of fits) {
          if (!p.open) continue;
          const m = /** @type {RegExpExecArray} */ (p.re.exec(id));
          const named = ids.get(m[2]) || [];
          // Where a parent passes it (`<Stepper testID="editor-jump">`), not a default (`{ testID = 'player-bar' }`).
          const passed = named.filter(
            (x) =>
              !/\b(?:testID|nativeID)\s*=\s*(['"])[^'"]*\1\s*[,})]/.test(
                rawOf(x.f.abs).split("\n")[x.line - 1] || "",
              ),
          );
          if (passed.length) {
            where = passed;
            break;
          }
          if (named.some((x) => x.f === p.f)) {
            where = [{ f: p.f, line: p.line }];
            break;
          }
        }
        if (!where.length) where = fits.map(({ f, line }) => ({ f, line }));
        // `player-bar-click` from `${testID}-${toggle.id}` under a `player-bar`: the longest known id it extends.
        for (
          let cut = id.lastIndexOf("-");
          !where.length && cut > 0;
          cut = id.lastIndexOf("-", cut - 1)
        ) {
          const head = id.slice(0, cut);
          if (head.includes("-") && ids.has(head))
            where = /** @type {typeof where} */ (ids.get(head));
        }
      }
    } else if (target.text) {
      const n = liveNorm(target.text);
      for (const v of model.variants(n))
        where = where.concat(texts.get(v) || []);
      labels = [target.text];
      // Maestro's `tapOn: "x"` also finds an element whose id is x.
      if (
        !where.length &&
        /^[\w-]+$/.test(target.text) &&
        ids.has(target.text)
      ) {
        where = /** @type {typeof where} */ (ids.get(target.text));
        labels = [];
      }
    }
    if (!where.length) return { at: null, features: [], play: [], boards: [] };
    // A control defined in several places is resolved where most of its kind are: the first, in a stable order.
    const { f, line } = where[0];
    let first = line,
      last = line,
      exact = false;
    if (target.id) {
      const lineText = rawOf(f.abs).split("\n")[line - 1] || "";
      if (/\b(?:testID|nativeID|testTag)\s*:/.test(lineText)) {
        // An option in a list, `{ label: t('Метроном'), testID: 'tempo-tab-click' }`: its own row is the element.
        exact = true;
        labels = shownIn(lineText);
      } else {
        const code = codeOf(f.abs);
        const lines = code.split("\n");
        let off = 0;
        for (let k = 0; k < line - 1 && k < lines.length; k++)
          off += lines[k].length + 1;
        const idAt =
          code.indexOf("testID", off) >= 0 &&
          code.indexOf("testID", off) < off + (lines[line - 1] || "").length + 1
            ? code.indexOf("testID", off)
            : off;
        const el = elementAround(code, idAt);
        if (el) {
          const lineOf = (/** @type {number} */ at) =>
            code.slice(0, at).split("\n").length;
          first = lineOf(el.start);
          last = Math.max(line, lineOf(el.end));
          // A container (a sheet's root, a panel) is described by its own tag, not by all the words inside it.
          if (last - lineOf(el.open) > 3)
            last = Math.max(line, lineOf(el.open));
          labels = f.strings
            .filter((s) => s.line >= first && s.line <= last)
            .map((s) => s.text);
          if (!labels.length)
            labels = passedWords(f, code.slice(el.start, el.open), el.start);
        }
        if (!labels.length)
          labels = f.strings
            .filter((s) => Math.abs(s.line - line) <= 2)
            .map((s) => s.text);
      }
    }
    labels = [
      ...new Set(labels.filter((l) => looksShown(l.replace(/…/g, "")))),
    ].slice(0, 4);
    // Features: those matched in the element's lines; and those whose design elements show the same words.
    /** @type {string[]} */
    const features = [];
    const add = (/** @type {string} */ id) => {
      if (!features.includes(id)) features.push(id);
    };
    const near = (found.get(f.path) || []).filter((h) =>
      exact ? h.line === line : h.line >= first - 1 && h.line <= last + 1,
    );
    const strong = near.filter(
      (h) => h.kind === "label" || h.kind === "bound" || h.kind === "code",
    );
    (strong.length ? strong : near.length <= 4 ? near : []).forEach((h) =>
      add(h.id),
    );
    /** @type {string[]} */
    const play = [];
    /** @type {string[]} */
    const boards = [];
    for (const l of labels)
      for (const v of model.variants(liveNorm(l)))
        for (const d of drawn.get(v) || []) {
          add(d.id);
          const ref =
            d.step != null ? d.id + ":" + d.step : d.id + "@" + d.order;
          if (!play.includes(ref)) play.push(ref);
          if (!boards.includes(d.board)) boards.push(d.board);
        }
    const sheet = sheetOf(f);
    return {
      at: {
        path: f.path,
        line,
        labels,
        screens: model.screensOf(f),
        ...(sheet ? { sheet } : {}),
      },
      features: features.slice(0, 8),
      play: play.slice(0, 8),
      boards,
    };
  };
}

// ---------- proposals ----------

/** @param {Step} s */
function describe(s) {
  const what =
    s.at && s.at.labels.length
      ? "«" + s.at.labels[0] + "»"
      : s.target
        ? s.target.text
          ? "«" + s.target.text + "»"
          : "#" + s.target.id
        : "";
  const verb = {
    tap: "tap",
    long: "hold",
    type: "type",
    see: "see",
    gone: "no longer see",
    scroll: "scroll to",
    swipe: "swipe",
    back: "back",
    run: "run",
    open: "open the app",
  }[s.action];
  return (
    [verb, what].filter(Boolean).join(" ") +
    (s.action === "type" && s.value ? " = " + s.value : "")
  );
}

/**
 * A journey as a user flow: consecutive steps on one screen and sheet are one step. Checks alone make no step, except
 * when they are all the journey does there; a flow another journey runs (`runFlow`) is named, not inlined.
 * @param {Journey} j
 * @param {(boards: string[]) => string} screenOf
 * @returns {FlowProposal}
 */
function propose(j, screenOf) {
  /** @typedef {FlowStep & { acts: number, boards: string[] }} Open */
  /** @type {Open[]} */
  const out = [];
  /** @type {Open | null} */
  let cur = null;
  for (const s of j.steps) {
    if (s.action === "run" || s.action === "open" || s.action === "gone")
      continue;
    const prev = /** @type {Open | null} */ (cur);
    /** @type {string} */
    const surface = s.at
      ? prev && s.at.screens.includes(prev.surface)
        ? prev.surface
        : s.at.screens.length > 3
          ? prev
            ? prev.surface
            : "app"
          : (s.at.screens.length === 1
              ? s.at.screens[0]
              : s.at.screens.join(" / ")) || "app"
      : prev
        ? prev.surface
        : "app";
    /** @type {string} */
    const sheet = s.at ? s.at.sheet || "" : prev ? prev.sheet || "" : "";
    if (
      !cur ||
      cur.surface !== surface ||
      (cur.sheet || "") !== sheet ||
      (s.note && cur.acts > 0)
    ) {
      if (cur) out.push(cur);
      cur = {
        title: s.note || "",
        surface,
        ...(sheet ? { sheet } : {}),
        actions: [],
        features: [],
        play: [],
        from: j.path + ":" + s.line,
        acts: 0,
        boards: [],
      };
    }
    if (!cur.title && s.note) cur.title = s.note;
    cur.actions.push(describe(s));
    if (s.action !== "see") cur.acts++;
    for (const x of s.features)
      if (!cur.features.includes(x)) cur.features.push(x);
    for (const x of s.play) if (!cur.play.includes(x)) cur.play.push(x);
    for (const x of s.boards) if (!cur.boards.includes(x)) cur.boards.push(x);
  }
  if (cur) out.push(cur);
  const kept = out.filter((s) => s.acts > 0);
  return {
    id: "fl-" + j.id,
    title: j.title,
    from: j.path + ":" + j.line,
    steps: (kept.length ? kept : out).map(({ acts, boards, ...s }) => {
      const screen = screenOf(boards);
      return {
        ...s,
        title: s.title || s.actions.slice(0, 2).join(", "),
        ...(screen ? { screen } : {}),
        features: s.features.slice(0, 8),
        play: s.play.slice(0, 8),
      };
    }),
  };
}

// ---------- the whole pipeline ----------

/**
 * @typedef {object} JourneyReport
 * @property {{ device: number, tests: number, docs: number }} read
 * @property {Journey[]} journeys
 * @property {FlowProposal[]} proposals  one per journey that is not a helper, with steps
 * @property {Array<{ path: string, edges: NavEdge[], here?: true }>} navigation  here: read in the checkout although a
 *   branch is named, being outside its repository
 * @property {{ features: { inApp: number, reached: number, missed: string[] }, surfaces: { all: string[], reached: string[], missed: string[] } }} coverage
 * @property {{ steps: number, resolved: number }} counts
 */

/**
 * Reads the app's journeys and resolves them. Needs the app check's folders (`import.app`).
 * @param {WorkspaceConfig} cfg
 * @param {{ app?: AppReport | null, bindings?: BindingIndex }} [given]
 * @returns {JourneyReport | null}
 */
export function gatherJourneys(cfg, given = {}) {
  const opts = appOptions(cfg);
  if (!opts) return null;
  const bindings = given.bindings || scan(cfg).bindings;
  const report = given.app || gatherApp(cfg, { options: opts, bindings });
  if (!report) return null;
  const model = readApp(cfg, opts);
  const resolve = resolver(model, report, bindings);
  // A screen of the map's plan for a set of boards: the one whose title names the board most steps were drawn on.
  const plan = /** @type {Record<string, unknown>} */ (loadPlan(cfg));
  const screens = /** @type {Record<string, [string, string]>} */ (
    plan.screens && typeof plan.screens === "object" ? plan.screens : {}
  );
  /** @param {string[]} boards */
  const screenOf = (boards) => {
    for (const b of boards) {
      const stem = b.replace(/\.dc\.html$|\.html?$/i, "");
      const hit = Object.entries(screens).find(
        ([, v]) =>
          Array.isArray(v) && String(v[1] || "").includes("(" + stem + ")"),
      );
      if (hit) return hit[0];
    }
    return "";
  };

  /** @type {Journey[]} */
  const journeys = [];
  /** @param {string} p */
  const idOf = (p) =>
    path
      .basename(p)
      .replace(/\.(test|spec)?\.?[^.]+$/, "")
      .replace(/[^\w-]+/g, "-")
      .toLowerCase();
  let device = 0,
    tests = 0;
  for (const f of model.files) {
    if (path.basename(f.abs).startsWith(".")) continue;
    if (/\.ya?ml$/i.test(f.abs)) {
      let src;
      try {
        src = fs.readFileSync(f.abs, "utf8");
      } catch {
        continue;
      }
      if (!/^\s*-\s+(tapOn|launchApp|runFlow|assertVisible)/m.test(src))
        continue;
      device++;
      const parsed = parseMaestro(src);
      journeys.push({
        id: idOf(f.abs),
        title: parsed.title || idOf(f.abs),
        kind: "device",
        path: f.path,
        line: 1,
        helper:
          /(^|\/)(helpers?|fixtures?|subflows?)\//.test(f.path) ||
          !parsed.steps.some(
            (s) =>
              s.action === "tap" || s.action === "type" || s.action === "long",
          ),
        steps: parsed.steps.map((s) => ({
          ...s,
          ...(s.target
            ? resolve(s.target)
            : { at: null, features: [], play: [], boards: [] }),
        })),
      });
    } else if (f.kind === "test" && UI_TEST_RE.test(f.abs)) {
      let src;
      try {
        src = fs.readFileSync(f.abs, "utf8");
      } catch {
        continue;
      }
      if (!/fireEvent|userEvent|\buser\.(press|type)/.test(src)) continue;
      const found = parseUiTests(src);
      if (found.length) tests++;
      found.forEach((t, n) =>
        journeys.push({
          id: idOf(f.abs) + "-" + (n + 1),
          title: t.title,
          kind: "test",
          path: f.path,
          line: t.line,
          helper: false,
          steps: t.steps.map((s) => ({
            ...s,
            ...(s.target
              ? resolve(s.target)
              : { at: null, features: [], play: [], boards: [] }),
          })),
        }),
      );
    }
  }

  // A device flow several others run (`runFlow: start.yaml`) is a building block, not a journey of its own; a suite
  // that runs each journey once does not make them blocks.
  /** @type {Map<string, Set<string>>} */
  const runBy = new Map();
  for (const j of journeys)
    for (const s of j.steps)
      if (s.action === "run" && s.value) {
        const k = path.basename(s.value);
        (runBy.get(k) || runBy.set(k, new Set()).get(k))?.add(j.id);
      }
  for (const j of journeys)
    if (
      j.kind === "device" &&
      (runBy.get(path.basename(j.path)) || new Set()).size >= 2
    )
      j.helper = true;

  // Device flows first: they are the app's own end-to-end journeys; UI tests follow.
  journeys.sort((a, b) =>
    a.kind === b.kind ? 0 : a.kind === "device" ? -1 : 1,
  );

  // The docs' flowcharts: which screen leads to which.
  /** @type {JourneyReport["navigation"]} */
  const navigation = [];
  if (evidenceRoot(cfg)) {
    const skip = [
      path.resolve(cfg.__dir),
      ...(cfg.canvases || []).map((c) => path.resolve(loadCanvas(cfg, c).dir)),
    ];
    for (const d of projectFiles(model.view, skip).docs) {
      let src;
      try {
        src = fs.readFileSync(d, "utf8");
      } catch {
        continue;
      }
      if (!src.includes("```mermaid")) continue;
      const edges = mermaidEdges(src);
      if (edges.length)
        navigation.push({
          path: model.relp(d),
          edges,
          ...(readHere(model.view, d) ? { here: true } : {}),
        });
    }
  }

  // Coverage: features the app has that no journey reaches, and screens or sheets none opens.
  /** @type {Set<string>} */
  const reached = new Set();
  /** @type {Set<string>} */
  const surfacesReached = new Set();
  let steps = 0,
    resolved = 0;
  for (const j of journeys)
    for (const s of j.steps) {
      if (!s.target) continue;
      steps++;
      if (s.at) {
        resolved++;
        s.at.screens.forEach((x) => surfacesReached.add(x));
        if (s.at.sheet) surfacesReached.add(s.at.sheet);
      }
      s.features.forEach((x) => reached.add(x));
    }
  const inAppIds = Object.entries(report.byFeature)
    .filter(([, r]) => inApp(r.state))
    .map(([id]) => id);
  /** @type {Set<string>} */
  const surfaces = new Set(report.screens);
  for (const f of model.files)
    if (f.kind === "source") {
      const stem = path.basename(f.abs).replace(/\.[^.]+$/, "");
      if (SHEET_RE.test(stem) && /^[A-Z]/.test(stem)) surfaces.add(stem);
    }
  const all = [...surfaces].sort();
  return {
    read: { device, tests, docs: navigation.length },
    journeys,
    proposals: journeys
      .filter((j) => !j.helper)
      .map((j) => propose(j, screenOf))
      .filter((p) => p.steps.length),
    navigation,
    coverage: {
      features: {
        inApp: inAppIds.length,
        reached: inAppIds.filter((id) => reached.has(id)).length,
        missed: inAppIds.filter((id) => !reached.has(id)),
      },
      surfaces: {
        all,
        reached: all.filter((s) => surfacesReached.has(s)),
        missed: all.filter((s) => !surfacesReached.has(s)),
      },
    },
    counts: { steps, resolved },
  };
}

/** Where the journeys are written. @param {WorkspaceConfig} cfg */
export function journeysPath(cfg) {
  return rel(
    cfg,
    (cfg.layout || 1) >= 2 ? "log/journeys.json" : "journeys.json",
  );
}

// ---------- drafted flows into the plan ----------

/** Where the plan keeps its user flows; null in a project without plan files. @param {WorkspaceConfig} cfg */
export function flowsPath(cfg) {
  return cfg.plan ? path.join(rel(cfg, cfg.plan), "flows.json") : null;
}

/**
 * Merges drafted user flows into plan/flows.json by id: a new id is added, a known one replaced, the others stay as
 * they are and where they are. The drafts are checked as the doctor checks the file (shape, features, screens, and
 * replays the map can find); with problems nothing is written.
 * @param {WorkspaceConfig} cfg
 * @param {unknown} drafted
 * @param {{ write?: boolean }} [opts]
 * @returns {{ file: string, added: string[], replaced: string[], problems: string[], flows: Array<Record<string, unknown>> }}
 */
export function mergeFlows(cfg, drafted, { write = false } = {}) {
  const file = flowsPath(cfg);
  if (!file)
    throw new Error(
      "user flows are merged into plan/flows.json: move the project to plan files first (migrate --write)",
    );
  if (!Array.isArray(drafted))
    throw new Error("the drafted flows must be a JSON array of flows");
  /** @type {Array<Record<string, unknown>>} */
  const current = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, "utf8"))
    : [];
  // Every step lists its features and replays, even when empty: the map reads both.
  const drafts = drafted.map((d) =>
    d && typeof d === "object" && Array.isArray(d.steps)
      ? {
          ...d,
          steps: d.steps.map((/** @type {Record<string, unknown>} */ st) => ({
            ...st,
            features: Array.isArray(st && st.features) ? st.features : [],
            play: Array.isArray(st && st.play) ? st.play : [],
          })),
        }
      : d,
  );
  /** @type {string[]} */
  const problems = [];
  const schema = schemaOf("flows");
  if (schema) validate(schema, drafts, "drafted flows", problems);
  const plan = /** @type {Record<string, unknown>} */ (loadPlan(cfg));
  problems.push(
    ...flowProblems(
      /** @type {Parameters<typeof flowProblems>[0]} */ (drafts),
      {
        ids: new Set(loadFeatures(cfg).map((f) => f.id)),
        screens: new Set(
          Object.keys(/** @type {object} */ (plan.screens) || {}),
        ),
        bindings: check(cfg).bindings,
      },
    ),
  );
  /** @type {string[]} */
  const added = [];
  /** @type {string[]} */
  const replaced = [];
  const flows = current.slice();
  for (const d of drafts) {
    const i = flows.findIndex((f) => f.id === d.id);
    if (i >= 0) {
      flows[i] = d;
      replaced.push(String(d.id));
    } else {
      flows.push(d);
      added.push(String(d.id));
    }
  }
  if (write && !problems.length) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(flows, null, 1) + "\n");
  }
  return { file, added, replaced, problems, flows };
}
