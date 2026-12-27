//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Feed, Obj, Ref, Type } from '@dxos/echo';

import * as Transcript from './Transcript.ts';

const utterance = (id: string, text: string, speaker?: Transcript.Speaker): Transcript.Utterance => ({
  _tag: 'utterance',
  id,
  final: true,
  text,
  start: 0,
  ...(speaker && { speaker }),
});

describe('Transcript', () => {
  test('an utterance shows its latest correction, its speaker and the names in it', ({ expect }) => {
    const [line] = Transcript.toLines([
      utterance('u1', 'schedule a meeting with sarah', { id: '0' }),
      { _tag: 'correction', utterance: 'u1', text: 'Schedule a meeting with Sara.' },
      { _tag: 'correction', utterance: 'u1', text: 'Schedule a meeting with Sarah.' },
      { _tag: 'entity', utterance: 'u1', start: 24, end: 29, quote: 'Sarah', kind: 'proper-noun' },
      { _tag: 'speaker', speaker: '0', actor: { name: 'Omar' } },
    ]);
    expect(line).toMatchObject({
      text: 'Schedule a meeting with Sarah.',
      speaker: { id: '0', actor: { name: 'Omar' } },
      entities: [{ quote: 'Sarah' }],
    });
  });

  test('an entity whose text was corrected away is left out', ({ expect }) => {
    const [line] = Transcript.toLines([
      utterance('u1', 'ask sara'),
      { _tag: 'entity', utterance: 'u1', start: 4, end: 8, quote: 'sara', kind: 'proper-noun' },
      { _tag: 'correction', utterance: 'u1', text: 'Ask Zara.' },
    ]);
    expect(line).toMatchObject({ entities: [] });
  });

  test('a later entity on the same span replaces the earlier one', ({ expect }) => {
    const entity = { _tag: 'entity', utterance: 'u1', start: 4, end: 9, quote: 'Sarah' } as const;
    const [line] = Transcript.toLines([
      utterance('u1', 'Ask Sarah.'),
      { ...entity, kind: 'noun' },
      { ...entity, kind: 'proper-noun' },
    ]);
    expect(line).toMatchObject({ entities: [{ kind: 'proper-noun' }] });
  });

  test('gaps keep their place among the utterances, and outlines are not shown', ({ expect }) => {
    const lines = Transcript.toLines([
      utterance('u1', 'One.'),
      { _tag: 'outline', through: 'u1', text: '- One' },
      { _tag: 'gap', id: 'g1', start: 10, end: 20 },
      utterance('u2', 'Two.'),
    ]);
    expect(lines.map(({ id }) => id)).toEqual(['u1', 'g1', 'u2']);
  });

  test('an utterance is stored on the clock of its transcript, without word times', ({ expect }) => {
    const transcript = Transcript.make(Ref.make(Feed.make()), { started: '2026-01-01T00:00:00.000Z' });
    const entry = Transcript.makeUtteranceEntry(
      transcript,
      { ...utterance('u1', 'Hi.'), start: 500, end: 900, words: [{ text: 'Hi.', start: 500, end: 900 }] },
      Date.parse('2026-01-01T00:01:00.000Z'),
    );
    expect(entry.content).toEqual({ ...utterance('u1', 'Hi.'), start: 60_500, end: 60_900 });
  });

  test('writers agree on the clock of a transcript that has no start', ({ expect }) => {
    const spoken = Date.parse('2026-01-01T00:01:00.000Z');
    const entry = Transcript.makeUtteranceEntry({}, utterance('u1', 'Hi.'), spoken);
    expect(entry.content).toMatchObject({ start: spoken });
    expect(Transcript.startedAt({})).toBe(0);
  });

  test('every kind of entry survives encoding', ({ expect }) => {
    const contents: Transcript.TranscriptEntry['content'][] = [
      { ...utterance('u1', 'Hi.', { id: 'agent', actor: { role: 'assistant', name: 'Kai' } }), replyTo: 'u0' },
      { _tag: 'gap', id: 'g1', start: 1, end: 2 },
      { _tag: 'outline', through: 'u1', text: '- Hi' },
      { _tag: 'referent', utterance: 'u1', quote: 'I', referent: 'Omar' },
      { _tag: 'translation', utterance: 'u1', language: 'de', text: 'Hallo.' },
    ];
    const decode = Schema.decodeUnknownSync(Type.getSchema(Transcript.TranscriptEntry));
    for (const content of contents) {
      const entry = Transcript.makeEntry(content);
      expect(Obj.instanceOf(Transcript.TranscriptEntry, entry)).toBe(true);
      expect(() => decode(Obj.toJSON(entry))).not.toThrow();
      expect(entry.content).toEqual(content);
    }
  });
});
