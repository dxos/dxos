# @dxos/feed

## 0.18.0

### Patch Changes

- f00bc5d: `Feed.walk` with a `limit` stops after `limit` items instead of reading the whole path, using a new index of block payload ids (migration 0007, built once on upgrade). A live query that reads a feed from the store, such as a walk of every branch, now re-runs on writes the index does not see, such as an agent writing on its own branch.
- Updated dependencies [05d19a3]
- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [12ba949]
- Updated dependencies [1ae3f18]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [6f5a3c5]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [48c6e00]
- Updated dependencies [94efc6d]
- Updated dependencies [b382ee0]
- Updated dependencies [02584ce]
- Updated dependencies [6dc833e]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [545ec28]
- Updated dependencies [65b8f0d]
  - @dxos/echo@0.18.0
  - @dxos/protocols@0.18.0
  - @dxos/async@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/sql-sqlite@0.18.0
  - @dxos/context@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0

## 0.17.0

### Minor Changes

- 28a98e7: `FeedStore.appendReplacing` appends a block and deletes the feed's earlier blocks in one transaction, and `FeedStore.appendLocal` now reads and writes in one transaction, so several connections to one SQLite file never take the same block sequence. `FeedProtocol.WellKnownNamespaces` gains `automerge`, and `Obj.setParent` now notifies subscribers of the object.

### Patch Changes

- cca2f41: Indexing, sync and storage issue far fewer SQLite statements. `FeedStore.append` creates a pulled batch's feeds in bulk and skips slot eviction when nothing collides, `FeedStore.trimAll` skips feeds without options when no host cap is set, the entity-meta and reverse-ref indexes write each batch in a few statements instead of several per object, and the OPFS SQLite clients (the in-process client and the worker) reuse prepared statements.
- d2fd7f2: The OPFS SQLite clients no longer cache `PRAGMA` statements, which act when compiled, so repeating a setting such as `synchronous` applies it again.
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [c1f845f]
- Updated dependencies [a458aef]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [aec19dd]
- Updated dependencies [a70fb5a]
- Updated dependencies [f7e965a]
- Updated dependencies [2f78880]
- Updated dependencies [9bcc167]
- Updated dependencies [b3a41d3]
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [3aef671]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [ece15ab]
- Updated dependencies [074e3e6]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [392bed0]
- Updated dependencies [c9c3867]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [2cebedc]
- Updated dependencies [f299590]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b159f41]
- Updated dependencies [ad3d5e0]
- Updated dependencies [768db81]
- Updated dependencies [901c1e4]
- Updated dependencies [e50d1e5]
- Updated dependencies [df65316]
  - @dxos/echo@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/context@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/util@0.17.0
  - @dxos/sql-sqlite@0.17.0
  - @dxos/async@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/log@0.17.0
  - @dxos/errors@0.17.0
  - @dxos/invariant@0.17.0

## 0.16.0

### Patch Changes

- @dxos/async@0.16.0
  - @dxos/context@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/sql-sqlite@0.16.0
  - @dxos/util@0.16.0
  - @dxos/protocols@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [0420f87]
- Updated dependencies [cd70a43]
- Updated dependencies [1e9c017]
- Updated dependencies [ef9aea9]
- Updated dependencies [37edd53]
- Updated dependencies [6d8c4ee]
  - @dxos/protocols@0.15.0
  - @dxos/sql-sqlite@0.15.0
  - @dxos/async@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/util@0.15.0
  - @dxos/context@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [1819960]
  - @dxos/effect@0.14.0
  - @dxos/sql-sqlite@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/async@0.14.0
  - @dxos/context@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [cb1e218]
- Updated dependencies [e99ee70]
- Updated dependencies [1894fc1]
  - @dxos/util@0.13.0
  - @dxos/async@0.13.0
  - @dxos/context@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/log@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/sql-sqlite@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/keys@0.13.0

## 0.12.0

### Minor Changes

- 34e4fb7: Add optional at-rest encryption for feed blocks. `FeedStore` accepts a `Cypher` that decides per feed whether to seal block payloads and provides encrypt/decrypt; without one, blocks are stored as plaintext (no encryption by default). Blocks gain `encryptionKeyId` + `iv` envelope fields, and a reference `WebCryptoCypher` (AES-256-GCM) ships for the browser, Node, and Cloudflare Workers.

### Patch Changes

