import type { ComponentChildren } from "preact";
import {
  FeatureFacets,
  type FeatureFacetsProps,
} from "../facets/feature-facets";
import {
  FeatureDesignControl,
  FeatureStatusBadge,
  SvgIcon,
} from "./feature-badges";
import { DisclosureNoteSlot } from "./review-controls";
import type {
  FeatureTableDesign,
  FeatureTableStatus,
} from "../table/feature-table";

export interface PeekConnectionPeer {
  id: string;
  name: string;
}

export interface PeekConnectionItem {
  key: string;
  layer: string;
  title: string;
  subtitle: string;
  peers: readonly PeekConnectionPeer[];
  morePeers: number;
  otherId: string | null;
  onNavigate: (() => void) | null;
}

export type ActionBarButtonSpec =
  | null
  | [
      fkey: string,
      label: string,
      kbd: string,
      onClick: () => void,
      pop?: boolean | undefined,
      expanded?: boolean | undefined,
      disabled?: boolean | undefined,
    ];

export function FloatingActionBar({
  className,
  selectedCount,
  names,
  buttons,
  clearFkey,
  onClear,
  t,
}: {
  className: string;
  selectedCount: number;
  names?: string;
  buttons: readonly ActionBarButtonSpec[];
  clearFkey?: string;
  onClear: () => void;
  t: (text: string) => string;
}) {
  return (
    <div
      className={className}
      role="toolbar"
      aria-label={t("Actions for the selected features")}
    >
      <b>{t(selectedCount + " selected")}</b>
      {names ? <span className="names">{names}</span> : null}
      {buttons.map((spec, i) =>
        spec ? (
          <button
            key={spec[0]}
            type="button"
            data-fkey={spec[0]}
            data-pop={spec[4] ? "1" : undefined}
            aria-expanded={spec[4] ? !!spec[5] : undefined}
            disabled={spec[6]}
            onClick={spec[3]}
          >
            {spec[1]}
            {spec[2] ? <kbd>{spec[2]}</kbd> : null}
          </button>
        ) : (
          <span key={"sep:" + i} className="sep" />
        ),
      )}
      <button
        type="button"
        aria-label={t("Clear the selection (Esc)")}
        title={t("Clear (Esc)")}
        data-fkey={clearFkey}
        onClick={onClear}
      >
        <SvgIcon name="i-x" />
      </button>
    </div>
  );
}

export function PopoverDialog({
  posClass,
  ariaLabel,
  heading,
  extra,
  onClose,
  t,
  children,
}: {
  posClass: string;
  ariaLabel: string;
  heading: string;
  extra?: ComponentChildren;
  onClose: () => void;
  t: (text: string) => string;
  children: ComponentChildren;
}) {
  const closeBtn = (
    <button
      type="button"
      className="ib"
      aria-label={t("Close (Esc)")}
      title={t("Close (Esc)")}
      onClick={onClose}
    >
      <SvgIcon name="i-x" />
    </button>
  );
  return (
    <div className={"g-pop " + posClass} role="dialog" aria-label={ariaLabel}>
      <div className="g-pop-h">
        <h3>{heading}</h3>
        {extra ? (
          <span className="cellrow">
            {extra}
            {closeBtn}
          </span>
        ) : (
          closeBtn
        )}
      </div>
      {children}
    </div>
  );
}

export interface PopoverMenuItem {
  label: string;
  raw?: boolean;
  swatch?: string;
  count?: number;
  shortcut?: string;
  disabled?: boolean;
  onSelect: () => void;
}

