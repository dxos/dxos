//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import type * as Scope from 'effect/Scope';
import type * as SqlError from 'effect/sql/SqlError';

import { Filter, Obj, Order, Query, Ref, Type } from '@dxos/echo';
import { type OpenAlexSize, makeOpenAlexService } from '@dxos/echo-orm/testing';
import * as OpenAlexMount from '@dxos/plugin-openalex/OpenAlexMount';
import * as Publication from '@dxos/plugin-openalex/Publication';
import { type Organization, Person } from '@dxos/types';

/**
 * Connects to the public OpenAlex, with `key` when the caller has one; or, given a `fixture`, to a service in the page
 * that holds so many rows, takes the same requests and uses no network.
 */
export const openAlex = (
  fixture?: OpenAlexSize,
  key?: string,
): Effect.Effect<OpenAlexMount.Connection, SqlError.SqlError, Scope.Scope> =>
  OpenAlexMount.connect(fixture ? { fetch: makeOpenAlexService(fixture).fetch } : { key });

/** The authors whose first institution is `organization`; the adapter filters by a ref, but follows none back. */
export const authorsOf = (organization: Organization.Organization): Query.Query<Person.Person> =>
  Query.select(Filter.type(Person.Person, { organization: Ref.fromURI(Obj.getURI(organization)) }));

/** The works that any of `authors` wrote, the most cited first; a work names its authors, not their institution. */
export const worksOf = (authors: readonly Person.Person[]): Query.Query<Publication.Publication> =>
  Query.select(Filter.type(Publication.Publication))
    .select(
      Filter.or(
        ...authors.map((author) =>
          Filter.type(Type.getURI(Publication.Publication), {
            authors: Filter.contains(Ref.fromURI(Obj.getURI(author)).noInline().encode()),
          }),
        ),
      ),
    )
    .orderBy(Order.property('citations', 'desc'));
