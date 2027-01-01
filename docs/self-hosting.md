# The map on your own server

A map published as a Claude Artifact needs a Claude account for everyone who opens it. This server shows the same map to people without one: they sign in with a name and a password, decide together live, comment, and, if you pay for it, ask Claude.

It is one Node program with no database. Everything it saves is in one folder.

## What it does, and what it does not

| | Claude Artifact | Your server |
|---|---|---|
| Decisions, notes, priorities, lists | shared, live | shared, live |
| Who made a change | yes | yes |
| View-only people | yes | yes |
| Comments | Claude's own | on a feature, a tab or a flow |
| Ask Claude about a feature | each person's Claude plan | your API key, owners and editors only |
| Decisions reach the project's files | by itself, while Claude Code runs | you download them and run `fold` |
| A changed design reaches the map | by itself, while Claude Code runs | you copy the new build |
| Hand a task to Claude from the map | yes | no |
| What is new since your last visit | follows you to every device | kept in each browser |

Following the designs still needs Claude Code in the project: it pulls them and builds the map. The server only shows what was built.

## Start

You need Node 22.12 or later, and a built map: the `dist` folder that `bind.mjs build` writes.

```sh
pnpm install --frozen-lockfile
pnpm build:server                       # apps/server/dist: server.mjs and page.js
node apps/server/dist/server.mjs start --map <project>/feature-map/dist --data ./map-data
```

The two files need nothing else, so copy them anywhere. At the first start the server prints a link. Open it, choose your name and a password: you are the owner.

**For others to reach it**, give it an address of its own with https. Without https the server refuses any address but this computer's, because passwords would cross the network unprotected. With [Caddy](https://caddyserver.com) in front, the whole `Caddyfile` is:

```
map.example.com {
	encode zstd gzip
	reverse_proxy 127.0.0.1:4400
}
```

```sh
node server.mjs start --map ./map --data ./map-data --url https://map.example.com
```

The server itself does not compress, so let the proxy do it. Another proxy must pass `/api/live` and `/api/ask` on as they arrive, without buffering, and give the visitor's address in `X-Forwarded-For`. Apache and Caddy add that header by themselves; nginx needs `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`. Run the server with whatever restarts your other programs, and keep its own port closed to the outside: only the proxy needs it.

`node server.mjs --help` lists every option.

## People

An owner opens **People** in the menu under their initials, adds a name with a role, and sends the person the link it shows. The link works once, for 7 days, and the person chooses their own password with it.

| Role | May |
|---|---|
| Viewer | look and comment |
| Editor | also decide, download the decisions, and ask Claude |
| Owner | also manage people and delete anyone's comment |

- A forgotten password: an owner makes a new link for that person. If the only owner forgot theirs, stop the server and run `node server.mjs owner-link --data ./map-data --url https://map.example.com`.
- A changed role or a removal counts at once, also on pages that are open. What a removed person decided and wrote stays, with their name.
- After 10 wrong passwords for a name, whoever sent them waits 15 minutes; the person themselves can still sign in from elsewhere. After 100 for one name, or from one address, that name or address waits too.

## Decisions back into the project

Choose **Download decisions** in the same menu, then in the project:

```sh
node tools/feature-bind/bind.mjs fold feature-map/config.json --pm pm-export.json --write
node tools/feature-bind/bind.mjs build feature-map/config.json
```

Copy the new `dist` over the server's map folder. It is live without a restart; pages that are open show it after a reload. Comments stay on the server: `fold` does not read them.

**To move here from an Artifact**, bring its decisions into the project with `/designs fold`, then give the server the snapshot that wrote, before its first start:

```sh
node server.mjs restore feature-map/decisions/snapshot.json --data ./map-data
```

Decisions made in the Artifact keep their dates, but not the names of who made them: those belong to Claude accounts.

## Copies

The server saves a copy of everything (decisions, comments, people) in `map-data/backups` at each start and once a day, if something changed, and keeps the last 30. They are on the same disk, so also copy the folder somewhere else.

```sh
node server.mjs restore map-data/backups/<file> --data ./map-data   # with the server stopped
```

What was there before is saved as one more copy first. People come back only on a server that has none, so an old copy cannot bring back someone you removed.

`log.jsonl` in the same folder lists every change. At 50 MB it becomes `log.before.jsonl`, in place of the one before. It is not in the copies.

The folder holds password hashes: keep it, and its copies, private. Passwords, links and sessions themselves are not in it.

## Asking Claude

Add `--ask-claude` and put an API key in the server's environment as `ANTHROPIC_API_KEY`. The key stays on the server; no page ever gets it. **You pay for every question**, by the token.

- The model is Claude Opus 5.6, or the one you name with `--model`. When it declines a question, the API tries again with a fallback model that Anthropic chooses.
- Claude Opus 5.6 requires that Anthropic keeps requests for 30 days. An organization with zero data retention names another model, such as `--model claude-opus-5-5`.
- Each person may ask 30 questions an hour, and everyone together 200 a day (`--ask-per-day`). Also set a monthly limit for the key in the Claude Console.
- A question carries the feature's details, its decisions, and the names and notes on it. Claude can look up other features in the map, up to 600,000 characters for one question. It cannot change anything.
- A question ends at once when the person who asked it loses access.

## Limits

- One server process per data folder; a second one refuses to start.
- It is made for a team, not for the public: every page that is open holds one connection.
- On plain http (this computer only) a browser allows six open tabs of the map at a time. With https there is no such limit.
- Each kind of decision, and all comments together, may take 16 MB. One person may write 60 comments in 10 minutes and have the map open in 50 tabs.
- The designs in the map are web pages with their own scripts. Each runs in a closed frame: it can read and change nothing on the server, and cannot act as the person who is looking.
- The map itself runs at its address with the rights of whoever is looking, so serve only builds you trust, and give the map an address that nothing else uses.
- The page loads its fonts from Google, so Google sees the address of everyone who opens the map.
