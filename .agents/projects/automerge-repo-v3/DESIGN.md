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
- **D-7 (agent:claude) — heads come from Subduction.** `SqliteHeadsStore` is dropped if `subduction.getHeads` /
  `getAllHeads` meet the indexer's budget (measured, see Heads index). Point lookups switch unconditionally.
- **D-8 (agent:claude) — handle lookup is ours.** v3 `repo.handles` still rebuilds an object per access (O(n)), so
  the host keeps its own `DocumentId → handle` map, fed by the lease registry.

## v2 patch → v3

| v2 patch behaviour                                                        | v3 status                                                    |
| ------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `Repo.getHandle` O(1)                                                     | Host-owned map (D-8).                                        |
| `find()` fast path for a bare id                                          | Host-owned map (D-8).                                        |
| `isLoadBlocked` (quarantine during an in-flight load)                     | Host refuses before `find`; evicts after; native has no hook. |
| `document-load-failed` (OOM → quarantine)                                 | Query `failed` state; host quarantines on it.               |
| `subduction-peer-bound` (subduction peer → repo peer)                     | Transport bridge knows it: `connect()` resolves to the peer. |
| `subduction-detached-data`                                                | Storage change feed (D-6).                                   |
| `hasPendingSubductionSync` (defer eviction)                               | Native persists inbound records for closed trees; test it.   |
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

- **`SqliteSubductionStorage`** implements `SubductionStorageAdapterInterface` over the existing
  `automerge_chunks` table (string keys in the key column), keeps the chunk write queue, and emits the changed
  tree ids per committed batch (D-6).
- **Migration `0003_v3_key_layout`** rewrites v2 keys in one transaction: `[subduction, commits|fragments, t, h]`
  → `subduction/trees/t/{commits,fragments}/signed/h`, `[subduction, blobs|fragment-blobs, t, h]` → `…/blob/h`,
  `[subduction, ids, t]` → `subduction/ids/t`, and drops `remote-heads`. Documents with classical chunks whose
  heads the trees do not contain are imported through `repo.import(…, { docId })` after the backend opens; their
  chunks are deleted once imported.
- **`EchoSubductionNetwork`** implements `SubductionNetworkAdapterInterface` over `EchoNetworkAdapter`: one
  `Transport` per peer candidate, framed as today's `subduction-connection` messages, with the handshake-frame
  filter, the disconnect callback and reconnect ordering carried over from the v2 patch.
- **Sync policy**: `access` = today's `authorizeFetch` answer, `announce` = today's share-config announce; one
  settable signal per (document, peer), re-evaluated when a connection's auth scope changes.
- **`AutomergeHost`**: classical branch, `_peerHeads`, `_documentsToRequest`, the share-policy kick and
  `peerMetadataByPeerId` go; `resyncDocument` → `backend.syncDocument`; `loadDoc` waits on `query()`;
  `exportDoc` / `readStoredChanges` / `hasDocOnDisk` read Subduction blobs.
- **`CollectionSynchronizer`** stays: it is DXOS's own protocol over `EchoNetworkAdapter` and still decides which
  documents to open for replication.

## Heads index

`SqliteHeadsStore` exists so collection sync, the indexer's change detection, client sync, directory snapshots and
the backlog count get heads without loading Automerge. In v3 its writer (`_afterSave`) is gone, and Subduction
answers the same question natively. Plan: point lookups use `subduction.getHeads`; `listDocumentHeads` uses
`getAllHeads`; the backlog count uses `sedimentreeIds()`. Measure `getAllHeads` on 5 000 trees; keep a derived
table only if it misses the indexer's budget. Subduction heads are hex commit ids, the same strings as Automerge
heads.

## Edge

Edge runs Subduction directly (no automerge-repo in production): `SubductionAutomergeReplicator` (DO),
`DurableObjectSedimentreeStorage`, `SubductionTransport`, migration 0003 and the WASM reinit patch move to the 0.29
API. The DO SQLite schema stays; record bytes are unchanged. Edge's catalog follows dxos for automerge-repo, and
the dxos-owned automerge-repo patch leaves edge with it.

## Validation

1. Baseline: local edge stack at HEAD, dxos at HEAD, bladerunner `edgeJoinLatency` (100 objects, 5 joiners) ×3.
2. After: dxos linked into edge (`pnpm link-packages`), full dxos suite, edge suites, the same bladerunner run ×3.
3. Compare medians per metric. The local stack measures `cf dev`, so only the before/after difference counts.

## Changelog

- 2026-12-08 agent:claude — Created from the v2/v3 survey; D-1…D-4 from user:mykola's answers, D-5…D-8 proposed.
