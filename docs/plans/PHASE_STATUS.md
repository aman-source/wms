# Phase Status

Update this file after each phase completes.

| Phase | Name | Status | Notes |
|---|---|---|---|
| 0 | Setup | pending | |
| 1 | Foundation | pending | |
| 2 | Core ledger + task engine | pending | LOAD-BEARING — do not skip gate |
| 3 | Inbound | pending | |
| 4 | Outbound | pending | |
| 5 | UI | pending | |
| 6 | ERP integration | pending | |
| 7 | Returns + cycle count | pending | |
| 8 | Offline PWA | pending | |
| 9 | Hardening | pending | |

## How to start a phase

Open new Claude Code session in `WMS/warden/`. Paste this prompt (replace N):

```
Read CLAUDE.md and docs/plans/2026-04-24-warden-wms-implementation.md.
Implement PHASE N. Use superpowers:test-driven-development before writing any code.
Use superpowers:dispatching-parallel-agents for independent subtasks.
Stop at the done-when gate and use superpowers:verification-before-completion before declaring done.
Do not start Phase N+1.
```
