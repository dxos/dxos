---
'@dxos/plugin-kanban': patch
'@dxos/compute': patch
---

plugin-kanban and plugin-crm build an EDGE bundle, so the Sales funnel, Organization research and Inbox assistant routine templates run from a remote trigger. A Script object that a trigger or routine runs is now bounded by 10 minutes rather than the script runner's 60-second default, which ended a mail pipeline such as Draft replies before it saved its first page.
