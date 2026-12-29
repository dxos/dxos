//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, expect, test } from 'vitest';

import { Filter, Obj, Query } from '@dxos/echo';
import { HttpAdapter, OpenAlex, Projection } from '@dxos/echo-orm';
import { makeOpenAlexService } from '@dxos/echo-orm/testing';
import { StaticRefResolver } from '@dxos/echo/internal';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import * as Publication from '@dxos/plugin-openalex/Publication';
import { Tagging, TagIndex } from '@dxos/schema';
import { Organization, Person } from '@dxos/types';

import { parseSearch } from '../components/PredicateSearch/index.ts';
import { openIds } from '../testing/index.ts';
import {
  MAX_AUTHORS,
  type PublicationSearch,
  checkName,
  compilePublications,
  publicationPredicates,
  suggestNames,
} from './publications.ts';

describe('compilePublications', () => {
  test('finds the words and title: in the title', () =>
    run((fixture) =>
      Effect.gen(function* () {
        const word = wordOf(fixture.works[0].title ?? '');
        const expected = fixture.works.filter(({ title = '' }) => title.toLowerCase().includes(word.toLowerCase()));
        expect(expected.length).toBeGreaterThan(0);
        expect(expected.length).toBeLessThan(fixture.works.length);
        for (const text of [word, `title:${word}`, `  ${word}   title:${word} `]) {
          expect(yield* fixture.find(text)).toEqual(idsOf(expected));
        }

        const [first, second] = (fixture.works[0].title ?? '').split(' ');
        const both = fixture.works.filter(({ title = '' }) => title.includes(first) && title.includes(second));
        expect(yield* fixture.find(`${first} ${second}`)).toEqual(idsOf(both));
        const phrase = fixture.works.filter(({ title = '' }) => title.includes(`${first} ${second}`));
        expect(yield* fixture.find(`"${first} ${second}"`)).toEqual(idsOf(phrase));
      }),
    ));

  test('filters by year and citations, with either bound and a range', () =>
    run((fixture) =>
      Effect.gen(function* () {
        const cases: [string, (work: Publication.Publication) => boolean][] = [
          ['year:2010', ({ year }) => year === 2010],
          ['year:>2015', ({ year }) => year > 2015],
          ['year:>=2015', ({ year }) => year >= 2015],
          ['year:<2005', ({ year }) => year < 2005],
          ['year:<=2005', ({ year }) => year <= 2005],
          ['year:2010..2012', ({ year }) => year >= 2010 && year <= 2012],
          ['-year:2010', ({ year }) => year !== 2010],
          ['-year:>2015', ({ year }) => year <= 2015],
          ['-year:<=2005', ({ year }) => year > 2005],
          ['citations:>90', ({ citations }) => citations > 90],
          ['citations:10..20 year:>2010', ({ citations, year }) => citations >= 10 && citations <= 20 && year > 2010],
          ['year:2010 year:2011', () => false],
        ];
        for (const [text, matches] of cases) {
          const expected = fixture.works.filter(matches);
          expect(yield* fixture.find(text), text).toEqual(idsOf(expected));
        }
        expect(fixture.works.some(({ year }) => year === 2010)).toBe(true);
      }),
    ));

  test('finds the works of the authors a name stands for, and leaves them out', () =>
    run((fixture) =>
      Effect.gen(function* () {
        const [author] = fixture.authors;
        const name = author.fullName ?? '';
        const named = fixture.authors.filter(({ fullName }) => fullName?.toLowerCase().includes(name.toLowerCase()));
        const wrote = (work: Publication.Publication) => named.some((person) => hasAuthor(work, person));
        const expected = fixture.works.filter(wrote);
        expect(expected.length).toBeGreaterThan(0);

        const search = yield* fixture.compile(`author:"${name}"`);
        expect(search).toMatchObject({ errors: [], cuts: [] });
        expect(yield* fixture.rows(search)).toEqual(idsOf(expected));
        expect(yield* fixture.find(`-author:"${name}"`)).toEqual(idsOf(fixture.works.filter((work) => !wrote(work))));
        expect(yield* fixture.find(`author:"${name}" year:>2010`)).toEqual(
          idsOf(expected.filter(({ year }) => year > 2010)),
        );
      }),
    ));

  test('says so where a name stands for more authors than it asks for, and refuses to exclude them', () =>
    run((fixture) =>
      Effect.gen(function* () {
        // A letter most names hold.
        const search = yield* fixture.compile('author:a');
        expect(search.errors).toEqual([]);
        expect(search.cuts).toEqual([`author:a: the first ${MAX_AUTHORS} authors by name`]);
        const first = fixture.authors
          .filter(({ fullName }) => fullName?.toLowerCase().includes('a'))
          .sort((left, right) => compareNames(left, right))
          .slice(0, MAX_AUTHORS);
        const expected = fixture.works.filter((work) => first.some((person) => hasAuthor(work, person)));
        expect(yield* fixture.rows(search)).toEqual(idsOf(expected));

        const excluded = yield* fixture.compile('-author:a');
        expect(excluded.query).toBeUndefined();
        expect(excluded.errors).toEqual(['-author:a: stands for too many authors to exclude']);
      }),
    ));

  test('finds the works of the authors at an organization, by either name of the predicate', () =>
    run((fixture) =>
      Effect.gen(function* () {
        const [organization] = fixture.organizations;
        const name = organization.name ?? '';
        const matching = fixture.organizations.filter((candidate) =>
          candidate.name?.toLowerCase().includes(name.toLowerCase()),
        );
        const members = fixture.authors.filter((person) =>
          matching.some((candidate) => person.organization?.uri.toString().includes(candidate.id)),
        );
        expect(members.length).toBeGreaterThan(0);
        expect(members.length).toBeLessThanOrEqual(MAX_AUTHORS);
        const expected = fixture.works.filter((work) => members.some((person) => hasAuthor(work, person)));
        for (const predicate of ['organization', 'org']) {
          const search = yield* fixture.compile(`${predicate}:"${name}"`);
          expect(search).toMatchObject({ errors: [], cuts: [] });
          expect(yield* fixture.rows(search)).toEqual(idsOf(expected));
        }
      }),
    ));

  test('matches nothing for a name nobody has, and asks for no works', () =>
    run((fixture) =>
      Effect.gen(function* () {
        for (const text of ['author:zzzzzz', 'organization:zzzzzz']) {
          const asked = fixture.requests.length;
          const search = yield* fixture.compile(text);
          expect(search.query).toBeUndefined();
          expect(search.errors).toEqual([]);
          expect(search.empty).toBe(`${text}: no author found`);
          expect(fixture.requests.slice(asked).every((request) => !request.startsWith('/works'))).toBe(true);
        }
        // Leaving out nobody leaves every work.
        expect(yield* fixture.find('-author:zzzzzz')).toEqual(idsOf(fixture.works));
      }),
    ));

  test('finds the starred works with has:star, once one is starred', () =>
    run((fixture) =>
      Effect.gen(function* () {
        const index = TagIndex.make();
        const starred = 'dxn:test:starred';
        const starredIds = () => TagIndex.bind(index).objects(starred);
        const none = yield* fixture.compile('has:star', starredIds());
        expect(none).toMatchObject({ errors: [], empty: 'has:star: nothing is starred' });
        expect(none.query).toBeUndefined();

        const chosen = [fixture.works[3], fixture.works[17]];
        chosen.forEach((work) => Tagging.set(work, starred, { index }));
        expect(yield* fixture.find('has:star', starredIds())).toEqual(idsOf(chosen));
        expect(yield* fixture.find(`has:star year:${chosen[0].year}`, starredIds())).toEqual(
          idsOf(chosen.filter(({ year }) => year === chosen[0].year)),
        );

        Tagging.unset(chosen[0], starred, { index });
        expect(yield* fixture.find('has:star', starredIds())).toEqual(idsOf(chosen.slice(1)));
      }),
    ));

  test('returns no query, and so no rows, for a search in error', () =>
    run((fixture) =>
      Effect.gen(function* () {
        const cases: [string, string][] = [
          ['venue:nature', 'Unknown predicate: venue'],
          ['deep venue:nature year:2020', 'Unknown predicate: venue'],
          ['author:', 'author: needs a value'],
          ['year:soon', 'year: takes a number, as in 2020, >2015, <=2020 or 2010..2020'],
          ['has:pdf', 'has: takes star'],
          ['-has:star', 'has: cannot be excluded'],
          ['-title:deep', 'title: cannot be excluded'],
          ['alloy -steel', '-steel: a word cannot be excluded'],
          ['-year:2010..2012', '-year:2010..2012: a range cannot be excluded'],
          ['a,b', '"a,b": cannot hold , | ! : \\ nor start with < or >'],
        ];
        for (const [text, message] of cases) {
          const asked = fixture.requests.length;
          const search = yield* fixture.compile(text);
          expect(search.query, text).toBeUndefined();
          expect(search.errors, text).toEqual([message]);
          expect(fixture.requests, text).toHaveLength(asked);
        }
      }),
    ));

  test('tells a source that did not answer from a search that is wrong', () =>
    run((fixture) =>
      Effect.gen(function* () {
        fixture.refuse(429);
        for (const [text, kind] of [
          ['author:a', 'authors'],
          ['organization:a', 'institutions'],
        ]) {
          const search = yield* fixture.compile(text);
          expect(search.query).toBeUndefined();
          expect(search.empty).toBeUndefined();
          expect(search.errors).toEqual([]);
          expect(search.failures).toHaveLength(1);
          expect(search.failures[0]).toContain(`${text}: ${kind} not read: openalex (limited)`);
        }
        expect(yield* fixture.compile('author:a venue:nature')).toMatchObject({
          errors: ['Unknown predicate: venue'],
          failures: [],
        });
      }),
    ));

  test('lists every work, the most cited first, for an empty search', () =>
    run((fixture) =>
      Effect.gen(function* () {
        const search = yield* fixture.compile('  ');
        const { objects } = yield* fixture.projection.run(search.query?.ast ?? Query.select(Filter.nothing()).ast, {
          limit: 200,
        });
        const works = objects.filter(Obj.instanceOf(Publication.Publication));
        expect(works).toHaveLength(fixture.works.length);
        const citations = works.map((work) => work.citations);
        expect(citations).toEqual([...citations].sort((left, right) => right - left));
      }),
    ));

  test('suggests names that hold what is typed', () =>
    run((fixture) =>
      Effect.gen(function* () {
        const name = fixture.authors[0].fullName ?? '';
        expect(yield* suggestNames(fixture.projection, 'author', name.slice(0, 4))).toContain(name);
        const organization = fixture.organizations[0].name ?? '';
        expect(yield* suggestNames(fixture.projection, 'organization', organization.slice(0, 4))).toContain(
          organization,
        );
        expect(yield* suggestNames(fixture.projection, 'author', 'a:b')).toEqual([]);
      }),
    ));
});

