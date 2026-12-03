//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { Obj, Ref } from '@dxos/echo';
import { type SpaceGraphNode } from '@dxos/schema';
import { Organization, Person } from '@dxos/types';

import { createGraphSource } from './graph-source.ts';

describe('createGraphSource', () => {
  test('groups references by property in both directions', () => {
    const org = Obj.make(Organization.Organization, { name: 'DXOS' });
    const alice = Obj.make(Person.Person, { fullName: 'Alice', organization: Ref.make(org) });
    const bob = Obj.make(Person.Person, { fullName: 'Bob', organization: Ref.make(org) });

    // The shape `SpaceGraphModel` builds from a database.
    const node = (object: Obj.Unknown, label: string): SpaceGraphNode => ({
      id: object.id,
      type: 'object',
      data: { object, label },
    });
    const ref = (source: Obj.Unknown) => ({
      id: `${source.id}-${org.id}`,
      type: 'ref',
      source: source.id,
      target: org.id,
      data: { property: 'organization' },
    });
    const source = createGraphSource({
      nodes: [node(org, 'DXOS'), node(alice, 'Alice'), node(bob, 'Bob')],
      edges: [ref(alice), ref(bob)],
    });

    const person = source.getNode(alice.id);
    expect(person?.label).toBe('Alice');
    expect(person?.ports?.map((port) => port.id)).toEqual(['ref:organization']);
    expect(source.getEdges(alice.id, 'outgoing')).toMatchObject([
      { port: 'ref:organization', kind: 'reference', many: false, nodes: [org.id] },
    ]);
    expect(source.getEdges(org.id, 'incoming')).toMatchObject([
      { label: 'Person.organization', port: 'ref:organization', many: true, nodes: [alice.id, bob.id] },
    ]);
  });
});
