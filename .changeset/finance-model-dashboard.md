---
'@dxos/react-ui-plot': minor
'@dxos/react-ui-board': minor
'@dxos/plugin-google': minor
'@dxos/plugin-script': minor
---

Finance gets one model with a portfolio dashboard, and IBKR becomes a connector that imports into it. `Plot` gains a `line` type for time series (ISO dates on a time axis, `dashed` series, and `masked` values for line and bar charts), and `Board.Root` takes `initialScroll: 'start'` for boards read from the top. `@dxos/plugin-google/Gmail` exposes the Gmail API service, its credentials and message types so a script can read mail without syncing a mailbox. Scripts may import `effect/Stream` and `@dxos/pipeline` to run pipeline stages, and `Database.resolve('dxn:<operation key>')` in a script resolves another plugin's operation for `Operation.invoke`, as in agent code mode.
