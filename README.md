# Kairos

Kairos is a small collection of add-ons for Claude. Add it once, then install only the ones you want. Each add-on works without the others, and CXL's own plugins stay as CXL made them.

| Add-on | What it does |
| --- | --- |
| [Live JSON Messages](extensions/live-json-messages) | Checked handoffs between AI agents |
| [Kairos Projects](extensions/kairos-projects) | Add any project to your Personal OS, with its own page and daily logs |

## How it works with CXL's plugins

- Install and update Personal OS and the other CXL plugins from CXL, as usual. Kairos reads their files and never changes them.
- If a CXL update changes something an add-on relies on, that add-on stops and says so.
- Removing an add-on leaves CXL's plugins and your own files in place.

# Live JSON Messages

An add-on for people using CXL's Personal OS in Claude Code. It gives your agents a clear way to hand work to each other and checks that every message is complete.

One agent coordinates. It sends an **assignment**. The worker returns a **receipt** with evidence. The coordinator checks that evidence for itself and sends an **acknowledgment**. A small checker reads the messages and says what state the job is in.

This is independent work. It is not made or endorsed by CXL.

## Add it

You need Claude Code 2.1.275 or later and Node 22 or later.

**Desktop app**

1. Open **Customize → Plugins**. Click **Add → Add marketplace → Add from a repository**. If you don't see it, switch to **Chat** mode first.
2. Enter `MoSAEIC/kairos`, then add **Live JSON Messages**.
3. Fully quit and reopen Claude. Open your project folder in the **Code** tab, with **Environment** set to **Local**.

**Terminal**

```bash
claude plugin install live-json-messages --marketplace MoSAEIC/kairos
```

## Then run setup once

```
/live-json-messages:setup
```

This add-on works with [CXL's Personal OS](https://github.com/conversionxl/cxl-personal-os-plugins). Setup looks for it first:

| What you have | What setup does |
| --- | --- |
| No Personal OS | Installs one copy from CXL. It may first ask whether you ever added it in Customize → Plugins. |
| Personal OS, turned on | Uses it. Installs nothing. |
| Personal OS, turned off | Installs nothing and tells you to turn yours on. |
| Two copies turned on | Installs nothing and points you to [CXL's steps to keep one](https://github.com/conversionxl/cxl-personal-os-plugins#troubleshooting-a-local-copy-and-a-synced-copy). |
| A CXL starter-repo folder | Installs nothing. That folder already has it. |
| Anything unclear | Installs nothing and says why. |

CXL warns that two copies can run every hook twice, so setup never adds a second one. It never turns a copy on or off, or removes one. None of CXL's files are copied here.

If setup installed Personal OS for you, don't also add it in Customize → Plugins. That would make a second copy.

## Set up your folder

Installing Personal OS puts it in Claude. Your folder needs its own setup. Run `/personal-os:setup` once in the folder you want to use. Running it again does not overwrite your files.

If your folder came from a CXL starter repo, it already runs its own hooks. Leave it as it is.

## Use it

Ask Claude: "Use live JSON messages to hand this task to a worker and check the result."

To check for a second copy at any time, ask: "Check my Personal OS copies."

To see the message checker work on its own, run this from the `extensions/live-json-messages` folder of this repository:

```bash
node scripts/exchange.mjs < examples/3-acknowledgment.json
```

It prints:

```json
{"task_id":"example-1","status":"relayed_accepted"}
```

## What it does not do

- It does not send messages or start agents. Claude, or you, carries them.
- It does not prove who wrote a message. Anyone can copy a valid one.
- The coordinator is always named `chief-of-staff` in this version.

## Remove it

Desktop app: remove it in **Customize → Plugins**. Terminal:

```bash
claude plugin uninstall live-json-messages@kairos
```

Your Personal OS stays in place.

## License

[MIT](LICENSE). You can use, change and share this, including commercially. Keep the copyright notice.
