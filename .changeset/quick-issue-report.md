---
'@dxos/plugin-debug': patch
'@dxos/plugin-deck': patch
'@dxos/protocols': patch
---

"Report an issue" in the command palette files a Linear issue from one line, with optional details, severity, screenshot and debug logs, which are attached to the issue, and names the reporter. The report is saved locally and uploads in the background, with a toast for its progress, so submitting survives a reload or being offline. Dialogs such as search and the command palette open without a delay the first time. Binary values stored through `SqlService` stay binary instead of becoming base64 text.
