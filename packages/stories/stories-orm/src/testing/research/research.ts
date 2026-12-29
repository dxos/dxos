//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Database, Filter, Obj, Query, Ref, Type } from '@dxos/echo';
import { BaseError } from '@dxos/errors';
import { DXN, EFK } from '@dxos/keys';
import * as Publication from '@dxos/plugin-openalex/Publication';
import { Organization, Person } from '@dxos/types';
import { trim } from '@dxos/util';

import { parseSearch } from '../../components/PredicateSearch/parser.ts';
import {
  MAX_AUTHORS,
  MAX_ORGANIZATIONS,
  checkName,
  compilePublications,
  publicationPredicates,
} from '../../search/index.ts';
import { type OpenAlexMounted } from './openalex.ts';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

/** Each author of a publication is a request of its own to the service. */
const MAX_LISTED_AUTHORS = 10;

const CONCURRENCY = 5;

/** A search that has no answer as written; the message says what to correct. */
export class InvalidSearchError extends BaseError.extend('INVALID_SEARCH', 'Invalid search') {}

/** OpenAlex did not answer, so an empty result would read as "nothing found". */
export class SourceUnavailableError extends BaseError.extend('SOURCE_UNAVAILABLE', 'OpenAlex did not answer') {}

/** The service limits how often it is asked, so a model that repeats the call at once makes it worse. */
const toUnavailable = (cause: { message: string }) =>
  new SourceUnavailableError({
    message: `OpenAlex did not answer: ${cause.message}. Do not retry at once; tell the user.`,
    cause,
  });

const Uri = Schema.String.annotate({ description: 'The address of the object, to pass to other tools.' });

const Limit = Schema.Number.annotate({
  description: `The most results to return: ${DEFAULT_LIMIT} by default, at most ${MAX_LIMIT}.`,
}).pipe(Schema.optional);

const Truncated = Schema.Boolean.annotate({ description: 'True when there are more matches than these.' });

const Notes = Schema.Array(Schema.String).annotate({
  description: 'Why the result is incomplete or empty; tell the user what they say.',
});

const PublicationSummary = Schema.Struct({
  uri: Uri,
  title: Schema.String,
  year: Schema.Number,
  citations: Schema.Number,
  pdf: Schema.String.pipe(Schema.optional),
});

const Author = Schema.Struct({
  uri: Uri,
  name: Schema.String,
  institution: Schema.String.annotate({ description: 'The first of the latest known institutions.' }).pipe(
    Schema.optional,
  ),
});

export const SearchPublications = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.searchPublications'),
    name: 'Search publications',
    description: trim`
      Finds scholarly publications in OpenAlex, the most cited first.
      The query holds words and predicates, all of which must match, e.g. "protein folding year:>=2020 citations:>100".
      Returns no authors: call getPublication for those.
    `,
    icon: 'ph--books--regular',
  },
  input: Schema.Struct({
    query: Schema.String.annotate({
      description: trim`
        Words to find in the title, and any of title: author: organization: year: citations:.
        Put a value with spaces in double quotes, e.g. author:"John Jumper".
      `,
    }),
    limit: Limit,
  }),
  output: Schema.Struct({
    publications: Schema.Array(PublicationSummary),
    truncated: Truncated,
    notes: Notes,
  }),
  services: [Database.Service],
});

export const FindAuthors = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.findAuthors'),
    name: 'Find authors',
    description: trim`
      Finds authors in OpenAlex by name, with the institution of each.
      Use it to check how a name is written, or which of several people is meant, before an author: search.
    `,
    icon: 'ph--user--regular',
  },
  input: Schema.Struct({
    name: Schema.String.annotate({ description: 'All or part of the name.' }),
    limit: Limit,
  }),
  output: Schema.Struct({ authors: Schema.Array(Author), truncated: Truncated }),
  services: [Database.Service],
});

