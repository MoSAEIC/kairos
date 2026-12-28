// Session start. In an added project, tells Claude which page in the user's OS belongs to it,
// so the OS's own commands update the right file. Reads only, and prints nothing anywhere else.
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { readLink, real } from '../scripts/engine.mjs'
import { isLinked, readLinks } from '../scripts/page.mjs'

function context() {
  if (process.env.CC_AUTO_SHUTDOWN || !process.env.CLAUDE_PROJECT_DIR) return
  const here = real(process.env.CLAUDE_PROJECT_DIR), link = readLink(here)
  if (!link) return
  // A link file copied in from somewhere else is ignored: the page has to point back to this folder.
  if (!existsSync(link.page)) return console.log(`## Added project\n\nThis folder's project page is missing: \`${link.page}\`. Tell the user once.`)
  if (!isLinked(here, link.page)) return
  const logs = basename(readLinks(readFileSync(link.page, 'utf8')).logs)
  console.log(`## Added project: ${link.name}

This folder is a project in the user's personal OS, **${link.os_name}**, at \`${link.os}\`. Call it ${link.os_name}.

- **Project page:** \`${link.page}\`. When an OS command (shutdown, brief, ingest) says to read or update the projects folder, use this page. Put new commitments under its Open tasks. Do not make a second page for this project here.
- **Daily logs:** \`${logs}/\` in this folder.
- **Everything else** the OS keeps (raw notes, wiki, frameworks, drafts) stays in ${link.os_name}. Do not make those folders here for it.
- **Other modules** the user sets up in this folder, such as CXL's Marketing Brain, Campaign Engine or Content Engine, keep their own files here. Let them make and use the folders they need, including \`projects/\`, \`raw/\` and \`wiki/\`.
- **The weekly lint** runs in ${link.os_name}. Ignore a reminder to run it here.
- Do not write these private paths into files that get committed in this project.`)

  // Shutdown saves lasting facts to .claude/memory. Claude reads its own memory folder, so load this one unless they are linked.
  const memory = join(here, '.claude', 'memory'), file = join(memory, 'MEMORY.md')
  let transcript
  try { transcript = JSON.parse(readFileSync(0, 'utf8')).transcript_path } catch {}
  if (existsSync(file) && !(transcript && real(join(dirname(transcript), 'memory')) === real(memory)))
    console.log(`\n### Saved facts for this project (\`.claude/memory/\`)\n\n${readFileSync(file, 'utf8').slice(0, 8000).trim()}`)
}

try { context() } catch {}
