---
branch: worktree-worker-compute
commit: 25ce0cdebe82cd7085133bce0f64ce63e9b0f150
base: 0d17353188268d19e963b0241fa22fd57904a985
mode: pr-only
createdAt: 2026-12-27T23:18:48.685Z
isFinalized: true
groups: 18
rules: [attribute-every-decision, check-the-platform-first, declared-equals-served, deferred-concern-is-a-decision, one-home-per-capability, place-by-lifetime, reuse-domain-identifiers, scope-of-every-op-is-explicit, spec-what-is-served, usage-shapes-the-api]
reviewId: 25ce0cdebe8
---

_0 error(s), 15 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 25ce0cdebe8-1 - resolved - scope-of-every-op-is-explicit - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:111
- 25ce0cdebe8-2 - resolved - usage-shapes-the-api - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:117
- 25ce0cdebe8-3 - resolved - usage-shapes-the-api - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:122
- 25ce0cdebe8-4 - resolved - one-home-per-capability - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:126
- 25ce0cdebe8-5 - resolved - scope-of-every-op-is-explicit - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:147
- 25ce0cdebe8-6 - resolved - usage-shapes-the-api - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:148
- 25ce0cdebe8-7 - resolved - declared-equals-served - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:158
- 25ce0cdebe8-8 - resolved - reuse-domain-identifiers - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:164
- 25ce0cdebe8-9 - resolved - deferred-concern-is-a-decision - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:173
- 25ce0cdebe8-10 - resolved - reuse-domain-identifiers - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:185
- 25ce0cdebe8-11 - resolved - place-by-lifetime - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:185
- 25ce0cdebe8-12 - resolved - place-by-lifetime - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:207
- 25ce0cdebe8-13 - resolved - check-the-platform-first - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:376
- 25ce0cdebe8-14 - resolved - attribute-every-decision - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:487
- 25ce0cdebe8-15 - resolved - spec-what-is-served - packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:576

## Issues

# WARN 25ce0cdebe8-1 scope-of-every-op-is-explicit `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:111`

The scope statement ("from the process it names, or from `environment.space` when it spawns one") leaves out the sibling ops that do neither: `watchProcesses`, `watchTrace`, `answerConsent` and `syncPlugins`. Per `scope-of-every-op-is-explicit`, say that these are scoped to the whole profile (all spaces), or bounded by their argument (`TraceFilter`, `requestId`) with no further check.

# WARN 25ce0cdebe8-2 usage-shapes-the-api `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:117`

The new interface states no call sites per op, and its one caller statement ("Called by a tab's `Process.Manager`") does not cover every op: `answerConsent` answers what `plugin-assistant` handles today through `consent.respond` (`capabilities/agents.ts`, via `operations/respond-to-request.ts`), and `syncPlugins` is a plugin-set push (F-6.2), not a `Process.Manager` member. Per `usage-shapes-the-api`, note the callers (count and where) beside the decision that fixes the surface (D-3/D-10, and D-13 for `AgentService`).

# WARN 25ce0cdebe8-3 usage-shapes-the-api `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:122`

`ComputeService.grant` is added to the tab-to-worker surface with no caller a tab has: outside tests, `Process.Manager.grant` is called only inside `ProcessManager.ts` (a parent granting its child, and a consent answer), both of which run in the process's host, here the worker; the other references only forward it. Per `usage-shapes-the-api`, remove the op, or note the tab call sites (count and where) that need it.

# WARN 25ce0cdebe8-4 one-home-per-capability `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:126`

`ComputeService.watchTrace(filter)` overlaps `ComputeService.watchEvents(pid, cursor)` (line 125): `watchEvents` already streams a process's trace, and a `TraceFilter` can name a `pid`, so both deliver one process's trace messages, and nothing says why both stay (`one-home-per-capability`). Either drop trace from `watchEvents` (outputs and exit only, with `watchTrace` the one home for trace) or add to the `note` how they differ, for example that `watchEvents` is the per-process log replayable from a cursor while `watchTrace` is live-only across processes with no replay.

# WARN 25ce0cdebe8-5 scope-of-every-op-is-explicit `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:147`

The `AgentService` ops that cross to the worker do not say where their space comes from: the statement at line 111 covers only calls that name a process or spawn one, and these name sessions and objects by URI. `sendEvent` with `target.kind: 'new'` and no `about` has no URI to take a space from; today it uses the caller's ambient `Database.Service` (`withCallerDatabase` in `agent-runtime/src/agent-service/AgentService.ts`), which does not cross the rpc. Per `scope-of-every-op-is-explicit`, state on the interface that the space is that of the session or object given and who checks it is open (including `SpaceNotOpen`), and say how the space-less `new` event gets its space (e.g. a space argument checked by the worker) or record it as a question.

# WARN 25ce0cdebe8-6 usage-shapes-the-api `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:148`

