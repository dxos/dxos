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

describe('Agent.inheritAnnotations', () => {
  const ColorAnnotation = Annotation.make({
    id: `${Agent.SESSION_ANNOTATION_PREFIX}testColor`,
    schema: Schema.String,
  });
  const PlacesAnnotation = Annotation.make({
    id: `${Agent.SESSION_ANNOTATION_PREFIX}testPlaces`,
    schema: Schema.Array(Schema.Struct({ name: Schema.String, project: Ref.Ref(Project.Project) })),
  });
  const OtherAnnotation = Annotation.make({ id: 'org.dxos.annotation.testOther', schema: Schema.String });

  const set = <T>(object: Obj.Unknown, annotation: Annotation.Annotation<T>, value: T) =>
    Obj.update(object, (object) => {
      Annotation.set(object, annotation, value);
    });
  const read = <T>(object: Obj.Unknown, annotation: Annotation.Annotation<T>) =>
    Option.getOrUndefined(Annotation.get(object, annotation));
  const makeSession = (project?: Project.Project) =>
    Agent.makeSession({ feed: Ref.make(Feed.make()), ...(project ? { [Obj.Parent]: project } : {}) });

  test("takes the source's value of each annotation, else its project's when filed outside that project", ({
    expect,
  }) => {
    const project = Project.make({ name: 'Project' });
    set(project, ColorAnnotation, 'red');
    set(project, PlacesAnnotation, [{ name: 'default', project: Ref.make(project) }]);
    const source = makeSession(project);
    set(source, ColorAnnotation, 'blue');

    const [inside, outside, unrelated] = [makeSession(project), makeSession(), makeSession()];
    Agent.inheritAnnotations(inside, source);
    Agent.inheritAnnotations(outside, source);
    Agent.inheritAnnotations(unrelated, makeSession());

    expect([inside, outside, unrelated].map((session) => read(session, ColorAnnotation))).toEqual([
      'blue',
      'blue',
      undefined,
    ]);
    // The one in the project reads the default there, so it follows it.
    expect(read(inside, PlacesAnnotation)).toBeUndefined();
    expect(read(outside, PlacesAnnotation)?.map(({ name }) => name)).toEqual(['default']);
  });

  test('copies the value with the refs in it, and the two sessions do not share it', async ({ expect }) => {
    await Effect.gen(function* () {
      const project = yield* Database.add(Project.make({ name: 'Project' }));
      const save = (session: Agent.Session, saved: boolean) =>
        saved ? Database.add(session) : Effect.succeed(session);
      for (const [sourceSaved, sessionSaved] of [
        [true, true],
        [true, false],
        [false, true],
        [false, false],
      ]) {
        const source = yield* save(makeSession(), sourceSaved);
        const session = yield* save(makeSession(), sessionSaved);
        set(source, PlacesAnnotation, [{ name: 'here', project: Ref.make(project) }]);
        Agent.inheritAnnotations(session, source);
        yield* Database.flush();

        const [place] = read(session, PlacesAnnotation) ?? [];
        expect(place.name).toBe('here');
        expect((yield* Database.load(place.project)).id).toBe(project.id);

        Annotation.update(source, PlacesAnnotation, (places) => {
          places[0].name = 'moved';
        });
        expect(read(session, PlacesAnnotation)?.[0].name).toBe('here');
      }
    }).pipe(
      Effect.provide(TestDatabaseLayer({ types: [Feed.Feed, Agent.Session, Project.Project] })),
      EffectEx.runPromise,
    );
  });

  test('takes over an annotation that no loaded module defines', ({ expect }) => {
    const [session, source] = [makeSession(), makeSession()];
    const key = Annotation.Key.make(`${Agent.SESSION_ANNOTATION_PREFIX}notLoaded`);
    Obj.update(source, (source) => {
      Obj.getMeta(source).annotations[key] = { nested: ['value'] };
    });
    Agent.inheritAnnotations(session, source);
    expect(Obj.getMeta(session).annotations[key]).toEqual({ nested: ['value'] });
  });

  test('leaves every other annotation, such as the companions, with the source', ({ expect }) => {
    const [session, source, companion] = [makeSession(), makeSession(), makeSession()];
    Agent.linkCompanion({ session: companion, subject: source });
    set(source, OtherAnnotation, 'mine');
    set(source, ColorAnnotation, 'blue');
    Agent.inheritAnnotations(session, source);
    expect(Object.keys(Obj.getMeta(session).annotations)).toEqual([ColorAnnotation.key]);
  });
});
