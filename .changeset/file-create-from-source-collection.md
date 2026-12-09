---
'@dxos/plugin-file': patch
---

`createFromSource` now files the new File in the space's collections through `SpaceOperation.AddObject`, as an upload does, so a file an agent saves shows up under Collections instead of only in the database.
