import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../scripts/preflight.mjs', import.meta.url))
const SYNCED = 'personal-os@synced'
const LOCAL = 'personal-os@cxl-personal-os-plugins'
const CXL = 'https://github.com/conversionxl/cxl-personal-os-plugins'

// The files that make Personal OS work, whatever it is called.
function shape(copy, name) {
  for (const [file, text] of [['hooks/gate.sh', `[ -f "$dir/.claude/${name}.json" ] || exit 0\n[ -f "$dir/.claude/hooks/auto-shutdown.sh" ] && exit 0\n`],
    ['hooks/lib-folders.sh', ''], ['hooks/auto-shutdown.sh', ''], ['template/projects/_template.md', '']]) {
    mkdirSync(join(copy, file, '..'), {recursive: true})
    writeFileSync(join(copy, file), text)
  }
}

function run(context, rows, {files = [], repository = CXL, renamed} = {}) {
  const root = mkdtempSync(join(tmpdir(), 'preflight-'))
  context.after(() => rmSync(root, {recursive: true, force: true}))
  const project = join(root, 'project')
  const copy = join(root, 'copy')
  mkdirSync(project)
  mkdirSync(join(copy, '.claude-plugin'), {recursive: true})
  writeFileSync(join(copy, '.claude-plugin/plugin.json'), JSON.stringify({name: renamed ?? 'personal-os', repository}))
  if (renamed) shape(copy, renamed)
  for (const file of files) {
    mkdirSync(join(project, file, '..'), {recursive: true})
    writeFileSync(join(project, file), '{}')
  }
  const list = join(root, 'list.json')
  const filled = Array.isArray(rows) ? rows.map(row => ({version: '0.4.7', installPath: copy, ...row,
    ...(row.projectPath === 'HERE' ? {projectPath: project} : {})})) : rows
  writeFileSync(list, typeof filled === 'string' ? filled : JSON.stringify(filled))
  const before = readdirSync(root, {recursive: true}).sort()
  const result = spawnSync(process.execPath, [script, '--list', list, '--project', project], {encoding: 'utf8'})
  assert.deepEqual(readdirSync(root, {recursive: true}).sort(), before, 'the check wrote a file')
  const output = JSON.parse(result.stdout)
  assert.equal(result.status, output.outcome === 'reuse' ? 0 : 1)
  return output
}
const on = (id, more) => ({id, scope: id === SYNCED ? 'synced' : 'user', enabled: true, ...more})
const off = id => ({...on(id), enabled: false})
const other = {id: 'content-engine@synced', enabled: true}

for (const [name, rows, outcome] of [
  ['one synced copy', [on(SYNCED), other], 'reuse'],
  ['one local copy', [on(LOCAL), other], 'reuse'],
  ['a newer version', [on(SYNCED, {version: '0.5.0'})], 'reuse'],
  ['one on, one off', [on(SYNCED), off(LOCAL)], 'reuse'],
  ['same copy at two scopes', [on(LOCAL), on(LOCAL, {scope: 'project', projectPath: 'HERE'})], 'reuse'],
  ['synced copy off', [off(SYNCED)], 'enable_existing'],
  ['local copy off', [off(LOCAL)], 'enable_existing'],
  ['both off', [off(SYNCED), off(LOCAL)], 'enable_existing'],
  ['both on', [on(SYNCED), on(LOCAL)], 'duplicate'],
  ['official and unrecognized copies on', [on(LOCAL), on('personal-os@somewhere')], 'duplicate'],
  ['not installed', [other], 'absent'],
  ['no plugins', [], 'absent'],
  ['unreadable list', 'not json', 'unknown'],
  ['wrong list shape', {plugins: []}, 'unknown'],
  ['unrecognized source', [on('personal-os@somewhere')], 'unknown'],
  ['old version', [on(LOCAL, {version: '0.4.6'})], 'unknown'],
  ['no clear version', [on(SYNCED, {version: 'unknown'})], 'unknown'],
  ['did not load', [on(LOCAL, {errors: ['broken']})], 'unknown'],
  ['only in another folder', [on(LOCAL, {scope: 'project', projectPath: '/elsewhere'})], 'unknown']
]) test(name + ' is ' + outcome, context => assert.equal(run(context, rows).outcome, outcome))

test('a copy that is not from CXL is unknown', context =>
  assert.equal(run(context, [on(SYNCED)], {repository: 'https://github.com/someone/else'}).outcome, 'unknown'))
for (const [files, setup] of [[[], 'none'], [['.claude/personal-os.json'], 'plugin'],
  [['.claude/hooks/auto-shutdown.sh'], 'starter_repo'],
  [['.claude/personal-os.json', '.claude/hooks/auto-shutdown.sh'], 'starter_repo']])
  test(`folder setup is separate from install: ${files.join(' and ') || 'empty folder'}`, context => {
    assert.equal(run(context, [on(SYNCED)], {files}).folder.setup, setup)
    assert.equal(run(context, [], {files}).folder.setup, setup)
  })

for (const [name, rows, outcome] of [
  ['on', [on('growth-os@synced', {version: '0.1.0'})], 'reuse'],
  ['off', [off('growth-os@synced')], 'enable_existing'],
  ['two copies on', [on('growth-os@synced'), on('growth-os@cxl-personal-os-plugins')], 'duplicate'],
  ['from an unknown place', [on('growth-os@somewhere')], 'unknown']
]) test(`a renamed Personal OS, ${name}, is ${outcome}`, context => assert.equal(run(context, rows, {renamed: 'growth-os'}).outcome, outcome))
test('a renamed Personal OS is called by its new name and its own switch is read', context => {
  const result = run(context, [on('growth-os@synced')], {renamed: 'growth-os', files: ['.claude/growth-os.json']})
  assert.equal(result.plugin, 'growth-os')
  assert.equal(result.folder.setup, 'plugin')
})
