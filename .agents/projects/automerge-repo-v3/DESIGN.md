# automerge-repo v3 — Design

Move dxos and edge from `@automerge/automerge-repo@2.6.0-subduction.49` + `@automerge/automerge-subduction@0.21.0`
to `@automerge/automerge-repo@3.0.0-beta.1` + `@automerge/automerge-repo-subduction@3.0.0-beta.1` +
`@automerge/subduction@0.29.0-automerge-repo-niceties.0`. `@automerge/automerge` stays at 3.5.0.

## What v3 changes

- `Repo` takes one `backend` (a sedimentree backend). Network adapters, storage adapters, `sharePolicy`,
  `StorageSubsystem` and the classical automerge sync protocol are gone.
- The Subduction backend (`SubductionBackend`) owns sync. Each open document runs one native `loadAndWatch`
  stream that syncs across connections; the JS `SubductionSource`, `AdapterConnections`, `SyncScheduler` and
  `NetworkAdapterTransport` that our v2 patch changed no longer exist.
- Storage is a string-keyed adapter (`SubductionStorageAdapterInterface`: `loadMany`, `loadPrefix`, `list`,
  `saveBatch`, `removeBatch`, `removeRange`). Keys: `subduction/ids/<tree>`,
  `subduction/trees/<tree>/{commits,fragments}/{signed,blob}/<head>`.
- Network is `SubductionNetworkAdapterInterface` (`start(connect)`, `stop()`): adapters only produce
  `Transport`s; the backend authenticates them.
- Authorization is a `SyncPolicy(documentId, peerId) → SyncRuleSignal { access, announce }`, replacing the four
  `SubductionPolicy` hooks.
- `create`, `import`, `clone`, `handle.change` and `repo.delete` are async; `findWithProgress` is deprecated for
  `query`; handles from `find`/`create` are always ready.
- `@automerge/subduction` 0.29 replaced its wrapper classes with hex strings and POJOs.

## Verified facts

- **Wire compatibility.** A 0.21 peer and a 0.29 peer handshake and sync a commit in both client/server roles
  (node, in-memory transport). Edge and clients can ship independently.
- **Sedimentree ids.** v3 zero-pads a 16-byte document id to 32 bytes, as v2 did, so stored trees, edge data and
  existing URLs keep resolving.
- **Record bytes are unchanged.** v2 and v3 store the same signed records and blobs; only the key encoding moved
  from a CBOR array to a `/`-joined string. The local migration is therefore a pure key rename (no re-encoding).
- **An engine that loaded a tree does not see a repair.** When 0.29 holds two fragments with the same head, a
  tie-break on their content picks one, not arrival order, so a repair written through a serving engine may be
  ignored. The repair overwrites the record at the same storage key, so an engine built after it reads only the
  repaired fragment: repairs and imports run on a separate, short-lived engine before the serving engine is built.
- **Concatenated record blobs load with `A.load`.** The docType's `apply` does exactly that, so `exportDoc` and
  `readStoredChanges` return the stored blobs (fragments first) without loading the document.

## Decisions

- **D-1 (user:mykola) — one pass.** dxos and edge move together; validation runs on the linked result.
- **D-2 (user:mykola) — Subduction everywhere.** Classical sync is deleted. A host with no edge runs Subduction
  over the mesh (`EchoNetworkAdapter` transports) only.
- **D-3 (user:mykola) — migrate local data in place.** A one-time SQLite migration renames v2 Subduction keys to
  the v3 layout and imports documents that exist only as classical chunks.
- **D-4 (user:mykola) — edge runs the branch prerelease** `@automerge/subduction@0.29.0-automerge-repo-niceties.0`,
  the version v3 requires.
- **D-5 (agent:claude) — the patch is re-judged, not rebased.** Every behaviour the v2 patch fixed is either shown
  correct in v3 by a test, moved into dxos code (where it lives in code we own: the transport bridge), or raised
  upstream. No `patchedDependencies` entry for automerge-repo or the Subduction backend.
- **D-6 (agent:claude) — the storage adapter is the change feed.** Every engine write (local or inbound) passes
  through `saveBatch`, so the SQLite adapter reports which trees changed. That replaces `_afterSave` and the
  `subduction-detached-data` event: an unopened document that receives data is reported the same way.
- **D-7 (agent:claude) — heads come from Subduction.** `SqliteHeadsStore`, its `heads` migrations and the
  `DataService.reIndexHeads` work are deleted (`reIndexHeads` answers `Effect.void`, since there is no index left
  to rebuild). Point lookups use `getHeads`, the full scan uses `getAllHeads`. The cost is measured in validation.
