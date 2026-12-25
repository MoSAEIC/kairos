---
name: project-add
description: Add the current folder as a project in the user's personal OS (CXL's Personal OS, whatever they named theirs). Makes its page there from the OS's own template and switches on the OS's daily logs here. Use when the user wants to add, register, connect or track a project from the project's own folder.
---

# Add this project

1. Read what this project already says about itself: its README, CLAUDE.md or planning files. Write a two-sentence overview and one next step from what you read. If you can't tell, leave them out. Never invent them.
2. Preview. This changes nothing:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/projects.mjs" add --name "<project name>" --overview "<overview>" --next-action "<next step>"
```

You can also pass `--status`, `--priority` (P1 to P3) and `--cadence` (weekly, monthly, quarterly) when the user gives them. Put the text in single quotes if it contains `$` or backticks.

3. Act on `action`:

| `action` | What you do |
| --- | --- |
| `preview` | Show the name, the overview, each change in plain words, and every line in `notes`. If `os_name_confirmed` is false, also ask if `os_name` is what they call their OS. Ask for a yes. Then run the same command with `--yes`, and with `--os-name "<name>"` once they confirm or correct it. |
| `added` | Say it is done and link the project page. Tell them to start a new session in this folder to load it. |
| `nothing_to_change` | Say it was already added. |
| `choose_folder`, `choose_os`, `no_os`, `name_taken`, `no_plugin` | Follow `next`. Ask the user. Never choose for them. |
| `refused`, `failed` | Stop and show the reason. Don't make the files another way. |

Always call their OS by the name in `os_name`.
