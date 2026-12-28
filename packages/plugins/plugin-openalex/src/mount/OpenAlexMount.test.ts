//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';
import { describe, onTestFinished, test } from 'vitest';

import { Filter, Obj, Query, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { makeOpenAlexService, openAlexMount } from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Person } from '@dxos/types';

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
    expect(ofYear.every((work) => work.year === year && work.title.length > 0)).toBe(true);

    const authored = works.find((work) => (work.authors?.length ?? 0) > 0);
    const author = await authored?.authors?.[0].load();
    expect(author && Obj.instanceOf(Person.Person, author)).toBe(true);

    await EffectEx.runPromise(Scope.close(scope, Exit.void));
    expect(await db.query(Filter.type(Publication.Publication)).run()).toHaveLength(0);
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
