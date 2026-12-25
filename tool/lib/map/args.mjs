// @ts-check
// Which words of a command line are what, and which commands write to the map. Both the commands and what goes around
// them have to agree on it.

/** The options that take no value. */
export const SWITCHES = [
  "dry",
  "json",
  "record",
  "force",
  "write",
  "auto",
  "all",
  "bind",
  "prune",
  "save",
  "todo",
  "discover",
  "list",
  "plan",
  "suggestions",
  "forget",
  "words",
  "here",
  "checkout",
  "no-save",
  "trust",
];

/**
 * The parts of a command line, with nothing checked: the command does that, and says what is wrong.
 * @param {string[]} argv
 * @returns {{ cmd: string, pos: string[], options: Set<string> }}
 */
export function glance([cmd = "", ...rest]) {
  /** @type {string[]} */
  const pos = [];
  /** @type {Set<string>} */
  const options = new Set();
  for (let i = 0; i < rest.length; i += 1) {
    const name = rest[i].startsWith("--") ? rest[i].slice(2) : null;
    if (name === null) pos.push(rest[i]);
    else {
      options.add(name);
      if (!SWITCHES.includes(name)) i += 1; // its value
    }
  }
  return { cmd, pos, options };
}

/** Commands about no map, or that take the lock and save themselves. */
export const APART = ["", "help", "--help", "version", "init"].concat([
  "where",
  "save",
  "branch",
  "lock",
]);

/** @typedef {(has: (option: string) => boolean) => boolean} Writes */
/** @type {Writes} */
const never = () => false;
/** @type {Writes} */
const always = () => true;
/** @param {...string} options @returns {Writes} */
const only =
  (...options) =>
  (has) =>
    options.some(has);
/** @param {...string} options @returns {Writes} */
const unless =
  (...options) =>
  (has) =>
    !options.some(has);

/**
 * When a command writes to the map, by the options it is given. What it keeps in .cache/ is not the map's.
 * @type {Record<string, Writes>}
 */
const WRITES = {
  list: never,
  check: never,
  inventory: never,
  areas: never,
  doctor: never,
  impact: never,
  "render-check": never,
  query: never,
  context: never,
  search: never,
  relations: never,
  decisions: never,
  bind: always,
  unbind: always,
  pull: always,
  upgrade: always,
  tag: unless("dry"),
  untag: unless("dry"),
  extract: unless("dry"),
  build: unless("here"),
  flows: (has) => !has("plan") && (has("apply") ? has("write") : !has("dry")),
  app: only("save", "capture", "verdict", "confirm", "propose", "write"),
  evidence: only("bind"),
  variants: only("mark", "prune"),
  heal: only("accept", "all", "auto"),
  status: only("record"),
  sources: only("designs"),
  coverage: only("explain"),
  runtime: only("try"),
  fold: only("write"),
  import: only("write"),
  migrate: only("write"),
  propose: only("write"),
  "task-result": only("out"),
};
export const COMMANDS = Object.keys(WRITES);

/** Whether a command can change the map: one that is not known here counts as one that does. @param {ReturnType<typeof glance>} line */
export const writes = ({ cmd, options }) =>
  !Object.hasOwn(WRITES, cmd) || WRITES[cmd]((name) => options.has(name));
