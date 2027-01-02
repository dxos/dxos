# @dxos/link

## 0.18.0

### Minor Changes

- 52152cd: A connector sync now shows as running from the moment it is fired until its backfill completes, across every continuation run, and a meter no run takes over fails with a timeout error. A mail backfill's progress total is counted once, kept on the cursor (`Cursor.readBacklog` / `writeBacklog`) and counted down by later runs; it never falls short of the mail left, so the bar cannot finish early. A run-scope cancel in the progress trace sink hides the cancelled run by its `runId`, and the swarm remote trace monitor resubscribes with backoff after a transport failure. Breaking: `withPendingSyncMonitor` and its `PENDING_SYNC_*` constants moved from `@dxos/plugin-inbox/MailSync` to `@dxos/plugin-connector/Binding` as `withPendingSyncMonitors`.

### Patch Changes

- Updated dependencies [05d19a3]
- Updated dependencies [12ba949]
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
- Updated dependencies [6bb46d6]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [a7553d3]
- Updated dependencies [48c6e00]
- Updated dependencies [94efc6d]
- Updated dependencies [b5c2622]
- Updated dependencies [cc0397f]
- Updated dependencies [6dc833e]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [545ec28]
- Updated dependencies [65b8f0d]
  - @dxos/echo@0.18.0
  - @dxos/schema@0.18.0
  - @dxos/pipeline@0.18.0
  - @dxos/invariant@0.18.0

## 0.17.0

### Patch Changes

- 2f4eb26: Mail sync without a filter no longer loses new mail that arrives with an old date, such as an imported message, and its delta never commits a message twice: the delta keeps messages dated at or after the backfill's low mark and leaves older ones to the backfill, its token advances on capped runs, and the cursor records the delta ids a held token would replay.
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [c1f845f]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [aec19dd]
- Updated dependencies [a70fb5a]
- Updated dependencies [f7e965a]
- Updated dependencies [2f78880]
- Updated dependencies [9bcc167]
- Updated dependencies [b3a41d3]
- Updated dependencies [908c301]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [074e3e6]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [392bed0]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [2cebedc]
- Updated dependencies [f299590]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b159f41]
- Updated dependencies [901c1e4]
- Updated dependencies [df65316]
  - @dxos/echo@0.17.0
  - @dxos/schema@0.17.0
  - @dxos/pipeline@0.17.0
  - @dxos/invariant@0.17.0

## 0.16.0

### Patch Changes

- @dxos/echo@0.16.0
  - @dxos/schema@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/pipeline@0.16.0

## 0.15.0

### Patch Changes

