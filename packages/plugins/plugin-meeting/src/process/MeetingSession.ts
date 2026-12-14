//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Skill from '@dxos/compute/Skill';
import { Database, Filter, Obj, Query, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';

import { type Meeting } from '#types';

import { MeetingSkill } from '../skills/index.ts';
import * as Addressing from './Addressing.ts';

/** Loaded on demand: the context runtime is heavy and only needed when a meeting's session is first created. */
const aiContextRuntime = () => import('@dxos/assistant/AiContext');

/** The foreign-key source of a meeting's agent session; its id is the meeting's object id. */
export const SESSION_KEY_SOURCE = 'org.dxos.plugin.meeting.session';

const sessionKey = (meeting: Meeting.Meeting) => ({ source: SESSION_KEY_SOURCE, id: meeting.id });

/** The meeting's agent session, the oldest if more than one was made. */
export const findSession = Effect.fnUntraced(function* (meeting: Meeting.Meeting) {
  const sessions = yield* Database.query(Query.select(Filter.foreignKeys(Agent.Session, [sessionKey(meeting)]))).run;
  return sessions.sort((left, right) => left.id.localeCompare(right.id)).at(0);
});

/**
 * The agent session lines addressed to the agent in `meeting` go to, made on the first one: one per meeting, as the
 * Discord intake keeps one chat per channel thread, with the meeting skill and the meeting bound to it.
 * `remote` records where its turns run, so a client that opens the session reaches that agent and starts none of its own.
 */
export const ensureSession = Effect.fnUntraced(function* (
  meeting: Meeting.Meeting,
  { remote = true }: { remote?: boolean } = {},
) {
  const existing = yield* findSession(meeting);
  if (existing) {
    // Only an unset flag is filled in: a reader can move the session elsewhere.
    if (existing.remote === undefined) {
      Obj.update(existing, (existing) => {
        existing.remote = remote;
      });
      yield* Database.flush();
    }
    return existing;
  }

  const feed = yield* Database.add(TrajectoryStore.makeFeed());
  const session = yield* Database.add(
    Agent.makeSession({
      [Obj.Meta]: { keys: [sessionKey(meeting)] },
      [Obj.Parent]: meeting,
      name: `${Addressing.AGENT_NAME} in ${meeting.name ?? 'the meeting'}`,
      feed: Ref.make(feed),
      remote,
    }),
  );

  const runtime = yield* Effect.context<Database.Service>();
  yield* Effect.gen(function* () {
    const AiContext = yield* Effect.promise(aiContextRuntime);
    const binder = yield* EffectEx.acquireReleaseResource(() => new AiContext.Binder({ feed, runtime }));
    yield* Effect.promise(() =>
      binder.bind({
        // By registry URI, so EDGE resolves the skill from the published plugin as the tab resolves it from its own.
        skills: [Ref.fromURI(Skill.registryURI(MeetingSkill.key))],
        objects: [Ref.make<Obj.Unknown>(meeting)],
      }),
    );
  }).pipe(
    // A session found later must have its skill, so one whose binding failed is removed and the next turn makes it again.
    Effect.onError(() => Effect.all([Database.remove(session), Database.remove(feed)], { discard: true })),
  );
  // The session's process may open it from another database (on EDGE, another function context).
  yield* Database.flush();
  return session;
}, Effect.scoped);
