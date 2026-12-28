// Copies shared/ into every add-on that uses it. With --check, only reports copies that differ.
import { copyFileSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
let different = 0
for (const file of readdirSync(join(root, 'shared')))
  for (const addOn of readdirSync(join(root, 'extensions'))) {
    const from = join(root, 'shared', file), to = join(root, 'extensions', addOn, 'scripts', file)
    if (!existsSync(to) || readFileSync(from, 'utf8') === readFileSync(to, 'utf8')) continue
    different++
    if (!process.argv.includes('--check')) copyFileSync(from, to)
    console.log(`${process.argv.includes('--check') ? 'Different' : 'Updated'}: extensions/${addOn}/scripts/${file}`)
  }
if (different && process.argv.includes('--check')) process.exitCode = 1
