import type { ComponentChildren } from "preact";
import { SvgIcon } from "../shared/feature-badges";
import { MiniTile, type TileLook } from "./tile";

const FEW_LINKS = 3;

/** One value of the feature, changed in place: the box looks like text and opens the browser's own list. */
export function CardField({
  label,
  name,
  fkey,
  face,
  hint,
  value,
  disabled,
  onPick,
  children,
}: {
  label: string;
  name: string;
  fkey: string;
  /** What the closed box says; the native list may word the same choice longer. */
  face: string;
  hint?: string;
  value: string;
  disabled: boolean;
  onPick: (value: string) => void;
  children: ComponentChildren;
}) {
  return (
    <label className="fi" title={hint}>
      <span>{label}</span>
      <b>{face}</b>
      <select
        aria-label={name}
        data-fkey={fkey}
        disabled={disabled}
        value={value}
        onChange={(event) => onPick(event.currentTarget.value)}
      >
        {children}
      </select>
    </label>
  );
}

export interface CardPlaceProps {
  list: { title: string; pos: number; total: number } | null;
  canLeaveList: boolean;
  queuePos: number;
  onNudge: (delta: -1 | 1) => void;
  onLeaveList: () => void;
  canWrite: boolean;
  t: (text: string) => string;
}

/** Where the feature stands in the open list, or in the queue. */
export function CardPlace(props: CardPlaceProps) {
  const { list, t } = props;
  if (!list) {
    return props.queuePos ? (
      <p className="wc-pos">
        <b>#{props.queuePos}</b> {t("in your queue")}
      </p>
    ) : null;
  }
  const move = (delta: -1 | 1, label: string, icon: string, off: boolean) => (
    <button
      type="button"
      className="ib"
      disabled={off || !props.canWrite}
      aria-label={t(label)}
      title={t(label)}
      onClick={() => props.onNudge(delta)}
    >
      <SvgIcon name={icon} />
    </button>
  );
  return (
    <p className="wc-pos">
      <b>
        {list.pos ? t("#" + list.pos + " of " + list.total) : t("Not in it")}
      </b>
      <span>{list.title}</span>
      {list.pos ? (
        <>
          {move(-1, "Up (Alt ↑)", "i-up", list.pos === 1)}
          {move(1, "Down (Alt ↓)", "i-down", list.pos === list.total)}
        </>
      ) : null}
      {props.canLeaveList && props.canWrite ? (
        <button
          type="button"
          className="ib"
          aria-label={t("Remove from the list")}
          title={t("Remove from the list")}
          onClick={props.onLeaveList}
        >
          <SvgIcon name="i-x" />
        </button>
      ) : null}
    </p>
  );
}

export interface CardLink {
  id: string;
  name: string;
  /** Empty when it is in the same area. */
  area: string;
  look: TileLook;
  why: string;
  /** The person drew this link and can take it away. */
  own: boolean;
}

export interface CardLinksProps {
  links: readonly CardLink[];
  allLinks: boolean;
  onAllLinks: () => void;
  onPickPeer: (id: string) => void;
  onUnlink: (id: string) => void;
  canWrite: boolean;
  t: (text: string) => string;
}

/** What the feature is linked to and why; only links the person drew can be taken away. */
export function CardLinks(props: CardLinksProps) {
  const { links, t } = props;
  const shown = props.allLinks ? links : links.slice(0, FEW_LINKS);
  return (
    <section>
      <h4>
        {t("Linked features")}: {links.length}
      </h4>
      <ul className="wc-links">
        {shown.map((link) => (
          <li key={link.id}>
            <button
              type="button"
              data-fkey={"wcl:" + link.id}
              onClick={() => props.onPickPeer(link.id)}
            >
              <MiniTile look={link.look} />
              <span className="wn">{link.name}</span>
              {link.area ? <span className="ar">{link.area}</span> : null}
              <small>{link.why}</small>
            </button>
            {link.own && props.canWrite ? (
              <button
                type="button"
                className="ib"
                aria-label={t("Remove this link") + ": " + link.name}
                title={t("Remove this link")}
                onClick={() => props.onUnlink(link.id)}
              >
                <SvgIcon name="i-x" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {links.length > FEW_LINKS ? (
        <button
          type="button"
          className="linkbtn"
          aria-expanded={props.allLinks}
          data-fkey="wpk-links"
          onClick={props.onAllLinks}
        >
          {t(
            props.allLinks
              ? "Show fewer"
              : "All " + links.length + " with reasons",
          )}
        </button>
      ) : null}
    </section>
  );
}
