//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Skill from '@dxos/compute/Skill';
import { Database, type Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';

import { type Meeting } from '#types';

import { MeetingSkill } from '../skills/index.ts';
import * as Addressing from './Addressing.ts';

/** Loaded on demand: the context runtime is heavy and only needed when a meeting's session is first created. */
const aiContextRuntime = () => import('@dxos/assistant/AiContext');

/** The foreign-key source of a meeting's agent session; its id is the meeting's object id. */
export const SESSION_KEY_SOURCE = 'org.dxos.plugin.meeting.session';

const sessionKey = (meeting: Meeting.Meeting) => ({ source: SESSION_KEY_SOURCE, id: meeting.id });

/** The meeting's sessions: under `parent` when given (an agent), else under the meeting; the oldest first. */
const findSessions = Effect.fnUntraced(function* (meeting: Meeting.Meeting, parent: Obj.Unknown = meeting) {
  const sessions = yield* Database.query(Query.select(Filter.foreignKeys(Agent.Session, [sessionKey(meeting)]))).run;
  return sessions
    .filter((session) => Obj.getParent(session)?.id === parent.id)
    .sort((left, right) => left.id.localeCompare(right.id));
});

/** The meeting's own agent session (no agent's), the oldest if more than one was made. */
export const findSession = Effect.fnUntraced(function* (meeting: Meeting.Meeting) {
  return (yield* findSessions(meeting)).at(0);
});

/** The session `agent` keeps for the meeting, the oldest if concurrent first turns made more than one. */
export const findAgentSession = Effect.fnUntraced(function* (meeting: Meeting.Meeting, agent: Agent.Agent) {
  return (yield* findSessions(meeting, agent)).at(0);
});

/**
 * Binds the meeting skill and the meeting to a new session; a session whose binding failed is removed, so the next turn
 * makes it again rather than finding one without its skill.
 */
const bindMeeting = Effect.fnUntraced(function* (meeting: Meeting.Meeting, session: Agent.Session, feed: Feed.Feed) {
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
  }).pipe(Effect.onError(() => Effect.all([Database.remove(session), Database.remove(feed)], { discard: true })));
});

/** Fills in an unset `remote` flag; a reader can move the session elsewhere, so a set one is kept. */
const fillRemote = Effect.fnUntraced(function* (session: Agent.Session, remote: boolean) {
  if (session.remote === undefined) {
    Obj.update(session, (session) => {
      session.remote = remote;
    });
    yield* Database.flush();
  }
  return session;
});

/**
 * The meeting's own session, which lines addressed to the agent go to when the space has no `Agent`, made on the first
 * one: one per meeting, parented to it, with the meeting skill and the meeting bound to it.
 * `remote` records where its turns run, so a client that opens the session reaches that agent and starts none of its own.
 */
export const ensureSession = Effect.fnUntraced(function* (
  meeting: Meeting.Meeting,
  { remote = true }: { remote?: boolean } = {},
) {
  const existing = yield* findSession(meeting);
  if (existing) {
    return yield* fillRemote(existing, remote);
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
  yield* bindMeeting(meeting, session, feed);
  // The session's process may open it from another database (on EDGE, another function context).
  yield* Database.flush();
  return session;
}, Effect.scoped);

/**
 * The session `agent` keeps for the meeting, made on the first turn routed to it, as the Discord intake keeps one
 * session per channel thread under the agent (plugin-agent's `ensureChannelChat`): parented to the agent, so the agent's
 * router queues its turns (on EDGE, the agent's `Agent` object), steered by the agent's instructions, with the meeting
 * skill and the meeting bound. It carries the meeting's session key, so the meeting's watchers find it.
 */
export const ensureAgentSession = Effect.fnUntraced(function* (
  meeting: Meeting.Meeting,
  agent: Agent.Agent,
  { remote = true }: { remote?: boolean } = {},
) {
  const existing = yield* findAgentSession(meeting, agent);
  if (existing) {
    return yield* fillRemote(existing, remote);
  }

  const feed = yield* Database.add(TrajectoryStore.makeFeed());
  const session = yield* Database.add(
    Agent.makeSession({
      [Obj.Meta]: { keys: [sessionKey(meeting)] },
      [Obj.Parent]: agent,
      name: `${agent.name ?? Addressing.AGENT_NAME} in ${meeting.name ?? 'the meeting'}`,
      feed: Ref.make(feed),
      instructions: agent.instructions,
      remote,
    }),
  );
  // Concurrent first turns (two devices) can each make one: the oldest wins and the others give theirs up.
  const winner = yield* findAgentSession(meeting, agent);
  if (winner && winner.id !== session.id) {
    yield* Database.remove(session);
    yield* Database.remove(feed);
    return winner;
  }
  yield* bindMeeting(meeting, session, feed);
  yield* Database.flush();
  return session;
}, Effect.scoped);
