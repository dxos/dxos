//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Annotation, Database, DXN, Feed, Obj, Ref, Type } from '@dxos/echo';
import { getObjectCore } from '@dxos/echo-client';
import { EchoTestBuilder, TestDatabaseLayer } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { feedHeadCursorAtom, markFeedRead } from '@dxos/schema';

import * as Agent from './Agent.ts';
import * as Project from './types/Project.ts';

class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.1.0'))(
  Schema.Struct({ text: Schema.String }),
) {}

describe('Agent.unreadAtom', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('a companion session with unread items marks itself and its subject', async ({ expect }) => {
    await using peer = await builder.createPeer({
      types: [Feed.Feed, Agent.Session, Note],
      assignQueuePositions: true,
    });
    const db = await peer.createDatabase();
    const feed = db.add(Feed.make());
    const session = db.add(Agent.makeSession({ feed: Ref.make(feed) }));
    const subject = db.add(Obj.make(Note, { text: 'Launch plan' }));
    Agent.linkCompanion({ session, subject });
    await db.flush();

    const append = (text: string) =>
      EffectEx.runPromise(Feed.append(feed, [Obj.make(Note, { text })]).pipe(Effect.provide(Database.layer(db))));
    const registry = Registry.make();
    const head = feedHeadCursorAtom(feed);
    registry.mount(head);
    const read = () => markFeedRead(feed, registry.get(head));
    const unread = () => [Agent.unreadAtom(session), Agent.unreadAtom(subject)].map((atom) => registry.get(atom));
    registry.mount(Agent.unreadAtom(session));
    registry.mount(Agent.unreadAtom(subject));

    read();
    await append('reply');
    await expect.poll(() => registry.get(head)).toBe('0');
    await expect.poll(unread).toEqual([true, true]);

    read();
    await expect.poll(unread).toEqual([false, false]);
  });
});

describe('Agent.resolveProject', () => {
  test('an owner that is not available is an error, and having none is not', async ({ expect }) => {
    await Effect.gen(function* () {
      const project = yield* Database.add(Project.make({ name: 'Project' }));
      const between = yield* Database.add(Feed.make());
      Obj.setParent(between, project);
      const add = () => Database.add(Agent.makeSession({ feed: Ref.make(Feed.make()) }));
      const [below, alone] = [yield* add(), yield* add()];
      Obj.setParent(below, between);
      expect((yield* Agent.resolveProject(below))?.id).toBe(project.id);
      expect(yield* Agent.resolveProject(alone)).toBeUndefined();

      // The missing owner is one step up the chain, where the session's own parent is there.
      getObjectCore(between).setParent({ '/': Obj.getURI(Project.make({ name: 'Gone' })) });
      expect(Agent.peekProject(below)).toBeUndefined();
      expect(yield* Effect.flip(Agent.resolveProject(below))).toBeInstanceOf(Agent.SessionUnavailableError);
    }).pipe(
      Effect.provide(TestDatabaseLayer({ types: [Feed.Feed, Agent.Session, Project.Project] })),
      EffectEx.runPromise,
    );
  });
});

describe('Agent.makeSessionAspect', () => {
  const ColorAnnotation = Annotation.make({ id: 'org.dxos.annotation.testColor', schema: Schema.String });
  const paint = (object: Obj.Unknown, value: string) =>
    Obj.update(object, (object) => {
      Annotation.set(object, ColorAnnotation, value);
    });
  const color = Agent.makeSessionAspect<string>({
    get: (object) => Option.getOrUndefined(Annotation.get(object, ColorAnnotation)),
    set: paint,
  });
  const makeSession = (project?: Project.Project) =>
    Agent.makeSession({ feed: Ref.make(Feed.make()), ...(project ? { [Obj.Parent]: project } : {}) });

  test("a session has its own value, else its project's, else none", ({ expect }) => {
    const project = Project.make({ name: 'Project' });
    const session = makeSession(project);
    expect(color.get(session)).toBeUndefined();
    paint(project, 'red');
    expect(color.get(session)).toBe('red');
    paint(session, 'blue');
    expect(color.get(session)).toBe('blue');
  });

  test('a session made from another takes its value, and the default of a project it is not in', ({ expect }) => {
    const project = Project.make({ name: 'Project' });
    paint(project, 'red');
    const source = makeSession(project);
    const [inside, outside, unrelated] = [makeSession(project), makeSession(), makeSession()];
    color.inherit(inside, source);
    color.inherit(outside, source);
    color.inherit(unrelated, makeSession());

    // The one in the project still follows it; the one outside keeps what it was made with.
    paint(project, 'green');
    expect([inside, outside, unrelated].map(color.get)).toEqual(['green', 'red', undefined]);

    paint(source, 'blue');
    color.inherit(inside, source);
    expect(color.get(inside)).toBe('blue');
  });
});
