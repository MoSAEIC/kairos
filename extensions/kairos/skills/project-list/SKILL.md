---
name: project-list
description: List the projects added to the user's Personal OS, where each one lives, and when it last wrote a log. Use when the user asks which projects are added, connected or tracked.
---

# List added projects

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/projects.mjs" list
```

Show one table: project (linked to `record`), folder, last log. Point out any `state` that is not `ok`:

- `folder_missing`: the project moved or was deleted. Offer `/kairos:project-remove`.
- `page_missing` or `logs_off`: offer to run `/kairos:project-add` in that project again. It puts back what is missing.
