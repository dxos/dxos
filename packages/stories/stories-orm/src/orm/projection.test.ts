//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { describe, expect, test } from 'vitest';

import { Filter, Obj, Order, Query } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { layerMemory } from '@dxos/sql-sqlite/Platform';
import { Organization, Person } from '@dxos/types';

import { createFixture } from './fixture.ts';
import { crmMount } from './mapping.ts';
import { makeProjection } from './projection.ts';

const run = <A, E>(effect: Effect.Effect<A, E, any>) =>
  EffectEx.runPromise(effect.pipe(Effect.provide(layerMemory.pipe(Layer.orDie))) as Effect.Effect<A, E>);

describe('projection', () => {
  test('maps foreign rows onto existing ECHO types', () =>
    run(
      Effect.gen(function* () {
        yield* createFixture({ companies: 200, employees: 2_000 });
        const projection = yield* makeProjection(crmMount);

        const organizations = yield* projection.run(
          Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc')).limit(10),
        );
        expect(organizations.total).toBe(200);

        const stats = yield* projection.stats();
        expect(stats.map(({ typename, rows }) => ({ typename, rows }))).toEqual([
          { typename: 'org.dxos.type.organization', rows: 200 },
          { typename: 'org.dxos.type.person', rows: 2_000 },
        ]);
        expect(stats[0].cached).toBe(organizations.objects.length);
        expect(stats[1].cached).toBe(0);
        expect(organizations.objects).toHaveLength(10);
        const [organization] = organizations.objects;
        expect(Obj.instanceOf(Organization.Organization, organization)).toBe(true);
        expect(organization.name).toBeTypeOf('string');
        expect(['prospect', 'qualified', 'active', 'commit', 'reject']).toContain(organization.status);

        // Traversal from the organization to the people that reference it is one SQL statement.
        const people = yield* projection.run(
          Query.select(Filter.id(organization.id)).referencedBy(Person.Person, 'organization'),
        );
        expect(people.total).toBeGreaterThan(0);
        const [person] = people.objects;
        expect(Obj.instanceOf(Person.Person, person)).toBe(true);
        expect(person.fullName).toMatch(/^\w+ \w+$/);
        expect(person.emails?.[0].value).toContain('@example.com');
        expect(person.organization?.uri.toString()).toContain(organization.id);

        // The same row is the same object.
        const again = yield* projection.run(Query.select(Filter.type(Organization.Organization)).limit(1));
        expect(again.objects.length).toBe(1);
        expect(again.resident).toBeLessThan(2_200);
      }),
    ));

  test('pushes property and text filters down to SQL', () =>
    run(
      Effect.gen(function* () {
        yield* createFixture({ companies: 200, employees: 2_000 });
        const projection = yield* makeProjection(crmMount);

        const active = yield* projection.run(
          Query.select(Filter.type(Organization.Organization, { status: 'active' })),
        );
        expect(active.total).toBeGreaterThan(0);
        expect(active.objects.every((organization) => organization.status === 'active')).toBe(true);
        expect(active.sql).toContain('"stage" = ?');

        const search = yield* projection.run(
          Query.select(Filter.type(Organization.Organization)).select(Filter.text('Labs')).limit(5),
        );
        expect(search.objects.every((organization) => organization.name?.includes('Labs'))).toBe(true);
        expect(search.plan.some((step) => step.startsWith('SCAN'))).toBe(true);
      }),
    ));
});
