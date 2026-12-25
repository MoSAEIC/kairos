---
name: project-remove
description: Take a project out of the user's Personal OS index and stop its daily logs. Keeps the logs and the project page. Use when the user wants to remove, disconnect or stop tracking a project.
---

# Remove a project

Preview first. This changes nothing:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/projects.mjs" remove
```

It uses the project in the current folder. For another one, add `--project "<folder>"`.

Show what would change and say that the logs and the project page are kept. After the user says yes, run it again with `--yes`. On `not_found`, follow `next`. Never delete the logs or the page yourself.
