// The few lines this add-on keeps on a project page. The rest of the page belongs to the user.
import { basename, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { read, readLink, real } from './engine.mjs'

const START = '<!-- kairos-projects:start (kept up to date by the Kairos add-on) -->'
const END = '<!-- kairos-projects:end -->'
const url = path => pathToFileURL(path).href.replaceAll('(', '%28').replaceAll(')', '%29')
const label = text => text.replace(/([|[\]\\])/g, '\\$1')

export function withLinks(text, {folder, logs, added, removed}) {
  const block = [START, '**Where this project lives**', `- Folder: [${label(basename(folder))}](${url(folder)})`,
    `- Daily logs, kept in that folder: [${label(logs)}](${url(join(folder, logs))})`, `- Added: ${added}`,
    ...(removed ? [`- Removed: ${removed}`] : []), END].join('\n')
  const from = text.indexOf(START), to = text.indexOf(END, from)
  return from >= 0 && to >= 0 ? text.slice(0, from) + block + text.slice(to + END.length) : `${text.trimEnd()}\n\n${block}\n`
}

export function readLinks(text) {
  const from = text?.indexOf(START) ?? -1
  if (from < 0) return null
  const block = text.slice(from, text.indexOf(END, from))
  const target = key => { try { return fileURLToPath(block.match(new RegExp(`^- ${key}.*\\]\\((file:[^)]+)\\)$`, 'm'))[1]) } catch { return null } }
  const folder = target('Folder')
  return folder && {folder, logs: target('Daily logs'), added: block.match(/^- Added: (.+)$/m)?.[1], removed: /^- Removed: /m.test(block)}
}

export const isLinked = (folder, page) => {
  const link = readLink(folder)
  return Boolean(link) && real(link.page) === real(page) && real(readLinks(read(page))?.folder ?? '') === real(folder)
}
