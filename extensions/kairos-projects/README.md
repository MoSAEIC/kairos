# Kairos Projects

Add any project to your Personal OS without leaving that project. Your Personal OS gets a page for it and a line in one index. The project gets its own daily logs.

This is independent work. It is not made or endorsed by CXL. It needs [CXL's Personal OS](https://github.com/conversionxl/cxl-personal-os-plugins), already set up in one folder, and Node 22 or later.

## Add a project

Open Claude in the project's folder and run:

```
/kairos-projects:add
```

Claude shows what it will create and waits for your yes. Then:

| Where | What you get |
| --- | --- |
| Your Personal OS, `projects/<name>/<name>.md` | A page for the project, made from your own template |
| Your Personal OS, `projects/index.md` | One line per added project, with links to its folder and its logs |
| The project, `daily-logs/` | Its own daily logs |

Start a new session in the project to load it. Nothing you already have is overwritten, and adding twice changes nothing.

## What works inside the project

These come from Personal OS. This add-on switches them on for the project:

- A log is written when a session ends, and missed days are filled in later.
- The two latest logs load when a session starts.
- Your place is saved before a long conversation is shortened, and restored after.
- A weekly team update is written from the project's logs.
- `/personal-os:shutdown` puts new tasks on the project's page in your Personal OS.

`raw/`, `wiki/`, `frameworks/`, `drafts/` and the weekly lint stay in your Personal OS folder.

## List and remove

`/kairos-projects:list` shows every added project and its last log. `/kairos-projects:remove` takes a project off the index and stops its logs. It keeps the logs and the page.

## Good to know

- **Logs are private.** Git is told to ignore them on your computer. Your `.gitignore` is not changed. If git already tracks a `daily-logs` folder in the project, it stays tracked and Claude tells you.
- **Past days use Claude.** Personal OS writes a log for each past day that has saved conversations in that project. Claude tells you how many before you say yes.
- **Names stay separate.** Each project is known by its full folder path. If two folders have the same name, Claude asks you for a different name for the second one.
- **Start Claude in the project's own folder.** Logs are not written when you start in a subfolder or in a git worktree.
- **One computer.** The list of added projects is kept in `~/.claude/kairos/projects.json`. Add the project again on another computer.
- Nothing is sent anywhere by this add-on.
