---
'@dxos/plugin-client': patch
---

Fix the app's `SqlService` going dead after the tab that ran the shared worker was closed, in a client without the boot cache: every later assistant prompt was lost until a reload. A call the old connection left unanswered now fails with a `SqlError` instead of an interrupt.
