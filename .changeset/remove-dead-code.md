---
'@dxos/echo': minor
'@dxos/plugin-markdown': minor
---

Remove deprecated and unused exports that had no remaining callers, including the legacy `@dxos/rpc` client/server helpers, `defineObjectMigration` (use `Migration.define`), `@dxos/async` `trigger()`, `ObservableValue` and `streamToArray`, `@dxos/react-client` `useKeyStore`, and `@dxos/shell` `ShellProvider`; see the PR for the full list. Breaking for any consumer still importing one of these names.
