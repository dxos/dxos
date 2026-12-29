//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';
import { describe, onTestFinished, test } from 'vitest';

import { Filter, Obj, Query, Ref, Relation, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { abstractOf, makeOpenAlexService, openAlexMount } from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Employer, Organization, Person } from '@dxos/types';

import { Publication } from '#types';

import * as OpenAlexMount from './OpenAlexMount.ts';

const SIZE = { institutions: 5, authors: 30, works: 60 };

const KEY = 'not-a-real-key';

const openDatabase = async () => {
  const builder = await new EchoTestBuilder().open();
  onTestFinished(async () => {
    await builder.close();
  });
  const { db } = await builder.createDatabase({ types: OpenAlexMount.types });
  return db;
};

describe('OpenAlexMount', () => {
  test('attaches, answers a typed query, and detaches', async ({ expect }) => {
    const db = await openDatabase();
    const service = makeOpenAlexService(SIZE);
    const scope = Scope.makeUnsafe();
    onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));

    expect(await db.query(Filter.type(Publication.Publication)).run()).toHaveLength(0);
    expect(service.requests).toHaveLength(0);

    await EffectEx.runPromise(OpenAlexMount.attach(db, { fetch: service.fetch }).pipe(Scope.provide(scope)));
    // Attaching asks the service nothing.
    expect(service.requests).toHaveLength(0);

    const works = await db.query(Filter.type(Publication.Publication)).run();
    expect(works.length).toBeGreaterThan(0);
    expect(works.every((work) => Obj.instanceOf(Publication.Publication, work))).toBe(true);

    const [{ year }] = works;
    const ofYear = await db.query(Query.select(Filter.type(Publication.Publication, { year }))).run();
    expect(ofYear.length).toBeGreaterThan(0);
    expect(ofYear.every((work) => work.year === year && (work.title?.length ?? 0) > 0)).toBe(true);

    const authored = works.find((work) => (work.authors?.length ?? 0) > 0);
    const author = await authored?.authors?.[0].load();
    expect(author && Obj.instanceOf(Person.Person, author)).toBe(true);

    await EffectEx.runPromise(Scope.close(scope, Exit.void));
    expect(await db.query(Filter.type(Publication.Publication)).run()).toHaveLength(0);
  });

  test('reads a work that has no title', async ({ expect }) => {
    const db = await openDatabase();
    const service = makeOpenAlexService(SIZE);
    // OpenAlex holds works whose title is null, which the service of the test does not make.
    const fetch = async (request: Request) => {
      const response = await service.fetch(request);
      const body: { results?: { title?: unknown }[] } = await response.json();
      body.results?.forEach((work) => (work.title = null));
      return Response.json(body, { status: response.status });
    };
    const scope = Scope.makeUnsafe();
    onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
    await EffectEx.runPromise(OpenAlexMount.attach(db, { fetch }).pipe(Scope.provide(scope)));

    const works = await db.query(Filter.type(Publication.Publication)).run();
    expect(works.length).toBeGreaterThan(0);
    expect(works.every((work) => work.title === undefined && work.year > 0)).toBe(true);
  });

  test('a publication of a list holds no abstract until its whole record is read', async ({ expect }) => {
    const db = await openDatabase();
    const service = makeOpenAlexService(SIZE);
    const scope = Scope.makeUnsafe();
    onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
    const { mounted } = await EffectEx.runPromise(
      OpenAlexMount.attach(db, { fetch: service.fetch }).pipe(Scope.provide(scope)),
    );

    const [work] = await db.query(Filter.type(Publication.Publication)).run();
    expect(work.abstract).toBeUndefined();
    expect(service.requests.some((request) => request.includes('abstract_inverted_index'))).toBe(false);

    const asked = service.requests.length;
    const whole = await EffectEx.runPromise(mounted.complete(work));
    expect(whole).toBe(work);
    expect(work.abstract).toBe(abstractOf(work.title ?? ''));
    expect(service.requests.slice(asked)).toHaveLength(1);
    expect(service.requests[asked]).toContain('abstract_inverted_index');

    // The record is read once, and a later list leaves the abstract in place.
    await EffectEx.runPromise(mounted.complete(work));
    const [again] = await db.query(Filter.type(Publication.Publication)).run();
    expect(again).toBe(work);
    expect(again.abstract).toBeDefined();
    expect(service.requests.slice(asked).filter((request) => request.includes('abstract_inverted_index'))).toHaveLength(
      1,
    );
  });

  test('an object held from before the source was attached again is given its abstract', async ({ expect }) => {
    const db = await openDatabase();
    const service = makeOpenAlexService(SIZE);
    const first = Scope.makeUnsafe();
    await EffectEx.runPromise(OpenAlexMount.attach(db, { fetch: service.fetch }).pipe(Scope.provide(first)));
    const [work] = await db.query(Filter.type(Publication.Publication)).run();
    await EffectEx.runPromise(Scope.close(first, Exit.void));

    const scope = Scope.makeUnsafe();
    onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
    const { mounted } = await EffectEx.runPromise(
      OpenAlexMount.attach(db, { fetch: service.fetch }).pipe(Scope.provide(scope)),
    );
    expect(await EffectEx.runPromise(mounted.complete(work))).toBe(work);
    expect(work.abstract).toBe(abstractOf(work.title ?? ''));
  });

  test('reads every institution of an author as an employer, from either end', async ({ expect }) => {
    const db = await openDatabase();
    const service = makeOpenAlexService(SIZE);
    const scope = Scope.makeUnsafe();
    onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
    await EffectEx.runPromise(OpenAlexMount.attach(db, { fetch: service.fetch }).pipe(Scope.provide(scope)));

    const [organization] = await db.query(Filter.type(Organization.Organization)).run();
    const employed = await db.query(Query.select(Filter.id(organization.id)).targetOf(Employer.Employer)).run();
    expect(employed.length).toBeGreaterThan(0);
    expect(employed.every((relation) => Relation.getTarget(relation).id === organization.id)).toBe(true);

    // Authors whose first institution is another one are employed here too, which the one ref of a person leaves out.
    const first = await db.query(Filter.type(Person.Person, { organization: Ref.make(organization) })).run();
    const people = employed.map((relation) => Relation.getSource(relation));
    expect(people.every((person) => Obj.instanceOf(Person.Person, person))).toBe(true);
    expect(people.length).toBeGreaterThan(first.length);
    expect(people.map(({ id }) => id)).toEqual(expect.arrayContaining(first.map(({ id }) => id)));

    const [{ id: personId }] = people;
    const employers = await db.query(Query.select(Filter.id(personId)).sourceOf(Employer.Employer)).run();
    expect(employers.map((relation) => Relation.getTarget(relation).id)).toContain(organization.id);
    expect(employers.every((relation) => Relation.getSource(relation).id === personId)).toBe(true);
    expect(employers.length).toBeGreaterThan(1);
    expect(new Set(employers.map((relation) => Relation.getTarget(relation).id)).size).toBe(employers.length);
    expect(new Set(employers.map((relation) => Relation.getTargetURI(relation))).size).toBe(employers.length);

    // A relation that is shown is found again by its id, as a selection of it is.
    const [again] = await db.query(Query.select(Filter.id(employed[0].id))).run();
    expect(again).toBe(employed[0]);
  });

  test('keeps the key out of what a failed query reports', async ({ expect }) => {
    const db = await openDatabase();
    const seen: string[] = [];
    const fetch = async (request: Request) => {
      seen.push(request.url);
      return new Response(`Forbidden: ${request.url}`, { status: 403 });
    };

    await EffectEx.runPromise(
      Effect.gen(function* () {
        const { projection } = yield* OpenAlexMount.attach(db, { fetch, key: KEY });
        const page = yield* projection.run(Query.select(Filter.type(Publication.Publication)).ast, { limit: 10 });
        expect(seen.some((url) => url.includes(KEY))).toBe(true);
        expect(page.sources).toMatchObject([{ mount: 'openalex', state: 'failed' }]);
        expect(Object.keys(page.errors)).toEqual(['openalex']);
        expect(JSON.stringify(page)).not.toContain(KEY);
      }).pipe(Effect.scoped),
    );
  });

  test('maps the collections as the recorded service of echo-orm expects', ({ expect }) => {
    const typenameOf = ({ typename }: { typename: string }) =>
      typename === 'com.example.type.work' ? Type.getTypename(Publication.Publication) : typename;
    expect(OpenAlexMount.mount).toEqual({
      ...openAlexMount,
      types: openAlexMount.types.map((type) => ({
        ...type,
        typename: typenameOf(type),
        fields: type.fields,
      })),
    });
  });
});
