---
'@dxos/compute': patch
'@dxos/compute-runtime': patch
'@dxos/react-ui-trace': patch
---

The trace panel's process list shows the cloud on every process that runs on EDGE, including one the client's EDGE process manager lists (such as a meeting's participant process), not only those known from the trace. Processes the EDGE manager lists now carry `Process.LocationAnnotation`.
