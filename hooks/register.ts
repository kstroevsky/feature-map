import type { Register } from 'claude-code'
import { listingFrom, savedFrom, docsFrom, FormatError, tierFor, buildParts, callsIn, settleStep, publishProblems, RUNTIME_PATHS } from './live'
import type { Tier, Settle } from './live'

// feature-map: keeps a project's feature map in step with its designs in Claude.
//
// A project opts in with `.feature-map.json` at its root (written by `/designs init`):
//   { "config": "feature-map/config.json", "map": "<feature map artifact URL>",
//     "tool": "tools/feature-bind/bind.mjs", "every": 5 }
// At session start (to catch up) and every `every` minutes the mod lists each design's files with the Artifact tool and lets the
// project's own tool compare them with the local copies. Nothing changed: only the status line
// moves, with no model call and nothing in the chat. Boards changed: it pulls them (the tool keeps
// the replaced copy for before/after), records the sync, rebuilds, and hands Claude one prompt to
// review and publish. Fixes a product manager accepted in the map are applied the same way.
// The designs in Claude are only read, never written.

type Canvas = { id: string; title?: string; url?: string; dir: string; artifact?: { root?: string } }
type Marker = { config: string; map?: string; tool?: string; every?: number; commit?: boolean | string }
type Live = Record<string, { version: string; files: Record<string, string> }>
type Ctx = { root: string; mk: Marker; cfgPath: string; cfgDir: string; cfg: any; tool: string; pullDir: string; canvases: Canvas[] }

const MARKER = '.feature-map.json'
let timer: { cancel: () => void } | null = null
let running = false
let paused = false
let last = 'Not checked yet in this session.'
let via = ''
// Design edits come in runs: a scheduled check waits until the files to pull are the same at two checks in a row,
// for at most half an hour, so a run of edits costs one hand-off instead of one per check.
const SETTLE_CAP = 30 * 60000
let settle: Settle = { sig: '', since: 0 }
// Agents this mod started, by id: their reports go to the status line and /designs status, not to the chat.
const mine = new Map<string, Tier>()
// Started agents whose id did not come back: their reports are recognised by type instead.
const pending: Record<Tier, number> = { publisher: 0, fixer: 0, analyst: 0 }
// The URLs each design answers to (its configured one, and the one the Artifact tool reports), by design id.
const aliases = new Map<string, string>()
const TIER_TEXT: Record<Tier, string> = { publisher: 'publish', fixer: 'repair bindings and publish', analyst: 'rebind and publish' }

async function hhmm($: any): Promise<string> {
  const d = new Date(await $.clock.now())
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
}

async function context($: any): Promise<Ctx | null> {
  const root: string = await $.session.root()
  if (!(await $.fs.exists(`${root}/${MARKER}`))) return null
  const mk: Marker = JSON.parse(await $.fs.read(`${root}/${MARKER}`))
  const cfgPath = `${root}/${mk.config}`
  const cfgDir = cfgPath.replace(/\/[^/]+$/, '')
  const cfg = JSON.parse(await $.fs.read(cfgPath))
  return { root, mk, cfgPath, cfgDir, cfg, tool: `${root}/${mk.tool || 'tools/feature-bind/bind.mjs'}`, pullDir: `${cfgDir}/${cfg.cache || '.pull'}`, canvases: (cfg.canvases || []).filter((c: Canvas) => c.url) }
}

async function node($: any, c: Ctx, args: string[], timeoutMs = 120000) {
  return $.process.run(['node', c.tool, ...args], { cwd: c.root, timeoutMs })
}

async function readCollection($: any, c: Ctx, collection: string): Promise<Record<string, any>> {
  if (!c.mk.map) return {}
  const r = await $.tool.call({ tool: 'ArtifactData', action: 'list', url: c.mk.map, collection, query: { limit: 1000 } })
  if (r.deny || r.isError) throw new Error(`could not read ${collection}: ${r.deny || r.text || ''}`)
  return docsFrom(r)
}

function taskLines(head: string[], build: string): string[] {
  const p = buildParts(build)
  return [
    ...head, '', p.summary,
    ...(p.report.length ? ['Summary (written by the tool; show it as it is):', ...p.report.map(l => '- ' + l)] : []),
    ...(p.affected.length ? ['Features affected (feature ids):', ...p.affected] : []),
    ...(p.changes.length ? ['Element changes:', ...p.changes.slice(0, 40)] : []),
    ...(p.drift.length ? ['Binding problems and offered fixes:', ...p.drift] : ['No binding problems.'])
  ]
}

/**
 * Sends Claude a prompt from a moment later. A hook that holds the turn (a command, an agent's report) may not
 * submit one itself: the host refuses it, since the prompt would wait on that very turn.
 */
function submit($: any, prompt: { text: string }) {
  $.clock.after(1, () => { Promise.resolve($.prompt.submit(prompt)).catch(() => { /* the session is closing */ }) })
}

/** Claude in the main session: for what needs the person (failed tests, a call an agent handed back), or when no agent can start. */
function ask($: any, c: Ctx, head: string[], build: string, extra = '') {
  const dir = c.mk.config.replace(/[^/]+$/, '')
  submit($, {
    text: [...taskLines(head, build), '',
      `${extra}Read each changed file in full, publish ${dir}${c.cfg.out || 'dist'}/index.html to ${c.mk.map || 'the feature map'} with files ${buildParts(build).files} keeping its stored capabilities, then show me the summary above as it is. Never write to the designs. The mod checks the published map against build ${buildParts(build).id || '(no id)'} afterwards.`
    ].join('\n')
  })
}

/**
 * Hands a rebuilt map to the agent of its tier (see `tierFor`); the main session hears back only when a call needs
 * the person. `read` lists the changed files the agent reads in full before publishing.
 */
