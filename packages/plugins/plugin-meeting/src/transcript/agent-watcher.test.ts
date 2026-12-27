//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { expect, test, vi } from 'vitest';

import { SessionStore, TrajectoryStore } from '@dxos/assistant';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Agent from '@dxos/compute/Agent';
import * as Skill from '@dxos/compute/Skill';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Annotation, Database, Feed, Obj, Ref } from '@dxos/echo';
import { EntityId, URI } from '@dxos/keys';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import { Text } from '@dxos/schema';
import { type Actor, Message, Transcript } from '@dxos/types';

import { Meeting } from '#types';

import reply from '../operations/reply.ts';
import * as Addressing from '../process/Addressing.ts';
import * as MeetingSession from '../process/MeetingSession.ts';
import { AgentStatusTracker } from './agent-status-tracker.ts';
import { AgentWatcher } from './agent-watcher.ts';
import * as AgentActivity from './AgentActivity.ts';
import * as AgentStatus from './AgentStatus.ts';

const TestLayer = TestDatabaseLayer({
  types: [
    Meeting.Meeting,
    Transcript.Transcript,
    Transcript.TranscriptEntry,
    Feed.Feed,
    Message.Message,
    Text.Text,
    Agent.Session,
    Skill.Skill,
    ...TrajectoryStore.types,
  ],
});

const NOW = Date.parse('2026-12-11T10:00:00.000Z');

describe('AgentActivity', () => {
  test('selects only the replies the agent wrote since the watch began', ({ expect }) => {
    const transcript = { started: at(-3_600_000) };
    const say = (id: string, text: string, created: string, actor: Actor.Actor): Transcript.Utterance => ({
      _tag: 'utterance',
      id,
      final: true,
      text,
      start: Date.parse(created) - Transcript.startedAt(transcript),
      speaker: { id, actor },
    });
    const agent = { role: 'assistant', name: 'Kai' } as const;
    const replies = AgentActivity.toReplies(transcript, [
      say('later', 'And a minute past.', at(60_000), agent),
      say('old', 'An hour ago.', at(-3_600_000), agent),
      say('spoken', 'Kai, what time is it?', at(1_000), { name: 'Astrid Holm' }),
      // A person named like the agent is a speaker: only `Reply` marks a line as the agent's.
      say('namesake', 'I am another Kai.', at(1_500), { name: 'Kai' }),
      say('fresh', 'It is\n  ten. ', at(2_000), agent),
    ]);

    const selected = AgentActivity.selectReplies(replies, { since: NOW, seen: new Set() });
    expect(selected).toMatchObject([
      { id: 'fresh', text: 'It is ten.', created: at(2_000) },
      { id: 'later', text: 'And a minute past.' },
    ]);
  });

  test('never selects a reply twice', ({ expect }) => {
    const fresh = replyAt('It is ten.', at(2_000));
    expect(AgentActivity.selectReplies([fresh], { since: NOW, seen: new Set([fresh.id]) })).toEqual([]);
  });

  test("allows for the clock of the agent's host, and no more", ({ expect }) => {
    const skewed = replyAt('Stamped by a slow clock.', at(-AgentActivity.CLOCK_SKEW_MS));
    const stale = replyAt('Said before the watch.', at(-AgentActivity.CLOCK_SKEW_MS - 1));
    expect(AgentActivity.selectReplies([skewed, stale], { since: NOW, seen: new Set() })).toEqual([skewed]);
  });

  test('skips a reply with nothing to show', ({ expect }) => {
    const empty = replyAt('', at(1_000));
    expect(AgentActivity.selectReplies([empty], { since: NOW, seen: new Set() })).toEqual([]);
  });

  test('summarizes a long reply at a word boundary', ({ expect }) => {
    expect(AgentActivity.summarize('It is ten.')).toBe('It is ten.');
    const summary = AgentActivity.summarize('The report is ready: revenue by customer, quarter by quarter.', 30);
    expect(summary).toBe('The report is ready: revenue…');
    expect(summary.length).toBeLessThanOrEqual(30);
    expect(AgentActivity.summarize('a'.repeat(40), 10)).toBe(`${'a'.repeat(9)}…`);
  });

  test('selects only the hand-offs queued since the watch began, each once', ({ expect }) => {
    const source = handOffPrompt('Kai, what time is it?');
    const old = promptEvent(at(-3_600_000), source);
    const fresh = promptEvent(at(2_000), source);
    const later = promptEvent(at(60_000), source);
    // A prompt someone typed into the session's chat is not a turn taken from the meeting.
    const typed = promptEvent(at(3_000));
    // What the agent writes while it works on the turn is not another turn.
    const answer = Trajectory.make({
      payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'It is ten.' }] },
      sender: { role: 'assistant' },
      created: at(4_000),
    });
    const consumed = Trajectory.make({
      payload: { _tag: 'promptConsume', message: fresh.id },
      sender: { role: 'assistant' },
      created: at(2_500),
    });

    const events = [later, old, typed, answer, consumed, fresh];
    const selected = AgentActivity.selectHandOffs(events, { since: NOW, seen: new Set() });
    expect(selected.map((event) => event.id)).toEqual([fresh.id, later.id]);
    expect(AgentActivity.selectHandOffs(events, { since: NOW, seen: new Set([fresh.id, later.id]) })).toEqual([]);
  });
});

