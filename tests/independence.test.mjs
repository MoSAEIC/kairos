// Each add-on must work when it is the only one installed.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const addOns = readdirSync(join(root, 'extensions'))
const manifest = name => JSON.parse(readFileSync(join(root, 'extensions', name, '.claude-plugin/plugin.json'), 'utf8'))

test('every copy of the shared Personal OS check is the same', () => {
  const result = spawnSync(process.execPath, [join(root, 'scripts/copy-shared.mjs'), '--check'], {encoding: 'utf8'})
  assert.equal(result.status, 0, result.stdout)
})

test('each add-on has its own name and is listed under it', () => {
  const market = JSON.parse(readFileSync(join(root, '.claude-plugin/marketplace.json'), 'utf8'))
  assert.deepEqual(market.plugins.map(entry => [entry.name, entry.source]).sort(), addOns.map(name => [name, `./extensions/${name}`]).sort())
  for (const name of addOns) assert.equal(manifest(name).name, name)
})

for (const name of addOns) test(`${name} needs no other Kairos add-on`, () => {
  const folder = join(root, 'extensions', name)
  for (const file of readdirSync(folder, {recursive: true}).map(String)) {
    if (/^tests[\\/]/.test(file) || !/\.(mjs|md|json)$/.test(file)) continue
    const text = readFileSync(join(folder, file), 'utf8')
    for (const [, path] of text.matchAll(/from '(\.[^']+)'/g))
      assert.ok(!relative(folder, resolve(dirname(join(folder, file)), path)).startsWith('..'), `${file} reads ${path}`)
    for (const other of addOns) if (other !== name) assert.ok(!text.includes(`/${other}:`), `${file} sends people to ${other}`)
  }
  assert.ok(!manifest(name).dependencies)
})
