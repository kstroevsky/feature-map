import { parseArgs } from "node:util";

export type Options =
  | {
      command: "start";
      map: string;
      data: string;
      host: string;
      port: number;
      origin: string;
      askClaude: boolean;
      model: string | undefined;
      askPerDay: number | undefined;
    }
  | { command: "restore"; file: string; data: string }
  | {
      command: "owner-link";
      data: string;
      origin: string;
      name: string | undefined;
    }
  | { command: "help" };

export const HELP = `A shared feature map on your own server.

  node server.mjs start --map <folder of the built map> --data <folder for decisions>
      --url <address>        the address people open, such as https://map.example.com
                             (http://localhost:<port> when left out)
      --port <number>        4400 when left out
      --host <address>       127.0.0.1 when left out; 0.0.0.0 in a container
      --ask-claude           let owners and editors ask Claude, paid with ANTHROPIC_API_KEY
      --model <id>           another model for it
      --ask-per-day <number> questions of everyone together in a day, 200 when left out

  node server.mjs restore <file> --data <folder>
      put back a copy from <folder>/backups, or start from decisions exported from a map
  node server.mjs owner-link --data <folder> --url <address> [--name <name>]
      a new link for an owner who cannot sign in, or for the first owner

Stop the server before restore and owner-link.
`;

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

function readNumber(text: string | undefined, name: string, max: number) {
  if (text === undefined) return undefined;
  const number = Number(text);
  if (!Number.isInteger(number) || number < 1 || number > max) {
    throw new Error(`--${name} must be a whole number from 1 to ${max}.`);
  }
  return number;
}

function readOrigin(text: string): string {
  if (!/^https?:\/\//.test(text) || !URL.canParse(text)) {
    throw new Error(
      `--url must be a whole address, such as https://map.example.com, not ${text}.`,
    );
  }
  const url = new URL(text);
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error(
      "--url cannot have a folder in it: the map needs an address of its own.",
    );
  }
  if (url.protocol === "http:" && !LOCAL.has(url.hostname)) {
    throw new Error(
      "--url must start with https: passwords would cross the network unprotected. Put a proxy such as Caddy in front.",
    );
  }
  return url.origin;
}

export function readOptions(args: string[]): Options {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      map: { type: "string" },
      data: { type: "string" },
      host: { type: "string" },
      port: { type: "string" },
      url: { type: "string" },
      name: { type: "string" },
      model: { type: "string" },
      "ask-claude": { type: "boolean" },
      "ask-per-day": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command, file] = positionals;
  if (values.help || !command || command === "help") return { command: "help" };
  if (!["start", "restore", "owner-link"].includes(command)) {
    throw new Error(`There is no command ${command}.`);
  }
  const { data, map } = values;
  if (!data) throw new Error("--data must name the folder for decisions.");
  if (command === "restore") {
    if (!file) throw new Error("restore needs the file to put back.");
    return { command, file, data };
  }
  const port = readNumber(values.port, "port", 65535) ?? 4400;
  const origin = readOrigin(values.url ?? `http://localhost:${port}`);
  if (command === "owner-link") {
    return { command, data, origin, name: values.name };
  }
  if (!map) throw new Error("--map must name the folder of the built map.");
  const host = values.host ?? "127.0.0.1";
  if (!values.url && !LOCAL.has(host)) {
    throw new Error(
      "--host opens the map to others: give its address in --url.",
    );
  }
  return {
    command: "start",
    map,
    data,
    host,
    port,
    origin,
    askClaude: values["ask-claude"] ?? false,
    model: values.model,
    askPerDay: readNumber(values["ask-per-day"], "ask-per-day", 1_000_000),
  };
}
