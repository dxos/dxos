//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Fact } from '@dxos/echo-memory';

import { isAbout, listedFacts, namedEntities } from './names.ts';

const term = (entity: string, label: string, type?: Fact.EntityKind): Fact.Term => ({
  kind: 'entity',
  entity: Fact.EntityKey.make(entity),
  label,
  ...(type ? { type } : {}),
});

const fact = (id: string, subject: Fact.Term, object: Fact.Term): Fact.Fact => ({
  id: Fact.FactId.make(id),
  assertion: { subject, predicate: 'is', object },
  factuality: { value: 'CT+', polarity: '+' },
  attribution: { source: Fact.SourceUri.make('echo:/chat'), generatedAtTime: '2026-01-01T00:00:00.000Z' },
  recordedAt: '2026-01-01T00:00:00.000Z',
  extractor: { id: 'test', model: 'test', version: '1' },
  sourceHash: 'hash',
});

const DOCUMENT = 'echo://space/document';

const mention = (id: string, object: Fact.Term): Fact.Fact => {
  const made = fact(id, term(DOCUMENT, ''), object);
  return {
    ...made,
    assertion: { subject: { kind: 'entity', entity: Fact.EntityKey.make(DOCUMENT) }, predicate: 'mentions', object },
    attribution: { ...made.attribution, conversation: Fact.SourceUri.make(DOCUMENT) },
  };
};

describe('names', () => {
  test('lists each name once, with its kind and whether it is a contact', ({ expect }) => {
    const priya = term('echo://space/priya', 'Priya', 'person');
    const entities = namedEntities([
      fact('a', priya, term('g1-okapi', 'Okapi', 'org')),
      fact('b', priya, term('page', 'the billing page', 'thing')),
      fact('c', term('g2-okapi', 'Okapi', 'org'), term('g2-porto', 'Porto', 'place')),
      fact('d', term('g2-porto', 'Porto', 'place'), term('g3-porto', 'Porto', 'place')),
      fact('e', term('x', 'untyped'), { kind: 'literal', literal: 'text' }),
    ]);
    expect(entities.map(({ label, kind, linked, facts }) => [label, kind, linked, facts])).toEqual([
      ['Priya', 'person', true, 2],
      ['Okapi', 'org', false, 2],
      ['Porto', 'place', false, 2],
    ]);
  });

  test('adds contacts found in the text and names a document mentions, which are not facts', ({ expect }) => {
    const okapi = term('g1-okapi', 'Okapi', 'org');
    const facts = [mention('a', okapi), mention('b', term('g2-porto', 'Porto', 'place'))];
    const contacts = [{ iri: 'did:key:priya', label: 'Priya', type: 'person' as const }];
    expect(namedEntities(facts, contacts).map(({ label, linked, facts }) => [label, linked, facts])).toEqual([
      ['Priya', true, 0],
      ['Okapi', false, 0],
      ['Porto', false, 0],
    ]);
    expect(listedFacts(facts)).toEqual([]);
  });

  test('lists a statement that two devices read from the same text once', ({ expect }) => {
    const [okapi, porto] = [term('okapi', 'Okapi', 'org'), term('porto', 'Porto', 'place')];
    const twice = [fact('a', okapi, porto), fact('b', okapi, porto)];
    expect(listedFacts(twice)).toHaveLength(1);
    expect(namedEntities(twice).map(({ facts }) => facts)).toEqual([1, 1]);
    const denied: Fact.Fact = { ...fact('c', okapi, porto), factuality: { value: 'CT-', polarity: '-' } };
    expect(listedFacts([...twice, denied])).toHaveLength(2);
  });

  test('a fact is about a name also where its kind was not told', ({ expect }) => {
    const okapi = { id: 'org:okapi', label: 'Okapi' };
    expect(isAbout(fact('a', term('g1-okapi', 'okapi'), term('x', 'something')), okapi)).toBe(true);
    expect(isAbout(fact('b', term('g1-okapi', 'Okapi', 'place'), term('x', 'something')), okapi)).toBe(false);
  });
});
