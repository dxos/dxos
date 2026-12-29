//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Filter, Obj, Order, Query, Ref, Type } from '@dxos/echo';
import { type Projection } from '@dxos/echo-orm';
import * as Publication from '@dxos/plugin-openalex/Publication';
import { Organization, Person } from '@dxos/types';

import {
  type ParsedSearch,
  type PredicateDefinition,
  type SearchPredicate,
} from '../components/PredicateSearch/index.ts';

/** The most authors one `author:` or `organization:` stands for; the service takes 100 values in a filter. */
export const MAX_AUTHORS = 25;

/** The most institutions one `organization:` stands for. */
export const MAX_ORGANIZATIONS = 10;

const SUGGESTIONS = 8;

/** A whole number, a bound on one, or two of them with `..` between. */
const NUMBER = /^(?:(>=|<=|>|<)?(\d+)|(\d+)\.\.(\d+))$/;

/** Characters the filter syntax of OpenAlex gives a meaning to, which the adapter refuses to send. */
const RESERVED = /[,|!:\\]|^[<>]/;

const checkNumber = (name: string) => (value: string) =>
  NUMBER.test(value) ? undefined : `${name}: takes a number, as in 2020, >2015, <=2020 or 2010..2020`;

const checkText = (name: string) => (value: string) =>
  RESERVED.test(value) ? `${name}: cannot hold , | ! : \\ nor start with < or >` : undefined;

/** What is wrong with a name to look up, if anything, for a caller that has one outside a search. */
export const checkName = (name: string): string | undefined => {
  if (name.trim() === '') {
    return 'name: needs a value';
  }
  return name.includes('"') ? 'name: cannot hold "' : checkText('name')(name);
};

/** A name search by which the box completes `author:` and `organization:`. */
export type SuggestNames = (kind: 'author' | 'organization', prefix: string) => Promise<readonly string[]>;

/** What a search for publications may hold; a predicate in none of these is refused, never dropped. */
export const publicationPredicates = (suggest?: SuggestNames): PredicateDefinition[] => [
  { name: 'title', description: 'text in the title', negatable: false, validate: checkText('title') },
  {
    name: 'author',
    description: 'name of an author',
    validate: checkText('author'),
    values: suggest && ((prefix) => suggest('author', prefix)),
  },
  {
    name: 'organization',
    aliases: ['org'],
    description: "name of an author's institution",
    validate: checkText('organization'),
    values: suggest && ((prefix) => suggest('organization', prefix)),
  },
  { name: 'year', description: '2020, >2015, 2010..2020', validate: checkNumber('year') },
  { name: 'citations', description: '>100, 10..50', validate: checkNumber('citations') },
  { name: 'has', description: 'star', negatable: false, values: ['star'] },
];

export type PublicationSearch = {
  /** Absent when the search is in error, a source failed, or nothing can match. */
  query?: Query.Query<Publication.Publication>;
  /** What is wrong with the search as written; the rows of a search in error would not be its answer. */
  errors: string[];
  /** Which names could not be looked up as a source did not answer; the same search may work later. */
  failures: string[];
  /** Where the rows are fewer than those that match, as a name stood for more rows than are asked for. */
  cuts: string[];
  /** Why no row can match, where that is known before the works are asked for. */
  empty?: string;
};

export type PublicationSearchOptions = {
  projection: Pick<Projection.Projection, 'run'>;
  /** The ids of the starred objects, read only for `has:star`. */
  starredIds: readonly string[];
};

type Resolved = { authors: Person.Person[]; cut?: string; failure?: string };

type Part = { filter?: Filter.Any; error?: string; failure?: string; cut?: string; empty?: string };

const isPerson = Obj.instanceOf(Person.Person);
const isOrganization = Obj.instanceOf(Organization.Organization);

const refOf = (object: Obj.Unknown) => Ref.fromURI(Obj.getURI(object));

