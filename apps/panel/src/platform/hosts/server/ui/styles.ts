/** Room for the two buttons at the end of the map's own top bar. The Designs tab also tells when the designs were compared. */
export const PAGE_CSS = `
.top-in { padding-right: max(16px, calc(108px - max(0px, (100vw - 1640px) / 2))); }
@media (max-width: 1500px) { .dsync { display: none; } }
`;

/** The colors and fonts are the map's own variables, so these parts follow its theme. */
export const DOCK_CSS = `
:host { position: fixed; z-index: 45; top: env(safe-area-inset-top, 0px); right: max(16px, env(safe-area-inset-right, 0px)); font: 400 .85rem/1.45 var(--font-body); color: var(--ink); }
*, *::before, *::after { box-sizing: border-box; }
h2, h3, p, ul, form { margin: 0; padding: 0; }
ul { list-style: none; display: grid; gap: .7rem; }
button, .menu a { font: inherit; color: var(--ink-2); background: none; border: 1px solid transparent; border-radius: 8px; cursor: pointer; }
button:disabled { opacity: .5; cursor: default; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.dock { height: 56px; display: flex; align-items: center; gap: 8px; }
.dock > button { position: relative; width: 36px; height: 36px; display: grid; place-items: center; padding: 0; background: var(--s1); border-color: var(--line); font-weight: 600; font-size: .78rem; }
.dock > button:hover, .dock > button[aria-expanded="true"] { background: var(--s2); color: var(--ink); }
.dock svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; }
.n { position: absolute; top: -6px; right: -6px; min-width: 18px; padding: 0 4px; border-radius: 9px; background: var(--accent); color: #fff; font: 500 .68rem/18px var(--font-mono); text-align: center; }
.pop, .menu { position: fixed; top: calc(var(--top-h) + env(safe-area-inset-top, 0px) + 8px); background: var(--s1); border: 1px solid var(--line-strong); border-radius: 12px; box-shadow: 0 12px 32px rgba(0, 0, 0, .28); }
.pop { width: min(360px, calc(100vw - 16px)); max-height: calc(100dvh - var(--top-h) - 24px); overflow-y: auto; overscroll-behavior: contain; padding: 14px 16px 16px; display: grid; gap: 12px; align-content: start; }
.pop:focus, .menu:focus { outline: none; }
header { display: flex; align-items: center; justify-content: space-between; }
h2 { font-size: 1rem; font-weight: 600; }
h3 { font-size: .82rem; font-weight: 600; color: var(--ink-2); overflow-wrap: anywhere; }
.icon { width: 32px; height: 32px; margin: -4px -8px -4px 0; font-size: 1.2rem; line-height: 1; }
.icon:hover, .row button:hover:not(:disabled), .menu a:hover, .menu button:hover { background: var(--s2); color: var(--ink); }
article { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; display: grid; gap: 8px; }
article > a { color: var(--accent-text); font-weight: 500; text-decoration: none; overflow-wrap: anywhere; }
article > a:hover { text-decoration: underline; }
.by { display: flex; align-items: baseline; gap: 8px; font-size: .78rem; color: var(--ink-3); }
.by strong { color: var(--ink); font-weight: 600; overflow-wrap: anywhere; }
.by button { margin-left: auto; padding: 2px 6px; font-size: .78rem; color: var(--ink-3); }
.by button:hover { color: var(--bad); }
.text { white-space: pre-wrap; overflow-wrap: anywhere; }
.none, .failed, .menu small { color: var(--ink-3); }
.failed { color: var(--bad); }
form { display: grid; gap: 8px; }
textarea { width: 100%; min-height: 60px; resize: vertical; padding: 8px 10px; font: inherit; color: var(--ink); background: var(--bg); border: 1px solid var(--line-strong); border-radius: 8px; }
textarea::placeholder { color: var(--ink-3); }
.row { display: flex; flex-wrap: wrap; gap: 6px; }
.row button { padding: 5px 10px; border-color: var(--line); font-size: .8rem; font-weight: 500; }
.row .main { background: var(--accent); border-color: var(--accent); color: #fff; }
.row .main:hover:not(:disabled) { background: var(--accent); color: #fff; filter: brightness(1.08); }
.row .danger { color: var(--bad); border-color: currentColor; }
details { display: grid; gap: 10px; }
details[open] > article { margin-top: 10px; }
summary { cursor: pointer; color: var(--ink-3); }
.menu { right: max(8px, env(safe-area-inset-right, 0px)); min-width: 210px; padding: 6px; display: grid; }
.menu p { padding: 8px 10px; border-bottom: 1px solid var(--line); margin-bottom: 6px; display: grid; }
.menu a, .menu button { display: block; width: 100%; padding: 8px 10px; text-align: left; text-decoration: none; }
.notice { position: fixed; left: 50%; bottom: calc(1.25rem + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); width: max-content; max-width: calc(100vw - 24px); display: flex; align-items: center; gap: 12px; padding: 10px 14px; background: var(--s1); border: 1px solid var(--warn); border-radius: 10px; box-shadow: 0 12px 32px rgba(0, 0, 0, .28); }
.notice a, .notice button { flex: none; padding: 5px 10px; border: 1px solid var(--accent); border-radius: 8px; background: var(--accent); color: #fff; font-weight: 500; text-decoration: none; }
@media (pointer: coarse) { .dock > button, .row button { min-height: 40px; } .dock > button { width: 40px; } textarea { font-size: 16px; } }
`;
