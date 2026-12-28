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
import { Work } from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';

import { OPENALEX_FIXTURE, type OpenAlexMounted, mountOpenAlex, openAlexTypes } from './openalex.ts';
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
  let handlers: OperationHandlerSet.OperationHandlerSet;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db } = await builder.createDatabase({ types: openAlexTypes }));
    scope = Scope.makeUnsafe();
    mount = await EffectEx.runPromise(mountOpenAlex({ db, fixture: OPENALEX_FIXTURE }).pipe(Scope.provide(scope)));
    handlers = makeResearchHandlers(Effect.succeed(mount));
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
    const works = await db.query(Filter.type(Work)).run();
    const expected = works.filter(
      ({ title, year, citations }) => /steel/i.test(title) && year >= 2015 && year <= 2020 && citations > 50,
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
    expect(notes).toEqual(['Only the 3 most cited matches are listed']);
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
    await expect(call(FindAuthors, { name: 'Smith, John' })).rejects.toMatchObject({ name: 'INVALID_SEARCH' });
  });

  test('says why there is nothing for a name nobody has', async () => {
    expect(await call(SearchPublications, { query: 'author:zzzzzz' })).toEqual({
      publications: [],
      truncated: false,
      notes: ['author:zzzzzz: no author found'],
    });
  });

  test('fails in a space OpenAlex is not mounted into, or when it did not open', async () => {
    const { db: other } = await builder.createDatabase({ types: openAlexTypes });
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
