import type { ComponentProps, RefObject } from "preact";
import {
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "preact/hooks";
import type { ServerLink } from "../link";
import { Comments } from "./comments";
import { countOpen, placeOf } from "./threads";
import type { Translate } from "./words";

const ROLES = { owner: "Owner", editor: "Editor", viewer: "Viewer" } as const;
const WIDTH = 360;

/** What is open on the map now, and where there is room beside it. */
function look() {
  const drawer = document.getElementById("drawer");
  const details = drawer && !drawer.hidden ? drawer : null;
  const place = placeOf(location.hash);
  const title =
    details?.querySelector(".dr-title") ??
    document.querySelector('#nav a[aria-current="page"]');
  const beside = (details?.offsetWidth ?? 0) + 8;
  return {
    place,
    title: title?.firstChild?.textContent?.trim() || place,
    right: innerWidth - beside > WIDTH + 8 ? beside : 8,
  };
}

/** The map often changes its address without an event, so open comments look again and again. */
function useLook() {
  const [seen, setSeen] = useState(look);
  useLayoutEffect(() => {
    const again = () =>
      setSeen((last) => {
        const next = look();
        return JSON.stringify(next) === JSON.stringify(last) ? last : next;
      });
    const timer = setInterval(again, 250);
    // A link does tell. Following it late would close a reply that was just begun,
    // so this listens from the start, and not only once the browser has drawn.
    window.addEventListener("hashchange", again);
    return () => {
      clearInterval(timer);
      window.removeEventListener("hashchange", again);
    };
  }, []);
  return seen;
}

/** What was pressed can disappear, as "Resolve" does. The keyboard then stays in the comments, and does not fall back to the map. */
function useKeptFocus(panel: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const element = panel.current!;
    element.focus();
    let held = true;
    const leave = () => {
      held = false;
    };
    const timer = setInterval(() => {
      if (element.matches(":focus-within")) held = true;
      else if (document.activeElement !== document.body) held = false;
      else if (held) element.focus();
    }, 250);
    document.addEventListener("pointerdown", leave);
    return () => {
      clearInterval(timer);
      document.removeEventListener("pointerdown", leave);
    };
  }, [panel]);
}

/** Comments beside what is open. They exist only while shown, so they always start from the right place. */
function CommentsPanel(
  props: Omit<ComponentProps<typeof Comments>, "place" | "title">,
) {
  const { place, title, right } = useLook();
  const panel = useRef<HTMLDivElement>(null);
  useKeptFocus(panel);
  return (
    <div
      className="pop"
      ref={panel}
      role="dialog"
      aria-label={props.t("Comments")}
      tabIndex={-1}
      style={{ right: `${right}px` }}
    >
      <Comments {...props} place={place} title={title} />
    </div>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? "")
    .join("")
    .toUpperCase();

function Notice({ link, t }: { link: ServerLink; t: Translate }) {
  if (link.status() === "signed-out") {
    return (
      <div className="notice" role="alert">
        {t("You are signed out, so nothing you change is saved.")}
        <a href={`/sign-in${location.hash}`}>{t("Sign in")}</a>
      </div>
    );
  }
  if (!link.roleChanged()) return null;
  return (
    <div className="notice" role="alert">
      {t("Your access to this map has changed.")}
      <button type="button" onClick={() => location.reload()}>
        {t("Reload the page")}
      </button>
    </div>
  );
}

/** What the server adds to the map: comments, and the person who is signed in. */
export function Dock(props: {
  link: ServerLink;
  language: string;
  t: Translate;
}) {
  const { link, language, t } = props;
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [open, setOpen] = useState<"comments" | "me" | null>(null);
  const buttons = {
    comments: useRef<HTMLButtonElement>(null),
    me: useRef<HTMLButtonElement>(null),
  };
  const menu = useRef<HTMLDivElement>(null);
  // Not useEffect: it waits for the browser to draw, and the server may have answered by then.
  useLayoutEffect(() => link.onChange(() => refresh(0)), [link]);
  useEffect(() => {
    if (open !== "me") return;
    menu.current?.focus();
    const close = () => setOpen(null);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const state = link.state();
  if (!state) return null;
  const { me, names, comments } = state;
  const n = countOpen(comments);
  const close = () => {
    if (open) buttons[open].current?.focus();
    setOpen(null);
  };
  const button = (which: "comments" | "me") => ({
    ref: buttons[which],
    type: "button" as const,
    "aria-expanded": open === which,
    onClick: () => setOpen(open === which ? null : which),
  });
  return (
    <div
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
      // The dock is part of the page, and the page's own menus listen for clicks outside them.
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="dock">
        <button
          {...button("comments")}
          aria-label={t("Comments, open: {n}", { n })}
          title={t("Comments")}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 4.5h14v9.5H9.5L6 17v-3H3z" />
          </svg>
          {n > 0 && <span className="n">{n}</span>}
        </button>
        <button
          {...button("me")}
          aria-label={t("{name}: account", { name: me.name })}
          title={me.name}
        >
          {initials(me.name)}
        </button>
      </div>
      {open === "comments" && (
        <CommentsPanel
          threads={comments}
          names={names}
          me={me}
          language={language}
          t={t}
          send={link.request}
          onClose={close}
        />
      )}
      {open === "me" && (
        <div className="menu" ref={menu} tabIndex={-1}>
          <p>
            <strong>{me.name}</strong>
            <small>{t(ROLES[me.role])}</small>
          </p>
          {me.role === "owner" && <a href="/people">{t("People")}</a>}
          {me.role !== "viewer" && (
            <a href="/api/export" download>
              {t("Download decisions")}
            </a>
          )}
          <form method="post" action="/sign-out">
            <button>{t("Sign out")}</button>
          </form>
        </div>
      )}
      <Notice link={link} t={t} />
    </div>
  );
}
