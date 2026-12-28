// Adds CXL's Personal OS only when no copy exists. Any copy, on or off, means nothing is installed.
// It uses Claude Code's own install command and never enables, disables or removes a plugin.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { check, claude, inspect, ownedByCXL, readList } from './personal-os.mjs'

const MARKETPLACE = 'cxl-personal-os-plugins'
const SOURCE = 'conversionxl/cxl-personal-os-plugins'

// Asks CXL's marketplaces on this computer what Personal OS is called now, so a rename there still installs.
function offered(markets) {
  for (const market of markets.filter(ownedByCXL)) {
    try {
      const root = market.installLocation
      const {name, plugins} = JSON.parse(readFileSync(join(root, '.claude-plugin/marketplace.json'), 'utf8'))
      const found = plugins.find(plugin => typeof plugin.source === 'string' && inspect(join(root, plugin.source)))
      if (found) return `${found.name}@${name}`
    } catch {}
  }
  return null
}

function setup(project, confirmed) {
  const rows = readList(project, ['plugin', 'list', '--json'])
  const before = check(project, rows)
  const stop = (action, next = before.next) => ({action, ...before, next})
  if (before.outcome !== 'absent') return stop('nothing_installed')
  if (before.folder.setup === 'starter_repo')
    return stop('nothing_installed', 'This folder already has Personal OS from a CXL starter repo. Leave it as it is.')
  // This add-on arriving from Customize > Plugins shows that account plugins reach this computer,
  // so a Personal OS added there would be listed too. Otherwise only the user can say.
  if (!confirmed && !rows.some(row => row.id === 'live-json-messages@synced'))
    return stop('ask_first', 'Ask: "Have you ever added Personal OS in Customize > Plugins?" ' +
      'If yes, fully quit and reopen Claude, then run setup again. If no, run this again with --confirmed-none.')

  const failed = (step, result) => ({...stop('failed', 'Personal OS was not added. Show the user this error.'),
    step, error: (result.stderr || result.stdout || String(result.error ?? '')).trim().slice(-600)})
  const known = readList(project, ['plugin', 'marketplace', 'list', '--json'])
  if (!Array.isArray(known)) return failed('marketplace list', {stderr: 'Could not read the marketplace list'})
  const existing = known.find(row => row.name === MARKETPLACE)
  if (existing && !ownedByCXL(existing))
    return failed('marketplace list', {stderr: `"${MARKETPLACE}" on this computer does not point to CXL's repository`})
  let id = offered(known)
  if (!id) {
    const added = claude(project, ['plugin', 'marketplace', 'add', SOURCE])
    if (added.status !== 0) return failed('marketplace add', added)
    id = offered(readList(project, ['plugin', 'marketplace', 'list', '--json']) ?? [])
    if (!id) return failed('marketplace add', {stderr: "CXL's marketplace was added, but Personal OS was not found in it. It may have changed."})
  }
  // Adding a marketplace can take a while, so look again right before installing.
  const again = check(project)
  if (again.outcome !== 'absent') return {action: 'nothing_installed', ...again}
  const installed = claude(project, ['plugin', 'install', id, '--scope', 'user'])
  if (installed.status !== 0) return failed('plugin install', installed)
  const after = check(project)
  return {action: after.outcome === 'reuse' ? 'installed' : 'needs_attention', ...after,
    ...(after.outcome === 'reuse' && {next: `Fully quit and reopen Claude, then run /${after.plugin}:setup in the folder you want to use.`})}
}

const args = process.argv.slice(2)
const project = resolve(args.includes('--project') ? args[args.indexOf('--project') + 1] : process.cwd())
const result = setup(project, args.includes('--confirmed-none'))
console.log(JSON.stringify(result, null, 2))
process.exitCode = result.outcome === 'reuse' ? 0 : 1
