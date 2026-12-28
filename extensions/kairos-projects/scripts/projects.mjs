// Adds other folders to the user's personal OS as projects, lists its projects, and removes added ones.
// The page, the logs and the folder names all come from the installed Personal OS plugin. Without --yes, nothing changes.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, delimiter, dirname, isAbsolute, join, parse, relative, resolve } from 'node:path'
import { configDir, findEngine, folderName, linkFile, read, readJSON, readLink, real } from './engine.mjs'
import { isLinked, readLinks, withLinks } from './page.mjs'

const today = () => new Date().toLocaleDateString('en-CA')
const plain = text => String(text).replace(/[\r\n]+/g, ' ').trim()
const slugify = text => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const isFolder = path => existsSync(path) && statSync(path).isDirectory()
const inside = (parent, child) => {
  const rel = relative(parent, child)
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !/^\.\.[\\/]/.test(rel))
}
const git = (cwd, ...args) => {
  try { return execFileSync('git', ['-C', cwd, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim() } catch { return null }
}
const onPath = name => (process.env.PATH ?? '').split(delimiter).some(dir => dir && ['', '.exe', '.cmd'].some(ext => existsSync(join(dir, name + ext))))
// Claude Code's own list of folders it has been used in. Only the paths are read.
const knownFolders = () => Object.keys(readJSON(process.env.CLAUDE_CONFIG_DIR ? join(configDir(), '.claude.json') : join(homedir(), '.claude.json'))?.projects ?? {}).map(real)

// --- The user's OS ---

const isSetUp = (engine, folder) => existsSync(join(folder, engine.on)) || Boolean(engine.off && existsSync(join(folder, engine.off)))
const isOS = (engine, folder) => isSetUp(engine, folder) && !readLink(folder)?.switch && isFolder(join(folder, folderName(engine, folder, 'projects')))

function findOS(engine, options, link) {
  if (options.os) {
    const os = real(options.os)
    return isOS(engine, os) ? {os} : {stop: {action: 'refused', reason: `${os} is not set up as a personal OS. Run /${engine.name}:setup there first.`}}
  }
  if (link) return isOS(engine, link.os) ? {os: real(link.os)} : {stop: {action: 'refused', reason: `This project was added to ${link.os}, but that folder is missing or no longer set up.`}}
  const found = [...new Set(knownFolders())].filter(folder => isOS(engine, folder))
  if (found.length === 1) return {os: found[0]}
  return {stop: found.length
    ? {action: 'choose_os', folders: found, next: 'Ask which of these is their OS, then run again with --os "<folder>".'}
    : {action: 'no_os', next: `Ask where their OS folder is and run again with --os "<folder>". If they have none, they run /${engine.name}:setup in a new folder first.`}}
}

// Every project page in the OS, however it was made: <projects>/<name>/<name>.md is the plugin's own layout.
function pages(engine, os) {
  const root = join(os, folderName(engine, os, 'projects'))
  return readdirSync(root, {withFileTypes: true}).filter(entry => entry.isDirectory()).map(entry => join(root, entry.name, `${entry.name}.md`)).filter(existsSync).sort()
}

// People rename their OS. Use the name they confirmed before, else a title of their own in CLAUDE.md, else the folder's name.
function nameOS(engine, os, options, all) {
  if (options['os-name']) return {name: plain(options['os-name']), confirmed: true}
  for (const page of all) {
    const folder = readLinks(read(page))?.folder
    const link = folder && isLinked(folder, page) && readLink(folder)
    if (link?.os_name) return {name: link.os_name, confirmed: true}
  }
  const title = path => read(path)?.match(/^# (.+)$/m)?.[1].trim()
  const own = title(join(os, 'CLAUDE.md'))
  if (own && own !== title(join(engine.root, 'template', 'CLAUDE.md')) && !/^claude\.md$/i.test(own)) return {name: plain(own), confirmed: false}
  return {name: basename(os).split(/[-_ ]+/).filter(Boolean).map(word => /^os$/i.test(word) ? 'OS' : word[0].toUpperCase() + word.slice(1)).join(' '), confirmed: false}
}

// --- The project ---

function findProject(options) {
  if (options.project) return isFolder(options.project) ? {project: real(options.project)} : {stop: {action: 'refused', reason: `There is no folder at ${resolve(options.project)}.`}}
  const here = real(process.cwd())
  for (let folder = here; ; folder = dirname(folder)) {
    if (readLink(folder)) return {project: folder}
    if (folder === dirname(folder)) break
  }
  const top = git(here, 'rev-parse', '--show-toplevel')
  if (!top) return {project: here}
  const root = real(top)
  const common = real(resolve(here, git(here, 'rev-parse', '--git-common-dir')))
  const main = basename(common) === '.git' ? dirname(common) : root
  if (here === root && main === root) return {project: root}
  return {stop: {action: 'choose_folder', folders: [...new Set([main, root, here])], next: 'Ask which folder is the project, then run again with --project "<folder>".'}}
}

function newPage(engine, os, name, options) {
  const text = read(join(os, folderName(engine, os, 'projects'), '_template.md')) ?? read(join(engine.root, 'template', 'projects', '_template.md'))
  let page = text.replaceAll('\r\n', '\n')
  const set = (key, value) => { page = page.replace(new RegExp(`^${key}:.*$`, 'm'), () => `${key}: ${value}`) }
  for (const key of ['status', 'priority', 'cadence']) if (options[key]) set(key, options[key])
  if (options['next-action']) set('next_action', JSON.stringify(plain(options['next-action'])))
  page = page.replace(/^# .*$/m, () => `# ${name}`)
  if (options.overview) page = page.replace(/^## Overview\n[\s\S]*?(?=^## |(?![\s\S]))/m, () => `## Overview\n${options.overview.trim()}\n\n`)
  return page
}

// Logs can hold private details and .claude/state holds raw prompts, so git ignores them on this computer only.
// The project's own .gitignore is not touched. A folder git already tracks is left to the user.
function gitExclude(project, names, notes) {
  const file = git(project, 'rev-parse', '--git-path', 'info/exclude')
  if (!file) return []
  const path = resolve(project, file), text = read(path) ?? ''
  const prefix = (git(project, 'rev-parse', '--show-prefix') ?? '').replace(/([\\*?[\]])/g, '\\$1')
  const lines = names.filter(name => {
    if (!git(project, 'ls-files', '--', name)) return true
    notes.push(`Git already tracks ${name} in this project, so new files there can be committed and pushed.`)
    return false
  }).map(name => `/${prefix}${name}`).filter(line => !text.split(/\r?\n/).includes(line))
  if (!lines.length) return []
  return [{path, what: 'keeps the logs out of git on this computer', text: `${text && !text.endsWith('\n') ? `${text}\n` : text}# Added by the Kairos add-on\n${lines.join('\n')}\n`}]
}

// Claude Code saves conversations in a folder named after the path, with every other character turned into a dash.
// So /a/app-2.0 and /a/app-2-0 share one, and the plugin cannot tell them apart when it fills in missed days.
const historyName = path => path.replace(/[^A-Za-z0-9]/g, '-')

// The plugin writes a log for every past day that has a saved conversation. Each one is a separate model call.
function pastDays(project, logs) {
  const folder = join(configDir(), 'projects', historyName(project)), days = new Set()
  if (existsSync(folder)) for (const file of readdirSync(folder).filter(name => name.endsWith('.jsonl')))
    for (const [, stamp] of readFileSync(join(folder, file), 'utf8').matchAll(/"timestamp":"(\d{4}-\d\d-\d\dT[^"]+)"/g))
      days.add(new Date(stamp).toLocaleDateString('en-CA'))
  return [...days].filter(day => day < today() && !existsSync(join(project, logs, `${day}-convo.md`))).length
}

// --- Commands ---

function save(path, text) {
  mkdirSync(dirname(path), {recursive: true})
  const temp = `${path}.${process.pid}.tmp`
  writeFileSync(temp, text)
  renameSync(temp, path)
}

function finish(plan, options, done, details) {
  const changes = plan.filter(step => step.remove ? existsSync(step.path) : step.folder ? !existsSync(step.path) : read(step.path) !== step.text)
  if (!changes.length) return {action: 'nothing_to_change', ...details}
  const shown = changes.map(step => ({change: step.remove ? 'remove' : existsSync(step.path) ? 'update' : 'create', path: step.path, what: step.what}))
  if (!options.yes) return {action: 'preview', ...details, changes: shown, next: 'Nothing has changed yet. Show this to the user. After they say yes, run the same command with --yes.'}
  for (const step of changes) step.remove ? rmSync(step.path) : step.folder ? mkdirSync(step.path, {recursive: true}) : save(step.path, step.text)
  return {action: done, ...details, changes: shown}
}

const json = data => `${JSON.stringify(data, null, 2)}\n`

function add(engine, options) {
  const place = findProject(options)
  if (place.stop) return place.stop
  const {project} = place, link = readLink(project)
  if (project === real(homedir()) || project === parse(project).root)
    return {action: 'refused', reason: 'This is your home folder or a whole drive, not a project. Open the project folder and try again.'}
  const home = findOS(engine, options, link)
  if (home.stop) return home.stop
  const {os} = home
  if (link && real(link.os) !== os) return {action: 'refused', reason: `This project is already in ${link.os}. Remove it there first.`}
  if (inside(os, project) || inside(project, os))
    return {action: 'refused', reason: 'The project and the OS folder are inside each other. Projects inside your OS already share its logs.'}
  const logs = folderName(engine, project, 'daily-logs')
  for (const path of [join(project, '.claude'), join(project, logs)])
    if (existsSync(path) && (!isFolder(path) || !inside(project, real(path)))) return {action: 'refused', reason: `${path} is not a normal folder inside this project.`}

  const name = plain(options.name ?? link?.name ?? basename(project))
  const slug = link ? basename(link.page, '.md') : slugify(name)
  if (!slug) return {action: 'refused', reason: 'That name has no letters or numbers. Choose another with --name.'}
  const all = pages(engine, os)
  const page = join(os, folderName(engine, os, 'projects'), slug, `${slug}.md`)
  const current = read(page), before = readLinks(current)
  const ours = before && real(before.folder) === project
  if (before && !ours && isLinked(before.folder, page)) return {action: 'name_taken', existing: before.folder, next: 'Another project already uses this name. Ask for a different name and use --name.'}
  if (current !== null && !ours && !options['use-existing']) return {action: 'name_taken', existing: page,
    next: 'Their OS already has a page with this name. Ask if it is the same project. If yes, run again with --use-existing. If no, use --name.'}

  const called = nameOS(engine, os, options, all)
  const added = link?.added ?? (ours && before.added) ?? today()
  const notes = []
  // A folder that is already a personal OS of its own keeps its own switch and logs.
  const hasOwn = isSetUp(engine, project) && !link?.switch
  const plan = [{path: join(project, logs), what: 'daily logs for this project', folder: true}]
  plan.push(...gitExclude(project, ['.claude/kairos.json', ...(hasOwn ? [] : [`${logs}/`, `${folderName(engine, project, 'team-updates')}/`, '.claude/state/', '.claude/memory/', engine.on])], notes))
  if (!hasOwn) {
    if (!existsSync(join(project, engine.on))) plan.push({path: join(project, engine.on), what: `switches on the ${engine.name} plugin's logs here`,
      text: json({plugin: engine.name, version: engine.version, created: today()})})
    if (link?.switch && link.switch !== engine.on) plan.push({path: join(project, link.switch), what: 'old switch, no longer used by the plugin', remove: true})
  }
  plan.push({path: page, what: `project page in ${called.name}`, text: withLinks(current ?? newPage(engine, os, name, options), {folder: project, logs, added})},
    {path: linkFile(project), what: 'tells Claude which page belongs to this project', text: json({name, page, os, os_name: called.name, added, ...(hasOwn ? {} : {switch: engine.on})})})

  if (hasOwn) notes.push('This folder is already a personal OS of its own. Its logs stay as they are.')
  else {
    const days = link ? 0 : pastDays(project, logs)
    if (days) notes.push(`The ${engine.name} plugin will also write logs for ${days} past ${days === 1 ? 'day' : 'days'} of saved conversations here. Each day uses some of their Claude usage.`)
    const others = [...knownFolders(), ...all.map(path => readLinks(read(path))?.folder).filter(Boolean).map(real)]
    const shared = [...new Set(others)].filter(path => path !== project && historyName(path) === historyName(project))
    if (shared.length) notes.push(`Claude saves conversations for this folder and ${shared.join(', ')} in the same place, because their paths differ only in punctuation. When missed days are filled in, their logs can mix. Renaming one of the folders before adding it avoids this.`)
    if (!onPath('jq')) notes.push(`jq is not installed. The ${engine.name} plugin needs it to write logs.`)
    if (!onPath('claude') && !['claude', 'claude.exe'].some(bin => existsSync(join(homedir(), '.local', 'bin', bin))))
      notes.push(`The claude command was not found. The ${engine.name} plugin needs it to write logs.`)
  }
  return finish(plan, options, 'added', {project: name, folder: project, os, os_name: called.name, os_name_confirmed: called.confirmed, page, plugin: `${engine.name} ${engine.version}`, notes})
}

function list(engine, options) {
  const place = options.os ? {} : findProject(options)
  const here = real(process.cwd())
  const home = findOS(engine, options.os ? options : isOS(engine, here) ? {os: here} : {}, place.project && readLink(place.project))
  if (home.stop) return home.stop
  const {os} = home, all = pages(engine, os)
  const newest = folder => folder && isFolder(folder) ? readdirSync(folder).filter(file => /^\d{4}-\d\d-\d\d-convo\.md$/.test(file)).sort().at(-1)?.slice(0, 10) ?? null : null
  return {action: 'list', os, os_name: nameOS(engine, os, options, all).name, projects: all.map(page => {
    const text = read(page), head = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? ''
    const field = key => head.match(new RegExp(`^${key}:[ \\t]*("(?:[^"\\\\]|\\\\.)*"|[^#\\r\\n]*)`, 'm'))?.[1].trim().replace(/^"(.*)"$/, '$1').replaceAll('\\"', '"') || null
    const found = readLinks(text), links = found && !found.removed ? found : null
    return {name: text.match(/^# (.+)$/m)?.[1].trim() ?? basename(page, '.md'), page, status: field('status'), cadence: field('cadence'), next_action: field('next_action'),
      ...(links && {folder: links.folder, last_log: newest(links.logs),
        state: !existsSync(links.folder) ? 'folder_missing' : isLinked(links.folder, page) && isSetUp(engine, links.folder) ? 'ok' : 'logs_off'})}
  })}
}

function remove(engine, options) {
  let page, folder
  if (options.name) {
    const home = findOS(engine, options)
    if (home.stop) return home.stop
    page = pages(engine, home.os).find(path => basename(path, '.md') === slugify(options.name))
    folder = readLinks(read(page ?? ''))?.folder
  } else {
    const place = findProject(options)
    if (place.stop) return place.stop
    folder = place.project
    page = readLink(folder)?.page
  }
  const links = page && readLinks(read(page)), link = folder && readLink(folder)
  if (!link && (!links || links.removed)) return {action: 'not_added', next: 'This project was not added with Kairos. Run list to see which ones were.'}
  const plan = []
  if (links && real(links.folder) === real(folder)) plan.push({path: page, what: 'project page, marked as removed',
    text: withLinks(read(page), {folder: links.folder, logs: relative(links.folder, links.logs), added: links.added, removed: today()})})
  // The page must agree before anything in the folder is touched.
  if (link && (!page || real(link.page) === real(page))) {
    if (link.switch && /^\.claude\/[\w.-]+\.json$/.test(link.switch)) plan.push({path: join(folder, link.switch), what: 'switches off the logs in this project', remove: true})
    plan.push({path: linkFile(folder), what: 'link to the project page', remove: true})
  }
  return finish(plan, options, 'removed', {project: link?.name ?? options.name, folder, page, notes: ['The daily logs and the project page are kept.']})
}

const FLAGS = new Set(['yes', 'use-existing'])
const VALUES = new Set(['project', 'os', 'os-name', 'plugin', 'name', 'overview', 'next-action', 'status', 'priority', 'cadence'])
const CHOICES = {status: ['active', 'paused', 'done', 'archived'], priority: ['P1', 'P2', 'P3'], cadence: ['weekly', 'monthly', 'quarterly']}
function start([command, ...args]) {
  const options = {}
  while (args.length) {
    const key = args.shift().replace(/^--/, '')
    if (FLAGS.has(key)) options[key] = true
    else if (VALUES.has(key) && args.length) options[key] = args.shift()
    else throw new Error(`Unknown or incomplete option: ${key}`)
  }
  for (const [key, allowed] of Object.entries(CHOICES))
    if (options[key] && !allowed.includes(options[key])) throw new Error(`--${key} must be one of: ${allowed.join(', ')}`)
  const run = {add, list, remove}[command]
  if (!run) throw new Error('Use add, list or remove.')
  const {engine, next} = findEngine(options.plugin)
  if (!engine) return {action: 'no_plugin', reason: 'No turned-on Personal OS plugin was found that works the way Kairos knows. Nothing was changed.',
    next: next ?? 'If this session shows a line with the plugin and its root folder, run again with --plugin "<root>". Otherwise ask the user to install it or turn it on.'}
  return run(engine, options)
}

let result
try { result = start(process.argv.slice(2)) } catch (error) { result = {action: 'failed', reason: error.message} }
console.log(JSON.stringify(result, null, 2))
process.exitCode = ['added', 'removed', 'preview', 'nothing_to_change', 'list'].includes(result.action) ? 0 : 1
