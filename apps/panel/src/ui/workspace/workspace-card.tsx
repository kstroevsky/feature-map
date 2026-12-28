import {
  FeatureDesignControl,
  FeatureStatusBadge,
  SvgIcon,
} from "../shared/feature-badges";
import { DisclosureNoteSlot } from "../shared/review-controls";
import type {
  FeatureTableDesign,
  FeatureTableStatus,
} from "../table/feature-table";
import type { TileLook } from "./tile";
import {
  CardField,
  CardLinks,
  CardPlace,
  type CardLinksProps,
  type CardPlaceProps,
} from "./workspace-card-parts";

interface Option {
  k: string;
  t: string;
}

export interface CardAsk {
  id: string;
  kind: string;
  title: string;
  waits: number;
  onOpen: () => void;
}

export interface WorkspaceCardProps extends CardPlaceProps, CardLinksProps {
  id: string;
  name: string;
  code: string;
  kind: string;
  area: string;
  look: TileLook;
  desc: string;
  stKey: string;
  stFace: string;
  setBy: boolean;
  autoSt: string;
  stOpts: readonly Option[];
  prio: string;
  prios: readonly Option[];
  phase: string;
  phaseFace: string;
  phases: readonly Option[];
  status: FeatureTableStatus;
  design: FeatureTableDesign;
  bound: boolean;
  outdatedApproval: boolean;
  waitingOn: string | null;
  asks: readonly CardAsk[];
  places: readonly {
    key: string;
    text: string;
    on: boolean;
    onClick: () => void;
  }[];
  note: string;
  noteOpen: boolean;
  canApprove: boolean;
  allDesc: boolean;
  onAllDesc: () => void;
  onClose: () => void;
  onArea: () => void;
  onSt: (value: string) => void;
  onPrio: (value: string) => void;
  onPhase: (value: string) => void;
  onTop: () => void;
  onNoteOpen: () => void;
  onNoteSave: (text: string) => boolean;
  onDesign: () => void;
  onDetails: () => void;
  onApprove: () => void;
  onMenu: (menu: string) => void;
}

const LONG = 150;
const FEW_ASKS = 2;

