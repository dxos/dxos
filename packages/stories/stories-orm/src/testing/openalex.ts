//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';
import type * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { Filter, Obj, Query, Ref } from '@dxos/echo';
import { HttpAdapter, OpenAlex, type SourceAdapter } from '@dxos/echo-orm';
import { type OpenAlexSize, makeOpenAlexService, openAlexMount } from '@dxos/echo-orm/testing';
import { type Organization, Person } from '@dxos/types';

import { openIds } from './sources.ts';

const BASE_URL = 'https://api.openalex.org';

/** `fixture` answers in the page and uses no network; `live` is the public service, asked without an API key. */
export type OpenAlexSource = 'fixture' | 'live';

export type OpenAlexConnection = {
  /** By `Mount.source`. */
  adapters: Record<string, SourceAdapter.SourceAdapter>;
  /** Our own database, for the id store. */
  ids: SqlClient.SqlClient;
};

/** Connects to OpenAlex, or to a service in the page that holds `size` rows and takes the same requests. */
export const openAlex = (
  source: OpenAlexSource,
  size: Omit<OpenAlexSize, 'works'>,
): Effect.Effect<OpenAlexConnection, SqlError.SqlError, Scope.Scope> =>
  Effect.gen(function* () {
    // The lambda keeps the browser's `fetch` bound to the window.
    const fetchRequest =
      source === 'live' ? (request: Request) => fetch(request) : makeOpenAlexService({ ...size, works: 0 }).fetch;
    const adapter = HttpAdapter.make({ baseUrl: BASE_URL, profile: OpenAlex.profile, fetch: fetchRequest });
    return { adapters: { [openAlexMount.source]: adapter }, ids: yield* openIds };
  });

/** The authors whose first institution is `organization`; the adapter filters by a ref, but follows none back. */
export const authorsOf = (organization: Organization.Organization): Query.Query<Person.Person> =>
  Query.select(Filter.type(Person.Person, { organization: Ref.fromURI(Obj.getURI(organization)) }));
