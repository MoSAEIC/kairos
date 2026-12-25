// Session start. Tells Claude where this project's page is, so Personal OS commands update the right file.
// Reads only. Prints nothing in a folder that was not added.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { folderName, isPersonalOS, readRegistry, real, recordPath } from '../scripts/lib.mjs'

function context() {
  if (process.env.CC_AUTO_SHUTDOWN || !process.env.CLAUDE_PROJECT_DIR) return
  const here = real(process.env.CLAUDE_PROJECT_DIR)
  const {projects} = readRegistry()
  const p = projects.find(row => row.path === here)
  if (!p) {
    const count = projects.filter(row => row.os === here).length
    if (count) console.log(`## Added projects\n\n${count} ${count === 1 ? 'project lives' : 'projects live'} outside this folder and ${count === 1 ? 'keeps its' : 'keep their'} own daily logs. \`${folderName(here, 'projects')}/index.md\` lists where. For a brief, a team update or a question about one of them, read its logs there too.`)
    return
  }
  if (!isPersonalOS(p.os)) return console.log(`## Added project\n\nThis folder was added to a Personal OS at \`${p.os}\`, but that folder is missing. Tell the user once.`)
  console.log(`## Added project: ${p.name}

This folder is a project in the user's Personal OS at \`${p.os}\`.

- **Project page:** \`${recordPath(p)}\`. When a Personal OS command says to read or update \`projects/\`, use this page. Put new commitments from \`/personal-os:shutdown\` under its Open tasks. Do not create a \`projects/\` folder here.
- **Daily logs:** \`${p.logs}/\` in this folder.
- **Everything else** (\`raw/\`, \`wiki/\`, \`frameworks/\`, \`drafts/\`) belongs in the Personal OS folder. Do not create those here for Personal OS.
- **Weekly lint** runs in the Personal OS folder. Ignore a reminder to run it here.
- Do not write these private paths into files that get committed in this project.`)

  // Shutdown saves lasting facts to .claude/memory. Claude reads its own memory folder, so load this one unless they are linked.
  const memory = join(here, '.claude', 'memory')
  const file = join(memory, 'MEMORY.md')
  let transcript
  try { transcript = JSON.parse(readFileSync(0, 'utf8')).transcript_path } catch {}
  if (existsSync(file) && !(transcript && real(join(dirname(transcript), 'memory')) === real(memory)))
    console.log(`\n### Saved facts for this project (\`.claude/memory/\`)\n\n${readFileSync(file, 'utf8').slice(0, 8000).trim()}`)
}

try { context() } catch (error) { console.log(`## Added projects\n\n${error.message} Tell the user once.`) }
