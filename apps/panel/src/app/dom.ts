// Pure DOM, i18n, storage, formatting, focus, tooltip, and toast helpers for the panel app.
const SVG_NS = "http://www.w3.org/2000/svg";

export type ElementAttrs = Record<
  string,
  string | number | boolean | null | undefined | EventListener
>;
export type ElementChild = Node | string | number | boolean | null | undefined;

export function T(text: string): string {
  const i18n = (
    window as unknown as {
      FeatureMapI18n?: { tr?: (value: string) => string };
    }
  ).FeatureMapI18n;
  return i18n && typeof i18n.tr === "function" ? i18n.tr(text) : text;
}

export function byId<T extends HTMLElement = HTMLElement>(
  id: string,
): T | null {
  return document.getElementById(id) as T | null;
}

export function dict<T = unknown>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

export function replaceHash(hash: string): void {
  try {
    history.replaceState(null, "", location.href.split("#")[0] + "#" + hash);
  } catch {
    /* ignore */
  }
}

export function clearSearch(): void {
  const q = byId<HTMLInputElement>("q");
  if (q) q.value = "";
}

export function ownProp<T>(
  record: Readonly<Record<string, T>> | null | undefined,
  key: string,
): T | undefined {
  return record && Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

export function slug(name: string): string {
  return String(name)
    .replace(/\s*\([^)]*\)/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The id the fold gives an accepted addition, as additionId in tool/lib/html.mjs, which says why. */
export function additionId({ id, title }: { id: string; title: string }) {
  return /(?![a-z])\p{L}/iu.test(title) ? slug(id) : slug(title) || slug(id);
}

export function add<T extends Node>(
  parent: T,
  kids?: ElementChild | readonly ElementChild[],
): T {
  if (kids == null) return parent;
  const list = Array.isArray(kids) ? kids : [kids];
  for (const child of list) {
    if (child == null || child === false || child === true) continue;
    parent.appendChild(
      typeof child === "string" || typeof child === "number"
        ? document.createTextNode(String(child))
        : child,
    );
  }
  return parent;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: ElementAttrs | null,
  kids?: ElementChild | readonly ElementChild[],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const key of Object.keys(attrs)) {
      const value = attrs[key];
      if (value == null || value === false) continue;
      if (key === "text") node.textContent = String(value);
      else if (key === "class") node.className = String(value);
      else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2), value);
      } else {
        node.setAttribute(key, value === true ? "" : String(value));
      }
    }
  }
  return add(node, kids);
}

export function sv<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number | null | undefined>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const key of Object.keys(attrs)) {
      const value = attrs[key];
      if (value != null) node.setAttribute(key, String(value));
    }
  }
  return node;
}

export function tipLine(text: string, cls = "m"): HTMLSpanElement {
  return el("span", { class: cls, text });
}

export function plural(count: number, one: string, many?: string): string {
  return count + " " + (count === 1 ? one : many || one + "s");
}

export function uniq<T>(items: readonly T[]): T[] {
  return items.filter((item, index) => items.indexOf(item) === index);
}

/** The page's own language when it has a dictionary, else the browser's. */
const dateLocale = () =>
  (window as unknown as { FEATURE_MAP_I18N?: { lang?: string } })
    .FEATURE_MAP_I18N?.lang;

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(dateLocale(), {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function fmtWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString(dateLocale(), {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function store<T = unknown>(key: string): T | null;
export function store<T>(key: string, value: T): void;
export function store<T = unknown>(key: string, value?: T): T | null | void {
  try {
    if (value === undefined) {
      return JSON.parse(localStorage.getItem(key) || "null") as T | null;
    }
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return null;
  }
}

export function toast(message: string): void {
  const node = el("div", { class: "toast", role: "status", text: T(message) });
  document.body.appendChild(node);
  setTimeout(() => node.remove(), 2200);
}

export function copyText(text: string, label?: string): void {
  const done = () => toast(label || "Copied");
  const fallback = () => {
    const ta = el("textarea", {
      readonly: true,
      style: "position:fixed;left:-9999px;top:0",
    });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      done();
    } catch {
      toast("Copy failed: select the text and copy it by hand");
    }
    ta.remove();
  };
  try {
    navigator.clipboard.writeText(text).then(done, fallback);
  } catch {
    fallback();
  }
}

export function focusKey(): string {
  const active = document.activeElement as HTMLElement | null;
  return active && active.dataset ? active.dataset.fkey || "" : "";
}

export function restoreFocus(key: string): void {
  if (!key) return;
  const active = document.activeElement as HTMLElement | null;
  if (
    active &&
    active.dataset &&
    active.dataset.fkey === key &&
    document.body.contains(active)
  ) {
    return;
  }
  const target = document.querySelector<HTMLElement>(
    `[data-fkey="${key.replace(/"/g, '\\"')}"]`,
  );
  if (target) target.focus({ preventScroll: true });
}

let ovTip: HTMLDivElement | null = null;

export function tipAt(
  box: { left: number; top: number; width: number; bottom: number },
  content: ElementChild | readonly ElementChild[],
): void {
  if (!ovTip) {
    ovTip = el("div", { class: "ov-tip", "aria-hidden": "true" });
    document.body.appendChild(ovTip);
  }
  ovTip.textContent = "";
  add(ovTip, content);
  ovTip.hidden = false;
  const w = ovTip.offsetWidth;
  const h = ovTip.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const topBar = document.querySelector<HTMLElement>(".top");
  const x = Math.min(
    Math.max(12, box.left + box.width / 2 - w / 2),
    vw - w - 12,
  );
  let y = box.top - h - 10;
  if (y < 12 + (topBar?.offsetHeight || 0)) {
    y = Math.min(box.bottom + 10, vh - h - 12);
  }
  ovTip.style.left = x + "px";
  ovTip.style.top = y + "px";
}

export function showTip(
  target: Element,
  content: ElementChild | readonly ElementChild[] | null | undefined,
): void {
  if (!content) return;
  tipAt(target.getBoundingClientRect(), content);
}

export function hideTip(): void {
  if (ovTip) ovTip.hidden = true;
}

export function localizeStaticShell(): void {
  const i18n = (
    window as unknown as {
      FeatureMapI18n?: { tr?: (value: string) => string };
    }
  ).FeatureMapI18n;
  if (!i18n || typeof i18n.tr !== "function") return;
  const roots: (Element | null)[] = [
    byId("v-work"),
    byId("v-flows"),
    byId("v-decisions"),
    byId("v-boards"),
    byId("drawer"),
    document.querySelector("#v-product[data-fallback-reference]"),
  ];
  const trAttrs = (node: Element) => {
    for (const attr of ["title", "aria-label", "placeholder"]) {
      const value = node.getAttribute(attr);
      if (value) node.setAttribute(attr, T(value));
    }
  };
  for (const root of roots) {
    if (!root) continue;
    trAttrs(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (
        parent &&
        !/SCRIPT|STYLE/.test(parent.tagName) &&
        !parent.closest("[data-i18n-skip]") &&
        node.nodeValue
      ) {
        node.nodeValue = T(node.nodeValue);
      }
    }
    root
      .querySelectorAll("[title],[aria-label],[placeholder]")
      .forEach((child) => {
        if (!child.closest("[data-i18n-skip]")) trAttrs(child);
      });
  }
}

export function newId(prefix?: string): string {
  const body = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return prefix ? prefix + "-" + body : body;
}

export function sameServerDocument(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b) return !a && !b;
  return JSON.stringify(a) === JSON.stringify(b);
}
