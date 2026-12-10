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
- [x] **Full dxos suite** — on 87552e4f: 1005 tasks, 5 failed. Fixed on the way: 7c26d5e1 (root placement),
      55b17b23 (index cursor), b792295c (branch waits for docs), 17d3b93e (bound variables), 87552e4f (revert of the
      idempotent saveBatch, which left replicated docs unindexed). Remaining: large-space (below); repo-proxy and
      invitations time out only under full-suite load (3/3 alone, healthy in Trunk); `echo-native:build-wasm` needs
      the wasm32-wasip1 target the sandbox lacks.
- [x] **Edge suites.** `b55f0a0` drops `useSubduction`; remaining compute-e2e failures likely plugin-bundle skew.
- [x] **Bladerunner ×3 on the linked stack** — synced median 4.4–4.7 s vs 6.8–18.7 s baseline; 15/15 joiners.
- [x] **Patch `@cloudflare/vite-plugin` rc.5** in edge `patchedDependencies` (`ac241ce`).
- [ ] **Report** the `@cloudflare/vite-plugin` WebSocket subprotocol bug upstream.
- [ ] **`large-space-edit-replication`** (v3 regression, still red): first edit after a join 4.0–4.7 s → ~1.85 s
      (b9d64d58 dedups, 778fe44d cached ids, dddc0152 pipelined mesh sends, 3b904a2e lazy TimeoutError). The rest is
      ~470 engine re-sends; upstream issue drafted. Treatment of the test awaits the user.
- [x] **`contact-book` flake** — 8/8 alone on 87552e4f; did not reproduce.
- [ ] **plugin-review add-message teardown timeout** — 1/15 alone; the joiner's space-properties load ran over 5 s,
      then `client.destroy()` hung. Not attributed to pipelining (0/10 without it).
- [ ] **PRs** dxos/dxos#14814 and dxos/edge#1630: merge main, render the Architecture diagrams, bump edge's dxos pins
      to a pkg.pr.new build of #14814.

## Follow-ups

- [ ] **Incremental index pass**: `AutomergeDataSource` re-reads and decodes every cursor row
      (index-tracker.ts:91) per pass; a dirty set from `documentsSaved` makes a pass O(changed docs).
- [ ] **Remove `reIndexHeads` end to end** (deprecated no-op).
- [ ] **Upstream** (drafted, not filed): Subduction 0.29 sends a record once per concurrent sync round, and gives no
      signal when a stored record is applied, which leaves the settle step a timing heuristic.
- [ ] `RideCheckSpace.test.ts` › "the feature map states a feat block per card" failed once in CI on c1423ba2: the archive listed the `implementsItem` relations as F-1, F-3, F-4, F-2. It passed on fd03a7b3, and 23 of 23 times locally, including 20 runs at 4 in parallel. Trunk lists it as healthy on `main`. The relations get monotonic ids in a fixed loop, so find what reorders the export before touching the assertion.
