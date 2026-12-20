const SVG_NS = "http://www.w3.org/2000/svg";

export type ElementAttrs = Record<string, string | number | null | undefined>;
export type ElementChild = Node | string | null | undefined;

export function slug(name: string): string {
  return String(name)
    .replace(/\s*\([^)]*\)/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: ElementAttrs | null,
  kids?: readonly ElementChild[],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    Object.keys(attrs).forEach((k) => {
      const value = attrs[k];
      if (k === "text") el.textContent = value == null ? "" : String(value);
      else if (k === "class") el.className = value == null ? "" : String(value);
      else if (value != null) el.setAttribute(k, String(value));
    });
  }
  (kids || []).forEach((c) => {
    if (c)
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  });
  return el;
}

export function btn(
  attrs?: ElementAttrs | null,
  kids?: readonly ElementChild[],
): HTMLButtonElement {
  return h("button", Object.assign({ type: "button" }, attrs), kids);
}

export function div(
  cls: string,
  attrs?: ElementAttrs | null,
  kids?: readonly ElementChild[],
): HTMLDivElement {
  return h("div", Object.assign({ class: cls }, attrs), kids);
}

export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: ElementAttrs | null,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    Object.keys(attrs).forEach((k) => {
      const value = attrs[k];
      if (value != null) el.setAttribute(k, String(value));
    });
  }
  return el;
}

export function svgIcon(d: string): SVGSVGElement {
  const el = svgEl("svg", {
    viewBox: "0 0 24 24",
    class: "fb-icon",
    "aria-hidden": "true",
  });
  el.appendChild(svgEl("path", { d }));
  return el;
}

export function on(
  target: EventTarget,
  type: string,
  listener: EventListenerOrEventListenerObject,
  options?: boolean | AddEventListenerOptions,
): void {
  target.addEventListener(type, listener, options);
}

export function setSize(el: HTMLElement, w: number, hPx: number): void {
  el.style.width = w + "px";
  el.style.height = hPx + "px";
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function dispatchMouse(
  win: Window,
  el: Element,
  type: "click" | "mouseup",
  x?: number,
  y?: number,
): void {
  const Ctor = (win as Window & { MouseEvent: typeof MouseEvent }).MouseEvent;
  el.dispatchEvent(
    new Ctor(
      type,
      x != null && y != null
        ? {
            bubbles: true,
            cancelable: true,
            view: win,
            clientX: x,
            clientY: y,
            button: 0,
          }
        : { bubbles: true, cancelable: true, view: win },
    ),
  );
}

export function isField(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

export function isReducedMotion(): boolean {
  return !!(
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
