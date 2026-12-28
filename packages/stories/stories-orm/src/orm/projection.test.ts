//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';
import { describe, expect, test } from 'vitest';

import { Filter, Obj, Order, Query } from '@dxos/echo';
import { OrderItem, Product, Order as SalesOrder, crmMount } from '@dxos/echo-orm/testing';
import { StaticRefResolver } from '@dxos/echo/internal';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EFK, SpaceId } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

import { countRows, mounts, openSources } from '../testing/index.ts';
import { makeProjection } from './projection.ts';

const refResolver = new StaticRefResolver()
  .addSchema(Organization.Organization)
  .addSchema(Person.Person)
  .addSchema(SalesOrder)
  .addSchema(Product)
  .addSchema(OrderItem);

const open = Effect.gen(function* () {
  const { sources, adapters, ids } = yield* openSources({
    organizations: 200,
    contacts: 2_000,
    orders: 1_000,
    products: 10,
  });
  const projection = yield* makeProjection({ mounts, adapters, ids, refResolver });
  return { sources, adapters, ids, projection };
});

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => EffectEx.runPromise(Effect.scoped(effect));

describe('projection', () => {
  test('maps foreign rows onto existing ECHO types', () =>
    run(
      Effect.gen(function* () {
        const { projection, sources } = yield* open;
        const byName = Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc'));

        const { objects } = yield* projection.run(byName.ast, { limit: 10 });
        const organizations = objects.filter(Obj.instanceOf(Organization.Organization));
        expect(organizations).toHaveLength(10);
        const [organization] = organizations;
        expect(organization.name).toBeTypeOf('string');
        expect(['prospect', 'qualified', 'active', 'commit', 'reject']).toContain(organization.status);
        expect(Obj.getMeta(organization).keys[0].source).toBe('crm');

        const people = yield* projection.run(
          Query.select(Filter.id(organization.id)).referencedBy(Person.Person, 'organization').ast,
        );
        const [person] = people.objects.filter(Obj.instanceOf(Person.Person));
        expect(person.fullName).toMatch(/^\S+ \S+/);
        expect(person.emails?.[0].value).toContain('@example.com');
        expect(person.organization?.uri.toString()).toContain(organization.id);

        // The same row is the same object.
        const again = yield* projection.run(byName.ast, { limit: 10 });
        expect(again.objects[0]).toBe(organization);

        const cached = projection.cachedCounts();
        expect(cached.get('org.dxos.type.organization')).toBe(10);
        expect(cached.get('org.dxos.type.person')).toBe(people.objects.length);
        expect((yield* countRows({ sources })).map(({ table, rows }) => [table, rows])).toEqual([
          ['organizations', 200],
          ['contacts', 2_000],
          ['orders', 1_000],
          ['products', 10],
          ['order_items', expect.any(Number)],
        ]);
      }),
    ));

  test('filters by property and by text', () =>
    run(
      Effect.gen(function* () {
        const { projection } = yield* open;
        const active = yield* projection.run(
          Query.select(Filter.type(Organization.Organization, { status: 'active' })).ast,
        );
        expect(active.objects.length).toBeGreaterThan(0);
        expect(
          active.objects
            .filter(Obj.instanceOf(Organization.Organization))
            .every((organization) => organization.status === 'active'),
        ).toBe(true);

        const [sample] = active.objects.filter(Obj.instanceOf(Organization.Organization));
        const search = yield* projection.run(
          Query.select(Filter.type(Organization.Organization)).select(Filter.text(sample.name ?? '')).ast,
        );
        expect(search.objects).toContain(sample);
      }),
    ));

  test('loads a row by its address, and nothing by an address no row has', () =>
    run(
      Effect.gen(function* () {
        const { adapters, ids } = yield* openSources({ organizations: 5, contacts: 5, orders: 5, products: 5 });
        const spaceId = SpaceId.random();
        const projection = yield* makeProjection({ mounts, adapters, ids, refResolver, spaceId });
        const address = EFK.make({ spaceId, mount: 'crm', id: 'organizations/2' });
        expect(projection.cachedByAddress(address)).toBeUndefined();
        const organization = yield* projection.loadByAddress(address);
        expect(organization && Obj.getURI(organization)).toBe(address);
        expect(projection.cachedByAddress(address)).toBe(organization);

        const strangers = [
          EFK.make({ spaceId, mount: 'crm', id: 'organizations/999' }),
          EFK.make({ spaceId, mount: 'crm', id: 'companies/2' }),
          EFK.make({ spaceId, mount: 'erp', id: 'organizations/2' }),
          EFK.make({ spaceId: SpaceId.random(), mount: 'crm', id: 'organizations/2' }),
        ];
        expect(yield* Effect.forEach(strangers, projection.loadByAddress)).toEqual(strangers.map(() => undefined));
      }),
    ));

  test('refuses a mount that does not fit its database', () =>
    run(
      Effect.gen(function* () {
        const { adapters, ids } = yield* open;
        const [organizations] = crmMount.types;
        const error = yield* Effect.flip(
          makeProjection({
            mounts: [{ ...crmMount, types: [{ ...organizations, table: 'companies' }] }],
            adapters,
            ids,
            refResolver,
          }),
        );
        expect(error._tag).toBe('InvalidMountError');
      }),
    ));

  test('refuses two mounts of one name', () =>
    run(
      Effect.gen(function* () {
        const { adapters, ids } = yield* open;
        const error = yield* Effect.flip(
          makeProjection({ mounts: [...mounts, { ...crmMount, tag: 99 }], adapters, ids, refResolver }),
        );
        expect(error).toMatchObject({ _tag: 'InvalidMountError', message: expect.stringContaining('2.name') });
      }),
    ));
});