/** One feature: what it is, what it waits for, what it is linked to. Status, priority and phase change in place. */
export function WorkspaceCard(props: WorkspaceCardProps) {
  const { name, t, canWrite } = props;
  const long = props.desc.length > LONG;
  const asks = props.asks.slice(0, FEW_ASKS);
  const showNote = props.noteOpen || !!props.note;
  const small = (label: string, kbd: string, run: () => void) => (
    <button type="button" data-fkey={"wpk:" + label} onClick={run}>
      {t(label)} <kbd>{kbd}</kbd>
    </button>
  );
  return (
    <section
      key={props.id}
      className={"wc k-" + props.look.status}
      role="dialog"
      aria-label={name}
      data-id={props.id}
    >
      <header>
        <p>
          {props.code ? props.code + " • " : ""}
          {props.kind} •{" "}
          <button
            type="button"
            className="linkbtn"
            data-fkey="wpk-area"
            title={t("Open the area as a list")}
            onClick={props.onArea}
          >
            {props.area}
          </button>
        </p>
        <button
          type="button"
          className="ib"
          aria-label={t("Close (Esc)")}
          title={t("Close (Esc)")}
          data-fkey="wpk-close"
          onClick={props.onClose}
        >
          <SvgIcon name="i-x" />
        </button>
        <h3>{name}</h3>
      </header>
      {props.outdatedApproval ? (
        <p className="wc-old">
          {t("The design changed since you approved this. Look at it again.")}
        </p>
      ) : null}
      <div className="wc-fi">
        <CardField
          label={t("Status")}
          name={t("Status of " + name)}
          fkey="wpk-st"
          face={props.stFace}
          hint={props.setBy ? t("Set by you") : t("From the map")}
          value={props.setBy ? props.stKey : ""}
          disabled={!canWrite}
          onPick={props.onSt}
        >
          <option value="">{t("From the map") + ": " + props.autoSt}</option>
          {props.stOpts.map((x) => (
            <option key={x.k} value={x.k}>
              {t(x.t)}
            </option>
          ))}
        </CardField>
        <CardField
          label={t("Priority")}
          name={t("Priority of " + name)}
          fkey="wpk-prio"
          face={t(
            props.prios.find((x) => x.k === props.prio && x.k)?.t || "Not set",
          )}
          value={props.prio}
          disabled={!canWrite}
          onPick={props.onPrio}
        >
          {props.prios.map((x) => (
            <option key={x.k} value={x.k}>
              {x.k ? t(x.t) : "—"}
            </option>
          ))}
        </CardField>
        <CardField
          label={t("Phase")}
          name={t("Phase of " + name)}
          fkey="wpk-phase"
          face={props.phaseFace}
          value={props.phase}
          disabled={!canWrite}
          onPick={props.onPhase}
        >
          {props.phases.map((x) => (
            <option key={x.k} value={x.k}>
              {t(x.t)}
            </option>
          ))}
        </CardField>
      </div>
      <CardPlace {...props} />
      {props.desc ? (
        <p className={"wc-d" + (long && !props.allDesc ? " cut" : "")}>
          {props.desc}
        </p>
      ) : null}
      {long ? (
        <button
          type="button"
          className="linkbtn"
          aria-expanded={props.allDesc}
          onClick={props.onAllDesc}
        >
          {t(props.allDesc ? "Show less" : "Show all")}
        </button>
      ) : null}
      <dl className="wc-f">
        <dt>{t("State")}</dt>
        <dd>
          <FeatureStatusBadge status={props.status} t={t} />
        </dd>
        <dt>{t("Design")}</dt>
        <dd>
          <FeatureDesignControl
            design={props.design}
            featureId={props.id}
            onOpenDesign={props.onDesign}
            t={t}
          />
        </dd>
        {props.waitingOn ? (
          <>
            <dt>{t("Waiting on")}</dt>
            <dd className="c-decision">{props.waitingOn}</dd>
          </>
        ) : null}
      </dl>
      {asks.map((ask) => (
        <button
          key={ask.id}
          type="button"
          className={"wc-ask " + (ask.kind === "s" ? "k-idea" : "k-decision")}
          data-fkey={"wca:" + ask.id}
          onClick={ask.onOpen}
        >
          <b>{t(ask.kind === "s" ? "Idea" : "Decide")}:</b> {ask.title}
          <small>
            {t(
              ask.waits === 1
                ? "1 feature waits"
                : ask.waits + " features wait",
            )}
          </small>
        </button>
      ))}
      {props.asks.length > FEW_ASKS ? (
        <button type="button" className="linkbtn" onClick={props.onDetails}>
          {t("And " + (props.asks.length - FEW_ASKS) + " more")}
        </button>
      ) : null}
      {showNote ? (
        <section>
          <h4>{t("Note")}</h4>
          <DisclosureNoteSlot
            key={props.id}
            noteKey={"wpk:" + props.id}
            value={props.note}
            open={props.noteOpen}
            canWrite={canWrite}
            placeholder={t("Scope, open questions, links to issues")}
            label={t("Your note on " + name)}
            cta={t("Add a note")}
            onOpen={props.onNoteOpen}
            onSave={props.onNoteSave}
          />
        </section>
      ) : null}
      {props.links.length ? <CardLinks {...props} /> : null}
      {props.places.length ? (
        <div className="wc-places">
          {props.places.map((place) => (
            <button
              key={place.key}
              type="button"
              aria-pressed={place.on}
              title={t("Show it on the map")}
              onClick={place.onClick}
            >
              {place.text}
            </button>
          ))}
        </div>
      ) : null}
      <footer>
        {canWrite ? (
          <div className="wc-more">
            {showNote ? null : small("Add note", "n", props.onNoteOpen)}
            {small("Comment", "c", () => props.onMenu("comment"))}
            {small("Add to list", "l", () => props.onMenu("add"))}
          </div>
        ) : null}
        <div className="wc-acts">
          {canWrite ? (
            <>
              <button
                type="button"
                className="go"
                data-fkey="wpk-approve"
                disabled={!props.canApprove}
                onClick={props.onApprove}
              >
                {t(
                  props.outdatedApproval
                    ? "Re-approve"
                    : props.canApprove
                      ? "Approve"
                      : "Approved",
                )}
                {props.canApprove ? <kbd>a</kbd> : null}
              </button>
              {small("To the top", "t", props.onTop)}
            </>
          ) : null}
          {props.bound ? small("See the design", "s", props.onDesign) : null}
          {small("Details", "↵", props.onDetails)}
        </div>
      </footer>
    </section>
  );
}
