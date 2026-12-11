//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import { expect } from 'vitest';

import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { Text } from '@dxos/schema';
import { Message, Transcript } from '@dxos/types';

import { Meeting } from '#types';

import reply from '../operations/reply.ts';
import * as AgentReply from './AgentReply.ts';
import { ReplyWatcher } from './reply-watcher.ts';

const TestLayer = TestDatabaseLayer({
  types: [Meeting.Meeting, Transcript.Transcript, Feed.Feed, Message.Message, Text.Text],
});

const NOW = Date.parse('2026-12-11T10:00:00.000Z');

const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

const line = (text: string, created: string, options: { agent?: boolean; speaker?: string } = {}) =>
  Obj.make(Message.Message, {
    created,
    sender: { name: options.speaker ?? 'Kai' },
    blocks: [{ _tag: 'transcript', started: created, text }],
    ...(options.agent ? { properties: { meeting: { agent: true } } } : {}),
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
  return { meeting, feed };
});

describe('AgentReply', () => {
  it('selects only the replies the agent wrote since the watch began', ({ expect }) => {
    const old = line('An hour ago.', at(-3_600_000), { agent: true });
    const spoken = line('Kai, what time is it?', at(1_000), { speaker: 'Astrid Holm' });
    // A person named like the agent is a speaker: only `Reply` marks a line as the agent's.
    const namesake = line('I am another Kai.', at(1_500));
    const fresh = line('It is ten.', at(2_000), { agent: true });
    const later = line('And a minute past.', at(60_000), { agent: true });

    const selected = AgentReply.select([later, old, spoken, namesake, fresh], { since: NOW, seen: new Set() });
    expect(selected.map((message) => message.id)).toEqual([fresh.id, later.id]);
  });

  it('never selects a reply twice', ({ expect }) => {
    const fresh = line('It is ten.', at(2_000), { agent: true });
    expect(AgentReply.select([fresh], { since: NOW, seen: new Set([fresh.id]) })).toEqual([]);
  });

  it("allows for the clock of the agent's host, and no more", ({ expect }) => {
    const skewed = line('Stamped by a slow clock.', at(-AgentReply.CLOCK_SKEW_MS), { agent: true });
    const stale = line('Said before the watch.', at(-AgentReply.CLOCK_SKEW_MS - 1), { agent: true });
    expect(AgentReply.select([skewed, stale], { since: NOW, seen: new Set() })).toEqual([skewed]);
  });

  it('skips a reply with nothing to show', ({ expect }) => {
    expect(AgentReply.select([line('  ', at(1_000), { agent: true })], { since: NOW, seen: new Set() })).toEqual([]);
  });

  it('summarizes a long reply at a word boundary', ({ expect }) => {
    expect(AgentReply.summarize('It is ten.')).toBe('It is ten.');
    const summary = AgentReply.summarize('The report is ready: revenue by customer, quarter by quarter.', 30);
    expect(summary).toBe('The report is ready: revenue…');
    expect(summary.length).toBeLessThanOrEqual(30);
    expect(AgentReply.summarize('a'.repeat(40), 10)).toBe(`${'a'.repeat(9)}…`);
  });

  it('reads the reply as one line', ({ expect }) => {
    expect(AgentReply.text(line('It is\n  ten. ', at(0), { agent: true }))).toBe('It is ten.');
  });
});

describe('ReplyWatcher', () => {
  it.effect(
    "announces the agent's reply once, and neither the history nor a speaker's line",
    Effect.fnUntraced(function* (_) {
      const { meeting, feed } = yield* makeMeeting;
      const created = new Date(Date.now() - 3_600_000).toISOString();
      // The meeting's history, already in the feed when the watch begins.
      yield* Feed.append(feed, [line('An earlier answer.', created, { agent: true })]);
      yield* Database.flush();

      const announced: { meeting: string; text: string }[] = [];
      const watcher = new ReplyWatcher({
        onReply: (target, message) => announced.push({ meeting: target.id, text: AgentReply.text(message) }),
      });
      watcher.setMeetings([meeting]);
      // Watching a meeting it already watches does not subscribe again.
      watcher.setMeetings([meeting]);

      yield* Feed.append(feed, [line('Kai, what time is it?', new Date().toISOString(), { speaker: 'Astrid Holm' })]);
      yield* reply.handler({ meeting: Ref.make(meeting), text: 'It is half past ten.' });
      yield* Effect.promise(() => expect.poll(() => announced.length, { timeout: 5_000 }).toBeGreaterThan(0));

      // A second write fires the subscription again with the first reply still in the feed.
      yield* reply.handler({ meeting: Ref.make(meeting), text: 'And now a minute later.' });
      yield* Effect.promise(() => expect.poll(() => announced.length, { timeout: 5_000 }).toBe(2));
      expect(announced).toEqual([
        { meeting: meeting.id, text: 'It is half past ten.' },
        { meeting: meeting.id, text: 'And now a minute later.' },
      ]);

      // A meeting no longer watched announces nothing.
      watcher.dispose();
      yield* reply.handler({ meeting: Ref.make(meeting), text: 'Said to nobody.' });
      yield* Database.flush();
      expect(announced).toHaveLength(2);
    }, Effect.provide(TestLayer)),
  );
});
