// Prints the Personal OS check for this folder. Read-only.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { check } from './personal-os.mjs'

const args = process.argv.slice(2)
const option = name => args.includes(name) ? args[args.indexOf(name) + 1] : undefined
const project = resolve(option('--project') ?? process.cwd())
let rows
if (option('--list')) {
  try { rows = JSON.parse(readFileSync(option('--list'), 'utf8')) } catch { rows = null }
}
const result = check(project, rows)
if (result.outcome === 'absent') result.next = 'If you already added it in Customize > Plugins, fully quit and reopen Claude, then check again. ' +
  'Otherwise run /live-json-messages:setup, which adds one copy. Nothing was installed.'
console.log(JSON.stringify(result, null, 2))
process.exitCode = result.outcome === 'reuse' ? 0 : 1
