import { renderToString } from "preact-render-to-string";
import type { VNode } from "preact";

/** One tag, its attributes and its end; or a bare `>` in text. */
const TAG =
  /<(\/?)([a-zA-Z][^\s/>]*)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*(\/?)>|>/g;
const ATTRIBUTE = /\s+([^\s=>]+)(="[^"]*")?/g;

function attribute(name: string, value?: string): string {
  if (!value) return ` ${name}=${name === "draggable" ? '"true"' : '""'}`;
  if (name !== "style") return ` ${name}${value}`;
  const style = value.replace(/;"$/, '"').replace(/([:;]) /g, "$1");
  return ` ${name}${style}`;
}

/**
 * Preact's markup in the spelling the specs were written in (React's): empty
 * attributes as `x=""`, `>` escaped in text, styles without spaces.
 */
export function renderToStaticMarkup(node: VNode): string {
  return renderToString(node).replace(
    TAG,
    (match, close, tag, attributes, end) => {
      if (match === ">") return "&gt;";
      if (close) return match;
      const spelled = String(attributes).replace(ATTRIBUTE, (_, name, value) =>
        attribute(name, value),
      );
      return `<${tag}${spelled}${end}>`;
    },
  );
}