export const FindInstitutions = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.findInstitutions'),
    name: 'Find institutions',
    description: trim`
      Finds universities, companies and other institutions in OpenAlex by name.
      Use it to check how a name is written before an organization: search.
    `,
    icon: 'ph--building-office--regular',
  },
  input: Schema.Struct({
    name: Schema.String.annotate({ description: 'All or part of the name.' }),
    limit: Limit,
  }),
  output: Schema.Struct({
    institutions: Schema.Array(
      Schema.Struct({ uri: Uri, name: Schema.String, website: Schema.String.pipe(Schema.optional) }),
    ),
    truncated: Truncated,
  }),
  services: [Database.Service],
});

export const GetPublication = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.getPublication'),
    name: 'Get publication',
    description: trim`
      Reads one publication with its authors and their institutions.
      Use it to say who wrote a publication that searchPublications found.
    `,
    icon: 'ph--book-open--regular',
  },
  input: Schema.Struct({
    work: Ref.Ref(Publication.Publication).annotate({
      description: 'The uri of a publication, exactly as searchPublications gave it.',
    }),
  }),
  output: Schema.Struct({
    ...PublicationSummary.fields,
    authors: Schema.Array(Author).annotate({ description: `The first ${MAX_LISTED_AUTHORS} authors.` }),
    authorCount: Schema.Number,
    notes: Notes,
  }),
  services: [Database.Service],
});

/** Handlers over the mount that `opening` gives, which a call made while it still opens waits for. */
export const makeResearchHandlers = (
  opening: Effect.Effect<OpenAlexMounted, Error>,
): OperationHandlerSet.OperationHandlerSet => {
  /** The mount, for a call from the space that holds it; another space has none of its rows. */
  const getMount = Effect.gen(function* () {
    const { db } = yield* Database.Service;
    const mount = yield* opening.pipe(Effect.mapError(SourceUnavailableError.wrap()));
    if (db.spaceId !== mount.spaceId) {
      return yield* Effect.fail(new SourceUnavailableError({ message: 'OpenAlex is not mounted into this space' }));
    }
    return mount;
  });

  const findByName = Effect.fnUntraced(function* (
    mount: OpenAlexMounted,
    type: typeof Person.Person | typeof Organization.Organization,
    property: string,
    name: string,
    limit?: number,
  ) {
    const problem = checkName(name);
    if (problem) {
      return yield* Effect.fail(new InvalidSearchError({ message: problem }));
    }
    return yield* readPage(
      mount,
      Query.select(Filter.type(Type.getURI(type), { [property]: Filter.text(name) })),
      limit,
    );
  });

  return OperationHandlerSet.make(
    SearchPublications.pipe(
      Operation.withHandler(
        Effect.fnUntraced(function* ({ query: text, limit }) {
          const mount = yield* getMount;
          const { query, errors, failures, cuts, empty } = yield* compilePublications(parseSearch(text, PREDICATES), {
            projection: mount.projection,
            starredIds: [],
          });
          if (errors.length > 0) {
            return yield* Effect.fail(new InvalidSearchError({ message: `${errors.join('; ')}. ${PREDICATE_HINT}` }));
          }
          if (failures.length > 0) {
            return yield* Effect.fail(toUnavailable({ message: failures.join('; ') }));
          }
          if (!query) {
            return { publications: [], truncated: false, notes: empty ? [empty] : [] };
          }
          const { objects, more, unfit } = yield* readPage(mount, query, limit);
          const publications = objects.filter(Obj.instanceOf(Publication.Publication)).map(describeWork);
          return {
            publications,
            truncated: more || unfit > 0 || cuts.length > 0,
            notes: [
              ...(more ? [`Only the ${publications.length + unfit} most cited matches were asked for`] : []),
              ...(unfit > 0 ? [`${unfit} matches could not be read, and are left out`] : []),
              ...cuts.map((cut) => `Searched only ${cut}`),
            ],
          };
        }),
      ),
    ),
    FindAuthors.pipe(
      Operation.withHandler(
        Effect.fnUntraced(function* ({ name, limit }) {
          const mount = yield* getMount;
          const { objects, more, unfit } = yield* findByName(mount, Person.Person, 'fullName', name, limit);
          return {
            authors: yield* describeAuthors(mount, objects.filter(Obj.instanceOf(Person.Person))),
            truncated: more || unfit > 0,
          };
        }),
      ),
    ),
    FindInstitutions.pipe(
      Operation.withHandler(
        Effect.fnUntraced(function* ({ name, limit }) {
          const mount = yield* getMount;
          const { objects, more, unfit } = yield* findByName(mount, Organization.Organization, 'name', name, limit);
          return {
            institutions: objects.filter(Obj.instanceOf(Organization.Organization)).map((organization) => ({
              uri: Obj.getURI(organization),
              name: organization.name ?? '',
              website: organization.website,
            })),
            truncated: more || unfit > 0,
          };
        }),
      ),
    ),
    GetPublication.pipe(
      Operation.withHandler(
        Effect.fnUntraced(function* ({ work: ref }) {
          const mount = yield* getMount;
          const work = yield* loadRow(mount, ref);
          if (!Obj.instanceOf(Publication.Publication, work)) {
            return yield* Effect.fail(
              new InvalidSearchError({
                message: `No publication can be read at ${ref.uri}. Pass a uri as it was given`,
              }),
            );
          }
          const refs = work.authors ?? [];
          const rows = yield* Effect.forEach(refs.slice(0, MAX_LISTED_AUTHORS), (author) => loadRow(mount, author), {
            concurrency: CONCURRENCY,
          });
          return {
            ...describeWork(work),
            authors: yield* describeAuthors(mount, rows.filter(Obj.instanceOf(Person.Person))),
            authorCount: refs.length,
            notes: rows.flatMap((row, index) =>
              Obj.instanceOf(Person.Person, row) ? [] : [`Author ${index + 1} of ${refs.length} could not be read`],
            ),
          };
        }),
      ),
    ),
  );
};