/** Reads up to `limit` rows, and says whether there are more, or why the source did not answer. */
const readRows = (projection: Pick<Projection.Projection, 'run'>, query: Query.Any, limit: number) =>
  projection.run(query.ast, { limit: limit + 1 }).pipe(
    Effect.map(({ objects, sources, errors }) => {
      const failed = sources.find(({ state }) => state !== 'ok');
      return {
        objects: objects.slice(0, limit),
        more: objects.length > limit || sources.some(({ truncated }) => truncated),
        failure:
          failed && `${failed.mount} (${failed.state})${errors[failed.mount] ? `: ${errors[failed.mount]}` : ''}`,
      };
    }),
    Effect.catch((error) => Effect.succeed({ objects: [], more: false, failure: error.message })),
  );

const byName = <T extends Type.AnyEntity>(type: T, property: string, text: string) =>
  // Searched in the one field, as a search of the type is cut where another field could hold the text.
  Query.select(Filter.type(Type.getURI(type), { [property]: Filter.text(text) })).orderBy(
    Order.property(property, 'asc'),
  );

const authorsNamed = (name: string) => byName(Person.Person, 'fullName', name);
const organizationsNamed = (name: string) => byName(Organization.Organization, 'name', name);

/** The authors whose first institution is one of `organizations`, which is all a row of an author shows. */
const authorsAt = (organizations: readonly Organization.Organization[]) =>
  Query.select(
    Filter.or(
      ...organizations.map((organization) => Filter.type(Person.Person, { organization: refOf(organization) })),
    ),
  ).orderBy(Order.property('fullName', 'asc'));

/** The authors an `author:` or `organization:` stands for. */
const resolveAuthors = (
  projection: Pick<Projection.Projection, 'run'>,
  { name, value }: SearchPredicate,
): Effect.Effect<Resolved> =>
  Effect.gen(function* () {
    const label = `${name}:${value}`;
    if (name === 'author') {
      const { objects, more, failure } = yield* readRows(projection, authorsNamed(value), MAX_AUTHORS);
      return {
        authors: objects.filter(isPerson),
        failure: failure && `${label}: authors not read: ${failure}`,
        cut: more ? `${label}: the first ${MAX_AUTHORS} authors by name` : undefined,
      };
    }

    const found = yield* readRows(projection, organizationsNamed(value), MAX_ORGANIZATIONS);
    const organizations = found.objects.filter(isOrganization);
    if (found.failure || organizations.length === 0) {
      return { authors: [], failure: found.failure && `${label}: institutions not read: ${found.failure}` };
    }
    const { objects, more, failure } = yield* readRows(projection, authorsAt(organizations), MAX_AUTHORS);
    const cuts = [
      found.more && `the first ${MAX_ORGANIZATIONS} institutions by name`,
      more && `their first ${MAX_AUTHORS} authors by name`,
    ].filter((cut) => cut !== false);
    return {
      authors: objects.filter(isPerson),
      failure: failure && `${label}: authors not read: ${failure}`,
      cut: cuts.length > 0 ? `${label}: ${cuts.join(', ')}` : undefined,
    };
  });

/** The works that any of `authors` wrote. */
const writtenBy = (authors: readonly Person.Person[]): Filter.Any =>
  Filter.or(
    ...authors.map((author) =>
      Filter.type(Type.getURI(Publication.Publication), {
        authors: Filter.contains(refOf(author).noInline().encode()),
      }),
    ),
  );

/** A filter on a whole number; the service has exclusive bounds alone, so an inclusive one moves by one. */
const numberFilter = (value: string, negated: boolean): Filter.Any | undefined => {
  const [, comparison, digits, from, to] = NUMBER.exec(value) ?? [];
  if (from !== undefined) {
    // Outside a range is one bound or the other, which is not one request.
    return negated ? undefined : Filter.and(Filter.gt(Number(from) - 1), Filter.lt(Number(to) + 1));
  }
  const operand = Number(digits);
  switch (comparison) {
    case '>':
      return negated ? Filter.lt(operand + 1) : Filter.gt(operand);
    case '>=':
      return negated ? Filter.lt(operand) : Filter.gt(operand - 1);
    case '<':
      return negated ? Filter.gt(operand - 1) : Filter.lt(operand);
    case '<=':
      return negated ? Filter.gt(operand) : Filter.lt(operand + 1);
    default:
      return negated ? Filter.neq(operand) : Filter.eq(operand);
  }
};