async function handOff($: any, c: Ctx, head: string[], build: string, read: string[], extra = ''): Promise<Tier | 'main'> {
  const tier = tierFor(build)
  const p = buildParts(build)
  const prompt = [
    ...taskLines(head, build), '',
    `Project root: ${c.root}`, `Tool: ${c.tool}`, `Config: ${c.cfgPath}`, `Previous copies of replaced boards: ${c.cfgDir}/${c.cfg.historyDir || 'history'}`,
    `Changed files to read in full before publishing: ${read.length ? read.join(' | ') : "none (the page is the project's own build)"}`,
    `Page to publish: ${outDir(c)}/index.html`,
    `Map: ${c.mk.map || '(no map URL in .feature-map.json: do not publish, say so)'}`,
    `Files map: ${p.files}`,
    `Build: ${p.id || '(no id)'} (the mod checks the published map against it)`,
    ...(extra ? ['', extra] : [])
  ].join('\n')
  if (await spawnAgent($, tier, prompt)) return tier
  ask($, c, head, build, extra)
  return 'main'
}
const outDir = (c: Ctx) => `${c.cfgDir}/${c.cfg.out || 'dist'}`

/** Starts one of the plugin's agents; false when none could start. */
async function spawnAgent($: any, tier: Tier, prompt: string): Promise<boolean> {
  try {
    const r = await $.agent.spawn({ prompt, subagentType: `feature-map:${tier}`, description: `Feature map: ${TIER_TEXT[tier]}` })
    if (r && !r.deny) { if (r.agentId) mine.set(r.agentId, tier); else pending[tier]++; return true }
  } catch { /* no agent could start */ }
  return false
}

// ---------- checking that the map is the project's latest build ----------

type Built = { buildId: string; files: Record<string, string>; summary: string[] }
// Publish attempts per build id: the publisher gets two, then the person is told.
const attempts: Record<string, number> = {}
let publishedId = ''

async function readBuilt($: any, c: Ctx): Promise<Built | null> {
  const f = `${outDir(c)}/build.json`
  if (!(await $.fs.exists(f))) return null
  try { const b = JSON.parse(await $.fs.read(f)); return b && b.buildId ? b : null } catch { return null }
}
async function knownPublished($: any, c: Ctx): Promise<string> {
  if (publishedId) return publishedId
  const f = `${c.pullDir}/published.json`
  try { if (await $.fs.exists(f)) publishedId = String(JSON.parse(await $.fs.read(f)).buildId || '') } catch { /* unknown */ }
  return publishedId
}
/** Reads the live map (its file list and its page) and compares it with the build. */
async function checkLive($: any, c: Ctx, b: Built): Promise<string[]> {
  const r = await $.tool.call({ tool: 'Artifact', action: 'list', scope: 'files', url: c.mk.map })
  if (r.deny || r.isError) return [`could not list the map: ${r.deny || r.text || 'no answer'}`]
  let live: Record<string, string>
  try { live = listingFrom(r, '').files } catch (err: any) { return [`the map's file list is unreadable: ${err && err.message}`] }
  const rr = await $.tool.call({ tool: 'Artifact', action: 'read', url: c.mk.map, path: 'index.html', out_dir: `${c.pullDir}/published` })
  if (rr.deny || rr.isError) return [`could not read the map's page: ${rr.deny || rr.text || ''}`]
  const page = String(await $.fs.read(savedFrom(rr, `${c.pullDir}/published/index.html`).path))
  return publishProblems(b, live, page)
}
async function recordPublished($: any, c: Ctx, b: Built) {
  publishedId = b.buildId
  await $.fs.write(`${c.pullDir}/published.json`, JSON.stringify({ buildId: b.buildId, checkedAt: new Date(await $.clock.now()).toISOString() }) + '\n')
}
function publishPrompt(c: Ctx, b: Built, why: string): string {
  const files: Record<string, string> = {}
  for (const k of Object.keys(b.files)) files[k] = `${outDir(c)}/${k}`
  return [`[feature-map] ${why}`, '', 'Summary (written by the tool; show it as it is):', ...b.summary.map(l => '- ' + l), '',
    `Project root: ${c.root}`, "Changed files to read in full before publishing: none (the page is the project's own build)",
    `Page to publish: ${outDir(c)}/index.html`, `Map: ${c.mk.map}`, `Files map: ${JSON.stringify(files)}`, `Build: ${b.buildId} (the mod checks the published map against it)`].join('\n')
}
/**
 * After a publish was reported: is the live map this build? Yes: recorded. No: the publisher tries once more;
 * after that the person is told exactly what differs. Runs from a timer, never inside the report's hook.
 */
async function confirmPublish($: any, c: Ctx): Promise<void> {
  const b = await readBuilt($, c)
  if (!b || !c.mk.map) return
  const problems = await checkLive($, c, b)
  const time = await hhmm($)
  if (!problems.length) {
    await recordPublished($, c, b)
    last = [`${time} · the map is build ${b.buildId}, published and checked.`, ...b.summary.map(l => '  ' + l)].join('\n')
    $.ui.status(`designs ✓ ${time} · published, checked`)
    return
  }
  const n = (attempts[b.buildId] = (attempts[b.buildId] || 0) + 1)
  if (n < 2 && (await spawnAgent($, 'publisher', publishPrompt(c, b, `The last publish of build ${b.buildId} did not reach the map (${problems.join('; ')}). Publish it again.`)))) {
    last = `${time} · publish of build ${b.buildId} not confirmed (${problems.join('; ')}); trying again.`
    $.ui.status('designs: publish not confirmed, trying again')
    return
  }
  last = `${time} · the map is not build ${b.buildId}: ${problems.join('; ')}.`
  $.ui.status('designs: publish failed → Claude')
  submit($, { text: [`[feature-map] The map could not be confirmed as build ${b.buildId} after ${n} tries:`, ...problems.map(p => '- ' + p), '',
    'Summary of that build (written by the tool):', ...b.summary.map(l => '- ' + l), '', 'Tell me, and ask whether to publish it from here.'].join('\n') })
}
/** At a quiet check: a build that never reached the map (a publish that failed, a session that closed first) is published now. */
async function ensurePublished($: any, c: Ctx): Promise<string> {
  const b = await readBuilt($, c)
  if (!b || !c.mk.map || mine.size || Object.values(pending).some(n => n > 0)) return ''
  if (b.buildId === (await knownPublished($, c))) return ''
  const problems = await checkLive($, c, b)
  if (!problems.length) { await recordPublished($, c, b); return '' }
  if ((attempts[b.buildId] || 0) >= 2) return ` The map is still not build ${b.buildId}.`
  attempts[b.buildId] = (attempts[b.buildId] || 0) + 1
  const started = await spawnAgent($, 'publisher', publishPrompt(c, b, `The project's latest build (${b.buildId}) is not on the map (${problems.join('; ')}). Publish it.`))
  return started ? ` Build ${b.buildId} was not on the map; the publisher agent publishes it.` : ''
}
const handedTo = (who: Tier | 'main') => who === 'main' ? 'Claude' : `the ${who} agent`

