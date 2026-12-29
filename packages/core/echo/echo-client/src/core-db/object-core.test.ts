//
// Copyright 2025 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { Obj } from '@dxos/echo';
import { EncodedReference } from '@dxos/echo-protocol';
import { TestSchema } from '@dxos/echo/testing';
import { invariant } from '@dxos/invariant';
import { EFK, EID, SpaceId } from '@dxos/keys';

import { EchoTestBuilder } from '../testing/index.ts';
import { ObjectCore } from './object-core.ts';

describe('ObjectCore', () => {
  test('getUpdatedAt tracks the latest automerge change time', async () => {
    const builder = new EchoTestBuilder();
    await builder.open();
    const peer = await builder.createPeer({ types: [TestSchema.Person] });
    const db = await peer.createDatabase();

    const person = Obj.make(TestSchema.Person, { name: 'Alice' });
    db.add(person);
    await db.flush();

    const firstUpdatedAt = Obj.getMeta(person).updatedAt;
    invariant(typeof firstUpdatedAt === 'number', 'expected updatedAt to be set');
    expect(Math.abs(Date.now() - firstUpdatedAt)).toBeLessThan(5_000);

    Obj.update(person, (person) => {
      person.name = 'Bob';
    });
    await db.flush();

    const secondUpdatedAt = Obj.getMeta(person).updatedAt;
    expect(secondUpdatedAt).toBeGreaterThanOrEqual(firstUpdatedAt);

    await builder.close();
  });

  test('the link cache answers a ref by entity id, and a ref to a row of a mounted source by nothing', () => {
    const core = new ObjectCore();
    const person = Obj.make(TestSchema.Person, { name: 'Alice' });
    core.linkCache?.set(person.id, person);

    expect(core.lookupInLinkCache(EncodedReference.fromURI(EID.make({ entityId: person.id })))).toBe(person);
    const address = EFK.make({ spaceId: SpaceId.random(), mount: 'crm', id: person.id });
    expect(core.lookupInLinkCache(EncodedReference.fromURI(address))).toBeUndefined();
  });
});
