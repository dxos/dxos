# Agent service: events and routing

Status: **approved on 2026-12-26**. The living spec is `org.dxos.compute.agent-service` (`AGENT-SERVICE.mdl`). None of the interface is implemented yet. The "Assign to Kai" menu item and the
sessions panel are built, over the current interface.

Work reaches a session through one verb, `sendEvent`. The service decides which session receives it, creates one when
there is none, and prepares it. Operations stop doing that work. The interface goes from 20 members to 8.

## 1. The interface

In `@dxos/compute/Agent`:

```ts
export interface ServiceApi {
  /** Routes an event to the sessions it concerns and starts a turn in each. Creates a session when the route says so. */
  sendEvent: (event: Event, options?: SendEventOptions) => Effect.Effect<SendEventResult>;

  /** Hands work from `caller` to another session or agent. */
  delegate: (caller: Session, request: DelegateRequest) => Effect.Effect<DelegateResult>;

  /** Gets or spawns the session's process with options of the caller's own; needed only for those options. */
  open: (session: Session, options?: OpenSessionOptions) => Effect.Effect<void>;
  running: (session: Session) => Effect.Effect<Atom.Atom<boolean>>;
  waitForCompletion: (session: Session) => Effect.Effect<void>;
  subscribeEphemeral: (session: Session, options?: Process.SubscribeEphemeralOptions) => Stream.Stream<Trace.Message>;
  terminate: (session: Session) => Effect.Effect<void>;

  /** For the host at startup: revives the session processes a previous run left. */
  hydrate: () => Effect.Effect<void>;
}
```

## 2. Events

```ts
/** Something that happened, for an agent to act on: a payload and where it goes. */
export interface Event {
  /** What the session receives as its next turn. */
  readonly content: string | readonly ContentBlock.Any[];
  readonly target: EventTarget;
  /** Who it is from, when that is not the session's own reader. */
  readonly sender?: PromptSender;
  /** Typed metadata on where it came from; tools read it off the message. */
  readonly annotations?: Annotation.Dictionary;
}

export type EventTarget =
  /** This session, in one of its threads when given. Never goes to the router. */
  | { readonly kind: 'session'; readonly session: Session; readonly thread?: Thread }
  /** A new session, linked to `about` when given. Never goes to the router. */
  | { readonly kind: 'new'; readonly about?: Obj.Unknown; readonly name?: string }
  /** Whichever sessions the router finds for this object. */
  | { readonly kind: 'object'; readonly object: Obj.Unknown };

export type SendEventOptions = {
  /** Return once the turns have settled rather than once the event is queued. */
  readonly wait?: boolean;
};

export type SendEventResult = {
  /** The sessions that received it; empty when the router found nobody to tell. */
  readonly sessions: readonly Session[];
};
```

The outliner item becomes one call:

```ts
yield* Agent.sendEvent(
  { content: [context, item], target: { kind: 'object', object: outline } },
  { wait: true },
);
```

A pull request event later is the same call with the pull request as `object`.

## 3. The router

In `@dxos/agent-runtime`, passed to `AgentService.layer({ router })`:

```ts
export interface EventRouter {
  /** The sessions an event about an object goes to; none drops the event. */
  readonly route: (event: ObjectEvent) => Effect.Effect<readonly Destination[], never, Database.Service>;
}

export type Destination =
  | { readonly kind: 'session'; readonly session: Session }
  /** Start a session, linked to `about`, so that the next event about it finds this one. */
  | { readonly kind: 'new'; readonly about: Obj.Unknown };
```

The router only decides. It creates nothing and starts nothing, so another one, such as a small model over session
metadata, can replace it without touching the service.

The default router, `EventRouter.byObject`:

1. A session **works on** an object when it is the object's companion (`Agent.CompanionSessionAnnotation`) or has it on
   its task list.
2. An object owned by a project counts as that project, as an outline in a project does today.
3. One match gets the event. With several, the most recently created gets it, which is what the companion does today.
4. With none, the answer is `new`.

**Context never routes.** An object bound to a session, such as an image dropped in the chat, does not make the session
a match. The debug panel lists those objects too, labelled apart, so the difference is visible.

## 4. What the service does, and what the app injects

`sendEvent` runs these steps:

1. Run `onStart`, once.
2. Route the event. Events about the same object take turns, so two at once do not create two sessions.
3. For `new`: create the session, link it to its object, save it and flush.
4. Prepare the session, the first time it is used in this run.
5. Get or spawn its process, and submit the content.
6. With `wait`, wait until the turn has settled.

The app knows things the service must not: activation events, default skills, plugin context and settings. They come in
as options of `AgentService.layer`, next to `delegationStrategy` and `defaultAuthority`:

