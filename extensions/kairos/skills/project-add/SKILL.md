---
name: project-add
description: Add the current project to the user's Personal OS. Makes a project page and an index entry in their projects folder, and turns on daily logs inside this project. Use when the user wants to add, register, connect or track a project from the project's own folder.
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
| `preview` | Show the name, the overview, each change in plain words, and every line in `notes`. Ask for a yes. Then run the same command with `--yes`. |
| `added` | Say it is done and link the project page. Tell them to start a new session in this folder to load it. |
| `nothing_to_change` | Say it was already added. |
| `choose_folder`, `choose_personal_os`, `no_personal_os`, `name_taken` | Follow `next`. Ask the user. Never choose for them. |
| `refused`, `failed` | Stop and show the reason. Don't make the files another way. |

The logs come from the Personal OS plugin. If this session's context has no line that starts with `personal-os plugin`, say that logs will not be written until Personal OS is installed and turned on.