- 707fd04: Feed sync heals a namespace whose server lost acknowledged positions: the positions the server re-issues are adopted, the namespace is replayed and the displaced blocks are pushed again, instead of every push and pull of that namespace failing forever. A rollback is also caught once other clients have written the server back past this one's cursor: a held block arriving at a new position counts like a displacement, and every query response names the block the server holds at the requested position so a client holding a different one there replays too. The first server token a client sees is verified by re-fetching the block at its cursor rather than forcing a full re-sync, a failing pull backs off without taking the other spaces' polling schedule with it, a space the server reports deleted (`Error` reply coded `space_deleted`) is left out of sync until the next reconnect instead of timing out on every run, `Error` replies carry the request id so a failed request no longer waits out its timeout, and a reply carrying fewer positions than blocks fails the push instead of silently leaving the tail pending.
- c993432: `EchoHost.updateIndexes` now runs an index pass only when something it reads has changed since the last pass began: a saved document, new feed blocks, or an unfinished batch. A request that finds nothing pending waits for any pass in flight and returns. In production traces 99.6% of passes were such requests, each re-reading every space's feed cursor and every document's heads to index nothing, at a median of 89 ms of worker time.

  Requests are now attributed on the pass span: `rpc-update-indexes` for the client's `DataService.updateIndexes`, `feed-scoped-query` for a feed-scoped query opening, and `epoch` for epoch creation, instead of one label for all three.

  `FeedStore` keeps each space's cursor token in memory after its first read, since the token is written once and every poll validated it with a query.

- 0b2f04a: A document that is `ready` locally but whose heads disagree with a peer's is now resynced once per head pair, so a push that never landed gets retried instead of leaving the space's sync progress stuck. The repo-wide share-policy kick is throttled in proportion to the number of loaded documents, which stops a loop that re-probed every document every few seconds.

  `deleteSubductionRemoteHeads` (echo-host) deletes the Subduction `remote-heads` records a profile accumulated while edge came back under a new identity after every restart. They are sync bookkeeping that is re-learned on the next sync. When they outnumber the other rows, the chunk table is rebuilt in one transaction instead of deleting them row by row. It runs once on every profile's next open.

  `FeedStore` no longer scans the whole `blocks` table for every pulled block: evicting a block's position slot now uses two index searches instead of one `OR` that SQLite planned as a table scan, which kept the storage worker saturated during a large initial feed sync.

- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [6388838]
- Updated dependencies [e954c0f]
- Updated dependencies [9ef5485]
- Updated dependencies [22bea85]
- Updated dependencies [a069511]
- Updated dependencies [066b35d]
- Updated dependencies [b4ceea2]
- Updated dependencies [bdb02cd]
- Updated dependencies [48eb05d]
- Updated dependencies [73daef4]
- Updated dependencies [fd23a8b]
- Updated dependencies [4e417e9]
- Updated dependencies [194b1d3]
- Updated dependencies [7575cb6]
- Updated dependencies [23d2d8c]
- Updated dependencies [782a442]
- Updated dependencies [472ca95]
- Updated dependencies [e56276b]
- Updated dependencies [967b130]
- Updated dependencies [882ac2a]
- Updated dependencies [3ea0b0f]
- Updated dependencies [ce194c0]
- Updated dependencies [4aa6a33]
- Updated dependencies [9d2466a]
- Updated dependencies [78e5596]
- Updated dependencies [b1bb838]
- Updated dependencies [4689d66]
- Updated dependencies [e207c68]
- Updated dependencies [df93cc2]
- Updated dependencies [4663f24]
- Updated dependencies [2896a58]
- Updated dependencies [9e91762]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [f8bfba0]
- Updated dependencies [74acdc6]
- Updated dependencies [a24c7fb]
- Updated dependencies [09fedd7]
- Updated dependencies [56276cd]
- Updated dependencies [e8088ea]
- Updated dependencies [1a3de22]
- Updated dependencies [85e6347]
- Updated dependencies [6dadb41]
  - @dxos/effect@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/sql-sqlite@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/util@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/context@0.12.0
  - @dxos/keys@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/context@0.11.1
- @dxos/effect@0.11.1
- @dxos/errors@0.11.1
- @dxos/invariant@0.11.1
- @dxos/keys@0.11.1
- @dxos/log@0.11.1
- @dxos/protocols@0.11.1
- @dxos/sql-sqlite@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [aea1e6e]
- Updated dependencies [3f1fc67]
- Updated dependencies [962c8cd]
- Updated dependencies [6a03a30]
- Updated dependencies [f6a01e3]
- Updated dependencies [c727a43]
- Updated dependencies [114fb98]
- Updated dependencies [b591791]
- Updated dependencies [c727a43]
- Updated dependencies [08a3eea]
  - @dxos/async@0.11.0
  - @dxos/util@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/log@0.11.0
  - @dxos/context@0.11.0
  - @dxos/effect@0.11.0
  - @dxos/sql-sqlite@0.11.0
  - @dxos/errors@0.11.0
  - @dxos/invariant@0.11.0
