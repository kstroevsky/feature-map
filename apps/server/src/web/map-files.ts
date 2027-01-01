import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  jsx: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  md: "text/plain; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  mp4: "video/mp4",
  webm: "video/webm",
  pdf: "application/pdf",
  wasm: "application/wasm",
};

export interface MapFile {
  type: string;
  etag: string;
  body: () => Buffer | string;
}

/** The built map, read from the disk each time: a new build is live without a restart. */
export class MapFiles {
  constructor(
    readonly dir: string,
    readonly origin: string,
  ) {}

  /** The language the map is written in, for the pages around it. */
  language(): string {
    try {
      const text = fs.readFileSync(
        path.join(this.dir, "data/project.js"),
        "utf8",
      );
      const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
      const { language } = JSON.parse(json) as { language?: unknown };
      return typeof language === "string" ? language : "en";
    } catch {
      return "en";
    }
  }

  /** Null for anything that is not a plain file of the map. */
  find(urlPath: string): MapFile | null {
    let name: string;
    try {
      name = decodeURIComponent(urlPath).replace(/^\/+/, "") || "index.html";
    } catch {
      return null;
    }
    if (/[\0\\]/.test(name)) return null;
    if (name.split("/").some((part) => part.startsWith("."))) return null;
    const file = path.join(this.dir, name);
    let stat: fs.Stats;
    try {
      // A link inside the map may lead out of it.
      const root = fs.realpathSync(this.dir);
      if (!fs.realpathSync(file).startsWith(root + path.sep)) return null;
      stat = fs.statSync(file);
    } catch {
      return null;
    }
    if (!stat.isFile()) return null;
    const type =
      TYPES[path.extname(name).slice(1).toLowerCase()] ??
      "application/octet-stream";
    const changed = this.#changed(name, file);
    if (changed === null) {
      return {
        type,
        etag: `"${stat.size.toString(36)}-${stat.mtimeMs.toString(36)}"`,
        body: () => fs.readFileSync(file),
      };
    }
    const etag = createHash("sha256").update(changed).digest("base64url");
    return { type, etag: `"${etag}"`, body: () => changed };
  }

  #changed(name: string, file: string): string | null {
    if (name === "index.html") {
      const html = fs.readFileSync(file, "utf8");
      const script = '<script src="/_server/page.js"></script>\n';
      const end = /<\/body>\s*(<\/html>)?\s*$/i.exec(html)?.index;
      return end === undefined
        ? `${html}\n${script}`
        : html.slice(0, end) + script + html.slice(end);
    }
    if (name === "data/project.js") {
      // Links copied in the map must lead to this server, not to an Artifact.
      const url = JSON.stringify(`${this.origin}/`);
      return `${fs.readFileSync(file, "utf8")}\nif (window.PROJECT) window.PROJECT.url = ${url};\n`;
    }
    return null;
  }
}