/** Accepted fixes waiting in heal.json and the map's database: apply them and rebuild. */
async function applyAcceptedFixes($: any, c: Ctx, alsoHead: string[] = []): Promise<string | null> {
  const healFile = `${c.cfgDir}/${c.cfg.heal || 'heal.json'}`
  if (!(await $.fs.exists(healFile))) return null
  const offered: { key: string }[] = JSON.parse(await $.fs.read(healFile))
  const accepted = await readCollection($, c, 'pmHeal')
  const keys = offered.map(x => x.key).filter(k => accepted[k] && accepted[k].accepted)
  if (!keys.length) return null
  const h = await node($, c, ['heal', c.cfgPath, '--accept', keys.join(',')])
  const b = await node($, c, ['build', c.cfgPath], 180000)
  const who = await handOff($, c, ['[feature-map] Fixes accepted in the map were applied to the binding rules:', h.stdout.trim(), ...alsoHead], b.stdout, [])
  return `${keys.length} accepted fix(es) applied; handed to ${handedTo(who)} to publish.`
}

type Folded = { lines: string[]; added: number; snapshot?: boolean }
// Every collection of calls; the snapshot (committed with the project) keeps them all, not only what folds into the files.
const PM_CALLS = ['pmFeatures', 'pmSuggestions', 'pmDecisions', 'pmFlows', 'pmVariants', 'pmIdeas', 'pmHeal', 'pmLists']

/**
 * Writes the product manager's calls from the map's database into the project's files: phase moves and accepted
 * additions into the feature list, variant choices into the bindings. The map already shows these calls, so only an
 * added feature needs the map published again. A second run finds nothing to do.
 */
async function foldInto($: any, c: Ctx): Promise<Folded | null> {
  if (!c.mk.map) return null
  const pm: Record<string, any> = {}
  for (const col of PM_CALLS) pm[col] = await readCollection($, c, col)
  await $.fs.write(`${c.pullDir}/pm-export.json`, JSON.stringify(pm, null, 1))
  const f = await node($, c, ['fold', c.cfgPath, '--pm', `${c.pullDir}/pm-export.json`, '--write'])
  if (f.exitCode !== 0) throw new Error('fold failed: ' + (f.stderr || f.stdout).trim().slice(0, 200))
  const snapshot = /^snapshot of the map's calls written/m.test(f.stdout)
  if (/nothing to fold/.test(f.stdout) && !snapshot) return null
  const lines = f.stdout.split('\n').filter((l: string) => /^\s{2}\S/.test(l)).map((l: string) => l.trim())
  return { lines, added: lines.filter((l: string) => /^add\s/.test(l)).length, snapshot }
}
/**
 * A project whose config names its checklist and test runs (`"import": { "checklist": …, "runs": … }`) gets them
 * re-read at session start and with every design change: features matched by code, results per platform.
 * Returns what changed, or null when nothing did.
 */
let issuesNote = ''
async function importInto($: any, c: Ctx): Promise<string[] | null> {
  issuesNote = ''
  if (!c.cfg.import) return null
  // Issues come from GitHub through gh (the project's own remote); without gh or a remote they are left out, said once.
  const extra: string[] = []
  if (c.cfg.import.issues) {
    const g = await $.process.run(['gh', 'issue', 'list', '--state', 'all', '--limit', '1000', '--json', 'number,title,labels,state,url'], { cwd: c.root, timeoutMs: 60000 })
    if (g.exitCode === 0) { await $.fs.write(`${c.pullDir}/issues.json`, g.stdout); extra.push('--issues', `${c.pullDir}/issues.json`) }
    else issuesNote = ' Issues not read: ' + (g.stderr || g.stdout).trim().split('\n')[0]!.slice(0, 120) + '.'
  }
  const r = await node($, c, ['import', c.cfgPath, '--write', ...extra])
  if (r.exitCode !== 0) throw new Error((r.stderr || r.stdout).trim().slice(0, 200))
  if (!/the feature map's data changed/.test(r.stdout)) return null
  return r.stdout.split('\n').map((l: string) => l.trim()).filter((l: string) => l && !/^the feature map's data changed/.test(l))
}
const foldHead = (f: Folded) => ["The product manager's calls in the map were written into the project's files (review them with git diff):", ...f.lines.map(l => '- ' + l)]

// ---------- one session at a time; every sync committed; the history readable ----------

// Two Claude Code windows in one project would each pull, build and publish. The session holding the lock does it;
// it refreshes the lock at every check, and a lock not refreshed for a quarter of an hour is taken over.
const LOCK_STALE = 15 * 60000
let lockId = ''
async function holdLock($: any, c: Ctx): Promise<boolean> {
  const f = `${c.pullDir}/sync.lock`, now = await $.clock.now()
  if (!lockId) lockId = `${now}-${Math.random().toString(36).slice(2, 8)}`
  try {
    if (await $.fs.exists(f)) {
      const l = JSON.parse(await $.fs.read(f))
      if (l && l.id !== lockId && now - Number(l.at || 0) < LOCK_STALE) return false
    }
  } catch { /* an unreadable lock is taken over */ }
  await $.fs.write(f, JSON.stringify({ id: lockId, at: now }) + '\n')
  return true
}
async function dropLock($: any) {
  try {
    const c = await context($)
    if (!c || !lockId) return
    const f = `${c.pullDir}/sync.lock`
    if ((await $.fs.exists(f)) && JSON.parse(await $.fs.read(f)).id === lockId) await $.fs.remove(f)
  } catch { /* it goes stale by itself */ }
}

const FIXED_BRANCH_COMMIT = 'set -e; B="refs/heads/$1"; M="$2"; shift 2; IDX="$(git rev-parse --git-dir)/feature-map-index"; P="$(git rev-parse -q --verify "$B" || git rev-parse HEAD)"; rm -f "$IDX"; GIT_INDEX_FILE="$IDX" git read-tree "$P"; GIT_INDEX_FILE="$IDX" git add -A -- "$@"; T="$(GIT_INDEX_FILE="$IDX" git write-tree)"; rm -f "$IDX"; if [ "$T" = "$(git rev-parse "$P^{tree}")" ]; then echo unchanged; exit 0; fi; C="$(git commit-tree "$T" -p "$P" -m "$M")"; git update-ref "$B" "$C"; echo "$C"'
const norm = (p: string) => { const out: string[] = []; for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s) } return out.join('/') }
/**
 * Commits what a sync changed (the feature map's folder and the design copies) with what changed as the message,
 * so every design version and every call has a history. Only those paths: anything else staged stays staged.
 * Projects opt in with `"commit": true` in .feature-map.json.
 */
