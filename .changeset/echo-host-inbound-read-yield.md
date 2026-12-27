---
'@dxos/echo-host': patch
---

Inbound sync no longer blocks the worker for seconds while it catches up. `EchoNetworkAdapter` used to handle every buffered frame of an EDGE batch in one task, so timers, RPCs and the storage watchdog waited until the whole batch was done. It now yields between frames once a slice has run 13 ms.
