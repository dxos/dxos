//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';
import type * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { Filter, Obj, Order, Query, Ref, Type } from '@dxos/echo';
import { HttpAdapter, OpenAlex, type SourceAdapter } from '@dxos/echo-orm';
import { type OpenAlexSize, Work, makeOpenAlexService, openAlexMount } from '@dxos/echo-orm/testing';
import { type Organization, Person } from '@dxos/types';

import { openIds } from './sources.ts';

const BASE_URL = 'https://api.openalex.org';

export type OpenAlexConnection = {
  /** By `Mount.source`. */
  adapters: Record<string, SourceAdapter.SourceAdapter>;
  /** Our own database, for the id store. */
  ids: SqlClient.SqlClient;
};

/**
 * Connects to the public OpenAlex, with `key` when the caller has one; or, given a `fixture`, to a service in the page
 * that holds so many rows, takes the same requests and uses no network.
 */
export const openAlex = (
  fixture?: OpenAlexSize,
  key?: string,
): Effect.Effect<OpenAlexConnection, SqlError.SqlError, Scope.Scope> =>
  Effect.gen(function* () {
    // The lambda keeps the browser's `fetch` bound to the window.
    const fetchRequest = fixture ? makeOpenAlexService(fixture).fetch : (request: Request) => fetch(request);
    const adapter = HttpAdapter.make({
      baseUrl: BASE_URL,
      profile: OpenAlex.profile,
      fetch: fetchRequest,
      // The fixture service is keyless, so a key is sent to the public service alone.
      ...(fixture || !key ? {} : { key }),
    });
    return { adapters: { [openAlexMount.source]: adapter }, ids: yield* openIds };
  });

/** The authors whose first institution is `organization`; the adapter filters by a ref, but follows none back. */
export const authorsOf = (organization: Organization.Organization): Query.Query<Person.Person> =>
  Query.select(Filter.type(Person.Person, { organization: Ref.fromURI(Obj.getURI(organization)) }));

/** The works that any of `authors` wrote, the most cited first; a work names its authors, not their institution. */
export const worksOf = (authors: readonly Person.Person[]): Query.Query<Work> =>
  Query.select(Filter.type(Work))
    .select(
      Filter.or(
        ...authors.map((author) =>
          Filter.type(Type.getURI(Work), {
            authors: Filter.contains(Ref.fromURI(Obj.getURI(author)).noInline().encode()),
          }),
        ),
      ),
    )
    .orderBy(Order.property('citations', 'desc'));
