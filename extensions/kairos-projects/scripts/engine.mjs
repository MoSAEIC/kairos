// Finds the installed Personal OS plugin and reads how it works from its own files.
// Nothing here assumes what the plugin, its commands or the user's OS folder are called.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { check, inspect, readList, real } from './personal-os.mjs'

export { real }

export const configDir = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
export const read = path => existsSync(path) ? readFileSync(path, 'utf8') : null
export const readJSON = path => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null } }

// The turned-on copy that works the way Kairos knows. Two turned-on copies would write every log twice, so that stops here.
export function findEngine(folder) {
  if (folder) return {engine: inspect(resolve(folder))}
  const rows = readList(process.cwd(), ['plugin', 'list', '--json'])
  const {outcome, next} = check(process.cwd(), rows)
  if (outcome === 'duplicate' || outcome === 'enable_existing' || outcome === 'absent') return {next}
  for (const row of rows ?? []) {
    const engine = row.enabled !== false && row.installPath && inspect(row.installPath)
    if (engine) return {engine}
  }
  return {}
}

function bash() {
  if (process.platform !== 'win32') return 'bash'
  if (process.env.CLAUDE_CODE_GIT_BASH_PATH) return process.env.CLAUDE_CODE_GIT_BASH_PATH
  return resolve(execFileSync('git', ['--exec-path'], {encoding: 'utf8'}).trim(), '../../../bin/bash.exe')
}

// Asks the plugin's own folder code what a folder is called here, so renamed folders work exactly as they do there.
export function folderName(engine, root, key) {
  const slashes = path => path.replaceAll('\\', '/')
  const result = spawnSync(bash(), ['-c', '. "$1" && pos_rel "$2" "$3"', '_', slashes(join(engine.root, 'hooks', 'lib-folders.sh')), slashes(root), key], {encoding: 'utf8'})
  const name = result.stdout?.trim()
  if (result.status !== 0 || !name) throw new Error(`The ${engine.name} plugin did not say where "${key}" is kept, so nothing was changed. It may have been updated in a way Kairos does not know yet.`)
  return name
}

// The link this add-on leaves in an added project. The project page links back, and both must agree.
export const linkFile = project => join(project, '.claude', 'kairos.json')
export const readLink = project => { const link = readJSON(linkFile(project)); return typeof link?.page === 'string' && typeof link.os === 'string' ? link : null }
