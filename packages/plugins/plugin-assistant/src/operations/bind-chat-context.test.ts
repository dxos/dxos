//
// Copyright 2026 DXOS.org
//

import { beforeEach, describe, expect, it, vi } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { invariant } from '@dxos/invariant';
import { EntityId } from '@dxos/keys';
import { Text } from '@dxos/schema';

import { AssistantOperationHandlerSet } from '#operations';
import { AssistantCapabilities, AssistantOperation } from '#types';

EntityId.dangerouslyDisableRandomness();

const UNCONDITIONAL = 'from the unconditional provider';
const GATED = 'from the gated provider';

// `Layer.sync` rather than `succeed`: the layer is built per test, after `beforeEach` has replaced
// the manager, so it must read the binding rather than capture one.
const TestLayer = AssistantTestLayer({
  operationHandlers: AssistantOperationHandlerSet,
  types: [Agent.Session, Feed.Feed, Text.Text, ...TrajectoryStore.types],
  extraServices: Layer.sync(Capability.Service, () => manager),
});

let manager: ReturnType<typeof CapabilityManager.make>;
let atomRegistry: AtomRegistry.AtomRegistry;

/** A manager with both marker providers; `contributeRegistry: false` mirrors an EDGE host. */
const setupMarkers = ({ contributeRegistry }: { contributeRegistry: boolean }) => {
  atomRegistry = AtomRegistry.make();
  manager = CapabilityManager.make({ registry: atomRegistry });
  if (contributeRegistry) {
    manager.contribute({ module: 'test', interface: Capabilities.AtomRegistry, implementation: atomRegistry });
  }
  manager.contribute({
    module: 'test',
    interface: AssistantCapabilities.SubjectContext,
    implementation: marker(UNCONDITIONAL),
  });
  manager.contribute({
    module: 'test',
    interface: AssistantCapabilities.SubjectContext,
    implementation: marker(GATED, Obj.instanceOf(Text.Text)),
  });
};

