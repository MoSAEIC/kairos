// Read-only check: which copy of CXL's Personal OS is here, and what should the user do?
// It never installs, enables, disables or removes anything.
// Edit this file in shared/, then run: node scripts/copy-shared.mjs. Each add-on carries its own copy,
// because an installed add-on cannot read files outside its folder.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'

// The name used today. A copy under any other name is recognized by how it works.
const NAME = 'personal-os'
const MARKETPLACE = 'cxl-personal-os-plugins'
const PARTS = ['hooks/gate.sh', 'hooks/lib-folders.sh', 'hooks/auto-shutdown.sh', 'template/projects/_template.md']
const MINIMUM = [0, 4, 7]

const next = {
  reuse: 'Keep this copy. Do not install Personal OS again.',
  enable_existing: 'Turn on the copy you already have. Do not install another one.',
  duplicate: 'Stop. Keep one copy: CXL recommends the synced one from Customize > Plugins. ' +
    'See "Troubleshooting: a local copy and a synced copy" in the CXL README. Nothing was removed.',
  absent: 'If you already added it in Customize > Plugins, fully quit and reopen Claude, then check again. ' +
    'Otherwise install Personal OS from https://github.com/conversionxl/cxl-personal-os-plugins. Nothing was installed.',
  unknown: 'Do not install anything. Ask for help in the CXL community and share this result.'
}

export const real = path => { try { return realpathSync.native(path) } catch { return resolve(path) } }
const supported = version => {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '')
  if (!match) return false
  const difference = MINIMUM.map((part, i) => Number(match[i + 1]) - part).find(part => part !== 0)
  return difference === undefined || difference > 0
}
// Reads the plugin's own files: its name, and which files switch its hooks on or keep them off in a folder.
export function inspect(root) {
  try {
    const manifest = JSON.parse(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8'))
    if (!PARTS.every(part => existsSync(join(root, part)))) return null
    const gate = readFileSync(join(root, 'hooks/gate.sh'), 'utf8')
    const on = gate.match(/^\[ -f "\$dir\/(\.claude\/[\w.-]+\.json)" \] \|\| exit 0\s*$/m)?.[1]
    const off = gate.match(/^\[ -f "\$dir\/(\.claude\/[\w./-]+)" \] && exit 0\s*$/m)?.[1]
    return on && manifest.name ? {root, name: manifest.name, version: manifest.version ?? '', on, off} : null
  } catch {
    return null
  }
}
const nameOf = id => id.slice(0, id.lastIndexOf('@'))
const isPersonalOS = row => nameOf(row.id) === NAME || Boolean(row.installPath && inspect(row.installPath))
export const ownedByCXL = market => /^conversionxl\//.test(market.repo ?? '') ||
  /^(https:\/\/|git@)github\.com[/:]conversionxl\//.test(market.url ?? '')
function fromCXL(row) {
  try {
    const manifest = JSON.parse(readFileSync(join(row.installPath, '.claude-plugin/plugin.json'), 'utf8'))
    return manifest.name === nameOf(row.id) &&
      /^(git\+)?https:\/\/github\.com\/conversionxl\//.test(String(manifest.repository?.url ?? manifest.repository))
  } catch {
    return false
  }
}

// What this folder uses, which is separate from what is installed in Claude.
export function folder(project, plugin) {
  const marker = existsSync(join(project, plugin?.on ?? '.claude/personal-os.json'))
  const legacy = existsSync(join(project, plugin?.off ?? '.claude/hooks/auto-shutdown.sh'))
  if (legacy) return {setup: 'starter_repo', note: 'This folder runs its own hooks. The plugin keeps its daily-log hooks off here.'}
  if (marker) return {setup: 'plugin', note: 'This folder is already set up.'}
  return {setup: 'none', note: 'Installed or not, Personal OS is not set up in this folder. Setup is a separate step.'}
}

export function classify(rows, project, markets = () => null) {
  if (!Array.isArray(rows) || !rows.every(row => typeof row?.id === 'string')) return {outcome: 'unknown', reason: 'Unreadable plugin list'}
  const all = rows.filter(isPersonalOS)
  const here = all.filter(row => !row.projectPath || real(row.projectPath) === real(project))
  // One id listed at two scopes is still one copy.
  const copies = [...new Set(here.map(row => row.id))]
  const enabled = copies.filter(id => here.some(row => row.id === id && row.enabled === true))
  if (enabled.length > 1) return {outcome: 'duplicate', copies, enabled}
  const known = id => {
    const market = id.slice(id.lastIndexOf('@') + 1)
    return market === 'synced' || market === MARKETPLACE || Boolean(markets()?.some(row => row.name === market && ownedByCXL(row)))
  }
  if (!copies.every(known))
    return {outcome: 'unknown', reason: 'A Personal OS copy comes from an unrecognized place', copies, enabled}
  if (!copies.length) return all.length
    ? {outcome: 'unknown', reason: 'Personal OS is installed only for another folder', copies, enabled}
    : {outcome: 'absent', copies, enabled}
  if (!enabled.length) return {outcome: 'enable_existing', copies, enabled}
  const row = here.find(item => item.id === enabled[0] && item.enabled === true)
  if (row.errors?.length) return {outcome: 'unknown', reason: 'Personal OS is on but did not load', copies, enabled}
  if (!fromCXL(row)) return {outcome: 'unknown', reason: 'Could not confirm this copy came from CXL', copies, enabled}
  // The minimum applies to the name it had then. Under a new name, working the same way is what counts.
  if (nameOf(row.id) === NAME && !supported(row.version)) return {outcome: 'unknown', reason: 'Personal OS is older than 0.4.7 or has no clear version', copies, enabled}
  return {outcome: 'reuse', copies, enabled}
}

// The desktop app does not put `claude` on the PATH, but tells sessions where its own copy is.
export function claude(project, args) {
  const own = process.env.CLAUDE_CODE_EXECPATH
  const options = {cwd: project, encoding: 'utf8', timeout: 180000}
  return own && existsSync(own)
    ? spawnSync(own, args, options)
    : spawnSync(['claude', ...args].join(' '), {...options, shell: true})
}
export function readList(project, args) {
  const result = claude(project, args)
  if (result.status !== 0) return null
  try { return JSON.parse(result.stdout) } catch { return null }
}
export function check(project, rows = readList(project, ['plugin', 'list', '--json'])) {
  let list
  const markets = () => list ??= readList(project, ['plugin', 'marketplace', 'list', '--json'])
  const result = classify(rows, project, markets)
  const row = Array.isArray(rows) ? rows.find(row => result.copies?.includes(row.id) && row.installPath) : undefined
  const plugin = row && inspect(row.installPath)
  return {...result, ...(plugin && {plugin: plugin.name}), next: next[result.outcome], folder: folder(project, plugin)}
}