- **D-8 (agent:claude) — handle lookup is ours.** v3 `repo.handles` still rebuilds an object per access (O(n)), so
  the host reads handles through the lease registry (`leases.peek(id).state()`), not `repo.handles`.
- **D-9 (agent:claude) — a denial is re-evaluated, not waited out.** A v3 deny blocks both directions and the
  backend does not ask again. `DocumentSyncPolicy` keeps one settable signal per (document, peer) and the host
  re-evaluates denied entries on: a local or remote collection update, `kickStalledSync`, peer bind, an auth-scope
  change (that peer's entries) and quarantine (that document). It then calls `syncDocument` for every granted
  document that is open.
- **D-10 (agent:claude) — no patched third-party packages are published.** The v2 patch and the
  `stage-patched-packages.mjs` step in `pkg-pr-new-publish.sh` are deleted: consumers install stock v3.
- **D-11 (agent:claude) — the self-checkpoint repair stays.** `0002_self_checkpointed_fragments` still runs on
  every open, because 0.29 can still write such fragments. It scans with one SQL `GLOB` over fragment keys, checks
  the blob with blake3 (`@noble/hashes`), and opens a migration engine only when a rewrite is due.

## v2 patch → v3

| v2 patch behaviour                                                        | v3 status                                                    |
| ------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `Repo.getHandle` O(1)                                                     | Lease registry lookup (D-8).                                 |
| `find()` fast path for a bare id                                          | `repo.query(id)` returns the existing query (D-8).           |
| `isLoadBlocked` (quarantine during an in-flight load)                     | Host refuses before `find`; evicts after; native has no hook. |
| `document-load-failed` (OOM → quarantine)                                 | Query `failed` state; host quarantines on it.               |
| `subduction-peer-bound` (subduction peer → repo peer)                     | Transport bridge knows it: `connect()` resolves to the peer. |
| `subduction-detached-data`                                                | Storage change feed (D-6).                                   |
| `hasPendingSubductionSync` (defer eviction)                               | Dropped: native persists inbound records for closed trees.   |
| Sync-round concurrency cap (`MAX_IN_FLIGHT_DOC_SYNCS`)                    | Native scheduling; measure with bladerunner.                 |
| Late-peer grace / per-peer rounds                                         | Native streams; measure with a slow-peer test.               |
| Abort rounds on full disconnect                                           | Native; test.                                                |
| `detach` drops the entry on eviction                                      | Native session release; test re-open after eviction.         |
| Handshake-frame filter on a reset link; disconnect callback on peer loss  | Transport bridge (dxos code).                                |
| Reconnect ordering (`disconnectFromPeer` before re-handshake)             | Transport bridge (dxos code).                                |
| `StorageSubsystem` compaction guard; heads compare                        | Gone with `StorageSubsystem`.                               |
| `containsSedimentreeId` single-key check                                  | v3 bridge uses `loadMany([ids/<tree>])`; nothing to do.      |
| `DocSynchronizer` `hasInitialHeads` cache                                 | Gone with classical sync.                                    |

## Components (dxos, `@dxos/echo-host`)

- **`SqliteStorageAdapter`** implements `SubductionStorageAdapterInterface` over the existing `automerge_chunks`
  table (string keys in the key column), keeps the chunk write queue, and reports the changed tree ids per
  committed batch through `afterSave(treeIds)` (D-6).
- **SQL migration `chunks/0003_v3_key_layout`** renames v2 keys in one transaction:
  `[subduction, commits|fragments, t, h]` → `subduction/trees/t/{commits,fragments}/signed/h`,
  `[subduction, blobs|fragment-blobs, t, h]` → `…/blob/h`, writes `subduction/ids/t`, deletes orphan halves and
  `remote-heads`.
- **Subduction migrations** run before the serving engine, each through `migrationEngine(storage, signer)`, which
  builds a `SubductionBackend` + `Repo`, runs the work, flushes and shuts down. `0003_import_classical_documents`
  imports documents that exist only as classical chunks through `repo.import(binary, { docId })`, then deletes
  the chunks and both heads tables.
- **`EchoSubductionNetwork`** implements `SubductionNetworkAdapterInterface` over `EchoNetworkAdapter`: one
  `Transport` per peer candidate, framed as `subduction-connection` messages, with the handshake-frame filter, the
  disconnect callback and the reconnect ordering (`disconnectFromPeer` before a re-handshake) carried over from
  the v2 patch. `onPeerBound` / `onPeerUnbound` feed the sync policy.
- **`DocumentSyncPolicy`**: `access` = `adapter.shouldAdvertise(peer, { documentId })` and not quarantined,
  `announce` follows it; re-evaluation per D-9.
- **`DocumentLeaseRegistry`** owns open documents: `acquire` opens through `repo.query(id)`, the last release
  evicts after `EVICT_IDLE_DELAY` (flush, then `removeFromCache`), and replication leases hold a document open
  until its sync settles.
- **`AutomergeHost`**: always Subduction (`useSubduction` is gone). The classical branch, `_peerHeads`,
  `_documentsToRequest`, the share-policy kick and `peerMetadataByPeerId` are deleted; `resyncDocument` →
  `backend.syncDocument`; `loadDoc` waits on the query (`unavailable` is transient); `exportDoc` /
  `readStoredChanges` / `hasDocOnDisk` read Subduction blobs; an out-of-memory `failed` query quarantines.
- **`CollectionSynchronizer`** stays: it is DXOS's own protocol over `EchoNetworkAdapter` and still decides which
  documents to open for replication.

## Heads index

`SqliteHeadsStore` existed so collection sync, the indexer's change detection, client sync, directory snapshots
and the backlog count get heads without loading Automerge. Its writer (`_afterSave`) is gone in v3, and Subduction
answers the same question natively, with hex commit ids that are the same strings as Automerge heads. So:

- `getHeads(ids)` answers a ready document from its handle and any other from `subduction.getHeads`.
- `getStoredHeads` and `listDocumentHeads` read `getHeads` / `getAllHeads`.
- The change feed is storage `afterSave(treeIds)` → a deferred task that reads engine heads and emits
  `documentHeadsChanged` / `documentsSaved`.

Engine heads cost grows faster than the document count (warm, 5 000 docs: about 470 ms per full pass), so the host
keeps an in-memory heads cache: `afterSave` and `removeDocument` drop an entry and bump its version, a read caches
only if the version held, and `listDocumentHeads` makes one `getAllHeads` pass and then re-reads only saved trees.
Warm calls at 5 000 docs take 68–81 ms (about 15 µs per doc, flat). Cold calls still go through the engine.

## Edge

Edge runs Subduction directly (no automerge-repo in production): `SubductionAutomergeReplicator` (DO),
`DurableObjectSedimentreeStorage`, `SubductionTransport`, migration 0003 and the WASM reinit patch move to the 0.29
API. The DO SQLite schema stays; record bytes are unchanged. Edge's catalog follows dxos for automerge-repo, and
the dxos-owned automerge-repo patch leaves edge with it.

## Validation

1. Baseline: local edge stack at HEAD, dxos at HEAD, bladerunner `edgeJoinLatency` (100 objects, 5 joiners) ×3.
2. After: dxos linked into edge (`pnpm link-packages`), full dxos suite, edge suites, the same bladerunner run ×3.
3. Compare medians per metric. The local stack measures `cf dev`, so only the before/after difference counts.

Baseline medians (ms), dxos `f6c6a70b`, edge `main`, local stack:

| Run | Invitation | Space ready | Replication | Accept to synced |
| --- | ---------- | ----------- | ----------- | ---------------- |
| 1   | 1780       | 4696        | 5293        | 6774             |
| 2   | 1854       | 5566        | 5625        | 8316             |
| 3   | 2530       | 11035       | 16152       | 18708            |

Run 3 is slow in every phase, so the comparison uses the median of the three runs per metric.

Setup notes for the local stack:

- Start it with `node scripts/with-cf-token.mjs bun scripts/stack.mjs start` in edge.
- `@cloudflare/vite-plugin@2.0.0-rc.5` drops the WebSocket subprotocol on upgrade (no `handleProtocols`), so
  bladerunner clients fail to connect. A local `node_modules` patch fixes it; re-apply after every edge install.
  This is an upstream bug to report.
- pnpm's `trustPolicy: no-downgrade` refuses `automerge-repo@3.0.0-beta.1` (weaker trust evidence than an earlier release) and
  `minimumReleaseAge` refuses the fresh betas; both are listed in the workspace excludes.

## Changelog

- 2026-12-08 agent:claude — Created from the v2/v3 survey; D-1…D-4 from user:mykola's answers, D-5…D-8 proposed.
- 2026-12-08 agent:claude — Host port landed: D-7 decided (heads store deleted), D-8 moved to the lease registry,
  D-9…D-11 added; recorded the storage, `add` and blob facts, the baseline and the local-stack notes.
- 2026-12-08 agent:claude — Corrected the `add` fact (content tie-break, not keep-existing); added the heads cache.