describe('checkName', () => {
  test('refuses what the service cannot search a name for', () => {
    expect(checkName("Conan O'Brien-Smith")).toBeUndefined();
    for (const name of ['', '  ', 'a:b', 'Smith, John', '<x', 'foo" year:2020', '"foo"']) {
      expect(checkName(name), name).toMatch(/^name: /);
    }
  });
});

const SIZE = { institutions: 12, authors: 60, works: 150 };

type Fixture = {
  projection: Projection.Projection;
  /** Every request the service has received. */
  requests: string[];
  /** Makes the service answer every request with an HTTP error. */
  refuse: (status: number) => void;
  organizations: Organization.Organization[];
  authors: Person.Person[];
  works: Publication.Publication[];
  compile: (text: string, starredIds?: readonly string[]) => Effect.Effect<PublicationSearch>;
  /** The ids of every row of a search, sorted. */
  rows: (search: PublicationSearch) => Effect.Effect<string[]>;
  /** The ids of every row of a text that must be no error and cut nowhere. */
  find: (text: string, starredIds?: readonly string[]) => Effect.Effect<string[]>;
};

const open = Effect.gen(function* () {
  const service = makeOpenAlexService(SIZE);
  const adapter = HttpAdapter.make({
    baseUrl: 'https://api.openalex.org',
    profile: OpenAlex.profile,
    fetch: service.fetch,
  });
  const projection = yield* Projection.make({
    mounts: [OpenAlexMount.mount],
    adapters: { [OpenAlexMount.mount.source]: adapter },
    ids: yield* openIds,
    refResolver: new StaticRefResolver()
      .addSchema(Organization.Organization)
      .addSchema(Person.Person)
      .addSchema(Publication.Publication),
  });
  const all = <T extends Obj.Unknown>(filter: Filter.Any, isRow: (object: Obj.Unknown) => object is T) =>
    projection.run(Query.select(filter).ast, { limit: 200 }).pipe(
      Effect.map(({ objects, next }) => {
        expect(next).toBeUndefined();
        return objects.filter(isRow);
      }),
    );

  const predicates = publicationPredicates();
  const compile: Fixture['compile'] = (text, starredIds = []) =>
    compilePublications(parseSearch(text, predicates), { projection, starredIds });
  const rows: Fixture['rows'] = ({ query }) =>
    query
      ? projection.run(query.ast, { limit: 200 }).pipe(
          Effect.map(({ objects, sources, next }) => {
            // The rows are the whole answer only where the source cut nothing.
            expect(sources).toMatchObject([{ state: 'ok', truncated: false }]);
            expect(next).toBeUndefined();
            return idsOf(objects);
          }),
          Effect.orDie,
        )
      : Effect.succeed([]);
  const fixture: Fixture = {
    projection,
    requests: service.requests,
    refuse: service.refuse,
    organizations: yield* all(Filter.type(Organization.Organization), Obj.instanceOf(Organization.Organization)),
    authors: yield* all(Filter.type(Person.Person), Obj.instanceOf(Person.Person)),
    works: yield* all(Filter.type(Publication.Publication), Obj.instanceOf(Publication.Publication)),
    compile,
    rows,
    find: (text, starredIds) =>
      Effect.gen(function* () {
        const search = yield* compile(text, starredIds);
        expect(search.errors, text).toEqual([]);
        expect(search.cuts, text).toEqual([]);
        return yield* rows(search);
      }),
  };
  expect(fixture.works).toHaveLength(SIZE.works);
  expect(fixture.authors).toHaveLength(SIZE.authors);
  return fixture;
});

const run = (body: (fixture: Fixture) => Effect.Effect<void, unknown>) =>
  EffectEx.runPromise(open.pipe(Effect.flatMap(body), Effect.scoped));

const idsOf = (objects: readonly Obj.Unknown[]): string[] => objects.map(({ id }) => id).sort();

const hasAuthor = (work: Publication.Publication, person: Person.Person): boolean =>
  work.authors?.some((ref) => ref.uri.toString().includes(person.id)) ?? false;

/** The longest word of a title, which fewer titles hold. */
const wordOf = (title: string): string =>
  title.split(' ').reduce((longest, word) => (word.length > longest.length ? word : longest), '');

/** As the service sorts names: without regard to case. */
const compareNames = (left: Person.Person, right: Person.Person): number => {
  const [first, second] = [left, right].map(({ fullName }) => (fullName ?? '').toLowerCase());
  return first < second ? -1 : first > second ? 1 : 0;
};
