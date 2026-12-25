---
# multiple-changesets: a calls fix, a chat default and a debug command that are unrelated to each other
'@dxos/plugin-debug': minor
'@dxos/plugin-client': minor
---

The Debug plugin can create a test account in dev and preview environments: from the command palette, from the Account page, or by asking an agent. `bindTestAccount` moves from `@dxos/plugin-client/testing` to `TestAccount.bind` in `@dxos/plugin-client/TestAccount`.