async function commitSync($: any, c: Ctx, title: string, lines: string[]): Promise<string> {
  if (!c.mk.commit) return ''
  const cfgRel = norm(c.mk.config.replace(/\/?[^/]+$/, ''))
  const paths = [...new Set([cfgRel, ...(c.cfg.canvases || []).map((cv: Canvas) => norm(`${cfgRel}/${cv.dir}`))])].filter(Boolean)
  const git = (args: string[]) => $.process.run(['git', ...args], { cwd: c.root, timeoutMs: 30000 })
  const message = [title, '', ...lines.map(l => '- ' + l)].join('\n').trim()
  if (typeof c.mk.commit === 'string') {
    // A fixed branch: committed through a temporary index, so the checked-out branch, the index and the working tree
    // are never touched; the branch starts from HEAD the first time.
    const r = await $.process.run(['sh', '-c', FIXED_BRANCH_COMMIT, 'sh', c.mk.commit, message, ...paths], { cwd: c.root, timeoutMs: 30000 })
    if (r.exitCode !== 0) return ` Not committed: ${(r.stderr || r.stdout).trim().slice(0, 160)}`
    return /unchanged/.test(r.stdout) ? '' : ` Committed to ${c.mk.commit}: ${title}.`
  }
  const st = await git(['status', '--porcelain', '--', ...paths])
  if (st.exitCode !== 0) return ' Not committed: this project is not a git repository.'
  if (!st.stdout.trim()) return ''
  await git(['add', '-A', '--', ...paths])
  const r = await git(['commit', '--only', '-m', message, '--', ...paths])
  return r.exitCode === 0 ? ` Committed: ${title}.` : ` Not committed: ${(r.stderr || r.stdout).trim().slice(0, 160)}`
}

/** /designs doctor: one real round trip through every tool the plugin relies on, and the tool's own checks. */
async function selfCheck($: any): Promise<string> {
  const c = await context($)
  if (!c) return `No ${MARKER} here.`
  const lines: string[] = []
  const ok = (good: boolean, text: string) => lines.push(`${good ? '✓' : '✗'} ${text}`)
  const v = await toolVersions($, c)
  ok(!newer(v.plugin, v.project), `the project's tool is ${v.project}${newer(v.plugin, v.project) ? `; the plugin has ${v.plugin}: /designs upgrade` : ''}`)
  const cv = c.canvases[0]
  if (cv) {
    try {
      const r = await $.tool.call({ tool: 'Artifact', action: 'list', scope: 'files', url: cv.url })
      const l = listingFrom(r, (cv.artifact && cv.artifact.root) || '')
      ok(true, `${cv.title || cv.id}: ${Object.keys(l.files).length} files listed (read from the tool's ${l.via === 'record' ? 'typed record' : 'text, as a fallback'})`)
      const [path, sha] = Object.entries(l.files).sort((a, b) => a[0].localeCompare(b[0]))[0] || []
      if (path) {
        const rr = await $.tool.call({ tool: 'Artifact', action: 'read', url: cv.url, path, out_dir: `${c.pullDir}/doctor` })
        const saved = savedFrom(rr, `${c.pullDir}/doctor/${path}`)
        ok(!!saved.sha && (saved.sha.startsWith(sha!) || sha!.startsWith(saved.sha)), `reading ${path} gives the listed hash${saved.sha ? '' : ' (no hash came back)'}`)
      }
    } catch (err: any) { ok(false, `${cv.title || cv.id}: ${err && err.message}`) }
  }
  if (c.mk.map) {
    try { const r = await $.tool.call({ tool: 'Artifact', action: 'list', scope: 'files', url: c.mk.map }); ok(Object.keys(listingFrom(r, '').files).length > 0, 'the map lists its files') } catch (err: any) { ok(false, `the map: ${err && err.message}`) }
    try { await readCollection($, c, 'pmFeatures'); ok(true, "the map's database answers") } catch (err: any) { ok(false, `the map's database: ${err && err.message}`) }
  } else ok(false, 'no map URL in .feature-map.json')
  const d = await node($, c, ['doctor', c.cfgPath])
  ok(d.exitCode === 0, d.exitCode === 0 ? 'the files and every reference check out' : 'the files have problems:\n' + d.stdout.trim())
  return lines.join('\n')
}

