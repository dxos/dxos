//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { Obj, Ref } from '@dxos/echo';
import { type ContentBlock, Message, Person } from '@dxos/types';

import { foldAnnotations, markupAnnotations } from './annotations.ts';

const TEXT = 'Astrid asked Omar about Cairn.';

/** Stands in for the annotated message where a test does not fold. */
const UNUSED = Ref.make(Obj.make(Person.Person, { fullName: 'Unused' }));

const span = (quote: string, reference?: Ref.Ref<Obj.Unknown>): ContentBlock.Annotation => {
  const start = TEXT.indexOf(quote);
  return {
    _tag: 'annotation',
    message: UNUSED,
    block: 0,
    start,
    end: start + quote.length,
    quote,
    kind: 'proper-noun',
    ...(reference && { reference }),
  };
};

describe('markupAnnotations', () => {
  test('links resolved spans and emphasizes the rest', () => {
    const omar = Obj.make(Person.Person, { fullName: 'Omar Haddad' });
    const ref = Ref.make(omar);
    expect(markupAnnotations(TEXT, [span('Cairn'), span('Omar', ref)])).toBe(
      `Astrid asked [Omar](${ref.uri}) about *Cairn*.`,
    );
  });

  test('skips a span whose offsets no longer match its quote, and an overlapping one', () => {
    const moved = { ...span('Omar'), start: 0, end: 4 };
    expect(markupAnnotations(TEXT, [moved, span('Astrid'), { ...span('Astrid'), end: 3, quote: 'Ast' }])).toBe(
      '*Astrid* asked Omar about Cairn.',
    );
  });

  test('where two spans start at the same place, the one that names an object wins', () => {
    const omar = Obj.make(Person.Person, { fullName: 'Omar Haddad' });
    const ref = Ref.make(omar);
    const unlinked = { ...span('Omar about'), end: span('Omar about').end };
    expect(markupAnnotations(TEXT, [unlinked, span('Omar', ref)])).toBe(`Astrid asked [Omar](${ref.uri}) about Cairn.`);
  });
});

describe('foldAnnotations', () => {
  test('drops annotation messages and marks up the blocks they annotate', () => {
    const transcript = Obj.make(Message.Message, {
      created: new Date().toISOString(),
      sender: { name: 'Astrid Holm' },
      blocks: [{ _tag: 'transcript', started: new Date().toISOString(), text: TEXT }],
    });
    const other = Obj.make(Message.Message, {
      created: new Date().toISOString(),
      sender: { name: 'Omar Haddad' },
      blocks: [{ _tag: 'transcript', started: new Date().toISOString(), text: 'Sure.' }],
    });
    const annotation = Obj.make(Message.Message, {
      created: new Date().toISOString(),
      parentMessage: transcript.id,
      sender: { role: 'assistant' },
      blocks: [{ ...span('Cairn'), message: Ref.make(transcript) }],
    });

    const folded = foldAnnotations([transcript, other, annotation]);
    expect(folded.map((message) => message.id)).toEqual([transcript.id, other.id]);
    expect(folded[1]).toBe(other);
    expect(folded[0].blocks[0]).toMatchObject({ _tag: 'transcript', text: 'Astrid asked Omar about *Cairn*.' });
  });

  test('drops the snapshots a live summary keeps in the feed', () => {
    const line = Obj.make(Message.Message, {
      created: new Date().toISOString(),
      sender: { name: 'Astrid Holm' },
      blocks: [{ _tag: 'transcript', started: new Date().toISOString(), text: TEXT }],
    });
    const snapshot = Obj.make(Message.Message, {
      created: new Date().toISOString(),
      parentMessage: line.id,
      sender: { role: 'assistant', name: 'Meeting summary' },
      blocks: [{ _tag: 'summary', content: '- Cairn' }],
    });

    expect(foldAnnotations([line, snapshot])).toEqual([line]);
  });
});
