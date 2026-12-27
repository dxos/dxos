//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Obj, Ref } from '@dxos/echo';
import { Person, type Transcript } from '@dxos/types';

import { markupEntities } from './markup.ts';

const TEXT = 'Astrid asked Omar about Cairn.';

const entity = (quote: string, reference?: Ref.Ref<Obj.Unknown>): Transcript.EntityAnnotation => {
  const start = TEXT.indexOf(quote);
  return {
    _tag: 'entity',
    utterance: 'u1',
    start,
    end: start + quote.length,
    quote,
    kind: 'proper-noun',
    ...(reference && { reference }),
  };
};

describe('markupEntities', () => {
  test('links names that mean an object and emphasizes the rest', ({ expect }) => {
    const omar = Ref.make(Obj.make(Person.Person, { fullName: 'Omar Haddad' }));
    expect(markupEntities({ text: TEXT, entities: [entity('Cairn'), entity('Omar', omar)] })).toBe(
      `Astrid asked [Omar](${omar.uri}) about *Cairn*.`,
    );
  });

  test('skips a name that overlaps one already marked', ({ expect }) => {
    expect(markupEntities({ text: TEXT, entities: [entity('Ast'), entity('Astrid')] })).toBe(
      '*Astrid* asked Omar about Cairn.',
    );
  });

  test('where two start at the same place, the one that means an object wins', ({ expect }) => {
    const omar = Ref.make(Obj.make(Person.Person, { fullName: 'Omar Haddad' }));
    expect(markupEntities({ text: TEXT, entities: [entity('Omar about'), entity('Omar', omar)] })).toBe(
      `Astrid asked [Omar](${omar.uri}) about Cairn.`,
    );
  });
});
