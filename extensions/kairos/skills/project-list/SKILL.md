---
name: project-list
description: List every project in the user's personal OS, read from its own project pages, with status and next step. Also shows which ones live in their own folder and when they last wrote a log. Use when the user asks which projects they have, or which are added, connected or tracked.
---

# List projects

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/projects.mjs" list
```

Show one table titled with `os_name`: project (linked to `page`), status, next step, folder, last log. A project with no `folder` lives inside the OS. Point out any `state` that is not `ok`:

- `folder_missing`: the project moved or was deleted. Offer `/kairos:project-remove`.
- `logs_off`: offer to run `/kairos:project-add` in that project again. It puts back what is missing.

For any other `action`, follow `next` or show the reason.
