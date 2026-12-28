// Installs CXL's real plugins and every Kairos add-on in a throwaway profile, then removes the add-ons.
// CXL's files and start-up messages must be the same throughout. Set KAIROS_TEST_CXL to a folder holding
// CXL's repositories as personal-os, marketing-brain, campaign-engine and content-engine.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const cxl = process.env.KAIROS_TEST_CXL
const repo = fileURLToPath(new URL('..', import.meta.url))
const MODULES = ['marketing-brain', 'campaign-engine', 'content-engine']

test('CXL works the same before, with and after the add-ons', {skip: !cxl && 'KAIROS_TEST_CXL is not set'}, () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'beside cxl-')))
  after(() => rmSync(root, {recursive: true, force: true}))
  const os = join(root, 'My OS'), app = join(root, 'client')
  const env = {...process.env, HOME: root, CLAUDE_CONFIG_DIR: join(root, 'profile'),
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid'}
  delete env.CC_AUTO_SHUTDOWN
  for (const folder of [os, app, env.CLAUDE_CONFIG_DIR]) mkdirSync(folder)
  const run = (command, args, more = {}) => execFileSync(command, args, {env, encoding: 'utf8', input: '{}', stdio: ['pipe', 'pipe', 'pipe'], ...more})
  const claude = (...args) => run('claude', ['plugin', ...args])
  const installed = () => JSON.parse(claude('list', '--json'))
  const pathOf = name => installed().find(row => row.id.startsWith(`${name}@`)).installPath
  const marketOf = folder => JSON.parse(readFileSync(join(folder, '.claude-plugin/marketplace.json'), 'utf8')).name
  const hash = folder => {
    const sum = createHash('sha256')
    for (const entry of readdirSync(folder, {recursive: true, withFileTypes: true}).filter(e => e.isFile())
      .map(e => join(e.parentPath, e.name)).filter(path => !/[\\/]\.(git|in_use)[\\/]/.test(path.slice(folder.length))).sort())
      sum.update(entry.slice(folder.length)).update(readFileSync(entry))
    return sum.digest('hex')
  }

  for (const name of ['personal-os', ...MODULES]) {
    claude('marketplace', 'add', join(cxl, name))
    claude('install', `${name}@${marketOf(join(cxl, name))}`)
  }
  const plugin = pathOf('personal-os')
  // This script can end with a non-zero code after it succeeds, so the marker it writes is what counts.
  spawnSync('bash', [join(plugin, 'scripts/setup.sh'), os], {env})
  assert.ok(existsSync(join(os, '.claude/personal-os.json')), 'Personal OS did not set up its folder')
  const start = folder => ['context.sh', 'gate.sh health.sh', 'gate.sh load-recent-logs.sh', 'gate.sh lint-due.sh'].map(line => {
    const [hook, ...rest] = line.split(' ')
    return run('bash', [join(plugin, 'hooks', hook), ...rest], {env: {...env, CLAUDE_PROJECT_DIR: folder}})
  }).join('\n')
  start(os)
  const state = () => ({plugins: ['personal-os', ...MODULES].map(name => hash(pathOf(name))), os: hash(os), start: start(os)})
  const before = state()

  const addOns = readdirSync(join(repo, 'extensions'))
  claude('marketplace', 'add', repo)
  for (const name of addOns) claude('install', `${name}@kairos`)
  assert.deepEqual(state(), before, 'adding the add-ons changed CXL or the OS folder')

  const projects = join(pathOf('kairos-projects'), 'scripts/projects.mjs')
  const kairos = (...args) => JSON.parse(spawnSync(process.execPath, [projects, ...args], {cwd: app, env, encoding: 'utf8'}).stdout)
  run('git', ['-C', app, 'init', '-q'])
  assert.equal(kairos('add', '--os', os, '--yes').action, 'added')
  for (const name of MODULES) run('bash', [join(pathOf(name), 'plugin/setup.sh'), app])
  for (const folder of ['projects/campaigns', 'raw/campaigns', 'wiki/brand', 'projects/content-engine'])
    assert.ok(existsSync(join(app, folder)), `CXL did not make ${folder} in the added project`)
  assert.equal(kairos('list').projects[0].state, 'ok')
  assert.equal(kairos('add').action, 'nothing_to_change')

  const withProject = {...state()}
  for (const name of addOns) claude('uninstall', `${name}@kairos`)
  claude('marketplace', 'remove', 'kairos')
  assert.deepEqual(state(), withProject, 'removing the add-ons changed CXL or the OS folder')
  assert.deepEqual(withProject.plugins, before.plugins)
  assert.equal(withProject.start, before.start)
  assert.ok(installed().every(row => row.enabled && !row.errors?.length))
})