```ts
/** Runs once, before the first event or open. plugin-assistant fires `AssistantEvents.Start` here. */
onStart?: Effect.Effect<void>;
router?: EventRouter;
/** Makes a session, not yet saved. plugin-assistant uses the companion's unsaved chat when one is open. */
createSession?: (options: { about?: Obj.Unknown; name?: string }) => Effect.Effect<Session, never, Database.Service>;
/** Brings a session up to date: context from plugins, and the model when it has none. Safe to repeat. */
prepareSession?: (session: Session, about?: Obj.Unknown) => Effect.Effect<void, never, Database.Service>;
/** The provider and location to open a session with, when the caller names none. */
sessionOptions?: (session: Session) => OpenSessionOptions;
```

`onStart` does not run when the service is built. The hydrator builds the service at app startup, so firing there would
load every assistant module at boot.

## 5. Every existing verb

| Verb                                          | Becomes                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| `submitPrompt`                                | **Merged** into `sendEvent`, target `session`                                  |
| `enqueueMessage`                              | **Merged** into `sendEvent`, target the current session                        |
| `open`                                        | **Kept**; callers that opened only to submit stop calling it                    |
| `running`, `waitForCompletion`                | **Kept**                                                                       |
| `subscribeEphemeral`, `terminate`             | **Kept**                                                                       |
| `hydrate`                                     | **Kept**; it needs the service's own cache of live processes                   |
| `delegate`                                    | **Kept**, with an explicit caller; `Agent.delegateCurrent(request)` is static   |
| `currentSession`, `currentFeed`               | **Static**, over `Process.ManagerService.current` and `Database.Service`       |
| `currentAgent`, `currentThread`               | **Static**, the same way                                                       |
| `setAlarm`                                    | **Static**: finds the current session's process and calls its RPC              |
| `listSessions`, `listAgents`                  | **Static**, over `Process.ManagerService.list`                                 |
| `spawn`                                       | **Static**, over `Process.ManagerService.spawn`                                |
| `getContext`, `addContext`                    | **Removed**; they only read and write the feed, so `AiContext` functions do it |
| `waitForThread`                               | **Removed**; it is implemented nowhere and always fails                         |

The static functions keep their names in the `Agent` module, so most call sites do not change. They need
`Process.ManagerService` and `Database.Service`, which nearly every operation that uses them already declares.

`waitForThread` has one caller, the `ThreadWait` tool, which would answer that waiting is not supported instead of
crashing.

## 6. Operations

| Operation             | After                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------- |
| `RunPromptInChat`     | **Thin**: turns its input into an event and sends it                                          |
| `EnsureCompanionChat` | **Thin**: gives the companion panel a chat to show before anything is sent; still unsaved     |
| `BindChatContext`     | **Thin**: calls the function behind `prepareSession`                                          |
| `AnswerQuestion`      | Records the answer, then sends an event to the session that asked                             |
| `AssignItem`          | Was `AnswerMention`. Describes the item and calls `sendEvent`                                 |
| `Relay`               | Keeps its relevance check, then sends an event                                                |
| `RunPromptInNewChat`  | Unchanged: it opens a chat in the UI with the prompt filled in                                |

- `CompanionAgentRunner` goes away; plugin-tasks uses `Agent.Service` directly.
- The comment and channel runners keep their behaviour and submit through `sendEvent`. So do the chat UI, meetings and
  brain wakes.
- No operation fires `AssistantEvents.Start`. The chat UI still does when it mounts (`useChatServices`), and the
  companion provisioner does before it shows a chat, because neither sends an event.

## 7. EDGE

Plugin bundles on EDGE get their own `Agent.Service`, which calls EDGE over a fixed list of verbs
(`PluginProtocol.AgentVerbs`). That list does not change, so EDGE needs no release for this:

- `sendEvent` to a session uses the existing `submitPrompt` call.
- `sendEvent` to an object or a new session fails with a clear error in a bundle. EDGE has to host the router first.
- The static functions work through the bundle's `Process.ManagerService`, whose `current` this repository provides.

## 8. Not included

- A way for the user to choose between several matching sessions, and an auto mode.
- Routers contributed by plugins.
- Subscriptions, such as a session that asks to hear about a pull request.
- A separate context entity.

## 9. Choices confirmed

1. **Task lists route.** An event about a task goes to the session that has it on its list. The alternative is
   companions only.
2. **Several matches: the newest session.** The alternative is to send to all of them.
3. **`onStart` runs before the first event,** not when the service is built.
4. **Bundles on EDGE reach only a named session** in this version.