`AgentService.delegate` is listed as crossing from the tab, but `Agent.delegate` has no production caller in a tab: outside tests, the hits are the accessor in `Agent.ts`, the service implementations and a test-layer forwarder, and session processes that use it run in the worker. Per `usage-shapes-the-api`, drop it from the crossing surface, or name the tab callers (count and where).

# WARN 25ce0cdebe8-7 declared-equals-served `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:158`

`service TabOperations` defines an API that each tab serves to the worker over the reverse port, but the spec never says where it is declared, nor that a tab serves only the listed ops (`ComputeService` states both). Per `declared-equals-served`, add a requirement or decision naming the declaration (for example an rpc group `TabOperations` in `@dxos/protocols`) and stating that the tab's implementation serves exactly `invoke` and `watchFocus` from it.

# WARN 25ce0cdebe8-8 reuse-domain-identifiers `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:164`

`TabOperations` declares a new error, `OperationNotFound` ("no enabled plugin of this tab handles the key"), for a concept that already has a type: `NoHandlerError` in `@dxos/compute` (`src/errors.ts`, exposed as `Operation.NoHandlerError`), which `Operation.invoke` already fails with. Per `reuse-domain-identifiers`, name `Operation.NoHandlerError` here. Likewise `ProcessNotFound` (line 130) should reference the existing `ProcessNotFoundError` of `@dxos/compute-runtime`.

# WARN 25ce0cdebe8-9 deferred-concern-is-a-decision `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:173`

The gap in EDGE spawning is recorded only in prose: `SpawnRequest` "adds what EDGE does not accept yet", and F-2.2 notes that `on: 'edge'` drops or refuses `conversation`, `notify`, origin and authority. No decision says this is deferred or what holds until then. Per `deferred-concern-is-a-decision`, add a decision to the Changelog that defers EDGE support for these fields and states the interim rule (which of them `location: 'edge'` drops and which it refuses), with `affects: [SpawnRequest, F-2.2]`.

# WARN 25ce0cdebe8-10 reuse-domain-identifiers `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:185`

`SpawnRequest.tab: TabId` (also F-7.6, "its tab id") introduces a new tab identifier without saying how it relates to the one that exists: `@dxos/worker-framework` already identifies each tab's connection by `clientId`. Per `reuse-domain-identifiers`, use `clientId` by package and name, or, if the id must survive a reload (which the per-instance `clientId` does not), define `TabId` once and state its relation to `clientId`.

# WARN 25ce0cdebe8-11 place-by-lifetime `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:185`

`SpawnRequest.tab` is a per-call field whose value is the same for every call a tab makes: it identifies the caller, not the spawn (F-7.6 has the tab keep one tab id, even across a reload). `place-by-lifetime` puts it on the connection: have the tab state its `TabId` once when its session or reverse port is set up, have the relay stamp it on each forwarded call (D-11 already routes every call through it), and remove `tab` from `SpawnRequest`. F-3.3 can still stamp it on the process.

# WARN 25ce0cdebe8-12 place-by-lifetime `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:207`

`PluginSet.modules` makes every `syncPlugins` call, from every tab, carry each `WorkerModule`'s `url`, `requires`, `provides` and `activatesOn`, although these are fixed when the app is built and the code is already in the compute worker's own build (F-6.4, `url` "a chunk of the worker's own build"). `place-by-lifetime` prefers static: build the module manifest into the compute worker once, and have `PluginSet` send only what changes at run time (the enabled plugin keys, `tabOnly` and `settings`), updating F-6.2 and D-15 to match.

# WARN 25ce0cdebe8-13 check-the-platform-first `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:376`

F-7.5 has the services worker detect a handler that has not yielded for over 5 seconds, which needs a watchdog of our own (such as a ping and timeout), but the spec records nothing about what the browser offers for this. `check-the-platform-first` asks for that note: state whether any platform facility reports a hung or busy dedicated worker (none, behind a flag, or planned; the Long Tasks API is one candidate to check for worker support) and the condition under which it would replace the watchdog.

# WARN 25ce0cdebe8-14 attribute-every-decision `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:487`

D-8 is an agent decision (`by: agent:claude-code`) that completes the user's D-2, but it is not marked "Fills in" as the rule requires and as D-9 to D-18 are; it says "Settles what [D-2] left open." Replace that sentence with "Fills in [D-2]." (the "open" point is already stated in D-2).

# WARN 25ce0cdebe8-15 spec-what-is-served `packages/core/compute/compute/docs/COMPUTE-WORKER.mdl:576`

D-17 calls the sandbox channel narrow ("carries only ECHO, operations and service contracts") without saying what serves it (`spec-what-is-served`). It is served in `agent-code-mode/src/WorkerSandbox.ts` over `SandboxRpcs` (all of `ClientServicesRpcs` declared, handlers given only for the `EchoAccess` data, query and feed services) plus `SandboxHostRpcs`, which also serves print, attach, completion, working set, type resolution, the registry listing, broker search and `serviceCall` of any listed method. Fix: name that server in the decision and list what it serves (or describe it accurately), marking the declared-but-unserved `ClientServicesRpcs` methods as such.
