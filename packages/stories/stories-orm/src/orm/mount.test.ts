//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { Filter, Obj, Order, Query, Ref } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { EID } from '@dxos/keys';
import { layerMemory } from '@dxos/sql-sqlite/Platform';
import { Organization, Person } from '@dxos/types';

import { createFixture } from './fixture.ts';
import { crmMount } from './mapping.ts';
import { mountProjection } from './mount.ts';
import { type Projection, makeProjection } from './projection.ts';

describe('mount', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;
  let runtime: ManagedRuntime.ManagedRuntime<any, never>;
  let projection: Projection;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db } = await builder.createDatabase({ types: [Organization.Organization, Person.Person] }));
    runtime = ManagedRuntime.make(layerMemory.pipe(Layer.orDie));
    projection = await runtime.runPromise(
      Effect.gen(function* () {
        yield* createFixture({ companies: 200, employees: 2_000 });
        return yield* makeProjection(crmMount);
      }),
    );
  });

  afterEach(async () => {
    await builder.close();
    await runtime.dispose();
  });

  test('db.query returns mapped rows beside replicated objects', async () => {
    const local = db.add(Obj.make(Organization.Organization, { name: 'AAA Local Co' }));
    await db.flush({ indexes: true });

    const before = await db.query(Filter.type(Organization.Organization)).run();
    expect(before.map((organization) => organization.id)).toEqual([local.id]);

    mountProjection(db, projection);
    const organizations = await db
      .query(Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc')).limit(10))
      .run();
    expect(organizations).toHaveLength(10);
    expect(organizations[0].id).toBe(local.id);
    expect(
      organizations.slice(1).every((organization) => Obj.instanceOf(Organization.Organization, organization)),
    ).toBe(true);
    expect(Obj.getMeta(organizations[1]).keys[0].source).toBe('crm/companies');
  });

  test('a live query receives mapped rows', async () => {
    mountProjection(db, projection);
    const result = db.query(Query.select(Filter.type(Organization.Organization, { status: 'active' })).limit(5));
    let unsubscribe = () => {};
    const received = new Promise<Organization.Organization[]>((resolve) => {
      unsubscribe = result.subscribe(
        (query) => {
          const results = query.results;
          if (results.length > 0) {
            resolve(results);
          }
        },
        { fire: true },
      );
    });
    const organizations = await received;
    unsubscribe();
    expect(organizations).toHaveLength(5);
    expect(organizations.every((organization) => organization.status === 'active')).toBe(true);
  });

  test('a ref from a replicated object to a mapped row resolves', async () => {
    mountProjection(db, projection);
    const [organization] = await db.query(Query.select(Filter.type(Organization.Organization)).limit(1)).run();

    // `Ref.make` would copy the row into the space when the person is added; the ref carries only the id.
    const person = db.add(
      Obj.make(Person.Person, {
        fullName: 'Local Person',
        organization: Ref.fromURI(EID.make({ spaceId: db.spaceId, entityId: organization.id })),
      }),
    );
    await db.flush();

    const target = await person.organization?.load();
    expect(target?.id).toBe(organization.id);
    expect(target?.name).toBe(organization.name);

    // The row was not copied into the space.
    expect(db.getObjectById(organization.id)).toBeUndefined();
  });
});