const SKILL_KEY = 'com.example.skill.research';

const make = () =>
  Skill.make({
    key: SKILL_KEY,
    name: 'Research',
    description: 'Answers questions about scholarly publications, their authors and institutions from OpenAlex.',
    tools: Skill.toolDefinitions({
      operations: [SearchPublications, FindAuthors, FindInstitutions, GetPublication],
    }),
    instructions: Template.make({
      source: trim`
        {{! Research }}

        You answer questions about research from OpenAlex, a database of scholarly publications.
        Take every title, year, name and citation count from a tool result, never from memory.

        ## Searching for publications

        The query of the publication search is a list of words and predicates. All of them must match.

        - word: found in the title. Abstracts are not searched, so use few, specific words.
        - title:word or title:"several words": the title has all of these words. An exact phrase cannot be searched for.
        - author:"Jane Smith": written by an author whose name has all of these words.
        - organization:"University of Oslo": written by an author whose first institution has all of these words in its
          name.
        - year:2020, year:>=2020, year:<2020, year:2015..2020: the year of publication.
        - citations:>100, citations:10..50: how often it is cited.
        - A minus excludes, as in -author:"Jane Smith" or -year:2020. A title, a word, a range, or a name that stands for
          too many people cannot be excluded.

        A value cannot hold the characters , | ! : \\ nor start with < or >, other than the bounds of a number.
        There is no OR: search once for each alternative.
        Example: protein folding organization:deepmind year:>=2020

        Results come the most cited first, so the first result is the most cited match.
        If a search is refused as invalid, the error says what to correct. Correct the query and search again.
        If OpenAlex did not answer, the query is not at fault. Do not retry at once; tell the user what happened.

        ## Incomplete results

        When truncated is true there are more matches than those returned, and notes say why.

        - A limit was reached: the results are still the most cited ones. Narrow the search or raise the limit.
        - A name stood for too many people: author: stands for at most ${MAX_AUTHORS} authors, and organization: for at
          most ${MAX_ORGANIZATIONS} institutions and ${MAX_AUTHORS} of their authors, so important publications can be
          missing. For a large institution, search by topic and year without organization:, then read the most cited
          publications to see where their authors work.
        - Some matches could not be read: they are missing from the results, and no other search shows them.

        Tell the user when an answer rests on an incomplete result.

        ## Authors

        The publication search does not return authors. To say who wrote a publication, read it by its uri.
        When a name may be spelled in several ways or belong to several people, find the author or institution first.

        ## Addresses

        A uri that a tool returned, such as echo-fk:SPACE:openalex:ID, is passed to another tool exactly as received.
        Copy all of it. Never rewrite it, shorten it, or make one up: a uri that is altered cannot be read.

        ## Answering

        Answer in plain text, with the title, year and citation count of each publication you name.
        Do not show uris, and do not write object links.
      `,
    }),
  });

