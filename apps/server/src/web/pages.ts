import { createHash } from "node:crypto";
import { ROLES, type Person, type Role } from "../data/people";
import { translator } from "./words";

const STYLE = `
:root { color-scheme: light dark; --bg: light-dark(#f6f7f9, #0d1117); --card: light-dark(#fff, #151b23); --ink: light-dark(#16202c, #e8edf3); --soft: light-dark(#52606f, #9aa7b5); --line: light-dark(#d8dee6, #2b3440); --accent: light-dark(#1f5fd0, #7fb0ff); --on-accent: light-dark(#fff, #0d1117); --bad: light-dark(#b3261e, #ffb4ab); }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; padding: clamp(1rem, 6vh, 4rem) 1rem; background: var(--bg); color: var(--ink); font: 1rem/1.5 system-ui, sans-serif; }
main { max-width: 26rem; margin: 0 auto; display: grid; gap: 1.25rem; }
main.wide { max-width: 46rem; }
h1 { font-size: 1.5rem; line-height: 1.25; margin: 0; text-wrap: balance; overflow-wrap: anywhere; } h2 { font-size: 1.05rem; margin: 0; overflow-wrap: anywhere; } p { margin: 0; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 1.25rem; display: grid; gap: .9rem; }
.soft { color: var(--soft); font-size: .9rem; } .bad { color: var(--bad); }
label { display: grid; gap: .3rem; font-size: .9rem; font-weight: 500; }
input, select, button { font: inherit; color: inherit; min-height: 2.5rem; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); padding: .4rem .75rem; max-width: 100%; }
button { cursor: pointer; font-weight: 500; background: none; } button.main { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; } a { color: var(--accent); }
.row { display: flex; flex-wrap: wrap; gap: .6rem; align-items: end; } .row > label { flex: 1 1 10rem; } .row > form:first-child { flex: 1 1 15rem; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: .75rem; }
summary { cursor: pointer; color: var(--soft); font-size: .9rem; width: max-content; } details[open] > * + * { margin-top: .6rem; }
`;
/** A link to one feature still leads there after the sign-in. */
const KEEP_PLACE =
  "for (const form of document.forms) form.action += location.hash;";

const hash = (text: string) =>
  `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
export const PAGE_POLICY = `default-src 'none'; style-src ${hash(STYLE)}; script-src ${hash(KEEP_PLACE)}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ENTITIES[char]!);

const ROLE_NAMES: Record<Role, string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};

/** The few pages that are not the map, in the map's language. */
export function pages(language: string) {
  const translate = translator(language);
  const t = (text: string, values?: Record<string, string>) =>
    escape(translate(text, values));
  const alert = (text: string) =>
    text ? `<p class="bad" role="alert">${t(text)}</p>` : "";
  const page = (title: string, body: string, wide = false) =>
    `<!doctype html><html lang="${language === "ru" ? "ru" : "en"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>${STYLE}</style><main${wide ? ' class="wide"' : ""}><h1>${title}</h1>${body}</main><script>${KEEP_PLACE}</script></html>`;

  const roles = (chosen: Role) =>
    `<select name="role">${ROLES.map(
      (role) =>
        `<option value="${role}"${role === chosen ? " selected" : ""}>${t(ROLE_NAMES[role])}</option>`,
    ).join("")}</select>`;
  const act = (what: string, id: string, body: string) =>
    `<form method="post" action="/people" class="row"><input type="hidden" name="do" value="${what}"><input type="hidden" name="id" value="${escape(id)}">${body}</form>`;
  const row = ({ id, name, role, joined }: Person) =>
    `<li class="card"><h2>${escape(name)}</h2>${joined ? "" : `<p class="soft">${t("Has not joined yet")}</p>`}<div class="row">${act(
      "role",
      id,
      `<label>${t("Role")}${roles(role)}</label><button>${t("Save")}</button>`,
    )}${act("link", id, `<button>${t("New link")}</button>`)}</div><details><summary>${t("Remove")}</summary><p>${t(
      "{name} loses access at once. What they decided and wrote stays.",
      { name },
    )}</p>${act("remove", id, `<button>${t("Remove {name}", { name })}</button>`)}</details></li>`;

  return {
    message: (title: string, text: string, values?: Record<string, string>) =>
      page(
        t(title),
        `<p>${t(text, values)}</p><p><a href="/">${t("Open the map")}</a></p>`,
      ),

    signIn: (name = "", error = "") =>
      page(
        t("Sign in"),
        `<form method="post" action="/sign-in" class="card">${alert(error)}<label>${t("Name")}<input name="name" value="${escape(name)}" autocomplete="username" required${name ? "" : " autofocus"}></label><label>${t("Password")}<input name="password" type="password" autocomplete="current-password" required${name ? " autofocus" : ""}></label><button class="main">${t("Sign in")}</button></form><p class="soft">${t("Forgot the password? Ask an owner of the map for a new link.")}</p>`,
      ),

    join: (name: string, error = "") =>
      page(
        name ? t("Welcome, {name}", { name }) : t("Welcome"),
        `<form method="post" class="card">${alert(error)}<p>${t("Choose a password of 12 characters or more. You will sign in with your name and this password.")}</p><label>${t("Name")}<input ${name ? `value="${escape(name)}" readonly` : 'name="name" maxlength="60" required autofocus'} autocomplete="username"></label><label>${t("Password")}<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="200" required${name ? " autofocus" : ""}></label><button class="main">${t("Open the map")}</button></form>`,
      ),

    people: (
      people: Person[],
      shown: { error?: string; invited?: { name: string; url: string } } = {},
    ) =>
      page(
        t("People"),
        `<p><a href="/">${t("Back to the map")}</a></p>${alert(shown.error ?? "")}${
          shown.invited
            ? `<section class="card" role="status"><h2>${t("Send this link to {name}", { name: shown.invited.name })}</h2><input readonly value="${escape(shown.invited.url)}" aria-label="${t("Send this link to {name}", { name: shown.invited.name })}"><p class="soft">${t("It works once, for 7 days, and is shown only now.")}</p></section>`
            : ""
        }<form method="post" action="/people" class="card"><h2>${t("Add a person")}</h2><input type="hidden" name="do" value="add"><div class="row"><label>${t("Name")}<input name="name" maxlength="60" required></label><label>${t("Role")}${roles("editor")}</label><button class="main">${t("Add")}</button></div><p class="soft">${t("Owners also manage people. Editors decide. Viewers read and comment.")}</p></form><ul>${people.map(row).join("")}</ul>`,
        true,
      ),
  };
}
