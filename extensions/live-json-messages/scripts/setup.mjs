// Adds CXL's Personal OS only when no copy exists. Any copy, on or off, means nothing is installed.
// It uses Claude Code's own install command and never enables, disables or removes a plugin.
import { resolve } from 'node:path'
import { LOCAL, check, claude, readList } from './preflight.mjs'

const MARKETPLACE = 'cxl-personal-os-plugins'
const SOURCE = 'conversionxl/cxl-personal-os-plugins'
const fromCXL = row => row.repo === SOURCE ||
  /^(https:\/\/|git@)github\.com[/:]conversionxl\/cxl-personal-os-plugins(\.git)?\/?$/.test(row.url ?? '')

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
  if (existing && !fromCXL(existing))
    return failed('marketplace list', {stderr: `"${MARKETPLACE}" on this computer does not point to CXL's repository`})
  if (!existing) {
    const added = claude(project, ['plugin', 'marketplace', 'add', SOURCE])
    if (added.status !== 0) return failed('marketplace add', added)
  }
  // Adding a marketplace can take a while, so look again right before installing.
  const again = check(project)
  if (again.outcome !== 'absent') return {action: 'nothing_installed', ...again}
  const installed = claude(project, ['plugin', 'install', LOCAL, '--scope', 'user'])
  if (installed.status !== 0) return failed('plugin install', installed)
  const after = check(project)
  return {action: after.outcome === 'reuse' ? 'installed' : 'needs_attention', ...after,
    ...(after.outcome === 'reuse' && {next: 'Fully quit and reopen Claude, then run /personal-os:setup in the folder you want to use.'})}
}

const args = process.argv.slice(2)
const project = resolve(args.includes('--project') ? args[args.indexOf('--project') + 1] : process.cwd())
const result = setup(project, args.includes('--confirmed-none'))
console.log(JSON.stringify(result, null, 2))
process.exitCode = result.outcome === 'reuse' ? 0 : 1
