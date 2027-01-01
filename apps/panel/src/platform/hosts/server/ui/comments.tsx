import { useEffect, useRef, useState } from "preact/hooks";
import type { ServerMessage, ServerState, ServerThread } from "../link";
import { sortThreads } from "./threads";
import type { Translate } from "./words";

/** One request to the server. It fails when nothing was saved. */
export type Send = (
  method: string,
  url: string,
  body?: unknown,
) => Promise<unknown>;

interface Shared {
  names: Record<string, string>;
  me: Pick<ServerState["me"], "id" | "role">;
  language: string;
  t: Translate;
  send: Send;
}

interface CommentsProps extends Shared {
  threads: readonly ServerThread[];
  place: string;
  title: string;
  onClose: () => void;
}

const urlOf = (thread: ServerThread, rest = "") =>
  `/api/comments/${encodeURIComponent(thread.id)}${rest}`;

/** Runs one request at a time, and remembers whether the last one failed. */
function useSending(send: Send) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async (...request: Parameters<Send>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setFailed(false);
    try {
      await send(...request);
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, failed, run };
}

const Failed = ({ t }: { t: Translate }) => (
  <p className="failed" role="alert">
    {t("This was not saved. Try again.")}
  </p>
);

/** Unsent text by what it is about, so that looking at another feature does not lose it. */
const drafts = new Map<string, string>();

/** A box for writing. What was written stays in it until it is saved. */
function Write(props: {
  about: string;
  label: string;
  button: string;
  t: Translate;
  focus?: boolean;
  onSend: (text: string) => Promise<boolean>;
  busy: boolean;
  failed: boolean;
  onCancel?: () => void;
}) {
  const { about, label, button, t, focus, onSend, busy, failed } = props;
  const [text, setText] = useState(drafts.get(about) ?? "");
  const write = (next: string) => {
    drafts.set(about, next);
    setText(next);
  };
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focus) box.current?.focus();
  }, [focus]);
  const save = async () => {
    if (text.trim() && (await onSend(text))) write("");
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <textarea
        ref={box}
        rows={2}
        maxLength={4000}
        aria-label={label}
        placeholder={label}
        value={text}
        onInput={(event) => write(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void save();
          }
        }}
      />
      {failed && <Failed t={t} />}
      <div className="row">
        <button className="main" disabled={busy || !text.trim()}>
          {button}
        </button>
        {props.onCancel && (
          <button type="button" onClick={props.onCancel}>
            {t("Cancel")}
          </button>
        )}
      </div>
    </form>
  );
}

function Message(
  props: Shared & { thread: ServerThread; message: ServerMessage },
) {
  const { thread, message, names, me, language, t, send } = props;
  const [asked, setAsked] = useState(false);
  const { busy, failed, run } = useSending(send);
  const mayDelete = message.by === me.id || me.role === "owner";
  const when = new Date(message.at);
  return (
    <li>
      <p className="by">
        <strong>{names[message.by] ?? t("Someone")}</strong>{" "}
        <time dateTime={message.at}>
          {new Intl.DateTimeFormat(language, {
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit",
          }).format(when)}
        </time>
        {mayDelete && !asked && (
          <button type="button" onClick={() => setAsked(true)}>
            {t("Delete")}
          </button>
        )}
      </p>
      <p className="text">{message.text}</p>
      {failed && <Failed t={t} />}
      {asked && (
        <div className="row">
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() =>
              void run("DELETE", urlOf(thread, `/answers/${message.id}`))
            }
          >
            {t("Delete for good")}
          </button>
          <button type="button" onClick={() => setAsked(false)}>
            {t("Cancel")}
          </button>
        </div>
      )}
    </li>
  );
}

function Thread(props: Shared & { thread: ServerThread; away?: boolean }) {
  const { thread, away, names, me, t, send } = props;
  const [replying, setReplying] = useState(false);
  const { busy, failed, run } = useSending(send);
  const first = thread.messages[0];
  const mayResolve = me.role !== "viewer" || first?.by === me.id;
  return (
    <article>
      {away && <a href={`#${thread.place}`}>{thread.title || thread.place}</a>}
      <ul>
        {thread.messages.map((message) => (
          <Message key={message.id} {...props} message={message} />
        ))}
      </ul>
      {replying ? (
        <Write
          about={thread.id}
          t={t}
          focus
          label={t("Reply to {name}", {
            name: names[first?.by ?? ""] ?? t("Someone"),
          })}
          button={t("Send reply")}
          busy={busy}
          failed={failed}
          onCancel={() => setReplying(false)}
          onSend={async (text) => {
            const saved = await run("POST", urlOf(thread, "/answers"), {
              text,
            });
            if (saved) setReplying(false);
            return saved;
          }}
        />
      ) : (
        <>
          {failed && <Failed t={t} />}
          <div className="row">
            {!thread.resolved && (
              <button type="button" onClick={() => setReplying(true)}>
                {t("Reply")}
              </button>
            )}
            {mayResolve && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run("PATCH", urlOf(thread), {
                    resolved: !thread.resolved,
                  })
                }
              >
                {t(thread.resolved ? "Reopen" : "Resolve")}
              </button>
            )}
          </div>
        </>
      )}
    </article>
  );
}

/** The comments on what is open now, then those on the rest of the map. */
export function Comments(props: CommentsProps) {
  const { threads, place, title, onClose, t, send, ...rest } = props;
  const shared = { ...rest, t, send };
  const { here, elsewhere, resolved } = sortThreads(threads, place);
  const { busy, failed, run } = useSending(send);
  return (
    <>
      <header>
        <h2>{t("Comments")}</h2>
        <button
          type="button"
          className="icon"
          aria-label={t("Close comments")}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <h3>{title}</h3>
      <Write
        key={place}
        about={place}
        t={t}
        label={t("Comment on “{title}”", { title })}
        button={t("Comment")}
        busy={busy}
        failed={failed}
        onSend={(text) => run("POST", "/api/comments", { place, title, text })}
      />
      {here.length ? (
        here.map((thread) => (
          <Thread key={thread.id} {...shared} thread={thread} />
        ))
      ) : (
        <p className="none">{t("No comments here yet.")}</p>
      )}
      {elsewhere.length > 0 && (
        <>
          <h3>{t("Elsewhere on the map")}</h3>
          {elsewhere.map((thread) => (
            <Thread key={thread.id} {...shared} thread={thread} away />
          ))}
        </>
      )}
      {resolved.length > 0 && (
        <details>
          <summary>{t("Resolved: {n}", { n: resolved.length })}</summary>
          {resolved.map((thread) => (
            <Thread key={thread.id} {...shared} thread={thread} away />
          ))}
        </details>
      )}
    </>
  );
}
