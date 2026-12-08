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

- [ ] **Link dxos into edge** (`pnpm link-packages`).
- [ ] **Full dxos suite** — compare failures with `main`'s Check run.
- [ ] **Edge suites.**
- [ ] **Bladerunner ×3 on the linked stack** — compare with Phase 1.
- [ ] **Report** the `@cloudflare/vite-plugin` WebSocket subprotocol bug upstream.