describe('BindChatContext', () => {
  beforeEach(() => setupMarkers({ contributeRegistry: true }));

  it.effect(
    'merges the bindings of every provider that applies',
    Effect.fnUntraced(
      function* (_) {
        const chat = yield* makeChat();
        const subject = yield* makeText('subject');

        yield* Operation.invoke(AssistantOperation.BindChatContext, { chat, subject });

        expect(yield* boundText(chat)).toEqual(expect.arrayContaining([UNCONDITIONAL, GATED]));
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'skips a provider whose appliesTo rejects the subject',
    Effect.fnUntraced(
      function* (_) {
        const chat = yield* makeChat();

        // A Chat subject: the gated provider only accepts Text.
        yield* Operation.invoke(AssistantOperation.BindChatContext, { chat, subject: chat });

        const bound = yield* boundText(chat);
        expect(bound).toContain(UNCONDITIONAL);
        expect(bound).not.toContain(GATED);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'binds through the contributed atom registry',
    Effect.fnUntraced(
      function* (_) {
        const chat = yield* makeChat();
        const subject = yield* makeText('subject');
        const set = vi.spyOn(atomRegistry, 'set');

        yield* Operation.invoke(AssistantOperation.BindChatContext, { chat, subject });

        expect(set).toHaveBeenCalled();
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

describe('BindChatContext without an atom registry', () => {
  beforeEach(() => setupMarkers({ contributeRegistry: false }));

  it.effect(
    'merges the bindings of every provider that applies',
    Effect.fnUntraced(
      function* (_) {
        const chat = yield* makeChat();
        const subject = yield* makeText('subject');

        yield* Operation.invoke(AssistantOperation.BindChatContext, { chat, subject });

        expect(yield* boundText(chat)).toEqual(expect.arrayContaining([UNCONDITIONAL, GATED]));
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

describe('BindChatContext over a stable subject', () => {
  beforeEach(() => {
    const atomRegistry = AtomRegistry.make();
    manager = CapabilityManager.make({ registry: atomRegistry });
    manager.contribute({ module: 'test', interface: Capabilities.AtomRegistry, implementation: atomRegistry });
    // A registry skill bound by URI: its target does not resolve here, as in a space without the registry.
    const skill: Ref.Ref<Skill.Skill> = Ref.fromURI(Skill.registryURI('org.dxos.skill.unresolved'));
    manager.contribute({
      module: 'test',
      interface: AssistantCapabilities.SubjectContext,
      implementation: {
        getBindings: ({ subject }) =>
          Effect.succeed({
            skills: [skill],
            objects: [Ref.make(subject)],
          }),
      },
    });
  });

  // Every companion open re-runs this; a subject that has not changed must not grow the feed.
  it.effect(
    'binds nothing new when re-run over an unchanged subject',
    Effect.fnUntraced(
      function* (_) {
        const chat = yield* makeChat();
        const subject = yield* makeText('subject');

        yield* Operation.invoke(AssistantOperation.BindChatContext, { chat, subject });
        const first = yield* bindingCount(chat);
        yield* Operation.invoke(AssistantOperation.BindChatContext, { chat, subject });
        yield* Operation.invoke(AssistantOperation.BindChatContext, { chat, subject });

        expect(yield* bindingCount(chat)).toBe(first);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

describe('SetCurrentChat', () => {
  beforeEach(() => {
    setupMarkers({ contributeRegistry: true });
    manager.contribute({
      module: 'test',
      interface: AssistantCapabilities.State,
      implementation: Atom.make<AssistantCapabilities.AssistantState>({ currentChat: {}, pendingPrompts: {} }).pipe(
        Atom.keepAlive,
      ),
    });
    manager.contribute({
      module: 'test',
      interface: AssistantCapabilities.CompanionChatCache,
      implementation: Atom.make<Record<string, Obj.Unknown | undefined>>({}).pipe(Atom.keepAlive),
    });
  });

  it.effect(
    'binds a new thread to its subject',
    Effect.fnUntraced(
      function* (_) {
        const subject = yield* makeText('subject');

        yield* Operation.invoke(AssistantOperation.SetCurrentChat, { companionTo: subject, chat: undefined });

        const chat = atomRegistry.get(manager.get(AssistantCapabilities.CompanionChatCache))[Obj.getURI(subject)];
        invariant(Obj.instanceOf(Agent.Session, chat));
        expect(yield* boundText(chat)).toEqual(expect.arrayContaining([UNCONDITIONAL, GATED]));
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});

/** The binding events (`contextBind`) a chat's feed holds. */
const bindEvents = Effect.fnUntraced(function* (chat: Agent.Session) {
  const feed = yield* Database.load(chat.feed);
  return (yield* TrajectoryStore.read(feed)).flatMap((event) =>
    event.payload._tag === 'contextBind' ? [event.payload] : [],
  );
});

const bindingCount = Effect.fnUntraced(function* (chat: Agent.Session) {
  return (yield* bindEvents(chat)).length;
});

/** A provider that binds a marker of its own making, so a test can name it by content. */
function marker(content: string, appliesTo?: (subject: Obj.Unknown) => boolean): AssistantCapabilities.SubjectContext {
  return {
    appliesTo,
    getBindings: Effect.fnUntraced(function* () {
      return { objects: [Ref.make(yield* makeText(content))] };
    }),
  };
}

const makeText = Effect.fnUntraced(function* (content: string) {
  const { db } = yield* Database.Service;
  return db.add(Obj.make(Text.Text, { content }));
});

const makeChat = Effect.fnUntraced(function* () {
  const { db } = yield* Database.Service;
  const chat = db.add(Agent.makeSession({ feed: Ref.make(db.add(Feed.make())) }));
  yield* Database.flush();
  return chat;
});

/** Content of the text objects the feed's binding events add up to. */
const boundText = Effect.fnUntraced(function* (chat: Agent.Session) {
  const bindings = yield* bindEvents(chat);
  const objects = yield* Effect.forEach(
    bindings.flatMap((binding) => binding.objects),
    (ref) => Database.load(ref),
  );
  return objects.filter(Obj.instanceOf(Text.Text)).map(({ content }) => content);
});
