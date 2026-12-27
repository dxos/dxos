---
'@dxos/halo': minor
'@dxos/halo-adapter-client': patch
'@dxos/plugin-space': minor
---

`org.dxos.operation.space.create` and `org.dxos.operation.space.delete` also run on EDGE, where there is no `Client`: there they go through HALO's `Space.Service`, which EDGE serves for the invocation's caller. `Space.ServiceApi` gains `delete` (and `Space.deleteSpace`). `space.delete` now takes `{ spaceId }` instead of a live `{ space }`, and `space.create`'s output `space` is optional, since EDGE has no client to open the space in. Create is marked `write` and delete `destructive`.
