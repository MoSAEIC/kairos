import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../scripts/exchange.mjs', import.meta.url))
for (const [file, status] of [['1-assignment', 'assignment_valid'], ['2-receipt', 'pending_review'],
  ['3-acknowledgment', 'relayed_accepted']]) {
  test('example ' + file, () => {
    const input = readFileSync(new URL(`../examples/${file}.json`, import.meta.url))
    const result = spawnSync(process.execPath, [script], {encoding: 'utf8', input})
    assert.equal(result.status, 0)
    assert.deepEqual(JSON.parse(result.stdout), {task_id: 'example-1', status})
  })
}
