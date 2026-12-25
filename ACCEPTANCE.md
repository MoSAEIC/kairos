# Acceptance: Personal OS is installed only when it is missing

**Criterion.** Setup installs one copy of CXL's Personal OS when there is none. If any copy exists, on or off, it installs nothing. It never turns a copy on or off, or removes one.

**How it holds.** `/live-json-messages:setup` reads Claude's plugin list, then runs Claude Code's own install command only when the list has no copy. It looks again right before installing and once more after. There is no start-up hook.

**Why not Claude's automatic dependency install?** On Claude Code 2.1.358 it turned a disabled copy back on without asking, and it could not fetch Personal OS unless CXL's marketplace had already been added. The documentation also says a copy from Customize > Plugins does not count for an add-on installed from the terminal. So `plugin.json` declares no dependency, and the marketplace file has no `allowCrossMarketplaceDependenciesOn`.

## Evidence, December 25, 2026

Claude Code 2.1.358, Personal OS 0.4.7, macOS, separate throwaway profiles.

| Case | How it was tested | Result |
| --- | --- | --- |
| No copy | Real install | Asked first. After "no", added CXL's marketplace and one copy |
| Setup run again | Real install | Nothing installed |
| Local copy on | Real install | Nothing installed |
| Local copy off | Real install | Nothing installed; the copy stayed off |
| Synced copy, two copies, unknown copy, starter-repo folder, copy appearing during setup, failed download | Stand-in `claude` command | Nothing installed |

## Not yet tested

- Adding this repository in Customize > Plugins, and a real `personal-os@synced` copy. Both need a signed-in account.
- Setup started from the chat command by a live agent. The script behind it was tested directly.
- Setup on Windows and Linux with a real install.