/** /designs reorganize: moves an older project into the folder layout (the tool checks nothing reads differently), then rebuilds. */
async function reorganize($: any): Promise<string> {
  const c = await context($)
  if (!c) return `No ${MARKER} here.`
  const m = await node($, c, ['migrate', c.cfgPath, '--write'])
  if (m.exitCode !== 0) return 'Not reorganized: ' + (m.stderr || m.stdout).trim().slice(0, 400)
  if (/already in the layout/.test(m.stdout)) return 'The feature map is already in the folder layout.'
  const c2 = await context($)
  const d = c2 ? await node($, c2, ['doctor', c2.cfgPath]) : null
  const b = c2 ? await node($, c2, ['build', c2.cfgPath], 180000) : null
  const committed = c2 ? await commitSync($, c2, 'feature-map: files moved into folders by who writes them', ['Nothing was changed, only moved: the tool read everything back and compared it.']) : ''
  return [m.stdout.trim(), d ? d.stdout.trim() : '', b && b.exitCode === 0 ? 'Rebuilt.' : 'Rebuild failed: see `bind.mjs build`.', committed.trim()].filter(Boolean).join('\n')
}

/** /designs log: the feature map's history, from git when the project has it, else from the change log. */
async function historyText($: any): Promise<string> {
  const c = await context($)
  if (!c) return `No ${MARKER} here.`
  const cfgRel = norm(c.mk.config.replace(/\/?[^/]+$/, '')) || '.'
  const r = await $.process.run(['git', 'log', '-n', '20', '--date=format:%d %b %H:%M', '--format=%h  %ad  %s', '--', cfgRel], { cwd: c.root, timeoutMs: 20000 })
  if (r.exitCode === 0 && r.stdout.trim()) return 'The feature map in git, newest first:\n' + r.stdout.trim()
  const f = `${c.cfgDir}/${c.cfg.changelog || 'changelog.json'}`
  if (!(await $.fs.exists(f))) return 'No history yet.'
  const entries: any[] = (JSON.parse(await $.fs.read(f)).entries || []).slice(-20).reverse()
  const n = (e: any, k: string) => (e[k] || []).length
  return 'The change log, newest first:\n' + entries.map(e => `${String(e.at).slice(0, 16).replace('T', ' ')}  ` + ['changed', 'bound', 'unbound', 'added', 'removed', 'moved', 'edited', 'boards'].filter(k => n(e, k)).map(k => `${n(e, k)} ${k}`).join(', ')).join('\n')
}

