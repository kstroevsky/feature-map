// @ts-check
// Which bytes of a file the branch gets, when Git has it otherwise than the disk: the settings of a computer can give
// every file other line ends, and those are nobody's.

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readSync, sha256 } from "../build.mjs";
import { gitBytes } from "../git.mjs";
import { inside } from "../paths.mjs";
import { latin1, leftOut, utf8 } from "./move-files.mjs";
import { readFrom } from "./move-places.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./move-files.mjs").MapFile} MapFile */
/** @typedef {import("./move-places.mjs").Places} Places */
/** @typedef {Map<string, Buffer>} Kept  what Git has of files, by their names in the code, in the bytes of `latin1` */

/** How much of the files Git is asked for at once. */
const AT_ONCE = 16 * 1024 * 1024;

/** The name Git gives to some bytes. @param {Buffer} bytes @param {string} like  another name of the repository */
export const blobId = (bytes, like) =>
  crypto
    .createHash(like.length === 64 ? "sha256" : "sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");

/** A file of the code as the disk has it. @param {string} top @param {string} from */
export const onDisk = (top, from) =>
  fs.readFileSync(Buffer.from(`${latin1(top)}/${from}`, "latin1"));

/**
 * The files whose line ends on the disk are Git's own work: it writes just these bytes when it checks them out.
 * @param {string} top
 * @param {Array<{ id: string, from: string }>} files
 * @returns {Kept}
 */
export function converted(top, files) {
  /** @type {Kept} */
  const out = new Map();
  /** @type {Array<{ id: string, from: string, disk: string, blob: Buffer }>} */
  let some = [];
  let size = 0;
  const ask = () => {
    const mark = `${crypto.randomUUID()}\n`;
    const input = some.map(({ id, from }) => `${id} ${from}\n`).join("");
    const written = gitBytes(
      top,
      ["cat-file", `--batch=${mark.trim()}`, "--filters"],
      { input: Buffer.from(input, "latin1") },
    )
      .toString("latin1")
      .split(mark)
      .slice(1);
    some.forEach(({ from, disk, blob }, i) => {
      if (written[i] === `${disk}\n`) out.set(from, blob);
    });
    [some, size] = [[], 0];
  };
  for (const { id, from } of files) {
    const disk = onDisk(top, from).toString("latin1");
    // Git reads one name a line here, so a name of two lines cannot be asked about.
    if (!disk.includes("\r\n") || from.includes("\n")) continue;
    const blob = Buffer.from(disk.replaceAll("\r\n", "\n"), "latin1");
    if (blobId(blob, id) !== id) continue;
    some.push({ id, from, disk, blob });
    size += disk.length;
    if (size > AT_ONCE) ask();
  }
  if (some.length) ask();
  return out;
}

/**
 * The files that go to the branch as Git has them. The others go as they are on the disk: Git may only have a pointer to
 * them, or have taken their line ends away on the way in.
 * @param {WorkspaceConfig} cfg
 * @param {string} top
 * @param {MapFile[]} files
 * @returns {Kept}
 */
export function asInGit(cfg, top, files) {
  const other = files.filter(
    ({ mode, id, from }) =>
      mode.startsWith("100") && blobId(onDisk(top, from), id) !== id,
  );
  const out = converted(top, other);
  // What was pulled from a design is on record.
  const pulled = new Map(
    (readSync(cfg)?.canvases || []).flatMap((c) =>
      Object.entries(c.files || {}).map(([name, sha]) => [
        `design/${c.id}/${name}`,
        sha,
      ]),
    ),
  );
  for (const { id, from, to } of other) {
    const sha = pulled.get(utf8(to));
    if (!sha) continue;
    if (sha256(onDisk(top, from)) === sha) out.delete(from);
    else {
      const blob = gitBytes(top, ["cat-file", "blob", id]);
      if (sha256(blob) === sha) out.set(from, blob);
    }
  }
  return out;
}

/**
 * Runs something with the map as it is in the code, but with Git's bytes for the files the branch gets them of. The code
 * is only read: the folders with such files are copied.
 * @template T
 * @param {WorkspaceConfig} cfg
 * @param {string} top
 * @param {Places} places
 * @param {Kept} kept
 * @param {(cfg: WorkspaceConfig, original: (file: string) => string) => T} run  original: the file that a copy is of
 * @returns {T}
 */
export function withKept(cfg, top, places, kept, run) {
  if (!kept.size) return run(cfg, (file) => file);
  const own = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-kept-"));
  try {
    const files = [...kept].map(([from, blob]) => ({
      ...{ file: path.join(top, utf8(from)), blob },
    }));
    const designs = places.designs.map((d) => d.dir);
    const stays = leftOut(cfg);
    /** @type {Map<string, string>} */
    const copies = new Map();
    for (const dir of new Set([...designs, places.map])) {
      const others = [...designs, ...places.tools].filter(
        (d) => d !== dir && inside(dir, d),
      );
      const mine = files.filter(
        ({ file }) => inside(dir, file) && !others.some((d) => inside(d, file)),
      );
      if (!mine.length) continue;
      const copy = path.join(own, String(copies.size));
      copies.set(dir, copy);
      fs.cpSync(dir, copy, {
        recursive: true,
        verbatimSymlinks: true,
        mode: fs.constants.COPYFILE_FICLONE,
        filter: (file) =>
          !others.includes(file) &&
          (dir !== places.map || !stays(path.relative(dir, file))),
      });
      for (const { file, blob } of mine) {
        const to = path.join(copy, path.relative(dir, file));
        fs.rmSync(to); // it can be read-only
        fs.writeFileSync(to, blob);
      }
    }
    return run(readFrom(cfg, places, copies), (file) => {
      const of = [...copies].find(([, copy]) => inside(copy, file));
      return of ? path.join(of[0], path.relative(of[1], file)) : file;
    });
  } finally {
    fs.rmSync(own, { recursive: true, force: true });
  }
}
