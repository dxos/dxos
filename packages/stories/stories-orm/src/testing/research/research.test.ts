//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { decodeToolParameters, projectFunctionToTool } from '@dxos/assistant';
import * as Operation from '@dxos/compute/Operation';
import type * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { Database, Filter, Obj } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { HttpAdapter, OpenAlex } from '@dxos/echo-orm';
import { type OpenAlexService, makeOpenAlexService } from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import * as Publication from '@dxos/plugin-openalex/Publication';

import { openAlex } from '../index.ts';
import { OPENALEX_FIXTURE, type OpenAlexMounted, mountConnection } from './openalex.ts';
import {
  FindAuthors,
  FindInstitutions,
  GetPublication,
  SearchPublications,
  SourceUnavailableError,
  makeResearchHandlers,
} from './research.ts';

describe('research', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;
  let scope: Scope.Closeable;
  let mount: OpenAlexMounted;
  let service: OpenAlexService;
  /** Changes a row the service answers with; one it gives nothing for is left out. */
  let rewrite: (row: Row) => Row | undefined;
  let handlers: OperationHandlerSet.OperationHandlerSet;

  /** Mounts a service of its own, which no earlier request has filled the projection from. */
  const openMount = async () => {
    scope = Scope.makeUnsafe();
    service = makeOpenAlexService(OPENALEX_FIXTURE);
    rewrite = (row) => row;
    const adapter = HttpAdapter.make({
      baseUrl: 'https://api.openalex.org',
      profile: OpenAlex.profile,
      fetch: async (request) => {
        const response = await service.fetch(request);
        if (!response.ok) {
          return response;
        }
        const body = await response.json();
        if (body.results) {
          return Response.json({ ...body, results: body.results.flatMap((row: Row) => rewrite(row) ?? []) });
        }
        const row = rewrite(body);
        return row ? Response.json(row) : new Response('Not found', { status: 404 });
      },
    });
    mount = await EffectEx.runPromise(
      openAlex(OPENALEX_FIXTURE).pipe(
        Effect.flatMap(({ ids }) => mountConnection(db, { adapters: { [OpenAlexMount.mount.source]: adapter }, ids })),
        Scope.provide(scope),
      ),
    );
    handlers = makeResearchHandlers(Effect.succeed(mount));
  };

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db } = await builder.createDatabase({ types: OpenAlexMount.types }));
    await openMount();
  });

  afterEach(async () => {
    await EffectEx.runPromise(Scope.close(scope, Exit.void));
    await builder.close();
  });

  /** Calls a tool as the assistant does: from the JSON the model writes, through the schema it is shown. */
  const call = <Input, Output>(
    operation: Operation.Definition<Input, Output>,
    input: Record<string, unknown>,
    space: EchoDatabase = db,
  ): Promise<Output> =>
    EffectEx.runPromise(
      Effect.gen(function* () {
        const handler = yield* Effect.promise(() => handlers.getHandlerFor(operation.meta.key));
        if (!handler) {
          throw new Error(`No handler: ${operation.meta.key}`);
        }
        const decoded = yield* decodeToolParameters(projectFunctionToTool(operation), input);
        // A handler set forgets the types of its handlers; the definition still has them.
        const result: Effect.Effect<Output, unknown, Database.Service> = handler.handler(decoded);
        return yield* result;
      }).pipe(Effect.provide(Database.layer(space))),
    );

  test('searches by words, year and citations, the most cited first', async () => {
    const { publications, truncated, notes } = await call(SearchPublications, {
      query: 'steel year:2015..2020 citations:>50',
      limit: 50,
    });
    const works = await db.query(Filter.type(Publication.Publication)).run();
    const expected = works.filter(
      ({ title = '', year, citations }) => /steel/i.test(title) && year >= 2015 && year <= 2020 && citations > 50,
    );
    expect(expected.length).toBeGreaterThan(1);
    expect(publications.map(({ uri }) => uri).sort()).toEqual(expected.map((work) => Obj.getURI(work)).sort());
    expect(publications.every(({ uri }) => uri.startsWith(`echo-fk:${db.spaceId}:openalex:`))).toBe(true);
    const citations = publications.map(({ citations }) => citations);
    expect(citations).toEqual([...citations].sort((left, right) => right - left));
    expect({ truncated, notes }).toEqual({ truncated: false, notes: [] });
  });

  test('says when there are more matches than the limit', async () => {
    const { publications, truncated, notes } = await call(SearchPublications, { query: 'steel', limit: 3 });
    expect(publications).toHaveLength(3);
    expect(truncated).toBe(true);
    expect(notes).toEqual(['Only the 3 most cited matches were asked for']);
  });

  test('says when a name stands for more authors than are searched', async () => {
    const { truncated, notes } = await call(SearchPublications, {
      query: 'author:a year:2020 citations:>95',
      limit: 50,
    });
    expect(truncated).toBe(true);
    expect(notes).toEqual(['Searched only author:a: the first 25 authors by name']);
  });

  // The conversation of the `Research` story.
  test('finds an author, their publications and who wrote one with them', async () => {
    const { authors } = await call(FindAuthors, { name: 'Andreas Ansari' });
    expect(authors).toMatchObject([{ name: 'Andreas Ansari', institution: 'Steuber, Luettgen and Corkery' }]);

    const { publications } = await call(SearchPublications, { query: 'author:"Andreas Ansari" year:>=2010' });
    expect(publications).toMatchObject([
      { title: 'Refined Concrete Tuna', year: 2017, citations: 72 },
      { title: 'Awesome Metal Computer', year: 2015, citations: 51 },
    ]);

    const publication = await call(GetPublication, { work: publications[0].uri });
    expect(publication).toMatchObject({ ...publications[0], authorCount: 3 });
    expect(publication.authors.map(({ name }) => name)).toEqual(['Andreas Ansari', 'Mark Vásquez', 'Janusz Yakubu']);
    expect(publication.authors[0]).toEqual(authors[0]);
  });

  test('finds institutions by name', async () => {
    const { institutions, truncated } = await call(FindInstitutions, { name: 'group' });
    expect(institutions.length).toBeGreaterThan(1);
    expect(institutions.every(({ name }) => /group/i.test(name))).toBe(true);
    expect(truncated).toBe(false);
    expect((await call(FindInstitutions, { name: 'group', limit: 1 })).truncated).toBe(true);
  });

  test('refuses a search it cannot run, and says what to correct', async () => {
    await expect(call(SearchPublications, { query: 'venue:nature' })).rejects.toMatchObject({
      name: 'INVALID_SEARCH',
      message: 'Unknown predicate: venue. The predicates are title:, author:, organization:, year:, citations:',
    });
    await expect(call(SearchPublications, { query: 'alloy -steel' })).rejects.toMatchObject({
      name: 'INVALID_SEARCH',
      message: expect.stringContaining('-steel: a word cannot be excluded'),
    });
    const asked = service.requests.length;
    for (const name of ['Smith, John', 'foo" year:2020', 'foo" bar', ' ']) {
      await expect(call(FindAuthors, { name }), name).rejects.toMatchObject({
        name: 'INVALID_SEARCH',
        message: expect.stringMatching(/^name: /),
      });
    }
    expect(service.requests).toHaveLength(asked);
  });

  test('leaves out the name of an institution that cannot be read, and keeps its author', async () => {
    rewrite = (row) => (isInstitution(row) ? { ...row, homepage_url: 'https://one.example.org/#' } : row);
    const { authors } = await call(FindAuthors, { name: 'Andreas Ansari' });
    expect(authors).toMatchObject([{ name: 'Andreas Ansari' }]);
    expect(authors[0].institution).toBeUndefined();

    const { publications } = await call(SearchPublications, { query: 'author:"Andreas Ansari" year:>=2010' });
    const publication = await call(GetPublication, { work: publications[0].uri });
    expect(publication.authors.map(({ name }) => name)).toEqual(['Andreas Ansari', 'Mark Vásquez', 'Janusz Yakubu']);
    expect(publication.notes).toEqual([]);
  });

  test('lists the authors that can be read, and says which cannot', async () => {
    const { publications } = await call(SearchPublications, { query: 'author:"Andreas Ansari" year:>=2010' });
    rewrite = (row) => (row.display_name === 'Mark Vásquez' ? undefined : row);
    const publication = await call(GetPublication, { work: publications[0].uri });
    expect(publication.authors.map(({ name }) => name)).toEqual(['Andreas Ansari', 'Janusz Yakubu']);
    expect(publication).toMatchObject({ authorCount: 3, notes: ['Author 2 of 3 could not be read'] });
  });

  test('says when matches are left out as they cannot be read', async () => {
    const { institutions } = await call(FindInstitutions, { name: 'group' });
    // The same page is read again, with one of its rows now unfit.
    await EffectEx.runPromise(Scope.close(scope, Exit.void));
    await openMount();
    rewrite = (row) =>
      row.display_name === institutions[0].name ? { ...row, homepage_url: 'https://one.example.org/#' } : row;
    const rest = await call(FindInstitutions, { name: 'group' });
    expect(rest.institutions.map(({ name }) => name)).toEqual(institutions.slice(1).map(({ name }) => name));
    expect(rest.truncated).toBe(true);

    rewrite = (row) => ('publication_year' in row ? { ...row, publication_year: 'unknown' } : row);
    expect(await call(SearchPublications, { query: 'steel', limit: 50 })).toMatchObject({
      publications: [],
      truncated: true,
      notes: ['Only the 50 most cited matches were asked for', '50 matches could not be read, and are left out'],
    });
  });

  test('says the source did not answer, wherever it refuses, and works once it answers', async () => {
    const { publications } = await call(SearchPublications, { query: 'steel', limit: 1 });
    const [{ uri }] = publications;
    const works = await db.query(Filter.type(Publication.Publication)).run();
    const author = works.find((work) => Obj.getURI(work) === uri)?.authors?.[0];
    expect(author).toBeDefined();
    service.refuse(429);
    const unavailable = { name: 'SOURCE_UNAVAILABLE', message: expect.stringContaining('Do not retry at once') };
    // The name is looked up before the works are.
    await expect(call(SearchPublications, { query: 'author:a' })).rejects.toMatchObject(unavailable);
    await expect(call(SearchPublications, { query: 'steel' })).rejects.toMatchObject(unavailable);
    await expect(call(FindAuthors, { name: 'a' })).rejects.toMatchObject(unavailable);
    await expect(call(GetPublication, { work: uri })).rejects.toMatchObject(unavailable);
    await expect(author?.load()).rejects.toThrow();

    // The authors are read, and their institutions are not.
    service.refuse(429, 1);
    await expect(call(FindAuthors, { name: 'a' })).rejects.toMatchObject(unavailable);

    service.refuse(undefined);
    expect((await call(GetPublication, { work: uri })).authors.length).toBeGreaterThan(0);
    expect(await author?.load()).toBeDefined();
  });

  test('refuses an address that names no publication', async () => {
    const { institutions } = await call(FindInstitutions, { name: 'group', limit: 1 });
    for (const uri of [institutions[0].uri, `echo-fk:${db.spaceId}:openalex:works%2FW0`]) {
      await expect(call(GetPublication, { work: uri }), uri).rejects.toMatchObject({
        name: 'INVALID_SEARCH',
        message: expect.stringContaining(uri),
      });
    }
  });

  test('says why there is nothing for a name nobody has', async () => {
    expect(await call(SearchPublications, { query: 'author:zzzzzz' })).toEqual({
      publications: [],
      truncated: false,
      notes: ['author:zzzzzz: no author found'],
    });
  });

  test('fails in a space OpenAlex is not mounted into, or when it did not open', async () => {
    const { db: other } = await builder.createDatabase({ types: OpenAlexMount.types });
    await expect(call(FindInstitutions, { name: 'group' }, other)).rejects.toMatchObject({
      name: 'SOURCE_UNAVAILABLE',
    });

    handlers = makeResearchHandlers(Effect.fail(new SourceUnavailableError({ message: 'Refused' })));
    await expect(call(FindInstitutions, { name: 'group' })).rejects.toMatchObject({
      name: 'SOURCE_UNAVAILABLE',
      message: 'Refused',
    });
  });
});

/** A row as the service writes it. */
type Row = Record<string, unknown>;

const isInstitution = ({ id }: Row): boolean => typeof id === 'string' && /\/I\d+$/.test(id);
