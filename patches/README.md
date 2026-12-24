# Patches

Fixes to dependencies we do not own, applied by pnpm's `patchedDependencies` (see
[`pnpm-workspace.yaml`](../pnpm-workspace.yaml)). Each is meant to be dropped once the upstream
release carries the fix; the notes below say how to tell.

## `@zag-js/presence@1.43.3`

**What.** Unmounts a closed element when it has no unfinished animation, alongside zag's existing
"no animation to wait for" conditions.

**Why.** Zag decides in a `requestAnimationFrame` callback whether to wait for `animationend`.
WebKit starts an animation's clock at style resolution rather than at the next frame, so after a
long task a frame can dispatch `animationend` before those callbacks run. Zag then waits for an
event that already fired and the element never unmounts — a dialog stays on screen for good. It
does not reproduce in Chromium, which starts the clock at the frame.

**Retesting after a zag upgrade.** `TestCloseDuringLongTask` in
[`Dialog.stories.tsx`](../packages/ui/react-ui/src/components/Dialog/Dialog.stories.tsx) is the
regression: it closes a dialog behind a 600ms busy loop and expects it to unmount. Drop this patch's
line from `pnpm-workspace.yaml`, reinstall, and run the story where the bug lives:

```bash
DX_STORYBOOK_BROWSER=webkit pnpm --dir packages/ui/react-ui exec vitest run --project=storybook src/components/Dialog
```

Measured on 1.43.3: it fails without the patch and passes with it, in WebKit only. A pass without the
patch means the upgrade carries the fix, and the patch and this section can go.

## `@zag-js/interact-outside@1.43.3`

**What.** Decides whether a press is on a scroller's scrollbar from the scroller's place in the viewport
(`getBoundingClientRect`). The page's own scrollbar (`body`) is decided as before.

**Why.** Zag ignores a press on a scrollbar, so that scrolling does not close a popup. It compares the
pointer's viewport coordinates with the scroller's `offsetLeft` and `offsetTop`, which are relative to
its offset parent. For a scroller inside a positioned element both are 0, so a 16px strip across the page,
as far down as the scroller is tall, counts as its scrollbar. A press there leaves the popup open: a click
on some cells of a wide table did not close the table's column menu.

**Retesting after a zag upgrade.** Step 6 of `FormattedTest` in
[`TableEditor.stories.tsx`](../packages/ui/react-ui-editor/src/components/TableEditor/TableEditor.stories.tsx)
is the regression. Drop this patch's line from `pnpm-workspace.yaml`, reinstall, and run it:

```bash
pnpm --dir packages/ui/react-ui-editor exec vitest run --project=storybook src/components/TableEditor -t 'Formatted Test'
```

A pass without the patch means the upgrade carries the fix, and the patch and this section can go.

## `@zag-js/combobox@1.43.3`

**What.** `syncInputValue` skips writing a value the user typed earlier once the field already holds a
later keystroke.

**Why.** Zag handles each event in a microtask, so the state a keystroke sets renders at default
priority, and the effect that copies that state into the field can run after the next keystroke has
already landed. It then writes the older value back and the newer key is gone: on a slow device,
typing "Offline mode" into a picker could leave "Offlie mode". The patch records the values each
`INPUT.CHANGE` reported and skips only a write of one of those that is older than what the field
shows, so an `inputValue` the caller sets (a cleared or transformed query) is still written.
Unchanged in zag 1.46.0.

**Retesting after a zag upgrade.** `CreateFeature` in
[`ProjectFeatures.stories.tsx`](../packages/plugins/plugin-projects/src/containers/ProjectFeatures/ProjectFeatures.stories.tsx)
types a feature name into a picker and needs the race to lose; it takes a slow CPU to hit it. Drop
this patch's line from `pnpm-workspace.yaml`, reinstall, and run it repeatedly:

```bash
for i in $(seq 8); do DX_STORYBOOK_CPU_THROTTLE=4 pnpm --dir packages/plugins/plugin-projects exec vitest run --project=storybook src/containers/ProjectFeatures -t 'Create Feature'; done
```

Measured on 1.43.3: three of eight runs fail without the patch, twelve of twelve pass with it. If the
upgrade's `syncInputValue` checks for `INPUT.CHANGE` before writing, the patch and this section can go.

## `memory-pager@1.5.0`

**What.** Starts each level of the pager's radix tree as an empty array that grows as pages are set,
instead of preallocating all 32,768 slots.

**Why.** hypercore 9 (vendored in `@dxos/vendor-hypercore`) builds four pagers per feed for its
bitfields, and each preallocated level cost 128 KB in V8 (256 KB in JSC) however few pages the feed
held. On a profile with ~120 feeds that was 62 MB of the ECHO worker's heap in Chromium, and about
twice that in the WebKit the desktop app runs. Lookups and `toBuffer` are unchanged: a slot never
set reads `undefined` either way.

**Retesting after an upgrade.** memory-pager has not had a release since 1.5.0. If one appears, check
its constructor: a `new Array(32768)` there means the patch is still needed.

## `dfx@1.0.15`

**What.** Rewrites dfx's `effect/unstable/*` imports to the top-level paths Effect 4.0.0 moved them to
(`effect/unstable/http/HttpClient` becomes `effect/http/HttpClient`, and likewise for `persistence`
and `socket`).

**Why.** Effect 4.0.0 removed the `unstable/` prefix. dfx still imports through it as of 1.0.16, so
without the patch `plugin-discord` fails to typecheck and its layers fail to load at runtime.

**Retesting after a dfx upgrade.** If the new release's `dist` has no `effect/unstable/` imports, drop
this patch's line from `pnpm-workspace.yaml`, reinstall, and run `moon run plugin-discord:build`. A
clean build means the patch and this section can go.

## `pkg-pr-new@0.0.93`

**What.** When a publish is over 99 MB, uploads the largest packages of 5 MB or less separately as well
(multipart, like the packages over 5 MB), until the ones left in the final `POST /publish` total 90 MB or
less.

**Why.** pkg-pr-new sends every package of 5 MB or less inside that one request, and Cloudflare refuses a
request body over 100 MB with a 413. `main` already put 72 MB there; the EDGE bundles the `edge-release`
plugins ship in `dist/plugin` make it 115 MB. With the patch it is 88 MB. Unchanged on a publish whose
final request already fits.

Measured on 0.0.93: the stock CLI's publish of dxos#14554 failed with Cloudflare's 413, and the patched one
published, sending 17 packages separately instead of 10.

pkg-pr-new is a root devDependency, and every moon task hashes `/patches/*` and the root's dependencies, so a
version bump or a change to this patch gives every build a new cache key and the next CI run rebuilds them all.

**Retesting after a pkg-pr-new upgrade.** If the new release still skips every package of one chunk or
less in its multipart loop (`if (file.size <= chunkSize) continue`), the patch is still needed. Otherwise
drop this patch's line from `pnpm-workspace.yaml`, reinstall, and dispatch `pkg-pr-new.yml` on a branch:
a publish that succeeds means the patch and this section can go.
