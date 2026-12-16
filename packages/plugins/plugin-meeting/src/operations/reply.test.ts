//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import { expect } from 'vitest';

import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { EntityId } from '@dxos/keys';
import { Text } from '@dxos/schema';
import { Message, Transcript } from '@dxos/types';

import { Meeting } from '#types';

import * as Addressing from '../process/Addressing.ts';
import reply from './reply.ts';

const TestLayer = TestDatabaseLayer({
  types: [Meeting.Meeting, Transcript.Transcript, Feed.Feed, Message.Message, Text.Text],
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

describe('MeetingOperation.Reply', () => {
  it.effect(
    "appends the agent's line to the meeting's transcript feed",
    Effect.fnUntraced(function* (_) {
      const { meeting, feed } = yield* makeMeeting;
      const replyTo = EntityId.random();
      const { line } = yield* reply.handler({ meeting: Ref.make(meeting), text: 'It is half past ten.', replyTo });

      const [message] = yield* Feed.query(feed, Filter.type(Message.Message)).run;
      expect(message.id).toBe(line);
      // A named participant, as the transcript shows a speaker's byline; an assistant-role line renders as a marker.
      expect(message.sender).toEqual({ name: Addressing.AGENT_NAME });
      expect(message.blocks).toEqual([
        { _tag: 'transcript', started: expect.any(String), text: 'It is half past ten.' },
      ]);
      expect(message.properties).toEqual({ meeting: { agent: true, replyTo } });
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "a reply's speaker is the agent, so the trigger filter skips it",
    Effect.fnUntraced(function* (_) {
      const { meeting, feed } = yield* makeMeeting;
      yield* reply.handler({ meeting: Ref.make(meeting), text: 'Kai here: hello Kai.' });
      const [message] = yield* Feed.query(feed, Filter.type(Message.Message)).run;
      const speaker = message.sender.name ?? '';
      expect(Addressing.isAgentSpeaker(speaker, [Addressing.AGENT_NAME])).toBe(true);
    }, Effect.provide(TestLayer)),
  );
});
