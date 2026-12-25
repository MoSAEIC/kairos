import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../scripts/setup.mjs', import.meta.url))
const SYNCED = 'personal-os@synced'
const LOCAL = 'personal-os@cxl-personal-os-plugins'
const ADD = 'plugin marketplace add conversionxl/cxl-personal-os-plugins'
const INSTALL = `plugin install ${LOCAL} --scope user`
const market = {name: 'cxl-personal-os-plugins', source: 'github', repo: 'conversionxl/cxl-personal-os-plugins', installLocation: 'COPY'}
const synced = {id: 'live-json-messages@synced', enabled: true, installPath: ''}

// A stand-in `claude` that records every command and keeps its plugin list in a file.
const stub = `#!${process.execPath}
const fs = require('fs'), path = require('path')
const file = path.join(__dirname, 'state.json'), state = JSON.parse(fs.readFileSync(file, 'utf8'))
const command = process.argv.slice(2).join(' ')
fs.appendFileSync(path.join(__dirname, 'log'), command + '\\n')
if (state.fail && command.startsWith(state.fail)) { console.error('stand-in failure'); process.exit(1) }
const row = (id, enabled) => ({id, enabled, version: '0.4.7', installPath: path.join(__dirname, 'copy')})
if (command === 'plugin list --json') console.log(JSON.stringify(state.rows))
else if (command === 'plugin marketplace list --json') console.log(JSON.stringify(state.markets).replaceAll('"COPY"', JSON.stringify(path.join(__dirname, 'copy'))))
else if (command === '${ADD}') { state.markets.push(${JSON.stringify(market)}); if (state.arrives) state.rows.push(row(state.arrives, true)) }
else if (command.startsWith('plugin install ')) state.rows.push(row(command.split(' ')[2], true))
else process.exit(9)
fs.writeFileSync(file, JSON.stringify(state))
`
const windows = process.platform === 'win32' && 'the stand-in needs a Unix shell'

function run(context, state, args = [], starter = false, name = 'personal-os') {
  const root = mkdtempSync(join(tmpdir(), 'set up-'))
  context.after(() => rmSync(root, {recursive: true, force: true}))
  mkdirSync(join(root, 'copy/.claude-plugin'), {recursive: true})
  mkdirSync(join(root, 'project/.claude/hooks'), {recursive: true})
  if (starter) writeFileSync(join(root, 'project/.claude/hooks/auto-shutdown.sh'), '')
  writeFileSync(join(root, 'copy/.claude-plugin/plugin.json'),
    JSON.stringify({name, repository: 'https://github.com/conversionxl/cxl-personal-os-plugins'}))
  writeFileSync(join(root, 'copy/.claude-plugin/marketplace.json'), JSON.stringify({name: market.name, plugins: [{name, source: './'}]}))
  for (const [file, text] of [['hooks/gate.sh', `[ -f "$dir/.claude/${name}.json" ] || exit 0\n`], ['hooks/lib-folders.sh', ''],
    ['hooks/auto-shutdown.sh', ''], ['template/projects/_template.md', '']]) {
    if (state.changed) continue
    mkdirSync(join(root, 'copy', file, '..'), {recursive: true})
    writeFileSync(join(root, 'copy', file), text)
  }
  const rows = (state.rows ?? []).map(row => ({version: '0.4.7', installPath: join(root, 'copy'), ...row}))
  writeFileSync(join(root, 'state.json'), JSON.stringify({markets: [], ...state, rows}))
  writeFileSync(join(root, 'claude'), stub)
  chmodSync(join(root, 'claude'), 0o755)
  const result = spawnSync(process.execPath, [script, '--project', join(root, 'project'), ...args],
    {encoding: 'utf8', env: {...process.env, CLAUDE_CODE_EXECPATH: join(root, 'claude')}})
  const log = existsSync(join(root, 'log')) ? readFileSync(join(root, 'log'), 'utf8').trim().split('\n') : []
  return {...JSON.parse(result.stdout), exit: result.status, changes: log.filter(line => !line.endsWith('--json'))}
}

