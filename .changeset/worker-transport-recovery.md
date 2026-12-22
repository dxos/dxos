---
'@dxos/async': patch
'@dxos/echo': patch
'@dxos/plugin-markdown': patch
---

Edits are no longer stranded in memory when WebKit's network process dies under the native app: the client detects that the ports to its worker and to the tab coordinator are dead, reopens the link, replaces the worker and writes the pending changes to disk, including feed items and their deletions, and the UI keeps redrawing. On macOS, Cmd+Q, Dock Quit and logout wait for unsaved changes. The sync status popover lists changes not yet on disk, the progress indicator shows an offline icon and hides replication progress while disconnected, and the help menu no longer changes height during an update check.