- 45ab961: Large Gmail mailboxes sync again: attachments past the inline blob cap are skipped before download, the dedup seed reads 50 messages per query instead of 1,000 objects at once (which outgrew EDGE's 32 MiB query cap), a binding whose mailbox was deleted no longer fails every run, and a reference to a deleted object no longer downloads every feed in the space. Local syncs no longer fail on an unset `priority`, one bad trigger or failed tick no longer stops the trigger runner until a reload, and feed reads under Safari 18 (the macOS desktop app) no longer fail with `RangeError: Bad value` once a worker has decoded 2 GiB.
- Updated dependencies [9b2a2c0]
- Updated dependencies [419bf9a]
- Updated dependencies [3aed53a]
- Updated dependencies [ed8df23]
- Updated dependencies [0f6457d]
- Updated dependencies [94d4f85]
- Updated dependencies [b6ae19d]
- Updated dependencies [16bde33]
- Updated dependencies [7b47951]
- Updated dependencies [2b6a93a]
  - @dxos/echo@0.15.0
  - @dxos/schema@0.15.0
  - @dxos/pipeline@0.15.0
  - @dxos/invariant@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [1eed6b1]
- Updated dependencies [6847fe2]
- Updated dependencies [eb5d14d]
  - @dxos/echo@0.14.0
  - @dxos/schema@0.14.0
  - @dxos/pipeline@0.14.0
  - @dxos/invariant@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [bb2b672]
- Updated dependencies [1ef899b]
- Updated dependencies [32f32a0]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [2e96a73]
- Updated dependencies [945092e]
- Updated dependencies [c531b05]
- Updated dependencies [3672aff]
- Updated dependencies [2f95d25]
- Updated dependencies [c7cc480]
- Updated dependencies [161f994]
- Updated dependencies [246ee3c]
- Updated dependencies [8ebe8d6]
- Updated dependencies [7715216]
- Updated dependencies [1737cad]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [4f8e566]
- Updated dependencies [a449958]
  - @dxos/echo@0.13.0
  - @dxos/schema@0.13.0
  - @dxos/pipeline@0.13.0
  - @dxos/invariant@0.13.0

## 0.12.0

### Minor Changes

- 592b00e: Mailbox tags now sync **back** to the provider. Starring a message or archiving it (the `inbox` tag
  coming off) reaches Gmail on the next sync, where previously it stayed local and a later sync undid
  it.

  Reconciliation is a three-way merge whose base is the tag index's Automerge heads — recovered with
  `Obj.getVersion` rather than stored as a shadow copy — so no mutation site changes and a crash
  re-derives the same diff instead of diverging. `Cursor.spec` gains `tagHeads`, written together with
  the delta token through the new `Cursor.writeSyncState`; the two describe the same position, and
  advancing one without the other would leave a run diffing a fresh delta against a stale base.

  Which tags participate is the provider's label map inverted, so a user tag is never pushed as a new
  provider label. Gmail's `SPAM` is now mapped onto the canonical `spam` tag in both directions, so its
  spam verdict and `ClassifyMailbox`'s resolve to one tag rather than two parallel notions of junk.
  `TRASH` remains unmapped — deletion is not a tag.

  `MailSyncProviderService` gains an optional `pushTags`, so a provider with no write path (JMAP today)
  degrades to pull-only rather than failing. It reports per-op outcomes: a permanent rejection settles,
  since no retry can help and refusing to advance would block the base forever, while a transient one
  stays pending and holds the base back so the change is retried on a later run.

### Patch Changes

- 6328de3: A mailbox or calendar now always offers exactly one of Connect or Sync, and keeps its sync progress across a disconnect. Deleting a connection leaves its bindings dormant — the cursors are kept rather than deleted with it — so the object offers Connect again; re-connecting the same account resumes where it left off, while connecting an account the object does not already sync is refused rather than merged into it. Connect is disabled when no provider is registered for the type, Sync is disabled when a bound object's provider plugin is absent, and a disabled toolbar dropdown no longer opens an empty menu. A toolbar action or dropdown that starts out disabled now re-enables once the state that disabled it clears, instead of staying greyed out for the rest of the session. Message summaries also appear as soon as they are derived: the mailbox's annotation feed is provisioned lazily, and the article did not subscribe to that reference, so the conversation summary stayed missing until the view was reopened.
- Updated dependencies [a92ea18]
- Updated dependencies [0c6c186]
- Updated dependencies [af1c007]
- Updated dependencies [12461e1]
- Updated dependencies [4862c8e]
- Updated dependencies [106d38a]
- Updated dependencies [9049c30]
- Updated dependencies [6186edc]
- Updated dependencies [e3ceced]
- Updated dependencies [e2eecf2]
- Updated dependencies [2800d03]
- Updated dependencies [4ececc6]
- Updated dependencies [c95def4]
- Updated dependencies [3c7b013]
- Updated dependencies [b1dc20c]
- Updated dependencies [ac71815]
- Updated dependencies [7c87626]
- Updated dependencies [f82c78f]
- Updated dependencies [63fc847]
- Updated dependencies [0fe00c5]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [6ef35a6]
- Updated dependencies [d17d75a]
- Updated dependencies [ea11703]
- Updated dependencies [b2caee6]
- Updated dependencies [9baf25f]
- Updated dependencies [34f7d92]
- Updated dependencies [dcf911b]
- Updated dependencies [da37a13]
- Updated dependencies [0a01ff7]
- Updated dependencies [1c995c4]
- Updated dependencies [6f4a887]
- Updated dependencies [1aabb03]
- Updated dependencies [d0beedc]
- Updated dependencies [731b264]
- Updated dependencies [a69d861]
- Updated dependencies [ba08e65]
- Updated dependencies [07565c8]
- Updated dependencies [5fcd238]
- Updated dependencies [5e8878c]
- Updated dependencies [6409948]
- Updated dependencies [792c756]
- Updated dependencies [497caab]
- Updated dependencies [35d6e86]
- Updated dependencies [1cf6347]
- Updated dependencies [0cde959]
- Updated dependencies [e094f74]
- Updated dependencies [9ab38fa]
- Updated dependencies [b3673ee]
- Updated dependencies [915db6a]
- Updated dependencies [6c25ed3]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [b02fe16]
- Updated dependencies [252ca39]
- Updated dependencies [8fb29b3]
- Updated dependencies [c439ba0]
- Updated dependencies [6af130f]
- Updated dependencies [2c442f9]
- Updated dependencies [0264069]
- Updated dependencies [2922d36]
- Updated dependencies [d62a947]
- Updated dependencies [872f391]
- Updated dependencies [51820a1]
- Updated dependencies [9ae0e5f]
- Updated dependencies [7d000b9]
- Updated dependencies [66e9264]
- Updated dependencies [84362af]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [8ca2ac7]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [0132aab]
- Updated dependencies [47c8d7e]
- Updated dependencies [10b1239]
- Updated dependencies [851791f]
- Updated dependencies [b600f72]
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [bcfe4c5]
- Updated dependencies [4aa6a33]
- Updated dependencies [9636ce1]
- Updated dependencies [0ac2e5f]
- Updated dependencies [9426389]
- Updated dependencies [2e5e188]
- Updated dependencies [ebb8f4a]
- Updated dependencies [ca34a80]
- Updated dependencies [a283607]
- Updated dependencies [24fcadc]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [63e500b]
- Updated dependencies [19f19a2]
- Updated dependencies [dfce73e]
- Updated dependencies [2a41efd]
- Updated dependencies [142ba02]
- Updated dependencies [e1ee9dd]
- Updated dependencies [f3c02b3]
- Updated dependencies [256f286]
- Updated dependencies [61becad]
- Updated dependencies [690dcaa]
- Updated dependencies [5b504b4]
- Updated dependencies [eb95cd7]
- Updated dependencies [d7b0a3b]
- Updated dependencies [1482a3f]
- Updated dependencies [2513a52]
- Updated dependencies [17ed864]
- Updated dependencies [b125655]
- Updated dependencies [f4c2702]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [9a3f01e]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [fce2060]
- Updated dependencies [bda45ac]
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [72b2984]
- Updated dependencies [693d1b4]
- Updated dependencies [32353e6]
- Updated dependencies [559acfa]
- Updated dependencies [5d816a6]
- Updated dependencies [40b50c2]
- Updated dependencies [85bdad2]
- Updated dependencies [4a10672]
- Updated dependencies [c209b42]
- Updated dependencies [eda8b55]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
  - @dxos/echo@0.12.0
  - @dxos/schema@0.12.0
  - @dxos/pipeline@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/echo@0.11.1
- @dxos/invariant@0.11.1
- @dxos/pipeline@0.11.1
- @dxos/schema@0.11.1

## 0.11.0

### Minor Changes

- 48d168e: Gmail and JMAP sync are now always bidirectional and durably resumable: the sync cursor tracks a `max`/`min` watermark pair (replacing `value`), each run syncs new mail forward and continues backfilling backward in the same pass, and a per-run message cap requests a durable re-run via `Operation.runAgain()` instead of looping in-process. The sync operations now take only the binding — the `direction`/`after`/`before` inputs are removed. Breaking: the `Cursor` schema field `value` becomes the `max`/`min` pair, `Cursor.resolveWindow` is replaced by `Cursor.resolveHorizon`/`Cursor.resolveWindows`, `Cursor.dedupStage` drops its `direction` option, and `Cursor.advance`/`Cursor.parseKey`/`Cursor.formatKey` operate on `max` instead of `value`.
- 2543b63: Mail sync is now incremental and provider system state maps onto shared canonical tags.

  Incremental delta-resume: the sync cursor carries an opaque provider delta token (Gmail `historyId`, JMAP `Email/get` state). After the initial window backfill, each run fetches only the delta since the token (Gmail `history.list` — paginated so multi-page deltas are not dropped; JMAP `Email/changes`), applying additions plus label/flag reconciliation to already-committed feed messages via objectless commit units. A stale token falls back to the window scan and recaptures; the token advances only after the run's merged stream fully drains, so a crash re-fetches the delta idempotently.

  Unified system tags: Gmail system labels, JMAP mailbox roles, and the JMAP `$flagged` keyword now resolve to a shared, provider-agnostic tag registry (`org.dxos.tag`: starred / inbox / important / sent / and the Gmail categories) instead of provider-scoped tags — so a Gmail star, a JMAP flag, and a locally-toggled star are the same tag. Read-state, drafts, trash, spam, and archive are intentionally not tagged (archive is derived as "not in inbox"). The starred tag's foreign key moves from `org.dxos.org` to `org.dxos.tag`; existing locally-starred items under the old key are not migrated.

### Patch Changes

- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [9da013f]
- Updated dependencies [46ec569]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [46ec569]
- Updated dependencies [f8637f1]
- Updated dependencies [b8c0825]
- Updated dependencies [4e64123]
- Updated dependencies [7b270f2]
- Updated dependencies [7b270f2]
- Updated dependencies [af5fbf4]
- Updated dependencies [d547045]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [12fd785]
- Updated dependencies [5f08a6a]
- Updated dependencies [3761762]
- Updated dependencies [4bb7e3b]
- Updated dependencies [686fac1]
- Updated dependencies [96109be]
- Updated dependencies [ac51564]
  - @dxos/echo@0.11.0
  - @dxos/schema@0.11.0
  - @dxos/pipeline@0.11.0
  - @dxos/invariant@0.11.0
