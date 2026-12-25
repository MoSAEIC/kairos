# Live JSON Messages

Checked JSON handoffs between a coordinating agent and a worker agent, for people using CXL's Personal OS. The coordinator sends an assignment, the worker returns a receipt with evidence, and the coordinator checks that evidence before accepting it. The included checker reports the state of each job. It needs Node 22 or later and installs no packages.

Install instructions, limits and removal steps are in the README at the top of this repository.

```
/plugin install live-json-messages --marketplace MoSAEIC/kairos
```

Then run `/live-json-messages:setup`.
