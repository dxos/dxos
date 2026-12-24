---
'@dxos/client': minor
'@dxos/cli': minor
---

`dx` can run against an open Composer app instead of its own services: set `DX_HOST` to the URL of a Composer dev server or to the name of a desktop build (`composer`). A client can again use remote services over a WebSocket, by setting `runtime.client.remoteSource` to a `ws://`, `wss://` or `ws+unix://` URL or with `fromSocket(url)`.
