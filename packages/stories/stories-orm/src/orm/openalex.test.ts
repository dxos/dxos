//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, expect, test } from 'vitest';

import { Filter, Obj, Order, Query } from '@dxos/echo';
import { HttpAdapter, type Mount, OpenAlex, Projection } from '@dxos/echo-orm';
import { makeOpenAlexService } from '@dxos/echo-orm/testing';
import { StaticRefResolver } from '@dxos/echo/internal';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EFK, SpaceId } from '@dxos/keys';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import * as Publication from '@dxos/plugin-openalex/Publication';
import { Employer, Organization, Person } from '@dxos/types';

import { authorsOf, openIds, worksOf } from '../testing/index.ts';

const refResolver = new StaticRefResolver()
  .addSchema(Organization.Organization)
  .addSchema(Person.Person)
  .addSchema(Employer.Employer)
  .addSchema(Publication.Publication);

const organizations = Query.select(Filter.type(Organization.Organization)).orderBy(Order.property('name', 'asc'));

const connect = (
  fetch: HttpAdapter.HttpAdapterOptions['fetch'],
  mount: Mount.Mount = OpenAlexMount.mount,
  spaceId?: SpaceId,
  options?: Pick<HttpAdapter.HttpAdapterOptions, 'recordTtl'>,
) =>
  Effect.gen(function* () {
    const adapter = HttpAdapter.make({
      baseUrl: 'https://api.openalex.org',
      profile: OpenAlex.profile,
      fetch,
      ...options,
    });
    return yield* Projection.make({
      mounts: [mount],
      adapters: { [mount.source]: adapter },
      ids: yield* openIds,
      refResolver,
      spaceId,
    });
  });

/** A projection of a service in the test's process, which pages past the first page only with a key. */
const open = Effect.gen(function* () {
  const service = makeOpenAlexService({ institutions: 333, authors: 3_330, works: 3_330 }, { keyless: true });
  return { service, projection: yield* connect(service.fetch) };
});