test('no copy: adds the marketplace, then installs once', {skip: windows}, context => {
  const result = run(context, {rows: [synced]})
  assert.equal(result.action, 'installed')
  assert.equal(result.exit, 0)
  assert.deepEqual(result.changes, [ADD, INSTALL])
})
test('no copy, marketplace already there: only installs', {skip: windows}, context =>
  assert.deepEqual(run(context, {rows: [synced], markets: [market]}).changes, [INSTALL]))
test('no copy, account plugins not visible: asks first', {skip: windows}, context => {
  const result = run(context, {})
  assert.equal(result.action, 'ask_first')
  assert.deepEqual(result.changes, [])
})
test('installs after the user says they never added it', {skip: windows}, context =>
  assert.equal(run(context, {}, ['--confirmed-none']).action, 'installed'))

for (const [name, rows] of [
  ['synced copy on', [{id: SYNCED, enabled: true}]],
  ['local copy on', [{id: LOCAL, enabled: true}]],
  ['synced copy off', [{id: SYNCED, enabled: false}]],
  ['local copy off', [{id: LOCAL, enabled: false}]],
  ['two copies', [{id: SYNCED, enabled: true}, {id: LOCAL, enabled: true}]],
  ['copy from somewhere else', [{id: 'personal-os@somewhere', enabled: true}]],
  ['copy for another folder', [{id: LOCAL, enabled: true, projectPath: '/elsewhere'}]]
]) test(name + ': changes nothing, even when told there is none', {skip: windows}, context => {
  const result = run(context, {rows: [synced, ...rows]}, ['--confirmed-none'])
  assert.equal(result.action, 'nothing_installed')
  assert.deepEqual(result.changes, [])
})
test('starter-repo folder: changes nothing', {skip: windows}, context =>
  assert.deepEqual(run(context, {rows: [synced]}, ['--confirmed-none'], true).changes, []))
test('unreadable plugin list: changes nothing', {skip: windows}, context =>
  assert.deepEqual(run(context, {fail: 'plugin list'}, ['--confirmed-none']).changes, []))
test('a look-alike marketplace name: stops', {skip: windows}, context => {
  const result = run(context, {rows: [synced], markets: [{...market, repo: 'someone/else'}]})
  assert.equal(result.action, 'failed')
  assert.deepEqual(result.changes, [])
})
test('a copy that appears during setup: does not install another', {skip: windows}, context => {
  const result = run(context, {rows: [synced], arrives: SYNCED})
  assert.equal(result.action, 'nothing_installed')
  assert.deepEqual(result.changes, [ADD])
})
test('a failed download is reported', {skip: windows}, context => {
  const result = run(context, {rows: [synced], fail: 'plugin marketplace add'})
  assert.equal(result.action, 'failed')
  assert.match(result.error, /stand-in failure/)
})
test('installs Personal OS under a new name, and gives its new setup command', {skip: windows}, context => {
  const result = run(context, {rows: [synced]}, [], false, 'growth-os')
  assert.equal(result.action, 'installed')
  assert.deepEqual(result.changes, [ADD, 'plugin install growth-os@cxl-personal-os-plugins --scope user'])
  assert.match(result.next, /\/growth-os:setup/)
})
test('a renamed copy is already there: changes nothing', {skip: windows}, context =>
  assert.deepEqual(run(context, {rows: [synced, {id: 'growth-os@synced', enabled: true}]}, ['--confirmed-none'], false, 'growth-os').changes, []))
test('Personal OS is no longer in the marketplace: installs nothing', {skip: windows}, context => {
  const result = run(context, {rows: [synced], changed: true})
  assert.equal(result.action, 'failed')
  assert.deepEqual(result.changes, [ADD])
})
