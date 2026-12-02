---
'@dxos/react-ui-plot': minor
'@dxos/plugin-google': minor
---

Finance gets one model with a portfolio dashboard, and IBKR becomes a connector that imports into it. `Plot` gains a `line` type for time series (ISO dates on a time axis, `dashed` series, and `masked` values for line and bar charts), `Board.Root` takes `initialScroll: 'start'` for boards read from the top, and `@dxos/plugin-google/Gmail` exposes the Gmail API service, its credentials and message types so a script can read mail without syncing a mailbox.
