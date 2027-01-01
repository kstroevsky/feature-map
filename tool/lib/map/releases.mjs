// @ts-check
// Which copies of the tool are known. The copy on the map's branch is a program that no pull request reviews: the plugin
// runs it only when its files are those of a release, or when a person accepted exactly these files.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { git } from "../git.mjs";
import { legacyVendorHashes } from "../legacy-vendor-hashes.mjs";
import { MARKER, TOOL_DIR } from "../paths.mjs";
import { MANIFEST, VERSION, ownedFiles, versionAt } from "../setup.mjs";
import { several, words } from "./git.mjs";

/** @typedef {Record<string, string>} Files  the SHA-256 of each file of a copy, by its name */
/**
 * known: a release, or the copy that runs; trusted: a person accepted these files for this repository; changed: the
 * files that are not the release's, when it can be told; digest: one hash for all its files, "" when not all can be read
 * @typedef {{ version: string, known: boolean, trusted: boolean, changed: string[], digest: string }} ToolCheck
 */

/** One hash for all files of a copy. @param {Files} files */
export const digestOf = (files) =>
  crypto
    .createHash("sha256")
    .update(
      Object.keys(files)
        .sort()
        .map((name) => `${name} ${files[name]}`)
        .join("\n"),
    )
    .digest("hex");

/**
 * The digest of each release's files. `node scripts/release-digest.mjs <commit>` prints the line for one.
 * 0.13.0 has one for each merge that followed it: main said 0.13.0 until 0.14.0, and projects took their copy from main.
 * @type {Record<string, string | string[]>}
 */
export const RELEASES = {
  "0.11.0": digestOf(legacyVendorHashes["0.11.0"]),
  "0.12.0": "eebf591ce43862dcf5530349600f0434b751be050b77be845880537cfa577399",
  "0.12.1": "9ae07cf2dde9846ab9f86a9984b7d91f65736b6370a998a4461504463fe9da57",
  "0.13.0": [
    "13192907105abd970b5743c5e443c09adf525caf0c78b6e58c1968290ad27346",
    "35396e24a99b400966d4cc241a111c9784f22d0500a9d4eaf22325ef11909bac",
    "2ad790f479668c38d5166f997278a506980298959a263f5e99294358b279ce42",
    "a2b8f96e9832805f78c602c59df0956cd50626714e58ba885c17dc5778b6e412",
    "0fb3b82039fd96148a921335e29a863f9e6b43c909b445c5d2f09841de6fb78a",
    "d496228865e1780b16a22c10e3eacbecda2852dc84bf1062e0378f57cf1da647",
    "2201d37900c9592c8f0042547cb5ffcf4c0c39abf75d5a45d1b1957721575bfa",
    "2cac11e158b776da90a8eadd769f540c52d2cc68e2b7b75395099edc786a7270",
  ],
};

/** @type {Files | undefined} */
let running;
/** The files of the copy that runs: it knows itself, so a release never has to hold its own digest. */
const ownFiles = () => (running ||= ownedFiles(TOOL_DIR));

/** For a copy that lies in the map's folder: a newer one can take its place there while it runs. */
export function rememberSelf() {
  try {
    ownFiles();
  } catch {
    running = {};
  }
}

/** @param {Files} files */
const isKnown = (files) => {
  const digest = digestOf(files);
  return (
    Object.values(RELEASES).flat().includes(digest) ||
    digest === digestOf(ownFiles())
  );
};

/** What the files of a copy were when it was released, or null. @param {string} dir @param {string} version @returns {Files | null} */
function releasedFiles(dir, version) {
  try {
    const { files } = JSON.parse(
      fs.readFileSync(path.join(dir, MANIFEST), "utf8"),
    );
    // Whoever changes a file can write its hash here too: only a list that is a release's own says anything.
    if (isKnown(files)) return files;
  } catch {
    // none, or not to be read
  }
  if (Object.hasOwn(legacyVendorHashes, version))
    return legacyVendorHashes[version];
  return version === VERSION ? ownFiles() : null;
}

const TRUSTED = "feature-map.trusted-tool";

/** @param {string} root @param {string} digest */
function isTrusted(root, digest) {
  try {
    return git(root, ["config", "--local", "--get", TRUSTED]) === digest;
  } catch {
    return false;
  }
}

/**
 * Whether a copy of the tool may be run without a look at it. It is read, never run.
 * @param {string} dir
 * @param {{ root?: string }} [o]  root: the repository a person may have accepted it for
 * @returns {ToolCheck}
 */
export function toolCheck(dir, { root } = {}) {
  /** @type {ToolCheck} */
  const check = {
    ...{ version: "", known: false, trusted: false },
    ...{ changed: [], digest: "" },
  };
  try {
    const files = ownedFiles(dir);
    check.digest = digestOf(files);
    check.version = versionAt(dir);
    if (!check.version) return check;
    check.known = isKnown(files);
    check.trusted = !!root && isTrusted(root, check.digest);
    const released = check.known ? null : releasedFiles(dir, check.version);
    if (released)
      check.changed = [
        ...new Set([...Object.keys(files), ...Object.keys(released)]),
      ].filter((name) => files[name] !== released[name]);
  } catch (e) {
    check.changed = [/** @type {{ file?: string }} */ (e).file || words(e)];
  }
  return check;
}

/**
 * Accepts the files with this digest for this repository: it is in Git's settings here, not on the branch.
 * @param {string} digest
 * @param {string} root
 */
export function trustTool(digest, root) {
  git(root, ["config", "--local", TRUSTED, digest]);
}

/**
 * The folder of the copy that a marker names, from the marker's own; "" when it names none that can be checked.
 * @param {string} home  the marker's folder
 * @param {string} usual  where it is when the marker does not say
 */
export function copyIn(home, usual) {
  let named;
  try {
    named = JSON.parse(fs.readFileSync(path.join(home, MARKER), "utf8")).tool;
  } catch {
    // the usual place
  }
  const name = String(named || usual);
  const parts = name.split("/").filter((part) => part !== ".");
  // Only bind.mjs and what it reads are checked. `..` behind a link leads somewhere else, and `\` is a folder's end on
  // some systems and part of a name on others.
  const plain =
    parts.length > 1 && !/\\/.test(name) && !parts.includes("..") && parts[0];
  return plain && parts.pop() === "bind.mjs" ? parts.join("/") : "";
}

/** As many characters of a digest name the files of a copy. */
export const SHORT = 12;

/** What a person can do about a copy that is not known. @param {string} dir @param {ToolCheck} check */
export const unknownText = (dir, { version, changed, digest }) =>
  `the copy of the tool in ${dir} (${version || "no version"}) is no release that this one (${VERSION}) knows${changed.length ? ` (changed: ${several(changed)})` : ""}: look at it, then \`where --trust${digest && ` --files ${digest.slice(0, SHORT)}`}\` accepts these files for this repository. If the copy is the newer one, update this tool instead (in Claude Code, the feature-map plugin)`;
