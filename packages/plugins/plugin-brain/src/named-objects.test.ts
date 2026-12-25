//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Fact } from '@dxos/echo-memory';
import { type Contact } from '@dxos/pipeline-conversation';

import { namedObjects } from './named-objects.ts';

const priya: Contact = { id: 'did:halo:priya', uri: 'echo:///priya', names: ['Priya', 'Priya Raman'] };
const namesake: Contact = { id: 'echo:///shah', uri: 'echo:///shah', names: ['Priya', 'Priya Shah'] };
const okapi: Contact = { id: 'echo:///okapi', uri: 'echo:///okapi', names: ['Okapi'] };

const entity = (key: string): Fact.Term => ({ kind: 'entity', entity: Fact.EntityKey.make(key) });

const fact = (subject: string, object: string): Fact.Fact => ({
  id: Fact.FactId.make(`${subject}-${object}`),
  assertion: { subject: entity(subject), predicate: 'works for', object: entity(object) },
  factuality: { value: 'CT+', polarity: '+' },
  attribution: { source: Fact.SourceUri.make('echo:/chat'), generatedAtTime: '2026-01-01T00:00:00.000Z' },
  recordedAt: '2026-01-01T00:00:00.000Z',
  extractor: { id: 'test', model: 'test', version: '1' },
  sourceHash: 'hash',
});

describe('namedObjects', () => {
  test('finds each contact once, by the object of one known by an identity', ({ expect }) => {
    expect(namedObjects([fact(priya.id, okapi.id), fact('mei', okapi.id)], [priya, okapi])).toEqual([
      { uri: okapi.uri, names: okapi.names },
      { uri: priya.uri, names: priya.names },
    ]);
  });

  test('leaves out a contact no fact is about', ({ expect }) => {
    expect(namedObjects([fact('mei', okapi.id)], [priya, okapi]).map(({ uri }) => uri)).toEqual([okapi.uri]);
  });

  test('leaves out a name that two of the contacts share', ({ expect }) => {
    const objects = namedObjects([fact(priya.id, namesake.id)], [priya, namesake]);
    expect(objects.map(({ names }) => names)).toEqual([['Priya Raman'], ['Priya Shah']]);
  });
});