const titleFilter = (text: string): Filter.Any =>
  Filter.type(Type.getURI(Publication.Publication), { title: Filter.text(text) });

const compilePredicate = (
  predicate: SearchPredicate,
  { projection, starredIds }: PublicationSearchOptions,
): Effect.Effect<Part> =>
  Effect.gen(function* () {
    const { name, value, negated } = predicate;
    const label = `${negated ? '-' : ''}${name}:${value}`;
    switch (name) {
      case 'title':
        return negated ? { error: `${label}: cannot be excluded` } : { filter: titleFilter(value) };
      case 'year':
      case 'citations': {
        const filter = numberFilter(value, negated);
        return filter
          ? { filter: Filter.type(Type.getURI(Publication.Publication), { [name]: filter }) }
          : { error: `${label}: a range cannot be excluded` };
      }
      case 'has':
        if (value !== 'star' || negated) {
          return { error: `${label}: is not supported` };
        }
        // The stars live in the space's tag index, so they reach the service as a list of ids.
        return starredIds.length === 0
          ? { empty: 'has:star: nothing is starred' }
          : { filter: Filter.id(...starredIds.filter(Obj.ID.isValid)) };
      case 'author':
      case 'organization': {
        const { authors, cut, failure } = yield* resolveAuthors(projection, predicate);
        if (failure) {
          return { failure };
        }
        if (negated) {
          // Excluding some of the authors would show works of the others, which fail the search.
          return cut
            ? { error: `${label}: stands for too many authors to exclude` }
            : authors.length === 0
              ? {}
              : { filter: Filter.not(writtenBy(authors)) };
        }
        return authors.length === 0 ? { empty: `${label}: no author found` } : { filter: writtenBy(authors), cut };
      }
      default:
        return { error: `${label}: is not supported` };
    }
  });

/**
 * Turns a parsed search into one query for works, the most cited first. A name is first looked up, as the service
 * filters works by the ids of their authors. Every word and predicate holds: one that cannot be asked is an error,
 * and there is then no query, as its rows would be those of another search.
 */
export const compilePublications = (
  parsed: ParsedSearch,
  options: PublicationSearchOptions,
): Effect.Effect<PublicationSearch> =>
  Effect.gen(function* () {
    const errors = parsed.errors.map(({ message }) => message);
    const words: Part[] = parsed.text.map((text) => {
      const problem = checkText(`"${text}"`)(text);
      return problem ? { error: problem } : { filter: titleFilter(text) };
    });
    // Nothing is looked up for a search that is in error already.
    const parts =
      errors.length > 0
        ? words
        : [
            ...words,
            ...(yield* Effect.forEach(parsed.predicates, (predicate) => compilePredicate(predicate, options))),
          ];
    errors.push(...parts.flatMap(({ error }) => (error ? [error] : [])));
    const cuts = parts.flatMap(({ cut }) => (cut ? [cut] : []));
    const failures = parts.flatMap(({ failure }) => (failure ? [failure] : []));
    if (errors.length > 0 || failures.length > 0) {
      return { errors, failures, cuts: [] };
    }
    const empty = parts.find((part) => part.empty)?.empty;
    if (empty) {
      return { errors, failures, cuts: [], empty };
    }

    const filtered = parts.reduce(
      (query, { filter }) => (filter ? query.select(filter) : query),
      Query.select(Filter.type(Publication.Publication)),
    );
    return { query: filtered.orderBy(Order.property('citations', 'desc')), errors, failures, cuts };
  });

/** The names that hold `prefix`, for the box to offer. */
export const suggestNames = (
  projection: Pick<Projection.Projection, 'run'>,
  kind: 'author' | 'organization',
  prefix: string,
): Effect.Effect<string[]> =>
  Effect.gen(function* () {
    if (RESERVED.test(prefix)) {
      return [];
    }
    const query = kind === 'author' ? authorsNamed(prefix) : organizationsNamed(prefix);
    const { objects } = yield* readRows(projection, query, SUGGESTIONS);
    const names = objects.map((object) =>
      isPerson(object) ? object.fullName : isOrganization(object) ? object.name : undefined,
    );
    return [...new Set(names.filter((name) => name !== undefined))];
  });