export function PopoverMenuList({
  items,
  fkeyPrefix,
  swatchClass,
  t,
}: {
  items: readonly PopoverMenuItem[];
  fkeyPrefix: string;
  swatchClass: string;
  t: (text: string) => string;
}) {
  return (
    <ul className="g-menu">
      {items.map((item, i) => (
        <li key={i}>
          <button
            type="button"
            data-fkey={fkeyPrefix + i}
            disabled={item.disabled}
            onClick={item.onSelect}
          >
            {item.swatch ? (
              <span className={swatchClass + item.swatch} />
            ) : null}
            {item.raw ? item.label : t(item.label)}
            {item.count != null ? (
              <small className="mono muted">{item.count}</small>
            ) : null}
            {item.shortcut ? <kbd>{item.shortcut}</kbd> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function PopoverFiltersBody({
  hint,
  facets,
  t,
}: {
  hint: string;
  facets: FeatureFacetsProps;
  t: (text: string) => string;
}) {
  return (
    <>
      <p className="who">{t(hint)}</p>
      <div className="side-in" style={{ padding: 0 }}>
        <FeatureFacets {...facets} t={facets.t || t} />
      </div>
    </>
  );
}

export interface PopoverListEntry {
  id: string;
  title: string;
  count: number;
  mine: boolean;
  deletable?: boolean;
}

export function PopoverListSections({
  sections,
  query,
  matchTranslated,
  fkeyPrefix,
  delId,
  confirmAttr,
  addCount,
  addAria,
  delAria,
  onSelect,
  onAdd,
  onDelete,
  t,
}: {
  sections: readonly [string, readonly PopoverListEntry[]][];
  query: string;
  matchTranslated?: boolean;
  fkeyPrefix: string;
  delId: string;
  confirmAttr?: boolean;
  addCount?: number;
  addAria?: (title: string) => string;
  delAria: (title: string, confirming: boolean) => string;
  onSelect: (item: PopoverListEntry, additive: boolean) => void;
  onAdd?: (id: string) => void;
  onDelete: (item: PopoverListEntry) => void;
  t: (text: string) => string;
}) {
  const q = query.trim().toLowerCase();
  return (
    <>
      {sections.map(([title, entries]) =>
        entries.length ? (
          <div key={title} style={{ display: "contents" }}>
            <h4 className="eyebrow">{t(title)}</h4>
            <ul className="g-lists">
              {entries.map((item) => {
                const search = matchTranslated
                  ? (t(item.title) + " " + item.title).toLowerCase()
                  : item.title.toLowerCase();
                const confirming = delId === item.id;
                return (
                  <li
                    key={item.id}
                    data-q={matchTranslated ? search : undefined}
                    hidden={!!q && !search.includes(q)}
                  >
                    <button
                      type="button"
                      className="pick"
                      data-fkey={fkeyPrefix + item.id}
                      disabled={!item.count}
                      title={t(
                        "Select these features (Shift adds them to the selection)",
                      )}
                      onClick={(event) => onSelect(item, event.shiftKey)}
                    >
                      <span>{item.mine ? item.title : t(item.title)}</span>
                      <small>{item.count}</small>
                    </button>
                    {onAdd && item.mine && addCount ? (
                      <button
                        type="button"
                        className="ib"
                        aria-label={addAria ? addAria(item.title) : undefined}
                        title={t("Add the selected")}
                        onClick={() => onAdd(item.id)}
                      >
                        <SvgIcon name="i-check" />
                      </button>
                    ) : null}
                    {item.deletable ? (
                      <button
                        type="button"
                        className="ib"
                        data-confirm={
                          confirmAttr && confirming ? "1" : undefined
                        }
                        aria-label={delAria(item.title, confirming)}
                        title={t(
                          confirming
                            ? "Press again to delete"
                            : "Delete the list",
                        )}
                        onClick={() => onDelete(item)}
                      >
                        <SvgIcon name={confirming ? "i-check" : "i-x"} />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null,
      )}
    </>
  );
}

export type PeekFooterButton = [
  fkey: string | undefined,
  label: string,
  kbd: string,
  onClick: () => void,
  primary?: boolean,
];

export function PeekHeader({
  crumb,
  title,
  focusableTitle,
  closeFkey,
  onClose,
  t,
}: {
  crumb: string;
  title: string;
  focusableTitle?: boolean | undefined;
  closeFkey?: string | undefined;
  onClose: () => void;
  t: (text: string) => string;
}) {
  return (
    <div className="g-pk-h">
      <div>
        <span className="g-pk-crumb">{crumb}</span>
        <h3 className="g-pk-t" tabIndex={focusableTitle ? -1 : undefined}>
          {title}
        </h3>
      </div>
      <button
        type="button"
        className="ib"
        aria-label={t("Close (Esc)")}
        title={t("Close (Esc)")}
        data-fkey={closeFkey}
        onClick={onClose}
      >
        <SvgIcon name="i-x" />
      </button>
    </div>
  );
}

export function PeekCardShell({
  id,
  name,
  crumb,
  desc,
  closeFkey,
  topGridRows,
  isFeature = true,
  prioPrefix,
  prio,
  prioLabel,
  prios,
  status,
  design,
  outdatedApproval,
  waitingOn,
  connsTitle,
  conns,
  moreConns = 0,
  onUnlink,
  notePrefix,
  note,
  noteOpen,
  canWrite,
  footerButtons,
  onClose,
  onPrio,
  onDesign,
  onPickPeer,
  onNoteOpen,
  onNoteSave,
  t,
}: {
  id: string;
  name: string;
  crumb: string;
  desc: string;
  closeFkey?: string;
  topGridRows: ComponentChildren;
  isFeature?: boolean;
  prioPrefix: string;
  prio: string;
  prioLabel: string;
  prios: readonly { k: string; t: string }[];
  status: FeatureTableStatus;
  design: FeatureTableDesign;
  outdatedApproval?: boolean;
  waitingOn: string | null;
  connsTitle: string;
  conns: readonly PeekConnectionItem[];
  moreConns?: number;
  onUnlink?: (otherId: string) => void;
  notePrefix: string;
  note: string;
  noteOpen: boolean;
  canWrite: boolean;
  footerButtons: readonly PeekFooterButton[];
  onClose: () => void;
  onPrio: (value: string) => void;
  onDesign: () => void;
  onPickPeer: (id: string) => void;
  onNoteOpen: () => void;
  onNoteSave: (text: string) => boolean;
  t: (text: string) => string;
}) {
  const showNote = !!(note || noteOpen || canWrite);
  const noteKey = notePrefix + ":" + id;

  return (
    <>
      <PeekHeader
        crumb={crumb}
        title={name}
        focusableTitle
        closeFkey={closeFkey}
        onClose={onClose}
        t={t}
      />
      {desc ? <p className="g-pk-d">{t(desc)}</p> : null}
      {outdatedApproval ? (
        <p className="g-pk-d" data-outdated-approval="">
          <b>{t("Approval outdated: ")}</b>
          {t("design changed since approval; needs re-review.")}
        </p>
      ) : null}
      <div className="g-pk-grid">
        {topGridRows}
        <span className="l">{t("Priority")}</span>
        {!isFeature ? (
          <span className="muted">—</span>
        ) : canWrite ? (
          <span className="psel">
            <select
              aria-label={t("Priority for " + name)}
              data-v={prio}
              data-fkey={prioPrefix + ":" + id}
              value={prio}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => onPrio(event.currentTarget.value)}
            >
              {prios.map((opt) => (
                <option key={opt.k} value={opt.k}>
                  {opt.k ? t(opt.t) : "—"}
                </option>
              ))}
            </select>
          </span>
        ) : (
          <span
            className={"prio-t " + prio}
            title={prio ? undefined : t("No priority set")}
          >
            {t(prioLabel)}
          </span>
        )}
        <span className="l">{t("Design")}</span>
        <span className="cellrow">
          <FeatureStatusBadge status={status} t={t} />
          <FeatureDesignControl
            design={design}
            featureId={id}
            onOpenDesign={onDesign}
            t={t}
          />
        </span>
        {waitingOn ? (
          <>
            <span className="l">{t("Waiting on")}</span>
            <span>{waitingOn}</span>
          </>
        ) : null}
      </div>
      {conns.length ? (
        <div className="g-pk-sec">
          <h4 className="eyebrow">{t(connsTitle)}</h4>
          <ul className="g-conn">
            {conns.map((item) => (
              <li key={item.key}>
                <span className={"g-ln l-" + item.layer} />
                <span>
                  {item.onNavigate ? (
                    <button
                      type="button"
                      className="who-l"
                      onClick={item.onNavigate}
                    >
                      <b>{t(item.title)}</b>
                    </button>
                  ) : (
                    <b>{t(item.title)}</b>
                  )}
                  <small>
                    {t(item.subtitle)}
                    {item.peers.length ? (
                      <>
                        {t(" · with ")}
                        {item.peers.map((peer, index) => (
                          <span key={peer.id}>
                            {index ? ", " : ""}
                            <button
                              type="button"
                              className="who-l"
                              onClick={() => onPickPeer(peer.id)}
                            >
                              {peer.name}
                            </button>
                          </span>
                        ))}
                        {item.morePeers
                          ? t(" and " + item.morePeers + " more")
                          : null}
                      </>
                    ) : null}
                  </small>
                </span>
                {onUnlink && item.otherId ? (
                  <button
                    type="button"
                    className="ib"
                    aria-label={t("Remove this link")}
                    title={t("Remove this link")}
                    onClick={() => onUnlink(item.otherId!)}
                  >
                    <SvgIcon name="i-x" />
                  </button>
                ) : (
                  <span />
                )}
              </li>
            ))}
            {moreConns ? (
              <li className="who">
                {t("and " + moreConns + " more in the details")}
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
      {showNote ? (
        <div className="g-pk-sec">
          <h4 className="eyebrow">{t("Note")}</h4>
          <DisclosureNoteSlot
            key={noteKey}
            noteKey={noteKey}
            value={note}
            open={noteOpen}
            canWrite={canWrite}
            placeholder={t("Scope, open questions, links to issues")}
            label={t("Your note on " + name)}
            cta={t("Add a note")}
            onOpen={onNoteOpen}
            onSave={onNoteSave}
          />
        </div>
      ) : null}
      <div className="g-pk-foot">
        {footerButtons.map(([fkey, label, kbd, onClick, primary], index) => (
          <button
            key={fkey || label + index}
            type="button"
            className={"g-mini" + (primary ? " primary" : "")}
            data-fkey={fkey}
            onClick={onClick}
          >
            {t(label)}
            <kbd>{kbd}</kbd>
          </button>
        ))}
      </div>
    </>
  );
}