async function sync($: any, reason: string): Promise<string> {
  if (running) return 'A design check is already running.'
  running = true
  try {
    const c = await context($)
    if (!c) return `No ${MARKER} here: this project has no feature map. /designs init sets one up.`
    if (!(await holdLock($, c))) {
      last = 'Another Claude Code session in this project keeps the map in step; this one stays out of its way.'
      $.ui.status('designs: another session is syncing')
      return last
    }
    const pulled: { canvas: Canvas; path: string }[] = []
    const seen = new Set<string>()
    let runtimeChanged = false
    // A new board's own stylesheets and scripts only show up once the board is in place, so look again.
    for (let round = 0; round < 3; round++) {
      const live: Live = {}
      for (const cv of c.canvases) {
        const r = await $.tool.call({ tool: 'Artifact', action: 'list', scope: 'files', url: cv.url })
        if (r.deny || r.isError) throw new Error(`could not list ${cv.title || cv.id}: ${r.deny || r.text || 'no answer'}`)
        const l = listingFrom(r, (cv.artifact && cv.artifact.root) || '', RUNTIME_PATHS)
        const said = r && r.result && r.result.file_list && r.result.file_list.url
        if (said) aliases.set(String(said), cv.id)
        live[cv.id] = { version: l.version, files: l.files }
        via = l.via
      }
      await $.fs.write(`${c.pullDir}/live.json`, JSON.stringify(live, null, 1))
      const st = await node($, c, ['status', c.cfgPath, '--live', `${c.pullDir}/live.json`], 60000)
      if (st.exitCode !== 0 && st.exitCode !== 2) throw new Error('status failed: ' + (st.stderr || st.stdout).slice(0, 300))
      const todo: { canvas: Canvas; path: string }[] = []
      let cur: Canvas | null = null
      for (const line of st.stdout.split('\n')) {
        const head = c.canvases.find(cv => line.startsWith((cv.title || cv.id) + ':'))
        if (head) { cur = head; continue }
        if (round === 0 && /^\s+runtime changed\s/.test(line)) runtimeChanged = true
        const m = /^\s+(pull|new)\s+(.+)$/.exec(line)
        if (m && cur) todo.push({ canvas: cur, path: (m[2] || "").trim() })
      }
      if (!todo.length) { if (round === 0) settle = { sig: '', since: 0 }; break }
      if (round === 0 && reason === 'scheduled') {
        const sig = todo.map(t => `${t.canvas.id}/${t.path}@${(live[t.canvas.id] && live[t.canvas.id]!.files[t.path]) || ''}`).sort().join('|')
        const s = settleStep(settle, sig, await $.clock.now(), SETTLE_CAP)
        settle = s.next
        if (s.wait) {
          last = `Designs are being edited (${todo.length} file(s) differ); waiting until they stay the same for one check.`
          $.ui.status('designs: edits in progress, waiting')
          return last
        }
      }
      if (round === 0) settle = { sig: '', since: 0 }
      // A file pulled once already in this check that still differs means the listing's hashes and the
      // files read back disagree: stop rather than pull and prompt again every few minutes.
      const again = todo.find(t => seen.has(t.canvas.id + '/' + t.path))
      if (again) throw new FormatError(`${again.path} still differs from the listing after it was pulled`)
      $.ui.status(`designs: pulling ${todo.length} file(s)…`)
      for (const t of todo) {
        const r = await $.tool.call({ tool: 'Artifact', action: 'read', url: t.canvas.url, path: t.path, out_dir: `${c.pullDir}/${t.canvas.id}` })
        if (r.deny || r.isError) throw new Error(`could not read ${t.path}: ${r.deny || r.text || ''}`)
        const listed = (live[t.canvas.id] && live[t.canvas.id]!.files[t.path]) || ''
        const saved = savedFrom(r, `${c.pullDir}/${t.canvas.id}/${t.path}`)
        const put = await node($, c, ['pull', c.cfgPath, '--canvas', t.canvas.id, '--path', t.path, '--from', saved.path, ...(listed ? ['--sha', listed] : [])], 60000)
        if (put.exitCode !== 0) throw new FormatError(`could not place ${t.path}: ${(put.stderr || put.stdout).trim().slice(0, 200)}`)
        seen.add(t.canvas.id + '/' + t.path)
        pulled.push(t)
      }
    }
    const time = await hhmm($)
    // The design's own runtime changed: record it, and check that every board still renders with the map's runtime.
    let runtimeNote = ''
    if (runtimeChanged) {
      if (!pulled.length) await node($, c, ['status', c.cfgPath, '--live', `${c.pullDir}/live.json`, '--record'], 60000)
      const rc = await node($, c, ['render-check', c.cfgPath], 300000)
      if (rc.exitCode === 0) runtimeNote = ` The design's runtime changed; ${/no Chrome/.test(rc.stdout) ? 'no Chrome here to check the boards with.' : 'every board still renders with the map\'s own runtime.'}`
      else {
        runtimeNote = " The design's runtime changed and some boards no longer render: Claude was asked."
        submit($, { text: ['[feature-map] The design\'s runtime changed in Claude, and some boards no longer render their bound elements with the map\'s runtime:', rc.stdout.trim(), '',
          'Show me which boards and features are affected. Do not switch the runtime unless `bind.mjs runtime <config> --try <file>` adopts it.'].join('\n') })
      }
    }
    // The product manager's calls reach the files at session start and with every design change.
    let folded: Folded | null = null, foldNote = '', imported: string[] | null = null
    if (reason === 'session start' || pulled.length) {
      try { folded = await foldInto($, c) } catch (err: any) { foldNote = ` Could not fold the product manager's calls: ${err && err.message ? err.message : err}.` }
      try { imported = await importInto($, c) } catch (err: any) { foldNote += ` Could not import the checklist or the test runs: ${err && err.message ? err.message : err}.` }
    }
    if (!pulled.length) {
      const fixed = await applyAcceptedFixes($, c, folded ? foldHead(folded) : [])
      let who: Tier | 'main' | '' = ''
      if (!fixed && (folded || imported)) {
        const b = await node($, c, ['build', c.cfgPath], 180000)
        if ((folded && folded.added) || imported) who = await handOff($, c, [
          ...(imported ? ['[feature-map] The checklist or the test runs changed; the feature list and the results per platform were re-imported:', ...imported.map(l => '- ' + l)] : []),
          ...(folded && folded.added ? [(imported ? '' : '[feature-map] ') + foldHead(folded)[0], ...foldHead(folded).slice(1), 'Accepted additions show as features only once the map is published again.'] : [])], b.stdout, [featuresFile(c)])
      }
      const foldText = folded && folded.lines.length ? ` Folded ${folded.lines.length} of the product manager's call(s) into the files${who ? `; ${handedTo(who)} publishes the added feature(s)` : '; the map already shows them'}.` : ''
      const committed = fixed || folded || imported ? await commitSync($, c, fixed ? 'feature-map: fixes accepted in the map' : imported ? 'feature-map: the checklist or the test runs changed' : "feature-map: the product manager's calls", [...(imported || []), ...(folded ? folded.lines : [])]) : ''
      const unpublished = !fixed && !who ? await ensurePublished($, c).catch((err: any) => ` Could not check the map: ${err && err.message}.`) : ''
      last = (fixed || `Designs in step at ${time} (${reason}).`) + (imported ? ' Re-imported the checklist, test results, issues or parity.' : '') + issuesNote + foldText + foldNote + committed + unpublished + runtimeNote
      $.ui.status(fixed ? 'designs: fixes applied → publishing' : who ? `designs: calls folded → ${who === 'main' ? 'Claude' : who}` : `designs ✓ ${time}` + (folded && folded.lines.length ? ` · ${folded.lines.length} call(s) folded` : ''))
      return last
    }
    // Lost bindings whose match meets the rule (same kind, near-identical words, no close second) are fixed before building.
    const ruled = (await node($, c, ['heal', c.cfgPath, '--auto'])).stdout.split('\n').filter((l: string) => /^\s+(fixed|moved) by rule/.test(l)).map((l: string) => l.trim())
    await node($, c, ['status', c.cfgPath, '--live', `${c.pullDir}/live.json`, '--record', '--force'], 60000)
    const b = await node($, c, ['build', c.cfgPath], 180000)
    const committed = await commitSync($, c, 'feature-map: the designs changed', [...buildParts(b.stdout).report, ...ruled, ...(folded ? folded.lines : [])])
    const byCanvas = c.canvases.map(cv => {
      const own = pulled.filter(t => t.canvas.id === cv.id).map(t => t.path)
      return own.length ? `- ${cv.title || cv.id}: ${own.join(', ')}` : ''
    }).filter(Boolean)
    const read = pulled.map(t => {
      const root = (t.canvas.artifact && t.canvas.artifact.root) || ''
      return `${c.cfgDir}/${t.canvas.dir}/${t.path.startsWith(root) ? t.path.slice(root.length) : t.path}`
    })
    const who = await handOff($, c, ['[feature-map] The designs changed in Claude. The mod pulled these files into the local copies (the previous copies are kept for before/after), recorded the sync and rebuilt the map:', ...byCanvas,
      ...(ruled.length ? ['Fixed by rule (same kind of element, near-identical words, no close second):', ...ruled.map((l: string) => '- ' + l)] : []), ...(folded && folded.lines.length ? foldHead(folded) : [])], b.stdout, read,
      'Fix or flag any lost binding: an offered fix can be applied with `bind.mjs heal --accept <key>`. ')
    last = `${pulled.length} design file(s) changed at ${time}; pulled and rebuilt, handed to ${handedTo(who)} to publish.` + runtimeNote + (ruled.length ? ` ${ruled.length} lost binding(s) fixed by rule.` : '') + (folded && folded.lines.length ? ` Folded ${folded.lines.length} of the product manager's call(s) too.` : '') + foldNote + committed
    $.ui.status(`designs: ${pulled.length} changed → ${who === 'main' ? 'Claude' : who}`)
    return last
  } catch (err: any) {
    const msg = err && err.message ? err.message : String(err)
    if (err instanceof FormatError) {
      last = `Design check stopped: ${msg}. Nothing was replaced. The Artifact tool's answer may have changed shape; update the feature-map plugin, or run the sync by hand (SYNC.md).`
      $.ui.status('designs: listing unreadable, see /designs status')
    } else {
      last = 'Design check failed: ' + msg
      $.ui.status('designs: check failed')
    }
    return last
  } finally {
    running = false
  }
}

