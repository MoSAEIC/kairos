// Shared by the command and the session hook: the list of added projects, and Personal OS folder names.
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, isAbsolute, resolve } from 'node:path'

export const configDir = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
export const registryFile = () => join(configDir(), 'kairos', 'projects.json')
export const real = path => { try { return realpathSync.native(path) } catch { return resolve(path) } }
export const readJSON = path => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null } }
export const inside = (parent, child) => {
  const rel = relative(parent, child)
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !/^\.\.[\\/]/.test(rel))
}

// An unreadable list stops the command. Treating it as empty would erase every project on the next save.
export function readRegistry() {
  const file = registryFile()
  if (!existsSync(file)) return {version: 1, projects: []}
  const data = readJSON(file)
  const valid = data?.version === 1 && Array.isArray(data.projects) &&
    data.projects.every(p => ['name', 'slug', 'path', 'os'].every(key => typeof p?.[key] === 'string'))
  if (!valid) throw new Error(`The project list at ${file} can't be read. Nothing was changed.`)
  return data
}

export function save(path, text) {
  mkdirSync(dirname(path), {recursive: true})
  const temp = `${path}.${process.pid}.tmp`
  writeFileSync(temp, text)
  renameSync(temp, path)
}

// Personal OS lets people keep their own folder names in .claude/folders.json. Same rules as its hooks.
export function folderName(root, key) {
  let value = readJSON(join(root, '.claude', 'folders.json'))?.[key]
  value = typeof value === 'string' ? value.replace(/^\.\//, '').replace(/\/$/, '') : ''
  return !value || /^\/|\.\.|\\|^[A-Za-z]:/.test(value) ? key : value
}

export const marker = root => join(root, '.claude', 'personal-os.json')
export const isStarterRepo = root => existsSync(join(root, '.claude', 'hooks', 'auto-shutdown.sh'))
export const isConnected = root => readJSON(marker(root))?.kairos === 'project'
export const isPersonalOS = root =>
  (isStarterRepo(root) || (existsSync(marker(root)) && !isConnected(root))) && existsSync(join(root, folderName(root, 'projects')))
export const recordPath = p => join(p.os, folderName(p.os, 'projects'), p.slug, `${p.slug}.md`)
