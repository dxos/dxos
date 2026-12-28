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
import { Work } from '@dxos/echo-orm/testing';
import { BaseError } from '@dxos/errors';
import { DXN } from '@dxos/keys';
import {
  MAX_AUTHORS,
  MAX_ORGANIZATIONS,
  compilePublications,
  parseSearch,
  publicationPredicates,
} from '@dxos/stories-orm/testing';
import { Organization, Person } from '@dxos/types';
import { trim } from '@dxos/util';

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

const Uri = Schema.String.annotate({ description: 'The address of the object, to pass to other tools.' });

const Limit = Schema.Number.annotate({
  description: `The most results to return: ${DEFAULT_LIMIT} by default, at most ${MAX_LIMIT}.`,
}).pipe(Schema.optional);

const Truncated = Schema.Boolean.annotate({ description: 'True when there are more matches than these.' });

const Publication = Schema.Struct({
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
    publications: Schema.Array(Publication),
    truncated: Truncated,
    notes: Schema.Array(Schema.String).annotate({
      description: 'Why the result is incomplete or empty; tell the user what they say.',
    }),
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
    work: Ref.Ref(Work).annotate({ description: 'The uri of a publication, exactly as searchPublications gave it.' }),
  }),
  output: Schema.Struct({
    ...Publication.fields,
    authors: Schema.Array(Author).annotate({ description: `The first ${MAX_LISTED_AUTHORS} authors.` }),
    authorCount: Schema.Number,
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
    type: typeof Person.Person | typeof Organization.Organization,
    property: string,
    name: string,
    limit?: number,
  ) {
    // A predicate that takes a name refuses the characters which the service cannot search for.
    const { errors } = parseSearch(`author:"${name}"`, PREDICATES);
    if (errors.length > 0) {
      return yield* Effect.fail(
        new InvalidSearchError({ message: errors.map(({ message }) => message.replace(/^author/, 'name')).join('; ') }),
      );
    }
    const mount = yield* getMount;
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
          const { query, errors, cuts, empty } = yield* compilePublications(parseSearch(text, PREDICATES), {
            projection: mount.projection,
            starredIds: [],
          });
          if (errors.length > 0) {
            return yield* Effect.fail(new InvalidSearchError({ message: `${errors.join('; ')}. ${PREDICATE_HINT}` }));
          }
          if (!query) {
            return { publications: [], truncated: false, notes: empty ? [empty] : [] };
          }
          const { objects, more } = yield* readPage(mount, query, limit);
          const publications = objects.filter(Obj.instanceOf(Work)).map(describeWork);
          return {
            publications,
            truncated: more || cuts.length > 0,
            notes: [
              ...(more ? [`Only the ${publications.length} most cited matches are listed`] : []),
              ...cuts.map((cut) => `Searched only ${cut}`),
            ],
          };
        }),
      ),
    ),
    FindAuthors.pipe(
      Operation.withHandler(
        Effect.fnUntraced(function* ({ name, limit }) {
          const { objects, more } = yield* findByName(Person.Person, 'fullName', name, limit);
          return { authors: yield* describeAuthors(objects.filter(Obj.instanceOf(Person.Person))), truncated: more };
        }),
      ),
    ),
    FindInstitutions.pipe(
      Operation.withHandler(
        Effect.fnUntraced(function* ({ name, limit }) {
          const { objects, more } = yield* findByName(Organization.Organization, 'name', name, limit);
          return {
            institutions: objects.filter(Obj.instanceOf(Organization.Organization)).map((organization) => ({
              uri: Obj.getURI(organization),
              name: organization.name ?? '',
              website: organization.website,
            })),
            truncated: more,
          };
        }),
      ),
    ),
    GetPublication.pipe(
      Operation.withHandler(
        Effect.fnUntraced(function* ({ work: ref }) {
          yield* getMount;
          const work = yield* Database.load(ref);
          if (!Obj.instanceOf(Work, work)) {
            return yield* Effect.fail(new InvalidSearchError({ message: `${ref.uri} is not a publication` }));
          }
          const refs = work.authors ?? [];
          const authors = yield* Effect.forEach(refs.slice(0, MAX_LISTED_AUTHORS), (author) => Database.load(author), {
            concurrency: CONCURRENCY,
          });
          return { ...describeWork(work), authors: yield* describeAuthors(authors), authorCount: refs.length };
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

        - word or "exact phrase": found in the title. Abstracts are not searched, so use few, specific words.
        - title:word or title:"exact phrase": the same as a word.
        - author:"Jane Smith": written by an author whose name holds this.
        - organization:"University of Oslo": written by an author whose first institution has this in its name.
        - year:2020, year:>=2020, year:<2020, year:2015..2020: the year of publication.
        - citations:>100, citations:10..50: how often it is cited.
        - A minus excludes, as in -author:"Jane Smith" or -year:2020. A title, a word or a range cannot be excluded.

        A value cannot hold the characters , | ! : \\ nor start with < or >, other than the bounds of a number.
        There is no OR: search once for each alternative.
        Example: "protein folding" organization:deepmind year:>=2020

        Results come the most cited first, so the first result is the most cited match.
        If a search is refused, the error says what to correct. Correct the query and search again.

        ## Incomplete results

        When truncated is true there are more matches than those returned, and notes say why.

        - A limit was reached: the results are still the most cited ones. Narrow the search or raise the limit.
        - A name stood for too many people: author: stands for at most ${MAX_AUTHORS} authors, and organization: for at
          most ${MAX_ORGANIZATIONS} institutions and ${MAX_AUTHORS} of their authors, so important publications can be
          missing. For a large institution, search by topic and year without organization:, then read the most cited
          publications to see where their authors work.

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

/** Reads the first rows of a query of the space, and says whether there are more. */
const readPage = (
  { mounted }: OpenAlexMounted,
  query: Query.Query<Obj.Unknown>,
  limit = DEFAULT_LIMIT,
): Effect.Effect<{ objects: Obj.Unknown[]; more: boolean }, SourceUnavailableError> =>
  Effect.gen(function* () {
    const { objects, next, sources, errors } = yield* mounted
      .runPage(query, { limit: Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT) })
      .pipe(Effect.mapError(SourceUnavailableError.wrap()));
    const failed = sources.find(({ state }) => state !== 'ok');
    if (failed) {
      return yield* Effect.fail(
        new SourceUnavailableError({
          message: `OpenAlex did not answer (${failed.state}): ${errors[failed.mount] ?? 'no reason given'}`,
        }),
      );
    }
    return { objects, more: next !== undefined || sources.some(({ truncated }) => truncated) };
  });

const describeWork = (work: Work) => ({
  uri: Obj.getURI(work),
  title: work.title,
  year: work.year,
  citations: work.citations,
  pdf: work.pdf,
});

/** Names the institution of each author, which a row of an author holds as a ref alone. */
const describeAuthors = Effect.fnUntraced(function* (authors: readonly Person.Person[]) {
  const refs = new Map(authors.flatMap(({ organization }) => (organization ? [[organization.uri, organization]] : [])));
  const names = new Map(
    yield* Effect.forEach(
      refs,
      ([uri, ref]) => Database.load(ref).pipe(Effect.map(({ name }) => [uri, name] as const)),
      { concurrency: CONCURRENCY },
    ),
  );
  return authors.map((author) => ({
    uri: Obj.getURI(author),
    name: author.fullName ?? '',
    institution: author.organization && names.get(author.organization.uri),
  }));
});
