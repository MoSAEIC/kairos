// Adds, lists and removes projects in a Personal OS folder. Without --yes it only shows what would change.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, delimiter, dirname, join, parse, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { configDir, folderName, inside, isConnected, isPersonalOS, isStarterRepo, marker, readJSON, readRegistry,
  real, recordPath, registryFile, save } from './lib.mjs'

const read = path => existsSync(path) ? readFileSync(path, 'utf8') : null
const today = () => new Date().toLocaleDateString('en-CA')
const url = path => pathToFileURL(path).href.replaceAll('(', '%28').replaceAll(')', '%29')
const plain = text => String(text).replace(/[\r\n]+/g, ' ').trim()
const cell = text => text.replace(/([|[\]\\])/g, '\\$1')
const slugify = text => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const git = (cwd, ...args) => {
  try { return execFileSync('git', ['-C', cwd, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim() } catch { return null }
}
const onPath = name => (process.env.PATH ?? '').split(delimiter).some(dir =>
  dir && ['', '.exe', '.cmd'].some(ext => existsSync(join(dir, name + ext))))

// Text between these two lines belongs to this add-on. Everything outside them is the user's and is never changed.
const START = '<!-- kairos-projects:start (kept up to date by the Kairos Projects add-on) -->'
const END = '<!-- kairos-projects:end -->'
const blockIn = text => text.includes(START) ? text.slice(text.indexOf(START), text.indexOf(END, text.indexOf(START))) : ''
function withBlock(text, body) {
  const block = `${START}\n${body}\n${END}`
  const from = text.indexOf(START), to = text.indexOf(END, from)
  if (from >= 0 && to >= 0) return text.slice(0, from) + block + text.slice(to + END.length)
  return `${text.trimEnd()}\n\n${block}\n`
}

const TEMPLATE = `---
type: project
status: active
priority: P1
cadence: weekly
next_action: ""
tags: []
---

# Project name

## Overview

## Goals

## Current status

## Key people

## Open tasks

## Decisions

## Links and sources
`

function newRecord(os, name, options) {
  let text = (read(join(os, folderName(os, 'projects'), '_template.md')) ?? TEMPLATE).replaceAll('\r\n', '\n')
  const set = (key, value) => { text = text.replace(new RegExp(`^${key}:.*$`, 'm'), () => `${key}: ${value}`) }
  set('status', options.status ?? 'active')
  if (options.priority) set('priority', options.priority)
  if (options.cadence) set('cadence', options.cadence)
  set('next_action', JSON.stringify(plain(options['next-action'] ?? '')))
  text = text.replace(/^# .*$/m, () => `# ${name}`)
  if (options.overview)
    text = text.replace(/^## Overview\n[\s\S]*?(?=^## |(?![\s\S]))/m, () => `## Overview\n${options.overview.trim()}\n\n`)
  return text
}

const recordBlock = p => `**Where this project lives**
- Folder: [${cell(basename(p.path))}](${url(p.path)})
- Daily logs: [${cell(p.logs)}](${url(join(p.path, p.logs))})
- Added: ${p.added}`

function index(os, projects) {
  const file = join(os, folderName(os, 'projects'), 'index.md')
  const rows = projects.filter(p => p.os === os).sort((a, b) => a.name.localeCompare(b.name)).map(p =>
    `| [${cell(p.name)}](${p.slug}/${p.slug}.md) | [${cell(basename(p.path))}](${url(p.path)}) | [${cell(p.logs)}](${url(join(p.path, p.logs))}) | ${p.added} |`)
  const table = rows.length ? ['| Project | Folder | Daily logs | Added |', '| --- | --- | --- | --- |', ...rows].join('\n') : 'No projects added yet.'
  return {path: file, what: 'index of added projects', text: withBlock(read(file) ?? '# Projects index\n', table)}
}

const registry = projects => ({path: registryFile(), what: 'list of added projects on this computer', text: `${JSON.stringify({version: 1, projects}, null, 2)}\n`})

// The logs can hold private details and .claude/state holds raw prompts, so git ignores them on this computer only.
// The project's own .gitignore is not touched. A folder git already tracks is left to the user.
function gitExclude(project, logs, notes) {
  const file = git(project, 'rev-parse', '--git-path', 'info/exclude')
  if (!file) return []
  const path = resolve(project, file)
  const prefix = (git(project, 'rev-parse', '--show-prefix') ?? '').replace(/([\\*?[\]])/g, '\\$1')
  const text = read(path) ?? ''
  const lines = [`${logs}/`, `${folderName(project, 'team-updates')}/`, '.claude/state/', '.claude/memory/', '.claude/personal-os.json'].filter(name => {
    if (!git(project, 'ls-files', '--', name)) return true
    notes.push(`Git already tracks ${name} in this project, so new files there can be committed and pushed.`)
    return false
  }).map(name => `/${prefix}${name}`).filter(line => !text.split(/\r?\n/).includes(line))
  if (!lines.length) return []
  return [{path, what: 'keeps the logs out of git on this computer', text: `${text && !text.endsWith('\n') ? `${text}\n` : text}# Added by the Kairos Projects add-on\n${lines.join('\n')}\n`}]
}

// Claude Code saves conversations in a folder named after the path, with every other character turned into a dash.
// So /a/app-2.0 and /a/app-2-0 share one, and Personal OS cannot tell them apart when it fills in missed days.
const historyName = path => path.replace(/[^A-Za-z0-9]/g, '-')
const knownFolders = () => Object.keys(readJSON(process.env.CLAUDE_CONFIG_DIR ? join(configDir(), '.claude.json') : join(homedir(), '.claude.json'))?.projects ?? {})
const sharesHistory = (project, projects) => [...new Set([...projects.map(p => p.path), ...knownFolders().map(real)])]
  .filter(path => path !== project && historyName(path) === historyName(project))

// Personal OS writes a log for every past day that has a saved conversation. Each one is a separate model call.
function pastDays(project, logs) {
  const folder = join(configDir(), 'projects', historyName(project))
  const days = new Set()
  if (existsSync(folder)) for (const file of readdirSync(folder).filter(name => name.endsWith('.jsonl')))
    for (const [, stamp] of readFileSync(join(folder, file), 'utf8').matchAll(/"timestamp":"(\d{4}-\d\d-\d\dT[^"]+)"/g))
      days.add(new Date(stamp).toLocaleDateString('en-CA'))
  return [...days].filter(day => day < today() && !existsSync(join(project, logs, `${day}-convo.md`))).length
}

function findProject(options, projects) {
  if (options.project) {
    const path = resolve(options.project)
    if (!existsSync(path) || !statSync(path).isDirectory()) return {stop: {action: 'refused', reason: `There is no folder at ${path}.`}}
    return {project: real(path)}
  }
  const here = real(process.cwd())
  const known = projects.filter(p => inside(p.path, here)).sort((a, b) => b.path.length - a.path.length)[0]
  if (known) return {project: known.path}
  const top = git(here, 'rev-parse', '--show-toplevel')
  if (!top) return {project: here}
  const root = real(top)
  const common = real(resolve(here, git(here, 'rev-parse', '--git-common-dir')))
  const main = basename(common) === '.git' ? dirname(common) : root
  if (here === root && main === root) return {project: root}
  return {stop: {action: 'choose_folder', folders: [...new Set([main, root, here])],
    next: 'Ask which folder is the project, then run again with --project "<folder>".'}}
}

function findOS(options, projects) {
  if (options.os) {
    const os = real(options.os)
    return isPersonalOS(os) ? {os} : {stop: {action: 'refused', reason: `${os} is not set up as a Personal OS folder. Run /personal-os:setup there first.`}}
  }
  let found = [...new Set(projects.map(p => p.os))].filter(isPersonalOS)
  if (!found.length) {
    // Claude Code keeps a list of the folders it has been used in. Only the folder names are read.
    found = [...new Set(knownFolders().filter(existsSync).map(real))].filter(isPersonalOS)
  }
  if (found.length === 1) return {os: found[0]}
  return {stop: found.length
    ? {action: 'choose_personal_os', folders: found, next: 'Ask which Personal OS folder to use, then run again with --os "<folder>".'}
    : {action: 'no_personal_os', next: 'Ask where their Personal OS folder is and run again with --os "<folder>". If they have none, they run /personal-os:setup in a new folder first.'}}
}

function finish(plan, options, done, details) {
  const changes = plan.filter(step => step.remove ? existsSync(step.path) : step.folder ? !existsSync(step.path) : read(step.path) !== step.text)
  const shown = changes.map(step => ({change: step.remove ? 'remove' : existsSync(step.path) ? 'update' : 'create', path: step.path, what: step.what}))
  if (!changes.length) return {action: 'nothing_to_change', ...details}
  if (!options.yes) return {action: 'preview', ...details, changes: shown, next: 'Nothing has changed yet. Show this to the user. After they say yes, run the same command with --yes.'}
  for (const step of changes) {
    if (step.remove) rmSync(step.path)
    else if (step.folder) mkdirSync(step.path, {recursive: true})
    else save(step.path, step.text)
  }
  return {action: done, ...details, changes: shown}
}

function add(options) {
  const {projects} = readRegistry()
  const place = findProject(options, projects)
  if (place.stop) return place.stop
  const {project} = place
  const old = projects.find(p => p.path === project)
  const home = old && !options.os ? (isPersonalOS(old.os) ? {os: old.os} : {stop: {action: 'refused', reason: `The Personal OS folder ${old.os} is missing or no longer set up.`}}) : findOS(options, projects)
  if (project === real(homedir()) || project === parse(project).root)
    return {action: 'refused', reason: 'This is your home folder or a whole drive, not a project. Open the project folder and try again.'}
  if (home.stop) return home.stop
  const {os} = home
  if (old && old.os !== os) return {action: 'refused', reason: `This project is already in ${old.os}. Remove it there first.`}
  if (inside(os, project) || inside(project, os))
    return {action: 'refused', reason: 'The project and the Personal OS folder are inside each other. Projects in your Personal OS already share its logs.'}
  const logs = folderName(project, 'daily-logs')
  for (const path of [join(project, '.claude'), join(project, logs)])
    if (existsSync(path) && (!statSync(path).isDirectory() || !inside(project, real(path))))
      return {action: 'refused', reason: `${path} is not a normal folder inside this project.`}

  const name = plain(options.name ?? old?.name ?? basename(project))
  const slug = old?.slug ?? slugify(name)
  if (!slug) return {action: 'refused', reason: 'That name has no letters or numbers. Choose another with --name.'}
  const entry = {name, slug, path: project, os, logs, added: old?.added ?? today()}
  const taken = projects.find(p => p.os === os && p.slug === slug && p.path !== project)
  if (taken) return {action: 'name_taken', existing: taken.path, next: existsSync(taken.path)
    ? 'Another project already uses this name. Ask for a different name and use --name.'
    : 'A project with this name was added from a folder that is gone. If it moved here, remove the old entry first, then add this one with --use-existing.'}
  const record = recordPath(entry)
  const current = read(record)
  if (current !== null && !old && !options['use-existing'] && !blockIn(current).includes(`](${url(project)})`)) return {action: 'name_taken', existing: record,
    next: 'Their Personal OS already has a page with this name. Ask if it is the same project. If yes, run again with --use-existing. If no, use --name.'}

  // A folder that already keeps its own logs is only added to the index.
  const hasOwn = isStarterRepo(project) || (existsSync(marker(project)) && !isConnected(project))
  const notes = []
  const plan = [{path: join(project, logs), what: 'daily logs for this project', folder: true}]
  if (!hasOwn) {
    plan.push(...gitExclude(project, logs, notes))
    if (!isConnected(project)) plan.push({path: marker(project), what: 'turns on Personal OS logs in this project',
      text: `${JSON.stringify({plugin: 'personal-os', created: today(), kairos: 'project'}, null, 2)}\n`})
  }
  const others = projects.filter(p => p.path !== project)
  plan.push({path: record, what: 'project page', text: withBlock(current ?? newRecord(os, name, options), recordBlock(entry))},
    index(os, [...others, entry]), registry([...others, entry]))
  if (hasOwn) notes.push('This folder already runs its own Personal OS logs. They stay as they are.')
  else {
    const days = isConnected(project) ? 0 : pastDays(project, logs)
    if (days) notes.push(`Personal OS will also write logs for ${days} past ${days === 1 ? 'day' : 'days'} of saved conversations here. Each day uses some of their Claude usage.`)
    const shared = sharesHistory(project, projects)
    if (shared.length) notes.push(`Claude saves conversations for this folder and ${shared.join(', ')} in the same place, because their paths differ only in punctuation. When Personal OS fills in missed days, their logs can mix. Renaming one of the folders before adding it avoids this.`)
    if (!onPath('jq')) notes.push('jq is not installed. Personal OS needs it to write logs.')
    if (!onPath('claude') && !['claude', 'claude.exe'].some(bin => existsSync(join(homedir(), '.local', 'bin', bin))))
      notes.push('The claude command was not found. Personal OS needs it to write logs.')
  }
  return finish(plan, options, 'added', {project: name, folder: project, personal_os: os, record, notes})
}

function list() {
  const {projects} = readRegistry()
  return {action: 'list', projects: projects.map(p => {
    const logs = join(p.path, p.logs)
    const days = existsSync(logs) ? readdirSync(logs).filter(file => /^\d{4}-\d\d-\d\d-convo\.md$/.test(file)).sort() : []
    return {name: p.name, folder: p.path, personal_os: p.os, record: recordPath(p), logs, last_log: days.at(-1)?.slice(0, 10) ?? null,
      state: !existsSync(p.path) ? 'folder_missing' : !existsSync(recordPath(p)) ? 'page_missing' : !existsSync(marker(p.path)) && !isStarterRepo(p.path) ? 'logs_off' : 'ok'}
  })}
}

function remove(options) {
  const {projects} = readRegistry()
  let matches
  if (options.name) matches = projects.filter(p => p.name === options.name || p.slug === options.name)
  else {
    const here = real(options.project ?? process.cwd())
    matches = projects.filter(p => inside(p.path, here)).sort((a, b) => b.path.length - a.path.length).slice(0, 1)
  }
  if (matches.length !== 1) return {action: 'not_found', projects: projects.map(p => ({name: p.name, folder: p.path})),
    next: 'Ask which project to remove, then run again with --project "<folder>".'}
  const [entry] = matches
  const rest = projects.filter(p => p !== entry)
  const plan = []
  if (isConnected(entry.path)) plan.push({path: marker(entry.path), what: 'turns off Personal OS logs in this project', remove: true})
  const record = recordPath(entry), text = read(record)
  if (text !== null) plan.push({path: record, what: 'project page, marked as removed', text: withBlock(text, `${recordBlock(entry)}\n- Removed from the index: ${today()}`)})
  if (isPersonalOS(entry.os)) plan.push(index(entry.os, rest))
  plan.push(registry(rest))
  return finish(plan, options, 'removed', {project: entry.name, folder: entry.path, notes: ['The daily logs and the project page are kept.']})
}

const FLAGS = new Set(['yes', 'use-existing'])
const VALUES = new Set(['project', 'os', 'name', 'overview', 'next-action', 'status', 'priority', 'cadence'])
const CHOICES = {status: ['active', 'paused', 'done', 'archived'], priority: ['P1', 'P2', 'P3'], cadence: ['weekly', 'monthly', 'quarterly']}
function parseArgs([command, ...args]) {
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
  return () => run(options)
}

let result
try { result = parseArgs(process.argv.slice(2))() } catch (error) { result = {action: 'failed', reason: error.message} }
console.log(JSON.stringify(result, null, 2))
process.exitCode = ['added', 'removed', 'preview', 'nothing_to_change', 'list'].includes(result.action) ? 0 : 1
