//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { AiContext, TrajectoryStore } from '@dxos/assistant';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Project from '@dxos/compute/Project';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { Text } from '@dxos/schema';
import { Task } from '@dxos/types';

import * as EventRouter from './EventRouter.ts';

const TestLayer = TestDatabaseLayer({
  types: [
    Agent.Session,
    Feed.Feed,
    Instructions.Instructions,
    Project.Project,
    Task.Task,
    Text.Text,
    ...TrajectoryStore.types,
  ],
});

const makeText = (content: string) => Database.add(Obj.make(Text.Text, { content }));

const makeSession = Effect.fnUntraced(function* (props: { about?: Obj.Unknown; tasks?: Task.Task[] } = {}) {
  const feed = yield* Database.add(TrajectoryStore.makeFeed());
  const session = Agent.makeSession({ feed: Ref.make(feed) });
  if (props.about) {
    Agent.linkCompanion({ session, subject: props.about });
  }
  yield* Database.add(session);
  if (props.tasks) {
    const tasks = props.tasks.map((task) => Ref.make(task));
    Obj.update(session, (session) => {
      session.tasks = tasks;
    });
  }
  yield* Database.flush();
  return session;
});

/** Where an event about `object` goes, named by id. */
const route = Effect.fnUntraced(function* (object: Obj.Unknown) {
  const destinations = yield* EventRouter.byObject.route({ content: 'Hello.', target: { kind: 'object', object } });
  return destinations.map((destination) =>
    destination.kind === 'session' ? { session: destination.session.id } : { about: destination.about.id },
  );
});

describe('EventRouter.byObject', () => {
  it.effect('asks for a new session about an object no session works on', ({ expect }) =>
    Effect.gen(function* () {
      const object = yield* makeText('subject');
      yield* makeSession({ about: yield* makeText('another subject') });
      expect(yield* route(object)).toEqual([{ about: object.id }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('picks the newest of the sessions linked to the object', ({ expect }) =>
    Effect.gen(function* () {
      const object = yield* makeText('subject');
      yield* makeSession({ about: object });
      const newest = yield* makeSession({ about: object });
      expect(yield* route(object)).toEqual([{ session: newest.id }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('does not pick a session that only holds the object in its context', ({ expect }) =>
    Effect.gen(function* () {
      const image = yield* makeText('an image dropped in the chat');
      const session = yield* makeSession({ about: yield* makeText('subject') });
      const feed = yield* Database.load(session.feed);
      const runtime = yield* Effect.context<Database.Service>();
      const binder = new AiContext.Binder({ feed, runtime });
      yield* Effect.promise(() => binder.use((binder) => binder.bind({ skills: [], objects: [Ref.make(image)] })));
      yield* Database.flush();
      expect(yield* route(image)).toEqual([{ about: image.id }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('does not pick a session bridged from a conversation elsewhere', ({ expect }) =>
    Effect.gen(function* () {
      const object = yield* makeText('subject');
      const bridged = yield* makeSession({ about: object });
      Obj.update(bridged, (bridged) => {
        Obj.getMeta(bridged).keys.push({ source: 'com.example.chat', id: 'thread-1' });
      });
      yield* Database.flush();
      expect(yield* route(object)).toEqual([{ about: object.id }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('prefers the session a task is assigned to over one linked to it', ({ expect }) =>
    Effect.gen(function* () {
      const task = yield* Database.add(Task.make({ title: 'Book the venue' }));
      const assigned = yield* makeSession({ tasks: [task] });
      yield* makeSession({ about: task });
      expect(yield* route(task)).toEqual([{ session: assigned.id }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('prefers the session a task is assigned to over the session of the project that owns it', ({ expect }) =>
    Effect.gen(function* () {
      const project = yield* Database.add(Project.make({ name: 'Launch' }));
      const task = yield* Database.add(Task.make({ [Obj.Parent]: project, title: 'Book the venue' }));
      const assigned = yield* makeSession({ tasks: [task] });
      yield* makeSession({ about: project });
      expect(yield* route(task)).toEqual([{ session: assigned.id }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('counts an object a project owns as the project', ({ expect }) =>
    Effect.gen(function* () {
      const project = yield* Database.add(Project.make({ name: 'Launch' }));
      const owned = yield* Database.add(Obj.make(Text.Text, { [Obj.Parent]: project, content: 'plan' }));
      expect(yield* route(owned)).toEqual([{ about: project.id }]);

      const session = yield* makeSession({ about: project });
      expect(yield* route(owned)).toEqual([{ session: session.id }]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
