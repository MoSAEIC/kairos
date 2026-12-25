---
name: setup
description: First step after adding Live JSON Messages. Checks for CXL's Personal OS and installs it only if there is no copy at all. Use when the user runs setup, has just added this add-on, or asks to get Personal OS because they don't have it.
---

# Set up

Run this from the user's project folder:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.mjs"
```

It checks first. It installs Personal OS from CXL only when there is no copy. If any copy exists, on or off, it installs nothing.

| `action` | What you do |
| --- | --- |
| `installed` | Say Personal OS was added, then give the `next` line. |
| `nothing_installed` | Say what was found and give the `next` line. |
| `ask_first` | Ask the user the question in `next`. Add `--confirmed-none` only after they answer no. Never answer for them. |
| `failed`, `needs_attention` | Stop. Show the reason. Don't try another way to install it. |

Never install, enable, disable or uninstall Personal OS yourself.