/** Folds the product manager's calls into the project: phase moves and accepted additions into the feature list, variant choices into the bindings. */
async function foldDecisions($: any): Promise<string> {
  const c = await context($)
  if (!c) return `No ${MARKER} here.`
  if (!c.mk.map) return 'The marker names no map URL to read decisions from.'
  let folded: Folded | null
  try { folded = await foldInto($, c) } catch (err: any) { return 'Could not fold: ' + (err && err.message ? err.message : String(err)) }
  if (!folded) return 'Nothing to fold: no phase moves, accepted additions or variant choices waiting.'
  const b = await node($, c, ['build', c.cfgPath], 180000)
  const head = foldHead(folded)
  if (!folded.added) return head.join('\n') + '\nThe map already shows these calls: nothing to publish.'
  const who = await handOff($, c, ['[feature-map] ' + head[0], ...head.slice(1), 'Accepted additions show as features only once the map is published again.'], b.stdout, [featuresFile(c)])
  return head.join('\n') + `\n${handedTo(who)} publishes the map so the added features show.`
}
const featuresFile = (c: Ctx) => `${c.cfgDir}/${(c.cfg.features && c.cfg.features.file) || 'features.json'}`

const versionIn = (src: string) => (/export const VERSION = "([^"]+)"/.exec(src) || [])[1] || '0.0.0'
const newer = (a: string, b: string) => {
  const x = a.split('.').map(n => parseInt(n, 10) || 0), y = b.split('.').map(n => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}

/** The project's copy of the tool and the plugin's: an update waits when the plugin's is newer. */
async function toolVersions($: any, c: Ctx): Promise<{ project: string; plugin: string }> {
  const project = (await $.fs.exists(c.tool)) ? versionIn(await $.fs.read(c.tool)) : ''
  const plugin = versionIn(await $.fs.read(`${$.plugin.root}/tool/bind.mjs`))
  return { project, plugin }
}

/** /designs upgrade: replaces the project's tools/feature-bind with the plugin's copy, then tests and rebuilds. */
async function upgradeTool($: any): Promise<string> {
  const c = await context($)
  if (!c) return `No ${MARKER} here.`
  const v = await toolVersions($, c)
  if (!newer(v.plugin, v.project)) return `The project's tool is up to date (${v.project}).`
  const u = await $.process.run(['node', `${$.plugin.root}/tool/bind.mjs`, 'upgrade', c.root], { cwd: c.root, timeoutMs: 60000 })
  if (u.exitCode !== 0) return 'Upgrade failed: ' + (u.stderr || u.stdout).trim()
  const t = await $.process.run(['env', `FEATURE_MAP_CONFIG=${c.cfgPath}`, 'node', '--test', `${$.plugin.root}/tool/test/bind.test.mjs`], { cwd: c.root, timeoutMs: 180000 })
  const tests = (/# pass (\d+)[\s\S]*# fail (\d+)/.exec(t.stdout) || [])
  const b = await node($, c, ['build', c.cfgPath], 180000)
  $.ui.status(`designs: tool ${v.plugin}`)
  const head = [`[feature-map] Upgraded the project's feature-map tool from ${v.project} to ${v.plugin}:`, u.stdout.trim(), `Tests: ${tests[1] || '?'} passed, ${tests[2] || '?'} failed.`]
  // Failing (or unreadable) tests need the person; a clean upgrade only needs publishing.
  if (tests[2] !== '0') { ask($, c, head, b.stdout, 'Show me the failures before publishing. '); return `Tool upgraded ${v.project} → ${v.plugin}; tests need a look.` }
  const who = await handOff($, c, head, b.stdout, [])
  return `Tool upgraded ${v.project} → ${v.plugin}; tests pass; ${handedTo(who)} publishes.`
}

/** /designs init <Name> id=<design url>[,kind=html] ... : a feature map for this project. */
async function initProject($: any, args: string): Promise<string> {
  const m = /^\s*(?:"([^"]+)"|(\S+))\s*(.*)$/.exec(args)
  if (!m) return 'Usage: /designs init "<Product name>" <id>=<design url>[,kind=html] ...'
  const name = m[1] || m[2] || "", specs = (m[3] || "").split(/\s+/).filter(Boolean)
  if (!specs.length) return 'Name at least one design: /designs init "<Product name>" app=<design url>'
  const root: string = await $.session.root()
  const argv = ['node', `${$.plugin.root}/tool/bind.mjs`, 'init', 'feature-map', '--name', name]
  for (const sp of specs) argv.push('--canvas', sp)
  const r = await $.process.run(argv, { cwd: root, timeoutMs: 60000 })
  if (r.exitCode !== 0) return 'Could not set up: ' + (r.stderr || r.stdout).trim()
  const first = await sync($, 'first sync')
  submit($, {
    text: [
      '[feature-map] Set up a feature map for this project and pulled its designs:', r.stdout.trim(), first, '',
      'Now, following the feature-map skill: publish feature-map/dist/index.html as a new artifact with capabilities db, user (profile), sample and comments; write its URL into feature-map/product/project.json (url) and .feature-map.json (map); then draft the feature list from the project\'s spec into feature-map/product/features.json for me to review, and propose bindings with `bind.mjs inventory`.'
    ].join('\n')
  })
  return `Feature map set up for ${name}.`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'designs',
      description: 'Feature map: /designs (check now) · status · log · doctor · init "<Name>" id=<url> · fold · upgrade · reorganize · pause · resume'
    })
    try {
      const root: string = await $.session.root()
      if (await $.fs.exists(`${root}/${MARKER}`)) {
        const mk: Marker = JSON.parse(await $.fs.read(`${root}/${MARKER}`))
        const minutes = Math.max(1, Number(mk.every || 5))
        timer = $.clock.every(minutes * 60000, () => { if (!paused) void sync($, 'scheduled') })
        // Catch up on design changes made while Claude Code was closed, once the session has settled.
        $.clock.after(20000, () => { if (!paused) void sync($, 'session start') })
        $.ui.status(`designs: checking every ${minutes} min`)
        const c = await context($)
        if (c) {
          const v = await toolVersions($, c)
          if (v.project && newer(v.plugin, v.project)) $.ui.status(`designs: tool ${v.plugin} available, /designs upgrade`)
        }
      }
    } catch { /* no marker or unreadable: stay idle */ }
    return next(e)
  })

  on('command.run', { command: 'designs' }, async ($, e) => {
    const raw = String(e.args || '').trim()
    const [word, ...rest] = raw.split(/\s+/)
    const arg = (word || '').toLowerCase()
    if (arg === 'status') {
      const c = await context($).catch(() => null)
      const b = c ? await readBuilt($, c) : null
      const pub = c ? await knownPublished($, c) : ''
      const map = !b ? '' : b.buildId === pub ? `\nMap: build ${b.buildId}, published and checked.` : `\nMap: the latest build (${b.buildId}) is not confirmed on the map yet${pub ? `; the map was last checked as build ${pub}` : ''}.`
      return { text: (paused ? 'Paused. ' : '') + last + map + (via ? ` (listing read from the tool's ${via === 'record' ? 'typed record' : 'text, as a fallback'})` : '') }
    }
    if (arg === 'pause') { paused = true; $.ui.status('designs: paused'); return { text: 'Design checks paused for this session.' } }
    if (arg === 'resume') { paused = false; return { text: await sync($, 'resumed') } }
    if (arg === 'fold') return { text: await foldDecisions($) }
    if (arg === 'init') return { text: await initProject($, rest.join(' ')) }
    if (arg === 'upgrade') return { text: await upgradeTool($) }
    if (arg === 'log') return { text: await historyText($) }
    if (arg === 'reorganize') return { text: await reorganize($) }
    if (arg === 'doctor') return { text: await selfCheck($) }
    return { text: await sync($, 'asked') }
  })

  // An agent this mod started reports here, not in the chat. The main session hears back only when the agent
  // handed a call to the person or did not finish.
  on('agent.report', async ($, e, next) => {
    let tier = mine.get(e.agentId)
    if (tier) mine.delete(e.agentId)
    else {
      const t = String(e.subagentType || '').replace(/^feature-map:/, '') as Tier
      if (t in pending && pending[t] > 0) { pending[t]--; tier = t }
    }
    if (!tier) return next(e)
    const text = String(e.text || '').trim()
    const calls = callsIn(text)
    const time = await hhmm($)
    last = `${time} · the ${tier} agent ${e.status}: ${text.slice(0, 800) || '(no report)'}`
    if (e.status !== 'completed' || calls.length) {
      $.ui.status(e.status !== 'completed' ? `designs: ${tier} agent ${e.status} → Claude` : `designs: ${calls.length} call(s) need you → Claude`)
      submit($, {
        text: [`[feature-map] The ${tier} agent ${e.status === 'completed' ? 'finished and left calls for the person' : e.status}. Its report:`, text || '(none)', '',
          e.status === 'completed' ? 'Show me each call and ask what to do. Do not decide them yourself.' : 'Tell me what it did and did not do, then ask whether to publish the map.'].join('\n')
      })
    } else {
      $.ui.status(`designs: ${tier} agent done, checking the map…`)
      $.clock.after(1, () => { void (async () => { const c = await context($); if (c) await confirmPublish($, c) })().catch((err: any) => { last += ` Could not check the map: ${err && err.message}.`; $.ui.status('designs: map not checked, see /designs status') }) })
    }
    return { consumed: 'feature-map shows it in the status line and in /designs status' }
  })

  // Claude just published to one of the watched designs: check now rather than at the next round.
  on('tool.call', { tool: 'Artifact' }, async ($, e: any, next) => {
    const r = await next(e)
    try {
      const a = e.input || e
      if ((a.action || 'publish') === 'publish' && a.url && !r.isError && !r.deny) {
        const c = await context($)
        const url = String(a.url), hit = c && c.canvases.find(cv => cv.url === url || aliases.get(url) === cv.id || (cv.url && url.split('/').pop() === cv.url.split('/').pop()))
        if (hit && !paused) $.clock.after(1500, () => { void sync($, `${hit.title || hit.id} was just edited`) })
      }
    } catch { /* never in the way of the call itself */ }
    return r
  })

  on('session.end', async ($, e, next) => {
    if (timer) { timer.cancel(); timer = null }
    await dropLock($)
    return next(e)
  })
}
