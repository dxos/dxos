# automerge-repo v3 — Tasks

## Phase 1: Baseline

Numbers on today's versions, before any dependency changes, so the migration is judged by a difference.

### Tasks

- [x] **Build dxos and set up the local edge stack**
- [x] **Run bladerunner `edgeJoinLatency` ×3 against the local stack** — medians in DESIGN.md §Validation.

## Phase 2: dxos

### Tasks

- [x] **Bump the catalog** — `automerge-repo` 3.0.0-beta.1, add `automerge-repo-subduction`, swap
      `automerge-subduction` for `@automerge/subduction` 0.29; drop v2 patches and v2 adapter packages.
- [x] **`SqliteStorageAdapter` + key-layout migration** (D-3, D-6).
- [x] **`EchoSubductionNetwork` transport bridge** — port the v2 patch's transport fixes.
- [x] **Sync policy** from the share predicates, with re-evaluation (D-9).
- [x] **Port `AutomergeHost`** — always Subduction, lease registry, `query()`, `syncDocument`.
- [x] **Heads index** — Subduction heads; `SqliteHeadsStore` deleted (D-7).
- [x] **Subduction migrations** to the 0.29 API, on a separate migration engine (D-11).
- [x] **Port echo-host tests** — storage and migrations, repo level (port or retire), host level.
- [x] **Dependent packages** — echo-client, client-services, client, client-e2e, plugin-builder, blade-runner,
      apps and storybook WASM init (`@automerge/subduction`), CLI build plugins, composer-forensics.
- [ ] **Tests for each v2-patch row in DESIGN.md** — slow peer, reconnect, eviction then re-open, quarantine.
- [x] **Measure engine heads** — superlinear; in-memory heads cache added (DESIGN.md §Heads index).

## Phase 3: edge

### Tasks

- [x] **Bump the catalog**; drop the dxos-owned automerge-repo patch (and `DXOS_OWNED_PATCHES`).
- [x] **Port the subduction WASM reinit patch** to 0.29.
- [x] **Port the replicator DO, DO storage, transport and migration 0003** to the 0.29 API; migrations and repairs
      run through a separate engine.
- [x] **Port tests** — edge-automerge, db-service, db-e2e, edge-test-harness.
- [ ] **Decide**: accept bad blobs under a valid-shape fragment (recommended); keep the 16-byte id truncation
      (recommended).

## Phase 4: Validation

### Tasks

- [x] **Link dxos into edge** (`pnpm link-packages`).
- [ ] **Full dxos suite** — compare failures with `main`'s Check run. First sweep: 7 port failures; fixed in
      7c26d5e1 (root placement by caller), 55b17b23 (index cursor = heads read), b792295c (branch waits for
      member docs). Re-sweep pending.
- [x] **Edge suites.** `b55f0a0` drops `useSubduction`; remaining compute-e2e failures likely plugin-bundle skew.
- [x] **Bladerunner ×3 on the linked stack** — synced median 4.4–4.7 s vs 6.8–18.7 s baseline; 15/15 joiners.
- [x] **Patch `@cloudflare/vite-plugin` rc.5** in edge `patchedDependencies` (`ac241ce`).
- [ ] **Report** the `@cloudflare/vite-plugin` WebSocket subprotocol bug upstream.
- [ ] **`large-space-edit-replication`** (v3 regression): edit after join waits behind ~470 duplicate frames
      (2.8 copies per record) on the sender's outbound queue. Dedups cut 4.7 s → 2.3 s; single-flight rounds
      per (document, peer) and anti-churn in progress.
- [ ] **`contact-book` flake** — 1 in 4 alone; not yet attributed.

## Follow-ups

- [ ] **Incremental index pass**: `AutomergeDataSource` re-reads and decodes every cursor row
      (index-tracker.ts:91) per pass; a dirty set from `documentsSaved` makes a pass O(changed docs).
- [ ] **Remove `reIndexHeads` end to end** (deprecated no-op).
- [ ] **Upstream**: Subduction 0.29 stores one copy of a record per concurrent sync round, if single-flight in
      our layer proves insufficient.
