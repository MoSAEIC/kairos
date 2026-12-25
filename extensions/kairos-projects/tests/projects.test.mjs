import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const script = fileURLToPath(new URL('../scripts/projects.mjs', import.meta.url))
const hook = fileURLToPath(new URL('../hooks/context.mjs', import.meta.url))
const made = []
after(() => made.forEach(path => rmSync(path, {recursive: true, force: true})))

const put = (path, text) => { mkdirSync(join(path, '..'), {recursive: true}); writeFileSync(path, text) }
const read = path => readFileSync(path, 'utf8')
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']})

function world({repo = true} = {}) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'kairos projects-')))
  made.push(root)
  const w = {root, home: join(root, 'home'), os: join(root, 'My OS'), app: join(root, 'My App')}
  w.config = join(w.home, '.claude')
  w.registry = join(w.config, 'kairos', 'projects.json')
  w.page = join(w.os, 'projects', 'my-app', 'my-app.md')
  w.index = join(w.os, 'projects', 'index.md')
  mkdirSync(w.config, {recursive: true})
  put(join(w.os, '.claude', 'personal-os.json'), '{"plugin":"personal-os"}\n')
  mkdirSync(join(w.os, 'projects'))
  mkdirSync(w.app)
  if (repo) git(w.app, 'init', '-q')
  put(join(w.home, '.claude.json'), JSON.stringify({projects: {[w.os]: {}, [w.app]: {}, [join(root, 'gone')]: {}}}))
  w.env = {...process.env, HOME: w.home, USERPROFILE: w.home}
  delete w.env.CLAUDE_CONFIG_DIR
  delete w.env.CC_AUTO_SHUTDOWN
  w.run = (args, cwd = w.app) => JSON.parse(spawnSync(process.execPath, [script, ...args], {cwd, env: w.env, encoding: 'utf8'}).stdout)
  w.start = (folder, input = '{}', env = {}) => spawnSync(process.execPath, [hook], {input, env: {...w.env, CLAUDE_PROJECT_DIR: folder, ...env}, encoding: 'utf8'})
  return w
}

test('preview changes nothing', () => {
  const w = world()
  const result = w.run(['add'])
  assert.equal(result.action, 'preview')
  assert.equal(result.personal_os, w.os)
  assert.equal(result.changes.length, 6)
  for (const path of [w.registry, w.page, w.index, join(w.app, 'daily-logs'), join(w.app, '.claude')]) assert.ok(!existsSync(path), path)
})

