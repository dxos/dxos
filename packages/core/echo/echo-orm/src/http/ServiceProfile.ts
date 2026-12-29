//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Effect from 'effect/Effect';
import type * as Result from 'effect/Result';

import type * as SourceAdapter from '../SourceAdapter.ts';

/** A value a filter compares against. */
export type Scalar = string | number | boolean;

/** One predicate, under the parameter name the service knows the field by. */
export type HttpFilter = {
  param: string;
  /** `prefix` finds the values with a word that starts with a word of the text, and `search` those with its words. */
  op: 'eq' | 'neq' | 'in' | 'gt' | 'gte' | 'lt' | 'lte' | 'search' | 'prefix';
  values: readonly Scalar[];
  /** Every value of the field is an integer, so an inclusive bound can be sent as an exclusive one. */
  integer?: boolean;
};

/** One sort key, under the service's parameter name; earlier keys take precedence. */
export type HttpOrder = { param: string; direction: 'asc' | 'desc' };

/** Where a page starts: the first page, a cursor of the service, or a page number. */
export type HttpPage = { kind: 'first' } | { kind: 'cursor'; cursor: string } | { kind: 'number'; page: number };

/** One list request, in no service's own syntax. */
export type HttpPlan = {
  collection: string;
  select: readonly string[];
  filters: readonly HttpFilter[];
  order: readonly HttpOrder[];
  page: HttpPage;
  pageSize: number;
};

/** One page of an answer, with its records as the service wrote them. */
export type HttpRecords = {
  records: readonly Record<string, unknown>[];
  /** Absent on the last page. */
  cursor?: string;
  total?: number;
  /** Records that match remain, and the service does not give them. */
  cut?: boolean;
};

/** Every name a service takes, in `select` or as a filter or sort. */
export type ValidNames = { of: 'select' | 'filter'; names: readonly string[] };

/** How one web service spells requests and responses. */
export type ServiceProfile = {
  name: string;
  /** The filter that takes the keys of the records themselves. */
  keyParam: string;
  /** The query parameter that holds the API key. */
  keyName: string;
  maxPageSize: number;
  /** The most values one `in` filter holds. */
  maxKeys: number;
  /** The most values an `in` filter on `param` of `collection` holds, where that is not `maxKeys`. */
  maxValues?: (collection: string, param: string) => number | undefined;
  /** The most records that page numbers reach. */
  maxOffset: number;
  /** The service has `gte` and `lte` of its own, so a bound on a decimal or a date is sent as it is. */
  inclusiveBounds?: boolean;
  /** Fails for a filter the service cannot spell. */
  request(baseUrl: string, plan: HttpPlan, key?: string): Result.Result<Request, SourceAdapter.UnsupportedQueryError>;
  /** The record at `id`'s own address; the caller must not pass `''`, `'.'` or `'..'`, which address something else. */
  requestOne(baseUrl: string, collection: string, id: string, select: readonly string[], key?: string): Request;
  /** Reads the answer to `request`; `limited` when the service refused for rate or budget. */
  response(response: Response, request: Request): Effect.Effect<HttpRecords | 'limited', SourceAdapter.SourceError>;
  /** Reads the names the service takes out of its refusal of another; undefined when `refusal` lists none. */
  validNames(refusal: string): ValidNames | undefined;
};
