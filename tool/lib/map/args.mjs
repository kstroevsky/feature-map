// @ts-check
// Which words of a command line are what. Both the commands and what goes around them have to agree on it.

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
];

/**
 * The parts of a command line, with nothing checked: the command does that, and says what is wrong.
 * @param {string[]} argv
 * @returns {{ cmd: string, pos: string[], switches: Set<string> }}
 */
export function glance([cmd = "", ...rest]) {
  /** @type {string[]} */
  const pos = [];
  /** @type {Set<string>} */
  const switches = new Set();
  for (let i = 0; i < rest.length; i += 1) {
    const name = rest[i].startsWith("--") ? rest[i].slice(2) : null;
    if (name === null) pos.push(rest[i]);
    else if (SWITCHES.includes(name)) switches.add(name);
    else i += 1; // its value
  }
  return { cmd, pos, switches };
}
