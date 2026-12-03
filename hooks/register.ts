import type { Register } from 'claude-code'
import { listingFrom, savedFrom, docsFrom, FormatError } from './live'

// feature-map: keeps a project's feature map in step with its designs in Claude.
//
// A project opts in with `.feature-map.json` at its root (written by `/designs init`):
//   { "config": "feature-map/feature-bind.config.json", "map": "<feature map artifact URL>",
//     "tool": "tools/feature-bind/bind.mjs", "every": 5 }
// At session start (to catch up) and every `every` minutes the mod lists each design's files with the Artifact tool and lets the
// project's own tool compare them with the local copies. Nothing changed: only the status line
// moves, with no model call and nothing in the chat. Boards changed: it pulls them (the tool keeps
// the replaced copy for before/after), records the sync, rebuilds, and hands Claude one prompt to
// review and publish. Fixes a product manager accepted in the map are applied the same way.
// The designs in Claude are only read, never written.

type Canvas = { id: string; title?: string; url?: string; dir: string; artifact?: { root?: string } }
type Marker = { config: string; map?: string; tool?: string; every?: number }
type Live = Record<string, { version: string; files: Record<string, string> }>
type Ctx = { root: string; mk: Marker; cfgPath: string; cfgDir: string; cfg: any; tool: string; pullDir: string; canvases: Canvas[] }

const MARKER = '.feature-map.json'
let timer: { cancel: () => void } | null = null
let running = false
let paused = false
let last = 'Not checked yet in this session.'
let via = ''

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
  return { root, mk, cfgPath, cfgDir, cfg, tool: `${root}/${mk.tool || 'tools/feature-bind/bind.mjs'}`, pullDir: `${cfgDir}/.pull`, canvases: (cfg.canvases || []).filter((c: Canvas) => c.url) }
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

function ask($: any, c: Ctx, head: string[], build: string, extra = '') {
  const lines = build.split('\n')
  const drift = lines.filter(l => /^\s+[✗!~◦]/.test(l))
  const changes = lines.filter(l => /^\s+[+−]\s/.test(l))
  const affected = lines.filter(l => /^\s+·\s/.test(l))
  const files = (/publish files: (.+)$/m.exec(build) || [])[1] || '{}'
  const dir = c.mk.config.replace(/[^/]+$/, '')
  void $.prompt.submit({
    text: [
      ...head, '', lines[0] || '',
      ...(affected.length ? ['Features affected (feature ids):', ...affected] : []),
      ...(changes.length ? ['Element changes:', ...changes.slice(0, 40)] : []),
      ...(drift.length ? ['Binding problems and offered fixes:', ...drift] : ['No binding problems.']),
      '',
      `${extra}Read each changed file in full, publish ${dir}dist/index.html to ${c.mk.map || 'the feature map'} with files ${files} keeping its stored capabilities, and tell me what changed, by feature name. Never write to the designs.`
    ].join('\n')
  })
}

/** Accepted fixes waiting in heal.json and the map's database: apply them and rebuild. */
async function applyAcceptedFixes($: any, c: Ctx, alsoHead: string[] = []): Promise<string | null> {
  if (!(await $.fs.exists(`${c.cfgDir}/heal.json`))) return null
  const offered: { key: string }[] = JSON.parse(await $.fs.read(`${c.cfgDir}/heal.json`))
  const accepted = await readCollection($, c, 'pmHeal')
  const keys = offered.map(x => x.key).filter(k => accepted[k] && accepted[k].accepted)
  if (!keys.length) return null
  const h = await node($, c, ['heal', c.cfgPath, '--accept', keys.join(',')])
  const b = await node($, c, ['build', c.cfgPath], 180000)
  ask($, c, ['[feature-map] Fixes accepted in the map were applied to the binding rules:', h.stdout.trim(), ...alsoHead], b.stdout)
  return `${keys.length} accepted fix(es) applied; waiting for Claude to publish.`
}

type Folded = { lines: string[]; added: number }
const PM_CALLS = ['pmFeatures', 'pmSuggestions', 'pmDecisions', 'pmFlows', 'pmVariants']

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
  if (/nothing to fold/.test(f.stdout)) return null
  const lines = f.stdout.split('\n').filter((l: string) => /^\s{2}\S/.test(l)).map((l: string) => l.trim())
  return { lines, added: lines.filter((l: string) => /^add\s/.test(l)).length }
}
const foldHead = (f: Folded) => ["The product manager's calls in the map were written into the project's files (review them with git diff):", ...f.lines.map(l => '- ' + l)]

