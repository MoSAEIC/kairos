// Finds the installed Personal OS plugin and reads how it works from its own files.
// Nothing here assumes what the plugin, its commands or the user's OS folder are called.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const configDir = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
export const real = path => { try { return realpathSync.native(path) } catch { return resolve(path) } }
export const read = path => existsSync(path) ? readFileSync(path, 'utf8') : null
export const readJSON = path => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null } }

const PARTS = ['hooks/gate.sh', 'hooks/lib-folders.sh', 'hooks/auto-shutdown.sh', 'template/projects/_template.md']

// The plugin's gate says which file switches its hooks on in a folder, and which one keeps them off.
function inspect(root) {
  const info = readJSON(join(root, '.claude-plugin', 'plugin.json'))
  if (!info?.name || !PARTS.every(part => existsSync(join(root, part)))) return null
  const gate = read(join(root, 'hooks', 'gate.sh'))
  const on = gate.match(/^\[ -f "\$dir\/(\.claude\/[\w.-]+\.json)" \] \|\| exit 0\s*$/m)?.[1]
  const off = gate.match(/^\[ -f "\$dir\/(\.claude\/[\w./-]+)" \] && exit 0\s*$/m)?.[1]
  return on ? {root, name: info.name, version: info.version ?? '', on, off} : null
}

function claude(args) {
  const inApp = process.env.CLAUDE_CODE_EXECPATH
  const command = inApp && existsSync(inApp) ? inApp : 'claude'
  return spawnSync(command, args, {encoding: 'utf8', shell: process.platform === 'win32' && command === 'claude'}).stdout
}

export function findEngine(folder) {
  if (folder) return inspect(resolve(folder))
  let rows
  try { rows = JSON.parse(claude(['plugin', 'list', '--json'])) } catch { return null }
  if (!Array.isArray(rows)) return null
  for (const row of rows) {
    const found = row.enabled !== false && row.installPath && inspect(row.installPath)
    if (found) return found
  }
  return null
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