describe('AgentWatcher', () => {
  it.effect(
    "announces the agent's reply once, and neither the history nor a speaker's line",
    Effect.fnUntraced(function* (_) {
      const { meeting, transcript, feed } = yield* makeMeeting;
      const created = new Date(Date.now() - 3_600_000).toISOString();
      // The meeting's history, already in the feed when the watch begins.
      yield* Feed.append(feed, [agentLine(transcript, 'An earlier answer.', created)]);
      yield* Database.flush();

      const announced: { meeting: string; text: string }[] = [];
      const working: string[] = [];
      const watcher = new AgentWatcher({
        onReply: (target, { text }) => announced.push({ meeting: target.id, text }),
        onWorking: (_target, prompt) => working.push(prompt.id),
      });
      watcher.setMeetings([meeting]);
      // Watching a meeting it already watches does not subscribe again.
      watcher.setMeetings([meeting]);

      yield* Feed.append(feed, [spokenLine(transcript, 'Kai, what time is it?')]);
      yield* reply.handler({ meeting: Ref.make(meeting), text: 'It is half past ten.' });
      yield* Effect.promise(() => expect.poll(() => announced.length, { timeout: 5_000 }).toBeGreaterThan(0));

      // A second write fires the subscription again with the first reply still in the feed.
      yield* reply.handler({ meeting: Ref.make(meeting), text: 'And now a minute later.' });
      yield* Effect.promise(() => expect.poll(() => announced.length, { timeout: 5_000 }).toBe(2));
      expect(announced).toEqual([
        { meeting: meeting.id, text: 'It is half past ten.' },
        { meeting: meeting.id, text: 'And now a minute later.' },
      ]);
      // A line said to the agent and its reply are not the agent starting on a turn: no session took one.
      expect(working).toEqual([]);

      // A meeting no longer watched announces nothing.
      watcher.dispose();
      yield* reply.handler({ meeting: Ref.make(meeting), text: 'Said to nobody.' });
      yield* Database.flush();
      expect(announced).toHaveLength(2);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'announces a turn handed to the agent once, when its session is made after the watch began',
    Effect.fnUntraced(function* (_) {
      const { meeting, transcript, feed } = yield* makeMeeting;
      const working: { meeting: string; prompt: string }[] = [];
      const watcher = new AgentWatcher({
        onWorking: (target, prompt) => working.push({ meeting: target.id, prompt: prompt.id }),
      });
      watcher.setMeetings([meeting]);

      // A human's line, even one naming the agent, is not a hand-off: only the session taking the turn is.
      yield* Feed.append(feed, [spokenLine(transcript, 'Kai, what time is it?')]);
      yield* Database.flush();

      // The first hand-off makes the session, as the participant process does.
      const session = yield* MeetingSession.ensureSession(meeting);
      const first = yield* handOff(session, 'Kai, what time is it?');
      yield* Effect.promise(() => expect.poll(() => working.length, { timeout: 5_000 }).toBe(1));

      // The session's own writes fire the subscription again with the first hand-off still in the feed.
      yield* TrajectoryStore.append(yield* Database.load(session.feed), [
        Trajectory.make({
          payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'Looking at the clock.' }] },
          sender: { role: 'assistant' },
        }),
      ]);
      const second = yield* handOff(session, 'Kai, and the date?');
      yield* Effect.promise(() => expect.poll(() => working.length, { timeout: 5_000 }).toBe(2));
      expect(working).toEqual([
        { meeting: meeting.id, prompt: first },
        { meeting: meeting.id, prompt: second },
      ]);

      watcher.dispose();
      yield* handOff(session, 'Kai, are you there?');
      expect(working).toHaveLength(2);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'announces nothing for the turns a session took before the watch began',
    Effect.fnUntraced(function* (_) {
      const { meeting } = yield* makeMeeting;
      const session = yield* MeetingSession.ensureSession(meeting);
      const earlier = new Date(Date.now() - 3_600_000).toISOString();
      yield* handOff(session, 'Kai, what time is it?', earlier);

      const working: string[] = [];
      const watcher = new AgentWatcher({ onWorking: (_target, prompt) => working.push(prompt.id) });
      watcher.setMeetings([meeting]);
      const fresh = yield* handOff(session, 'Kai, and the date?');
      yield* Effect.promise(() => expect.poll(() => working.length, { timeout: 5_000 }).toBeGreaterThan(0));
      expect(working).toEqual([fresh]);
      watcher.dispose();
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'follows the session that becomes the oldest, as the participant process hands off to it',
    Effect.fnUntraced(function* (_) {
      const { meeting } = yield* makeMeeting;
      const makeSession = Effect.gen(function* () {
        const feed = yield* Database.add(TrajectoryStore.makeFeed());
        return Agent.makeSession({
          [Obj.Meta]: { keys: [{ source: MeetingSession.SESSION_KEY_SOURCE, id: meeting.id }] },
          feed: Ref.make(feed),
        });
      });
      const [older, newer] = [yield* makeSession, yield* makeSession].toSorted((left, right) =>
        left.id.localeCompare(right.id),
      );
      const addSession = Effect.fnUntraced(function* (session: Agent.Session) {
        yield* Database.add(session);
        yield* Database.flush({ indexes: true });
      });

      const working: string[] = [];
      const watcher = new AgentWatcher({ onWorking: (_target, prompt) => working.push(prompt.id) });
      yield* addSession(newer);
      watcher.setMeetings([meeting]);
      const first = yield* handOff(newer, 'Kai, what time is it?');
      yield* Effect.promise(() => expect.poll(() => working, { timeout: 5_000 }).toEqual([first]));

      yield* addSession(older);
      const second = yield* handOff(older, 'Kai, and the date?');
      yield* Effect.promise(() => expect.poll(() => working, { timeout: 5_000 }).toEqual([first, second]));
      watcher.dispose();
    }, Effect.provide(TestLayer)),
  );
});

describe('AgentStatus', () => {
  test('is working from a hand-off until its reply', ({ expect }) => {
    const { prompt, line } = turn('Kai, what time is it?');
    expect(AgentStatus.status(AgentStatus.initial)).toBe('listening');
    const working = AgentStatus.handOff(AgentStatus.initial, prompt, NOW);
    expect(AgentStatus.status(working)).toBe('working');
    // The same hand-off seen again is the same turn.
    expect(AgentStatus.handOff(working, prompt, NOW)).toBe(working);
    expect(AgentStatus.status(AgentStatus.reply(working, answer(line)))).toBe('listening');
  });

  test('keeps working on a second turn when the first is answered', ({ expect }) => {
    const first = turn('Kai, what time is it?');
    const second = turn('Kai, and the date?');
    const both = AgentStatus.handOff(AgentStatus.handOff(AgentStatus.initial, first.prompt, NOW), second.prompt, NOW);
    const one = AgentStatus.reply(both, answer(second.line));
    expect(one.turns.map(({ id }) => id)).toEqual([first.prompt.id]);
    expect(AgentStatus.status(one)).toBe('working');
    // A reply that names no line answers the oldest turn.
    expect(AgentStatus.status(AgentStatus.reply(one, answer()))).toBe('listening');
  });

  test('a reply with no turn taken leaves the agent listening', ({ expect }) => {
    expect(AgentStatus.status(AgentStatus.reply(AgentStatus.initial, answer()))).toBe('listening');
  });

  test('a reply that names no line, arriving before its hand-off, answers it', ({ expect }) => {
    const { prompt } = turn('Kai, what time is it?');
    const replied = AgentStatus.reply(AgentStatus.initial, answer());
    const late = AgentStatus.handOff(replied, prompt, NOW);
    expect(AgentStatus.status(late)).toBe('listening');
    expect(late).toEqual(AgentStatus.initial);
    // The other order: the hand-off first, then the reply.
    const working = AgentStatus.handOff(AgentStatus.initial, prompt, NOW);
    expect(AgentStatus.reply(working, answer())).toEqual(AgentStatus.initial);
  });

  test('a reply that names no line does not answer a hand-off queued with it or after it', ({ expect }) => {
    const { prompt } = turn('Kai, what time is it?');
    const replied = AgentStatus.reply(AgentStatus.initial, answer());
    const later = { ...prompt, created: at(5_000) };
    expect(AgentStatus.status(AgentStatus.handOff(replied, later, NOW + 5_000))).toBe('working');
    const same = { ...prompt, created: at(1_000) };
    expect(AgentStatus.status(AgentStatus.handOff(replied, same, NOW + 1_000))).toBe('working');
    // Once no hand-off can still arrive for it, the reply is forgotten.
    expect(AgentStatus.expire(replied, NOW + 1_000 + AgentStatus.WORKING_TIMEOUT_MS)).toEqual(AgentStatus.initial);
  });

  test('a reply that arrives before its hand-off leaves the agent listening', ({ expect }) => {
    const { line, prompt } = turn('Kai, what time is it?');
    const replied = AgentStatus.reply(AgentStatus.initial, answer(line));
    expect(AgentStatus.status(replied)).toBe('listening');
    const late = AgentStatus.handOff(replied, prompt, NOW);
    expect(AgentStatus.status(late)).toBe('listening');
    expect(late).toEqual(AgentStatus.initial);
  });

  test('a hand-off delivered late expires from when it was queued', ({ expect }) => {
    const { prompt } = turn('Kai, what time is it?');
    const delayed = AgentStatus.handOff(AgentStatus.initial, prompt, NOW + 90_000);
    expect(AgentStatus.nextExpiry(delayed)).toBe(NOW + AgentStatus.WORKING_TIMEOUT_MS);
    // A host clock ahead of this device's does not start the turn in the future.
    const ahead = AgentStatus.handOff(AgentStatus.initial, prompt, NOW - 5_000);
    expect(AgentStatus.nextExpiry(ahead)).toBe(NOW - 5_000 + AgentStatus.WORKING_TIMEOUT_MS);
  });

  test("a call's meeting is its room's, else the one it shares, and none out of a call", ({ expect }) => {
    expect(AgentStatus.callMeeting(true, 'room', 'active')).toBe('room');
    expect(AgentStatus.callMeeting(true, undefined, 'active')).toBe('active');
    expect(AgentStatus.callMeeting(true, undefined, undefined)).toBeUndefined();
    expect(AgentStatus.callMeeting(false, 'room', 'active')).toBeUndefined();
  });

  test('stops working when no reply comes within the bound', ({ expect }) => {
    const working = AgentStatus.handOff(AgentStatus.initial, turn('Kai, what time is it?').prompt, NOW);
    expect(AgentStatus.nextExpiry(working)).toBe(NOW + AgentStatus.WORKING_TIMEOUT_MS);
    expect(AgentStatus.expire(working, NOW + AgentStatus.WORKING_TIMEOUT_MS - 1)).toBe(working);
    const expired = AgentStatus.expire(working, NOW + AgentStatus.WORKING_TIMEOUT_MS);
    expect(AgentStatus.status(expired)).toBe('listening');
    expect(AgentStatus.nextExpiry(expired)).toBeUndefined();
  });

  test('settles the turns a reply written while the meeting was unwatched answers', ({ expect }) => {
    const first = turn('Kai, what time is it?');
    const second = turn('Kai, and the date?');
    const both = AgentStatus.handOff(AgentStatus.handOff(AgentStatus.initial, first.prompt, NOW), second.prompt, NOW);
    const settled = AgentStatus.settle(both, [answer(second.line)]);
    expect(settled.turns.map(({ id }) => id)).toEqual([first.prompt.id]);
    // A reply that names no line settles only the oldest turn it was written after.
    expect(AgentStatus.settle(both, [answer()]).turns.map(({ id }) => id)).toEqual([second.prompt.id]);
    expect(AgentStatus.settle(both, [answer(), answer()]).turns).toEqual([]);
  });

  test('keeps each meeting its own turns, and reports the selected one', ({ expect }) => {
    vi.useFakeTimers({ now: NOW });
    try {
      const changes: AgentStatus.Status[] = [];
      const tracker = new AgentStatusTracker({ onChange: (status) => changes.push(status) });
      tracker.select('b');
      tracker.handOff('a', turn('Kai, what time is it?').prompt);
      expect(tracker.status).toBe('listening');
      tracker.select('a');
      expect(tracker.status).toBe('working');
      tracker.select('b');
      expect(changes).toEqual(['working', 'listening']);

      // The turn of the meeting not selected still ends by its own expiry, and that is not a change to report.
      vi.advanceTimersByTime(AgentStatus.WORKING_TIMEOUT_MS);
      tracker.select('a');
      expect(tracker.status).toBe('listening');
      expect(changes).toEqual(['working', 'listening']);
    } finally {
      vi.useRealTimers();
    }
  });

  test('keeps a reply that names no line until its hand-off arrives', ({ expect }) => {
    vi.useFakeTimers({ now: NOW + 1_000 });
    try {
      const changes: AgentStatus.Status[] = [];
      const tracker = new AgentStatusTracker({ onChange: (status) => changes.push(status) });
      tracker.select('a');
      tracker.reply('a', answer());
      tracker.handOff('a', turn('Kai, what time is it?').prompt);
      expect(tracker.status).toBe('listening');
      expect(changes).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.effect(
    'follows a watched meeting: listening, working on a hand-off, listening on the reply, and nothing for history',
    Effect.fnUntraced(function* (_) {
      const { meeting } = yield* makeMeeting;
      const session = yield* MeetingSession.ensureSession(meeting);
      // A turn taken and never answered an hour ago: the watch must not find the agent still working on it.
      yield* handOff(session, 'Kai, what time is it?', new Date(Date.now() - 3_600_000).toISOString());

      const changes: AgentStatus.Status[] = [];
      const tracker = new AgentStatusTracker({ onChange: (status) => changes.push(status) });
      const watcher = new AgentWatcher({
        onWorking: (target, prompt) => tracker.handOff(target.id, prompt),
        onReply: (target, reply) => tracker.reply(target.id, reply),
      });
      tracker.select(meeting.id);
      watcher.setMeetings([meeting]);
      expect(tracker.status).toBe('listening');

      const source = handOffPrompt('Kai, and the date?');
      const { lines } = Option.getOrThrow(
        Annotation.getDictionary(source.annotations, Addressing.PromptSourceAnnotation),
      );
      yield* new SessionStore().enqueueMessage(
        yield* Database.load(session.feed),
        Message.make({
          sender: { role: 'user', ...source.sender },
          blocks: source.prompt,
          properties: { ...source.annotations },
        }),
      );
      yield* Database.flush();
      yield* Effect.promise(() => expect.poll(() => tracker.status, { timeout: 5_000 }).toBe('working'));

      yield* reply.handler({ meeting: Ref.make(meeting), text: 'The eleventh.', replyTo: lines[0] });
      yield* Effect.promise(() => expect.poll(() => tracker.status, { timeout: 5_000 }).toBe('listening'));
      expect(changes).toEqual(['working', 'listening']);

      // Leaving the call forgets a turn in progress.
      yield* handOff(session, 'Kai, are you there?');
      yield* Effect.promise(() => expect.poll(() => tracker.status, { timeout: 5_000 }).toBe('working'));
      tracker.reset();
      expect(tracker.status).toBe('listening');
      watcher.dispose();
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'applies a missed reply before a recent one, so each settles the turn it answers',
    Effect.fnUntraced(function* (_) {
      const { meeting, transcript, feed } = yield* makeMeeting;
      const tracker = new AgentStatusTracker({ onChange: () => {} });
      tracker.select(meeting.id);
      const now = Date.now();
      const sources = [handOffPrompt('Kai, what time is it?'), handOffPrompt('Kai, and the date?')];
      for (const source of sources) {
        tracker.handOff(meeting.id, promptEvent(new Date(now - 90_000).toISOString(), source));
      }
      const [first] = Option.getOrThrow(
        Annotation.getDictionary(sources[0].annotations, Addressing.PromptSourceAnnotation),
      ).lines;
      // The answer to the first turn was written a minute ago, unwatched; the one naming no line just now.
      yield* Feed.append(feed, [
        agentLine(transcript, 'It is ten.', new Date(now - 60_000).toISOString(), first),
        agentLine(transcript, 'The eleventh.', new Date(now).toISOString()),
      ]);
      yield* Database.flush();

      const watcher = new AgentWatcher({
        onWorking: (target, prompt) => tracker.handOff(target.id, prompt),
        onReply: (target, reply) => tracker.reply(target.id, reply),
        onMissedReplies: (target, replies) => tracker.settle(target.id, replies),
        now: () => now,
      });
      watcher.setMeetings([meeting]);
      yield* Effect.promise(() => expect.poll(() => tracker.status, { timeout: 5_000 }).toBe('listening'));
      tracker.reset();
      watcher.dispose();
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'settles a turn whose reply, naming no line, was written while the meeting was unwatched, and only once',
    Effect.fnUntraced(function* (_) {
      const { meeting } = yield* makeMeeting;
      const session = yield* MeetingSession.ensureSession(meeting);
      const tracker = new AgentStatusTracker({ onChange: () => {} });
      const watcher = new AgentWatcher({
        onWorking: (target, prompt) => tracker.handOff(target.id, prompt),
        onReply: (target, reply) => tracker.reply(target.id, reply),
        onMissedReplies: (target, replies) => tracker.settle(target.id, replies),
      });
      tracker.select(meeting.id);
      watcher.setMeetings([meeting]);
      yield* handOff(session, 'Kai, what time is it?');
      yield* Effect.promise(() => expect.poll(() => tracker.status, { timeout: 5_000 }).toBe('working'));

      // Another meeting is selected; the reply lands unannounced.
      watcher.setMeetings([]);
      yield* reply.handler({ meeting: Ref.make(meeting), text: 'Ten o’clock.' });
      expect(tracker.status).toBe('working');
      watcher.setMeetings([meeting]);
      yield* Effect.promise(() => expect.poll(() => tracker.status, { timeout: 5_000 }).toBe('listening'));

      // Watched again, the settled reply does not answer a later turn.
      yield* handOff(session, 'Kai, and the date?');
      yield* Effect.promise(() => expect.poll(() => tracker.status, { timeout: 5_000 }).toBe('working'));
      watcher.setMeetings([]);
      watcher.setMeetings([meeting]);
      yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 200)));
      expect(tracker.status).toBe('working');
      tracker.reset();
      watcher.dispose();
    }, Effect.provide(TestLayer)),
  );
});

const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

const replyAt = (text: string, created: string): AgentActivity.Reply => ({ id: EntityId.random(), text, created });

const spokenLine = (transcript: Transcript.Transcript, text: string) =>
  Transcript.makeUtteranceEntry(
    transcript,
    {
      _tag: 'utterance',
      id: EntityId.random(),
      final: true,
      text,
      start: 0,
      speaker: { id: 'astrid', actor: { name: 'Astrid Holm' } },
    },
    Date.now(),
  );

const agentLine = (transcript: Transcript.Transcript, text: string, created: string, replyTo?: string) =>
  Transcript.makeUtteranceEntry(
    transcript,
    {
      _tag: 'utterance',
      id: EntityId.random(),
      final: true,
      text,
      start: 0,
      speaker: { id: 'agent', actor: { role: 'assistant', name: 'Kai' } },
      replyTo,
    },
    Date.parse(created),
  );

/** The prompt of a turn addressed to the agent, as the participant process hands it to the meeting's session. */
const handOffPrompt = (text: string) =>
  Addressing.toAgentPrompt(
    {
      speaker: 'Astrid Holm',
      lines: [{ id: EntityId.random(), speaker: 'Astrid Holm', text, started: new Date().toISOString() }],
      context: [],
    },
    {
      meeting: URI.make('echo://space/meeting'),
      callMeetingId: CallsService.MeetingId.make('rtk-1'),
      agentName: 'Kai',
    },
  );

/** The event a session queues for a prompt: `created` is when it took the prompt, `annotations` where it came from. */
const promptEvent = (created: string, source?: Addressing.AgentPrompt) =>
  Trajectory.make({
    payload: {
      _tag: 'message',
      blocks: source?.prompt ?? [{ _tag: 'text', text: 'Typed into the chat.' }],
      ...(source ? { properties: { ...source.annotations } } : {}),
    },
    sender: { role: 'user' },
    created,
  });

const makeMeeting = Effect.gen(function* () {
  const feed = yield* Database.add(Feed.make());
  const transcript = yield* Database.add(Transcript.make(Ref.make(feed)));
  const meeting = yield* Database.add(
    Obj.make(Meeting.Meeting, {
      name: 'Standup',
      participants: [],
      transcript: Ref.make(transcript),
      notes: Ref.make(yield* Database.add(Text.make({ content: '' }))),
      summary: Ref.make(yield* Database.add(Text.make({ content: '' }))),
    }),
  );
  return { meeting, transcript, feed };
});

/** Queues a hand-off in the session's feed as the session process does when it takes one. */
const handOff = Effect.fnUntraced(function* (session: Agent.Session, text: string, created?: string) {
  const { prompt, sender, annotations } = handOffPrompt(text);
  const message = Message.make({
    sender: { role: 'user', ...sender },
    blocks: prompt,
    properties: { ...annotations },
    ...(created ? { created } : {}),
  });
  yield* new SessionStore().enqueueMessage(yield* Database.load(session.feed), message);
  yield* Database.flush();
  return message.id;
});

const turn = (text: string) => {
  const source = handOffPrompt(text);
  const [line] = Option.getOrThrow(
    Annotation.getDictionary(source.annotations, Addressing.PromptSourceAnnotation),
  ).lines;
  return { prompt: promptEvent(at(0), source), line };
};
const answer = (replyTo?: string): AgentActivity.Reply => ({ ...replyAt('It is ten.', at(1_000)), replyTo });
