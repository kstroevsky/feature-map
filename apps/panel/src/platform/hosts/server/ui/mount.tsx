import { render } from "preact";
import type { ServerLink } from "../link";
import { Dock } from "./dock";
import { DOCK_CSS, PAGE_CSS } from "./styles";
import { translator } from "./words";

function style(css: string): HTMLStyleElement {
  const element = document.createElement("style");
  element.textContent = css;
  return element;
}

/** Beside the map and apart from its styles, its translation and its keyboard shortcuts. */
export function mountDock(link: ServerLink): void {
  const map = window as { FEATURE_MAP_I18N?: { lang?: string } };
  const language = map.FEATURE_MAP_I18N?.lang === "ru" ? "ru" : "en";
  const host = document.createElement("div");
  host.id = "server-dock";
  host.dataset.i18nSkip = "";
  host.addEventListener("keydown", (event) => event.stopPropagation());
  const root = host.attachShadow({ mode: "open" });
  const place = document.createElement("div");
  root.append(style(DOCK_CSS), place);
  document.head.append(style(PAGE_CSS));
  document.body.append(host);
  render(
    <Dock link={link} language={language} t={translator(language)} />,
    place,
  );
}