test('add makes the page, the index, the logs folder and the switch', () => {
  const w = world()
  const result = w.run(['add', '--overview', 'Sells $& tea.', '--next-action', 'Ship "v1"', '--priority', 'P2', '--yes'])
  assert.equal(result.action, 'added')
  assert.match(read(w.page), /^# My App$/m)
  assert.match(read(w.page), /## Overview\nSells \$& tea\.\n\n## Goals/)
  assert.match(read(w.page), /^next_action: "Ship \\"v1\\""$/m)
  assert.match(read(w.page), /^priority: P2$/m)
  assert.match(read(w.index), /\| \[My App\]\(my-app\/my-app\.md\) \| \[My App\]\(file:.*My%20App\)/)
  assert.ok(existsSync(join(w.app, 'daily-logs')))
  assert.equal(JSON.parse(read(join(w.app, '.claude', 'personal-os.json'))).kairos, 'project')
})

test('adding again changes nothing and makes no duplicate', () => {
  const w = world()
  w.run(['add', '--yes'])
  const before = [w.page, w.index, w.registry].map(read)
  assert.equal(w.run(['add', '--yes']).action, 'nothing_to_change')
  assert.deepEqual([w.page, w.index, w.registry].map(read), before)
})

test('works from a subfolder once added, and asks first when it was not', () => {
  const w = world()
  const sub = join(w.app, 'packages', 'one')
  mkdirSync(sub, {recursive: true})
  const asked = w.run(['add'], sub)
  assert.equal(asked.action, 'choose_folder')
  assert.deepEqual(asked.folders, [w.app, sub])
  w.run(['add', '--yes'])
  assert.equal(w.run(['add'], sub).action, 'nothing_to_change')
})

test('two projects in one repository are added and removed separately', () => {
  const w = world()
  const [a, b] = ['a', 'b'].map(name => join(w.app, name))
  for (const path of [a, b]) { mkdirSync(path); assert.equal(w.run(['add', '--project', path, '--yes']).action, 'added') }
  assert.equal(w.run(['remove', '--project', a, '--yes']).action, 'removed')
  assert.deepEqual(w.run(['list']).projects.map(p => [p.name, p.state]), [['b', 'ok']])
})

test('works without git', () => {
  const w = world({repo: false})
  assert.equal(w.run(['add', '--yes']).action, 'added')
})

test('git ignores the logs without touching .gitignore', () => {
  const w = world()
  w.run(['add', '--yes'])
  put(join(w.app, 'daily-logs', '2026-01-01-convo.md'), 'private')
  put(join(w.app, '.claude', 'state', 'x'), 'private')
  assert.equal(git(w.app, 'status', '--porcelain'), '')
  assert.ok(!existsSync(join(w.app, '.gitignore')))
})

test('git ignores the logs of a project inside a larger repository', () => {
  const w = world()
  const sub = join(w.app, 'pkg [x]')
  mkdirSync(sub)
  w.run(['add', '--project', sub, '--yes'])
  put(join(sub, 'daily-logs', '2026-01-01-convo.md'), 'private')
  assert.equal(git(w.app, 'status', '--porcelain'), '')
})

test('says so when git already tracks the logs folder', () => {
  const w = world()
  put(join(w.app, 'daily-logs', 'old.md'), 'x')
  git(w.app, 'add', '-A'); git(w.app, 'commit', '-qm', 'x')
  assert.match(w.run(['add']).notes.join(), /already tracks daily-logs/)
})

test('never overwrites an existing page or index', () => {
  const w = world()
  put(w.page, '# Mine\n\nkeep page\n')
  put(w.index, '# My list\n\nkeep index\n')
  assert.equal(w.run(['add', '--yes']).action, 'name_taken')
  assert.equal(read(w.page), '# Mine\n\nkeep page\n')
  assert.equal(w.run(['add', '--use-existing', '--yes']).action, 'added')
  assert.match(read(w.page), /^# Mine\n\nkeep page\n/)
  assert.match(read(w.index), /^# My list\n\nkeep index\n/)
})

test('edits outside the managed lines survive another project being added', () => {
  const w = world()
  w.run(['add', '--yes'])
  writeFileSync(w.index, `top\n${read(w.index)}bottom\n`)
  const other = join(w.root, 'other')
  mkdirSync(other)
  w.run(['add', '--project', other, '--yes'])
  assert.match(read(w.index), /^top\n[\s\S]*My App[\s\S]*other[\s\S]*bottom\n$/)
})

test('two folders cannot share one name', () => {
  const w = world()
  w.run(['add', '--yes'])
  const twin = join(w.root, 'x', 'My App')
  mkdirSync(twin, {recursive: true})
  assert.equal(w.run(['add', '--project', twin, '--yes']).action, 'name_taken')
  assert.equal(w.run(['add', '--project', twin, '--name', 'Other', '--yes']).action, 'added')
})

test('a moved project is removed and added again on the same page', () => {
  const w = world()
  w.run(['add', '--yes'])
  const moved = join(w.root, 'Moved')
  renameSync(w.app, moved)
  assert.equal(w.run(['list'], w.root).projects[0].state, 'folder_missing')
  assert.equal(w.run(['remove', '--name', 'My App', '--yes'], w.root).action, 'removed')
  assert.equal(w.run(['add', '--name', 'My App', '--use-existing', '--yes'], moved).action, 'added')
  assert.equal(read(w.page).match(/kairos-projects:start/g).length, 1)
  assert.match(read(w.page), /file:.*Moved\)/)
})

test('remove stops the logs and keeps the logs and the page, and add brings it back', () => {
  const w = world()
  w.run(['add', '--yes'])
  put(join(w.app, 'daily-logs', '2026-01-01-convo.md'), 'log')
  assert.equal(w.run(['remove']).action, 'preview')
  assert.ok(existsSync(join(w.app, '.claude', 'personal-os.json')))
  assert.equal(w.run(['remove', '--yes']).action, 'removed')
  assert.ok(!existsSync(join(w.app, '.claude', 'personal-os.json')))
  assert.equal(read(join(w.app, 'daily-logs', '2026-01-01-convo.md')), 'log')
  assert.match(read(w.page), /Removed from the index/)
  assert.match(read(w.index), /No projects added yet/)
  assert.equal(git(w.app, 'status', '--porcelain'), '')
  assert.equal(w.run(['add', '--yes']).action, 'added')
  assert.doesNotMatch(read(w.page), /Removed from the index/)
})

test('a folder with its own Personal OS is indexed and keeps its own switch', () => {
  const w = world()
  const own = '{"plugin":"personal-os","version":"0.4.7"}\n'
  put(join(w.app, '.claude', 'personal-os.json'), own)
  assert.equal(w.run(['add', '--os', w.os, '--yes']).action, 'added')
  assert.equal(w.run(['remove', '--yes']).action, 'removed')
  assert.equal(read(join(w.app, '.claude', 'personal-os.json')), own)
})

test('uses renamed folders', () => {
  const w = world()
  put(join(w.os, '.claude', 'folders.json'), '{"projects":"WORK"}')
  mkdirSync(join(w.os, 'WORK'))
  put(join(w.os, 'WORK', '_template.md'), '---\nstatus: active # note\nnext_action: ""\n---\n# T\n\n## Mine\n')
  put(join(w.app, '.claude', 'folders.json'), '{"daily-logs":"Journal"}')
  assert.equal(w.run(['add', '--yes']).action, 'added')
  assert.match(read(join(w.os, 'WORK', 'my-app', 'my-app.md')), /^status: active\n[\s\S]*# My App\n\n## Mine/m)
  assert.ok(existsSync(join(w.app, 'Journal')))
})

test('asks when there are two Personal OS folders, and when there are none', () => {
  const w = world()
  const second = join(w.root, 'OS2')
  put(join(second, '.claude', 'personal-os.json'), '{}')
  mkdirSync(join(second, 'projects'))
  put(join(w.home, '.claude.json'), JSON.stringify({projects: {[w.os]: {}, [second]: {}}}))
  assert.deepEqual(w.run(['add']).folders, [w.os, second])
  put(join(w.home, '.claude.json'), '{}')
  assert.equal(w.run(['add']).action, 'no_personal_os')
  assert.equal(w.run(['add', '--os', w.app]).action, 'refused')
})

test('refuses the home folder, and folders inside or around the Personal OS', () => {
  const w = world()
  assert.equal(w.run(['add', '--project', w.home]).action, 'refused')
  assert.equal(w.run(['add', '--project', w.root]).action, 'refused')
  assert.equal(w.run(['add', '--project', w.os]).action, 'refused')
  assert.equal(w.run(['add', '--project', join(w.os, 'projects')]).action, 'refused')
})

test('stops on an unreadable project list and leaves it alone', () => {
  const w = world()
  put(w.registry, '{broken')
  assert.equal(w.run(['add', '--yes']).action, 'failed')
  assert.equal(read(w.registry), '{broken')
  assert.ok(!existsSync(w.page))
  assert.match(w.start(w.app).stdout, /can't be read/)
})

test('rejects unknown options and values', () => {
  const w = world()
  assert.equal(w.run(['add', '--nope']).action, 'failed')
  assert.equal(w.run(['add', '--status', 'x\nevil: 1']).action, 'failed')
})

test('counts the past days that Personal OS would write up', () => {
  const w = world()
  const saved = join(w.config, 'projects', w.app.replace(/[^A-Za-z0-9]/g, '-'), 'a.jsonl')
  put(saved, '{"timestamp":"2026-01-01T12:00:00.000Z"}\n{"timestamp":"2026-01-02T12:00:00.000Z"}\n')
  assert.match(w.run(['add']).notes.join(), /2 past days/)
})

test('session start speaks only in added projects and their Personal OS', () => {
  const w = world()
  assert.equal(w.start(w.app).stdout, '')
  assert.equal(w.start(w.os).stdout, '')
  w.run(['add', '--yes'])
  assert.ok(w.start(w.app).stdout.includes(w.page))
  assert.match(w.start(w.os).stdout, /1 project lives outside/)
  assert.equal(w.start(w.root).stdout, '')
  assert.equal(w.start(w.app, '{}', {CC_AUTO_SHUTDOWN: '1'}).stdout, '')
})

test('session start loads facts that shutdown saved', () => {
  const w = world()
  w.run(['add', '--yes'])
  put(join(w.app, '.claude', 'memory', 'MEMORY.md'), '- likes tea')
  assert.match(w.start(w.app).stdout, /likes tea/)
  const linked = JSON.stringify({transcript_path: join(w.app, '.claude', 'x.jsonl')})
  assert.doesNotMatch(w.start(w.app, linked).stdout, /likes tea/)
})

test('a page that only mentions the folder is not taken over without asking', () => {
  const w = world()
  const text = `# Another project\n\nSee [notes](${pathToFileURL(w.app).href}).\n`
  put(w.page, text)
  assert.equal(w.run(['add', '--yes']).action, 'name_taken')
  assert.equal(read(w.page), text)
})

test('warns when two folders share one saved-conversation folder', () => {
  const w = world()
  const [a, b] = ['app-2.0', 'app-2-0'].map(name => join(w.root, name))
  mkdirSync(a); mkdirSync(b)
  assert.doesNotMatch(w.run(['add', '--project', a, '--yes']).notes.join(), /same place/)
  assert.match(w.run(['add', '--project', b, '--name', 'other']).notes.join(), /same place/)
})

test('leaves another Kairos add-on\'s lines alone', () => {
  const w = world()
  const theirs = '<!-- kairos-other:start -->\ntheirs\n<!-- kairos-other:end -->'
  put(w.index, `# Projects index\n\n${theirs}\n`)
  w.run(['add', '--yes'])
  assert.ok(read(w.index).includes(theirs))
  assert.match(read(w.index), /My App/)
})
