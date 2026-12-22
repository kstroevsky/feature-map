// @ts-check
// Stable signatures used for design and change detection.

import crypto from "node:crypto";

/** @typedef {import("./types.js").HtmlNode} HtmlNode */

/** @param {string | Buffer} s @returns {string} */
export const shortHash = (s) =>
  crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);
/** One bound element as it looks on the design: its own markup without the binding attributes, so binding it differently is not a design change. */
/** @param {string} src @param {HtmlNode} el @returns {string} */
export function elementPrint(src, el) {
  return shortHash(
    src
      .slice(el.start, el.end)
      .replace(/\s(?:data-feature(?:-[a-z]+)?|data-fb-key)="[^"]*"/g, "")
      .replace(/\s+/g, " "),
  );
}
