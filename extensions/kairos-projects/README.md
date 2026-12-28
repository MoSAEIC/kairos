# Kairos Projects

Add any project to your personal OS without leaving that project. Your OS gets a page for it. The project gets its own daily logs.

Kairos extends [CXL's Personal OS](https://github.com/conversionxl/cxl-personal-os-plugins). It does not replace any of it. This is independent work, not made or endorsed by CXL. You need Personal OS installed and set up in one folder, and Node 22 or later.

## Install it

```
/plugin install kairos-projects --marketplace MoSAEIC/kairos
```

If you installed it under its old name, `kairos`, Claude moves you to the new name when the marketplace updates. The commands are now `/kairos-projects:add`, `list` and `remove`. Projects you already added keep working.

## Add a project

Open Claude in the project's folder and run:

```
/kairos-projects:add
```

Claude shows what it will create and waits for your yes. Then:

| Where | What you get |
| --- | --- |
| Your OS, in its projects folder | A page for the project, made from your OS's own template |
| The project, `daily-logs/` | Its own daily logs, written by Personal OS |

Start a new session in the project to load it. Nothing you already have is overwritten, and adding twice changes nothing.

## What comes from Personal OS, and what Kairos adds

| Part | Who does it |
| --- | --- |
| Writing logs, filling in missed days, loading the last two logs, the weekly team update | Personal OS. Kairos switches it on in the project. |
| The page layout, the template and your own folder names | Personal OS. Kairos asks it. |
| Brief, shutdown and lint | Personal OS. Kairos tells Claude which page belongs to this project. |
| Adding or removing a project from outside the OS folder | Kairos |
| Keeping the project's logs out of git | Kairos |
| Listing all projects | Kairos, reading your OS's own pages. It keeps no list of its own. |

## If you renamed things

Call your OS and its folders whatever you like. Kairos finds the folder by the marker Personal OS leaves in it, works out the name from your own files, and checks the name with you once.

It also reads the Personal OS plugin's own files each time, so it keeps working if CXL renames the plugin or its commands. If CXL changes how the plugin works, Kairos stops and says so.

## List and remove

`/kairos-projects:list` shows every project in your OS. `/kairos-projects:remove` disconnects one you added and stops its logs. It keeps the logs and the page.

## Remove this add-on

1. Run `/kairos-projects:remove` in each project you want to disconnect.
2. Then uninstall Kairos Projects.

If you skip step 1, nothing breaks, but Personal OS keeps writing daily logs in those projects.

## Good to know

- **CXL's other plugins work in an added project.** Marketing Brain, Campaign Engine and Content Engine can make the folders they need there.
- **Logs are private.** Git is told to ignore them on your computer. Your `.gitignore` is not changed. If git already tracks a `daily-logs` folder in the project, it stays tracked and Claude tells you.
- **Past days use Claude.** Personal OS writes a log for each past day that has saved conversations in that project. Claude tells you how many before you say yes.
- **Names stay separate.** If two folders have the same name, Claude asks you for a different name for the second one.
- **Start Claude in the project's own folder.** Logs are not written when you start in a subfolder or in a git worktree.
- **The weekly lint** stays in your OS folder.
- **Another computer:** add the project again there.
- Nothing is sent anywhere by this add-on.