async function sync($: any, reason: string): Promise<string> {
  if (running) return 'A design check is already running.'
  running = true
  try {
    const c = await context($)
    if (!c) return `No ${MARKER} here: this project has no feature map. /designs init sets one up.`
    const pulled: { canvas: Canvas; path: string }[] = []
    const seen = new Set<string>()
    // A new board's own stylesheets and scripts only show up once the board is in place, so look again.
    for (let round = 0; round < 3; round++) {
      const live: Live = {}
      for (const cv of c.canvases) {
        const r = await $.tool.call({ tool: 'Artifact', action: 'list', scope: 'files', url: cv.url })
        if (r.deny || r.isError) throw new Error(`could not list ${cv.title || cv.id}: ${r.deny || r.text || 'no answer'}`)
        const l = listingFrom(r, (cv.artifact && cv.artifact.root) || '')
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
        const m = /^\s+(pull|new)\s+(.+)$/.exec(line)
        if (m && cur) todo.push({ canvas: cur, path: (m[2] || "").trim() })
      }
      if (!todo.length) break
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
    // The product manager's calls reach the files at session start and with every design change.
    let folded: Folded | null = null, foldNote = ''
    if (reason === 'session start' || pulled.length) {
      try { folded = await foldInto($, c) } catch (err: any) { foldNote = ` Could not fold the product manager's calls: ${err && err.message ? err.message : err}.` }
    }
    if (!pulled.length) {
      const fixed = await applyAcceptedFixes($, c, folded ? foldHead(folded) : [])
      if (!fixed && folded) {
        const b = await node($, c, ['build', c.cfgPath], 180000)
        if (folded.added) ask($, c, ['[feature-map] ' + foldHead(folded)[0], ...foldHead(folded).slice(1), 'Accepted additions show as features only once the map is published again.'], b.stdout)
      }
      const foldText = folded ? ` Folded ${folded.lines.length} of the product manager's call(s) into the files${folded.added ? '; waiting for Claude to publish the added feature(s)' : '; the map already shows them'}.` : ''
      last = (fixed || `Designs in step at ${time} (${reason}).`) + foldText + foldNote
      $.ui.status(fixed ? 'designs: fixes applied → Claude' : folded && folded.added ? 'designs: calls folded → Claude' : `designs ✓ ${time}` + (folded ? ` · ${folded.lines.length} call(s) folded` : ''))
      return last
    }
    await node($, c, ['status', c.cfgPath, '--live', `${c.pullDir}/live.json`, '--record', '--force'], 60000)
    const b = await node($, c, ['build', c.cfgPath], 180000)
    last = `${pulled.length} design file(s) changed at ${time}; pulled and rebuilt, waiting for Claude to publish.` + (folded ? ` Folded ${folded.lines.length} of the product manager's call(s) too.` : '') + foldNote
    $.ui.status(`designs: ${pulled.length} changed → Claude`)
    const byCanvas = c.canvases.map(cv => {
      const own = pulled.filter(t => t.canvas.id === cv.id).map(t => t.path)
      return own.length ? `- ${cv.title || cv.id}: ${own.join(', ')}` : ''
    }).filter(Boolean)
    ask($, c, ['[feature-map] The designs changed in Claude. The mod pulled these files into the local copies (the previous copies are kept for before/after), recorded the sync and rebuilt the map:', ...byCanvas, ...(folded ? foldHead(folded) : [])], b.stdout,
      'Fix or flag any lost binding: an offered fix can be applied with `bind.mjs heal --accept <key>`. ')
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
  if (folded.added) ask($, c, ['[feature-map] ' + head[0], ...head.slice(1), 'Accepted additions show as features only once the map is published again.'], b.stdout)
  return head.join('\n') + (folded.added ? '\nClaude will publish the map so the added features show.' : '\nThe map already shows these calls: nothing to publish.')
}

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
  const t = await $.process.run(['node', '--test', c.tool.replace(/bind\.mjs$/, 'test/bind.test.mjs')], { cwd: c.root, timeoutMs: 120000 })
  const tests = (/# pass (\d+)[\s\S]*# fail (\d+)/.exec(t.stdout) || [])
  const b = await node($, c, ['build', c.cfgPath], 180000)
  $.ui.status(`designs: tool ${v.plugin}`)
  ask($, c, [`[feature-map] Upgraded the project's feature-map tool from ${v.project} to ${v.plugin}:`, u.stdout.trim(),
    `Tests: ${tests[1] || '?'} passed, ${tests[2] || '?'} failed.`], b.stdout,
    'If any test failed, show me the failures before publishing. ')
  return `Tool upgraded ${v.project} → ${v.plugin}.`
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
  void $.prompt.submit({
    text: [
      '[feature-map] Set up a feature map for this project and pulled its designs:', r.stdout.trim(), first, '',
      'Now, following the feature-map skill: publish feature-map/dist/index.html as a new artifact with capabilities db, user (profile), sample and comments; write its URL into feature-map/project.js (url) and .feature-map.json (map); then draft the feature list from the project\'s spec into feature-map/features.json for me to review, and propose bindings with `bind.mjs inventory`.'
    ].join('\n')
  })
  return `Feature map set up for ${name}.`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'designs',
      description: 'Feature map: /designs (check now) · status · init "<Name>" id=<url> · fold · upgrade · pause · resume'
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
    if (arg === 'status') return { text: (paused ? 'Paused. ' : '') + last + (via ? ` (listing read from the tool's ${via === 'record' ? 'typed record' : 'text, as a fallback'})` : '') }
    if (arg === 'pause') { paused = true; $.ui.status('designs: paused'); return { text: 'Design checks paused for this session.' } }
    if (arg === 'resume') { paused = false; return { text: await sync($, 'resumed') } }
    if (arg === 'fold') return { text: await foldDecisions($) }
    if (arg === 'init') return { text: await initProject($, rest.join(' ')) }
    if (arg === 'upgrade') return { text: await upgradeTool($) }
    return { text: await sync($, 'asked') }
  })

  on('session.end', async ($, e, next) => {
    if (timer) { timer.cancel(); timer = null }
    return next(e)
  })
}
