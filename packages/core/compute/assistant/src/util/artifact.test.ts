//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Obj, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EFK, EntityId, SpaceId } from '@dxos/keys';
import { Task } from '@dxos/types';

import { RefFromLLM } from './artifact.ts';

describe('RefFromLLM', () => {
  const spaceId = SpaceId.random();
  const entityId = EntityId.random();
  const local = `echo:///${entityId}`;
  const address = EFK.make({ spaceId, mount: 'crm', id: 'https://example.com/W12' });

  test.for([
    ['fully-qualified URI', `echo://${spaceId}/${entityId}`],
    ['local URI', local],
    ['legacy local URI', `echo:/${entityId}`],
    ['space and object id', `${spaceId}:${entityId}`],
    ['bare entity id', entityId],
  ])('decodes a %s to the local ref', ([, reference], { expect }) => {
    expect(decode(reference).uri).toBe(local);
    expect(decode(`@${reference}`).uri).toBe(local);
  });

  test('decodes the address of a mapped row unchanged', ({ expect }) => {
    expect(decode(address).uri).toBe(address);
    expect(decode(`@${address}`).uri).toBe(address);
  });

  test.for([
    ['no parts', 'echo-fk:'],
    ['an invalid space', 'echo-fk:NOPE:crm:12'],
    ['no id', `echo-fk:${spaceId}:crm`],
    ['an unencoded id', `echo-fk:${spaceId}:crm:people/12`],
    ['a second spelling of an id', address.replace('%2F', '%2f')],
  ])('refuses an echo-fk address with %s as an unparseable reference', async ([, reference], { expect }) => {
    for (const input of [reference, `@${reference}`]) {
      const error = await EffectEx.runPromise(
        Schema.decodeUnknownEffect(RefFromLLM)(input).pipe(Effect.sandbox, Effect.flip, Effect.map(Cause.squash)),
      );
      expect(error).toEqual(new Error(`Unable to parse object reference: ${input}`));
    }
  });

  test('encodes a ref to a mapped object as its address', async ({ expect }) => {
    const json = Obj.toJSON(Obj.make(Task.Task, { title: 'Row' }));
    const row = await Obj.fromJSON(json, { uri: address });
    expect(Obj.getURI(row)).toBe(address);

    const encoded = Schema.encodeSync(RefFromLLM)(Ref.make(row));
    expect(encoded).toBe(address);
    expect(decode(encoded).uri).toBe(address);
  });
});

const decode = Schema.decodeUnknownSync(RefFromLLM);