describe('OpenAlex projection', () => {
  test('lists institutions, and the authors of one by name', () =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const { projection } = yield* open;
        const { objects: rows, errors } = yield* projection.run(organizations.ast, { limit: 10 });
        const objects = rows.filter(Obj.instanceOf(Organization.Organization));
        expect(objects).toHaveLength(10);
        expect(errors).toEqual({});

        const people = authorsOf(objects[0]).orderBy(Order.property('fullName', 'asc'));
        const page = yield* projection.run(people.ast, { limit: 50 });
        expect(page.objects.length).toBeGreaterThan(0);
        expect(page.sources).toMatchObject([{ mount: 'openalex', state: 'ok', truncated: false }]);
        expect(
          page.objects
            .filter(Obj.instanceOf(Person.Person))
            .every(({ organization }) => organization?.uri.toString().includes(objects[0].id)),
        ).toBe(true);
      }).pipe(Effect.scoped),
    ));

  test('follows a relation from a row named by id, and refuses an anchor with a window', () =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const { projection } = yield* open;
        const { objects: rows } = yield* projection.run(organizations.ast, { limit: 1 });
        const [organization] = rows.filter(Obj.instanceOf(Organization.Organization));
        const page = yield* projection.run(authorsOf(organization).ast, { limit: 1 });
        const [person] = page.objects.filter(Obj.instanceOf(Person.Person));

        const anchor = Query.select(Filter.id(person.id));
        const employers = yield* projection.run(anchor.sourceOf(Employer.Employer).ast);
        expect(employers.objects.length).toBeGreaterThan(0);

        const refused = yield* projection.run(anchor.limit(0).sourceOf(Employer.Employer).ast).pipe(Effect.flip);
        expect(refused).toMatchObject({ _tag: 'QueryRefusedError', reason: 'unsupported' });

        // A relation that is live is found by its id, and is none of the deleted ones.
        const [employer] = employers.objects;
        const byId = Query.select(Filter.id(employer.id));
        expect((yield* projection.run(byId.ast)).objects).toEqual([employer]);
        expect((yield* projection.run(byId.options({ deleted: 'only' }).ast)).objects).toEqual([]);

        const skipped = yield* projection.run(anchor.sourceOf(Employer.Employer).skip(0).ast).pipe(Effect.flip);
        expect(skipped).toMatchObject({ _tag: 'QueryRefusedError', reason: 'unsupported' });
      }).pipe(Effect.scoped),
    ));

  test('lists the works of some authors, which the service filters', () =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const { projection, service } = yield* open;
        const { objects: rows } = yield* projection.run(organizations.ast, { limit: 1 });
        const [organization] = rows.filter(Obj.instanceOf(Organization.Organization));
        const page = yield* projection.run(authorsOf(organization).ast, { limit: 50 });
        const authors = page.objects.filter(Obj.instanceOf(Person.Person));
        expect(authors.length).toBeGreaterThan(1);

        for (const some of [authors, authors.slice(0, 1)]) {
          const asked = service.requests.length;
          const { objects, sources } = yield* projection.run(worksOf(some).ast, { limit: 50 });
          expect(service.requests).toHaveLength(asked + 1);
          expect(sources).toMatchObject([{ state: 'ok', truncated: false }]);
          const works = objects.filter(Obj.instanceOf(Publication.Publication));
          expect(works.length).toBeGreaterThan(0);
          expect(
            works.every((work) =>
              work.authors?.some((ref) => some.some((author) => ref.uri.toString().includes(author.id))),
            ),
          ).toBe(true);
          const citations = works.map((work) => work.citations);
          expect(citations).toEqual([...citations].sort((left, right) => right - left));
        }
      }).pipe(Effect.scoped),
    ));

  test('leaves out a record that does not fit its type, and counts it', () =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const projection = yield* connect(async () =>
          Response.json({
            meta: { count: 2 },
            results: [
              { id: 'https://openalex.org/I1', display_name: 'One', homepage_url: 'https://one.example.org/#' },
              { id: 'https://openalex.org/I2', display_name: 'Two', homepage_url: 'https://two.example.org' },
            ],
          }),
        );
        const { objects, unfit } = yield* projection.run(organizations.ast, { limit: 10 });
        expect(objects.filter(Obj.instanceOf(Organization.Organization)).map(({ name }) => name)).toEqual(['Two']);
        expect(unfit).toBe(1);
      }).pipe(Effect.scoped),
    ));

  test('refuses a mapping onto the id of an object', () =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const [institutions] = OpenAlexMount.mount.types;
        const error = yield* Effect.flip(
          connect(makeOpenAlexService({ institutions: 1, authors: 0, works: 0 }).fetch, {
            ...OpenAlexMount.mount,
            types: [{ ...institutions, fields: [{ kind: 'column', field: 'id', column: 'display_name' }] }],
          }),
        );
        expect(error._tag).toBe('InvalidMountError');
        expect(error.message).toContain('types.0.fields.0');
      }).pipe(Effect.scoped),
    ));

  test('loads nothing for a row that does not exist, and fails for one the service refused', () =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const spaceId = SpaceId.random();
        const service = makeOpenAlexService({ institutions: 2, authors: 0, works: 0 });
        // Each load asks the service, so that a refusal reaches the load of a row that was just listed.
        const projection = yield* connect(service.fetch, OpenAlexMount.mount, spaceId, { recordTtl: 0 });
        const { objects } = yield* projection.run(organizations.ast, { limit: 1 });
        const address = EFK.parse(Obj.getURI(objects[0]));
        expect(yield* projection.loadByAddress(address)).toBe(objects[0]);
        const missing = EFK.make({ spaceId, mount: 'openalex', id: `${EFK.getId(address)}999` });
        expect(yield* projection.loadByAddress(missing)).toBeUndefined();

        service.refuse(429);
        expect(yield* Effect.flip(projection.loadByAddress(address))).toMatchObject({
          _tag: 'SourceFailedError',
          mount: 'openalex',
          state: 'limited',
        });
      }).pipe(Effect.scoped),
    ));

  test('completes a detail field of an array whose earlier entry is null', () =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const [, authors] = OpenAlexMount.mount.types;
        const projection = yield* connect(
          makeOpenAlexService({ institutions: 3, authors: 1, works: 0 }).fetch,
          {
            ...OpenAlexMount.mount,
            types: [
              {
                ...authors,
                relations: [],
                fields: [
                  { kind: 'column', field: 'fullName', column: 'display_name' },
                  // The service holds no orcid, so the entry after it moves to the first place.
                  { kind: 'column', field: 'identities.0.value', column: 'orcid' },
                  {
                    kind: 'column',
                    field: 'identities.1.value',
                    column: 'last_known_institutions.0.display_name',
                    detail: true,
                  },
                ],
              },
            ],
          },
          SpaceId.random(),
        );
        const { objects } = yield* projection.run(Query.select(Filter.type(Person.Person)).ast, { limit: 1 });
        const [person] = objects.filter(Obj.instanceOf(Person.Person));
        expect(person.identities).toBeUndefined();

        const whole = yield* projection.complete(EFK.parse(Obj.getURI(person)), person);
        expect(whole).toBe(person);
        expect(person.identities).toEqual([{ value: expect.any(String) }]);
      }).pipe(Effect.scoped),
    ));

  test('says why the service did not answer', () =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const { projection, service } = yield* open;
        // The most rows one request returns; without a key there is no second.
        const first = yield* projection.run(organizations.ast, { limit: 200 });
        expect(first.objects).toHaveLength(200);
        const second = yield* projection.run(organizations.ast, { limit: 200, cursor: first.next });
        expect(second.next).toBe(first.next);
        expect(second.sources).toMatchObject([{ state: 'failed' }]);
        expect(second.errors.openalex).toContain('a valid API key is needed to page past the first page');

        service.refuse(429);
        const refused = yield* projection.run(organizations.ast, { limit: 10 });
        expect(refused.sources).toMatchObject([{ state: 'limited' }]);
      }).pipe(Effect.scoped),
    ));
});
