---
'@dxos/protocols': patch
---

Binary values written or read through `SqlService` stay binary; they were stored as base64 text.
