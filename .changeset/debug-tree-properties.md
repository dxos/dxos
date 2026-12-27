---
'@dxos/devtools': minor
'@dxos/plugin-debug': patch
---

The objects tree in the debug panels reads as JSON: each row is `name: value` under its real property name, references open in place, and children, relations and a feed's messages are listed in their own groups. Secrets such as tokens and passwords are shown as redacted.