export const ResearchSkill: Skill.Definition = {
  key: SKILL_KEY,
  make,
};

/** Stars belong to a user of the space, so `has:star` means nothing to the assistant. */
const PREDICATES = publicationPredicates().filter(({ name }) => name !== 'has');

const PREDICATE_HINT = `The predicates are ${PREDICATES.map(({ name }) => `${name}:`).join(', ')}`;

/** Reads the first rows of a query of the space, and says whether there are more, and how many do not fit their type. */
const readPage = (
  { mounted }: OpenAlexMounted,
  query: Query.Query<Obj.Unknown>,
  limit = DEFAULT_LIMIT,
): Effect.Effect<{ objects: Obj.Unknown[]; more: boolean; unfit: number }, SourceUnavailableError> =>
  Effect.gen(function* () {
    const { objects, next, sources, errors, unfit } = yield* mounted
      .runPage(query, { limit: Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT) })
      .pipe(Effect.mapError(toUnavailable));
    const failed = sources.find(({ state }) => state !== 'ok');
    if (failed) {
      return yield* Effect.fail(
        toUnavailable({ message: `${failed.state}: ${errors[failed.mount] ?? 'no reason given'}` }),
      );
    }
    return { objects, more: next !== undefined || sources.some(({ truncated }) => truncated), unfit };
  });

/**
 * The row a ref names, or undefined when there is none that fits its type. Asks the projection, as a ref that is loaded
 * through the space does not say whether the source refused.
 */
const loadRow = (
  { projection }: OpenAlexMounted,
  ref: Ref.Unknown,
): Effect.Effect<Obj.Unknown | undefined, SourceUnavailableError> => {
  const address = EFK.tryParse(ref.uri);
  const cached = address && projection.cachedByAddress(address);
  return !address || cached
    ? Effect.succeed(cached)
    : projection.loadByAddress(address).pipe(Effect.mapError(toUnavailable));
};

const describeWork = (work: Publication.Publication) => ({
  uri: Obj.getURI(work),
  title: work.title,
  year: work.year,
  citations: work.citations,
  pdf: work.pdf,
});

/** Names the institution of each author, which a row of an author holds as a ref alone; one that cannot be read has none. */
const describeAuthors = Effect.fnUntraced(function* (mount: OpenAlexMounted, authors: readonly Person.Person[]) {
  const refs = new Map(authors.flatMap(({ organization }) => (organization ? [[organization.uri, organization]] : [])));
  const names = new Map(
    yield* Effect.forEach(
      refs,
      ([uri, ref]) =>
        loadRow(mount, ref).pipe(
          Effect.map((row) => [uri, Obj.instanceOf(Organization.Organization, row) ? row.name : undefined] as const),
        ),
      { concurrency: CONCURRENCY },
    ),
  );
  return authors.map((author) => ({
    uri: Obj.getURI(author),
    name: author.fullName ?? '',
    institution: author.organization && names.get(author.organization.uri),
  }));
});
