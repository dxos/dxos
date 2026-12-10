---
'@dxos/plugin-script': patch
'@dxos/plugin-inbox': patch
---

The Pipeline skill's instructions end with a reference generated from the pipeline operations and the mail and task schemas: each operation's key and input, each type's fields, and how to make a task list. The Inbox skill gains a `tasks` resource whose stage files what an email asks of the user into a task list, keyed by the email so a rerun files no duplicates.
