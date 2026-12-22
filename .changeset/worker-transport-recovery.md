---
'@dxos/echo': patch
'@dxos/plugin-markdown': patch
---

Edits are no longer stranded in memory when WebKit's network process dies under the native app: the client detects that its worker's ports are dead, replaces the worker and writes the pending changes to disk. The sync status popover lists changes not yet on disk, replication progress is hidden while offline, and the help menu no longer changes height during an update check.
