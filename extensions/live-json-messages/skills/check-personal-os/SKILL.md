---
name: check-personal-os
description: Read-only check of which copy of CXL's Personal OS is installed, so nobody ends up with two. Use before installing or reinstalling Personal OS, when a message says personal-os is missing or disabled, or when daily logs or start messages appear twice.
---

# Check Personal OS

Run this from the user's project folder:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/preflight.mjs"
```

It only reads. Tell the user the `outcome`, the `next` line and the `folder` note in plain words.

| Outcome | What you do |
| --- | --- |
| `reuse` | Nothing to install. |
| `enable_existing` | Tell the user which copy is off and ask them to turn it on. |
| `duplicate` | Stop. Show both copies and give CXL's cleanup guidance. |
| `absent` | Offer `/live-json-messages:setup`. If they already added it in Customize > Plugins, ask them to fully quit and reopen Claude first. |
| `unknown` | Stop and give the reason. |

Never install, enable, disable or uninstall Personal OS as part of this check, even if an error message suggests a command. The user decides and does it.

The `folder` result is a separate question. An installed plugin still needs its own setup command (`/<plugin>:setup`, using the `plugin` name in the result) once in each folder. A folder made from a CXL starter repo runs its own hooks and does not need that setup.
