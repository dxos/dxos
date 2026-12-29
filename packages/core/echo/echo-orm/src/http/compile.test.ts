//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import { test } from 'vitest';

import { DXN, Filter, Order, Query, Ref, Type } from '@dxos/echo';
import { EID, EntityId, SpaceId } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

import type * as Mount from '../Mount.ts';
import * as RowId from '../RowId.ts';
import * as SourceAdapter from '../SourceAdapter.ts';
import { compile } from './compile.ts';
import { profile } from './openalex.ts';

class Work extends Type.makeObject<Work>(DXN.make('com.example.type.work', '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    year: Schema.Number,
    published: Schema.String,
    updated: Schema.String,
    topic: Schema.String,
    open: Schema.Boolean,
    raw: Schema.Any,
    authors: Schema.Array(Ref.Ref(Person.Person)),
  }),
) {}

const mappedType = (type: Type.AnyEntity) => ({
  typename: Type.getTypename(type),
  version: Type.getVersion(type),
  writable: false,
});

const idOf = (letter: string): Mount.IdStrategy => ({
  kind: 'integer',
  columns: ['id'],
  strip: `https://openalex.org/${letter}`,
});

const organizations: Mount.TypeMapping = {
  ...mappedType(Organization.Organization),
  table: 'institutions',
  id: idOf('I'),
  fields: [
    {
      kind: 'column',
      field: 'name',
      column: 'display_name',
      filter: 'display_name',
      search: 'display_name.search',
      sort: 'display_name',
    },
    { kind: 'column', field: 'website', column: 'homepage_url' },
    { kind: 'column', field: 'description', column: 'about', filter: 'about', search: 'about.search' },
    {
      kind: 'enum',
      field: 'status',
      column: 'type',
      values: ['prospect', 'qualified', 'active', 'commit', 'reject'],
      filter: 'type',
    },
    { kind: 'const', field: 'image', value: 'https://example.com/logo.png' },
  ],
};

const people: Mount.TypeMapping = {
  ...mappedType(Person.Person),
  table: 'authors',
  id: idOf('A'),
  fields: [
    {
      kind: 'concat',
      field: 'fullName',
      columns: ['given', 'family'],
      separator: ' ',
      filter: 'display_name',
      sort: 'display_name',
    },
    {
      kind: 'ref',
      field: 'organization',
      columns: ['last_known_institutions.0.id'],
      target: Type.getTypename(Organization.Organization),
      filter: 'last_known_institutions.id',
    },
  ],
};

const works: Mount.TypeMapping = {
  ...mappedType(Work),
  table: 'works',
  id: idOf('W'),
  fields: [
    { kind: 'column', field: 'title', column: 'title' },
    {
      kind: 'column',
      field: 'year',
      column: 'publication_year',
      codec: 'number',
      filter: 'publication_year',
      sort: 'publication_year',
    },
    { kind: 'column', field: 'published', column: 'published', codec: 'unix-s', filter: 'published' },
    { kind: 'column', field: 'updated', column: 'updated_date', codec: 'iso-date', filter: 'updated_date' },
    {
      kind: 'column',
      field: 'topic',
      column: 'topics.0.name',
      codec: 'string',
      filter: 'topics.name',
      search: 'topics.name.search',
    },
    { kind: 'column', field: 'open', column: 'is_oa', codec: 'boolean', filter: 'is_oa' },
    { kind: 'column', field: 'raw', column: 'raw', codec: 'json', filter: 'raw' },
    {
      kind: 'ref',
      field: 'authors',
      columns: ['authorships.*.author.id'],
      target: Type.getTypename(Person.Person),
      many: true,
      filter: 'author.id',
    },
  ],
};

const mount: Mount.Mount = { name: 'openalex', source: 'openalex', tag: 3, types: [organizations, people, works] };

type Options = Partial<Omit<SourceAdapter.SourceQuery, 'query'>>;

const compileQuery = (query: Query.Any, options: Options = {}) =>
  compile(
    { mount, limit: 50, resolveId: (id) => RowId.decodeInteger([mount], id), ...options, query: query.ast },
    profile,
  );

const compiled = (query: Query.Any, options?: Options) => Result.getOrThrow(compileQuery(query, options));

const isUnsupported = (query: Query.Any, options?: Options): boolean => {
  const result = compileQuery(query, options);
  return Result.isFailure(result) && result.failure instanceof SourceAdapter.UnsupportedQueryError;
};

const organizationType = Filter.type(Organization.Organization);
const personType = Filter.type(Person.Person);
const workType = Filter.type(Work);

/** The part of a compiled query that its predicates decide. */
const predicateOf = (type: Filter.Any, ...filters: Filter.Any[]) => {
  const { plan, truncated, keys, firstKeyOf } = compiled(Query.select(Filter.and(type, ...filters)));
  return { filters: plan.filters, truncated, keys, firstKeyOf };
};

const sent = (...filters: unknown[]) => ({ filters, truncated: false, keys: undefined, firstKeyOf: undefined });
/** Rows whose text differs from the excluded value in case alone are lost where the service ignores case. */
const sentInPart = (...filters: unknown[]) => ({ ...sent(...filters), truncated: true });
const nothing = { ...sent(), keys: [] };
const cut = { ...nothing, truncated: true };

const byName = (name: Filter.Any | string) => Filter.props({ name });
const byYear = (year: Filter.Any | number | string) => Filter.props({ year });

const refTo = (mapping: Mount.TypeMapping, key: bigint) =>
  Effect.map(RowId.encode(mount, mapping, [key]), (entityId) => Ref.fromURI(EID.make({ entityId })));

describe('compile', () => {
  test('a type gives its collection, fields, first page and page size', ({ expect }) => {
    const { mapping, plan, order, limit, skip, truncated, keys, firstKeyOf } = compiled(Query.select(organizationType));
    expect(mapping).toBe(organizations);
    expect(plan).toEqual({
      collection: 'institutions',
      select: ['id', 'display_name', 'homepage_url', 'about', 'type'],
      filters: [],
      order: [],
      page: { kind: 'first' },
      pageSize: 50,
    });
    expect(order).toEqual([{ direction: 'asc', integer: true, text: false }]);
    expect({ limit, skip, truncated, keys, firstKeyOf }).toEqual({
      limit: 50,
      skip: 0,
      truncated: false,
      keys: undefined,
      firstKeyOf: undefined,
    });
  });

  test('comparisons, in and range are sent under the filter name of the field', ({ expect }) => {
    for (const op of ['gt', 'lt', 'eq', 'neq'] as const) {
      expect(predicateOf(workType, byYear(Filter[op](2020)))).toEqual(
        sent({ param: 'publication_year', op, values: [2020] }),
      );
    }
    expect(predicateOf(organizationType, byName(Filter.in('A', 'B', 'A')))).toEqual(
      sent({ param: 'display_name', op: 'in', values: ['A', 'B'] }),
    );
    const published = Filter.between('1970-01-01T00:01:00.000Z', '1970-01-01T00:02:00.000Z');
    expect(predicateOf(workType, Filter.props({ published }))).toEqual(
      sent(
        { param: 'published', op: 'gte', values: [60], integer: true },
        { param: 'published', op: 'lte', values: [120], integer: true },
      ),
    );
  });

  test('an inclusive bound on a number that may be a decimal cuts the answer', ({ expect }) => {
    for (const filter of [Filter.gte(2020), Filter.lte(2020), Filter.between(2019, 2021)]) {
      expect(predicateOf(workType, byYear(filter)), Filter.pretty(filter)).toEqual(cut);
    }
  });

  test('an inclusive bound on a date cuts the answer', ({ expect }) => {
    const [from, to] = ['2020-01-01', '2021-01-01'];
    for (const updated of [Filter.gte(from), Filter.lte(to), Filter.between(from, to)]) {
      expect(predicateOf(workType, Filter.props({ updated })), Filter.pretty(updated)).toEqual(cut);
    }
  });

  test('an inclusive bound between two stored seconds is the exclusive one beside it', ({ expect }) => {
    const byPublished = (published: Filter.Any) => predicateOf(workType, Filter.props({ published }));
    const param = { param: 'published', integer: true };
    const time = '1970-01-01T00:01:00.500Z';
    expect(byPublished(Filter.gte(time))).toEqual(sent({ ...param, op: 'gt', values: [60] }));
    expect(byPublished(Filter.lte(time))).toEqual(sent({ ...param, op: 'lt', values: [61] }));
    const before = '1969-12-31T23:59:58.500Z';
    expect(byPublished(Filter.gte(before))).toEqual(sent({ ...param, op: 'gt', values: [-2] }));
    expect(byPublished(Filter.lte(before))).toEqual(sent({ ...param, op: 'lt', values: [-1] }));
  });

  test('a number or a boolean cuts the answer where no codec says what the column shows', ({ expect }) => {
    for (const value of [912, true]) {
      const filters = [Filter.eq, Filter.neq, Filter.gt, Filter.gte, Filter.lt, Filter.lte].map((make) => make(value));
      for (const filter of [
        ...filters,
        Filter.in<string | number | boolean>('A', value),
        Filter.not(Filter.in(value)),
        Filter.between(value, value),
      ]) {
        expect(predicateOf(organizationType, Filter.props({ name: filter })), Filter.pretty(filter)).toEqual(cut);
      }
    }
  });

  test('a list element that can move is not sent', ({ expect }) => {
    const topic = (index: number): Mount.FieldMapping => ({
      kind: 'column',
      field: `topics.${index}`,
      column: `topic_${index}`,
      filter: `topic_${index}`,
    });
    const byTopic = (fields: Mount.FieldMapping[]) =>
      compiled(Query.select(Filter.and(workType, Filter.props({ 'topics.0': 'Biology' }))), {
        mount: { ...mount, types: [{ ...works, fields }] },
      });
    expect(byTopic([topic(0), topic(1)])).toMatchObject({ keys: [], truncated: true });
    expect(byTopic([topic(0)]).plan.filters).toEqual([{ param: 'topic_0', op: 'eq', values: ['Biology'] }]);
  });

  test('each of several properties is a filter', ({ expect }) => {
    const expected = sent({ param: 'display_name', op: 'eq', values: ['A'] }, { param: 'type', op: 'eq', values: [2] });
    expect(predicateOf(Filter.type(Organization.Organization, { name: 'A', status: 'active' }))).toEqual(expected);
    expect(predicateOf(organizationType, byName('A'), Filter.props({ status: 'active' }))).toEqual(expected);
    // A filter around a selection acts as if it were part of it.
    const { plan } = compiled(
      Query.select(Filter.type(Organization.Organization, { name: 'A' })).select({ status: 'active' }),
    );
    expect(plan.filters).toEqual(expected.filters);
  });

  test('a time is compared for equality only as the row writes it', ({ expect }) => {
    const [seconds] = works.fields.filter(({ field }) => field === 'published');
    const millis: Mount.FieldMapping = {
      kind: 'column',
      field: 'published',
      column: 'published',
      codec: 'unix-ms',
      filter: 'published',
    };
    const canonical = '1970-01-01T00:01:00.000Z';
    for (const [field, stored] of [
      [seconds, 60],
      [millis, 60_000],
    ] as const) {
      const options = { mount: { ...mount, types: [{ ...works, fields: [field] }] } };
      const predicate = (published: string | Filter.Filter<string | undefined>) => {
        const { keys, truncated, plan } = compiled(
          Query.select(Filter.and(workType, Filter.props({ published }))),
          options,
        );
        return { keys, truncated, filters: plan.filters };
      };
      const none = { keys: [], truncated: false, filters: [] };
      const all = { keys: undefined, truncated: false, filters: [] };
      const shared = { keys: undefined, truncated: false };
      const param = { param: 'published', integer: true };
      expect(predicate(canonical)).toEqual({ ...shared, filters: [{ ...param, op: 'eq', values: [stored] }] });
      expect(predicate(Filter.neq(canonical))).toMatchObject({ filters: [{ op: 'neq', values: [stored] }] });
      for (const other of ['1970-01-01T00:01:00Z', '1970-01-01T01:01:00.000+01:00', '1970-01-01', 'never']) {
        expect(predicate(other), other).toEqual(none);
        expect(predicate(Filter.neq(other)), other).toEqual(all);
        expect(predicate(Filter.in(other, canonical)), other).toMatchObject({ filters: [{ values: [stored] }] });
      }
      // An order needs no exact spelling.
      expect(predicate(Filter.gt('1970-01-01T00:01:00Z'))).toMatchObject({ filters: [{ op: 'gt', values: [stored] }] });
    }
    // No stored second has a fraction.
    expect(predicateOf(workType, Filter.props({ published: '1970-01-01T00:01:00.500Z' }))).toEqual(nothing);
  });

  test('a value is sent as the service stores it, and one the field cannot hold matches nothing', ({ expect }) => {
    expect(predicateOf(workType, Filter.props({ published: Filter.gt('1970-01-01T00:01:00.000Z') }))).toEqual(
      sent({ param: 'published', op: 'gt', values: [60], integer: true }),
    );
    expect(predicateOf(workType, Filter.props({ published: 'never' }))).toEqual(nothing);
    expect(predicateOf(workType, byYear('2020'))).toEqual(nothing);
    expect(predicateOf(workType, byYear(Filter.neq('2020')))).toEqual(sent());
    expect(predicateOf(organizationType, byName(Filter.eq(null)))).toEqual(nothing);
    expect(predicateOf(organizationType, byName(Filter.neq(null)))).toEqual(sent());
    expect(predicateOf(organizationType, byName(Filter.in()))).toEqual(nothing);
  });

  test('a text search uses the first field that names a search parameter', ({ expect }) => {
    // Rows that match only in the other field are missing.
    expect(predicateOf(organizationType, Filter.text('michigan'))).toEqual({
      ...sent({ param: 'display_name.search', op: 'search', values: ['michigan'] }),
      truncated: true,
    });
    expect(predicateOf(organizationType, Filter.props({ description: Filter.text('lab') }))).toEqual(
      sent({ param: 'about.search', op: 'search', values: ['lab'] }),
    );
    const { filters, truncated } = predicateOf(organizationType, byName(Filter.text('lab')));
    expect({ filters, truncated }).toEqual({
      filters: [{ param: 'display_name.search', op: 'search', values: ['lab'] }],
      truncated: false,
    });
    expect(predicateOf(organizationType, Filter.text(' '))).toEqual(nothing);
    const named = (prefix?: string): Mount.FieldMapping => ({
      kind: 'column',
      field: 'name',
      column: 'display_name',
      search: 'display_name.search',
      prefix,
    });
    const site: Mount.FieldMapping = { kind: 'column', field: 'website', column: 'homepage_url' };
    const searched = (name: Mount.FieldMapping) =>
      compiled(Query.select(Filter.and(organizationType, Filter.text('goog'))), {
        mount: { ...mount, types: [{ ...organizations, fields: [name, site] }] },
      });
    // A field with no search parameter is not one the service searches, so nothing of the search is missing.
    expect(searched(named())).toMatchObject({
      plan: { filters: [{ param: 'display_name.search', op: 'search', values: ['goog'] }] },
      truncated: false,
    });
    expect(searched(named('name.prefix')).plan.filters).toEqual([
      { param: 'name.prefix', op: 'prefix', values: ['goog'] },
    ]);
    expect(predicateOf(personType, Filter.text('ada'))).toEqual(cut);
    expect(predicateOf(organizationType, Filter.text('lab', { type: 'vector' }))).toEqual(cut);
  });

  test('a predicate the service cannot take cuts the answer', ({ expect }) => {
    const cases: [Filter.Any, Filter.Any][] = [
      [organizationType, Filter.props({ website: 'https://dxos.org' })],
      [organizationType, Filter.props({ unmapped: 1 })],
      [organizationType, Filter.props({ image: 'https://example.com/logo.png' })],
      [organizationType, byName(Filter.eq(undefined))],
      [organizationType, byName(Filter.contains('A'))],
      [organizationType, Filter.or(byName('A'), Filter.props({ status: 'active' }))],
      [organizationType, Filter.or(byName('A'), Filter.props({ website: 'https://dxos.org' }))],
      [organizationType, Filter.not(Filter.and(byName('A'), Filter.props({ status: 'active' })))],
      [organizationType, Filter.not(Filter.text('A'))],
      [organizationType, Filter.not(Filter.props({ website: 'https://dxos.org' }))],
      [organizationType, Filter.tag('starred')],
      [personType, Filter.props({ fullName: 'Ada Lovelace' })],
      [workType, Filter.props({ raw: 'text' })],
      [workType, Filter.not(byYear(Filter.gt(2020)))],
    ];
    for (const [type, filter] of cases) {
      expect(predicateOf(type, filter), Filter.pretty(filter)).toEqual(cut);
    }
  });

  test('a text search is sent only for a text field', ({ expect }) => {
    const search = 'any.search';
    const column = (codec?: Mount.Codec, field = 'title'): Mount.FieldMapping => ({
      kind: 'column',
      field,
      column: field,
      codec,
      search,
    });
    const concat: Mount.FieldMapping = { kind: 'concat', field: 'title', columns: ['a', 'b'], separator: ' ', search };
    const ref: Mount.FieldMapping = { kind: 'ref', field: 'title', columns: ['org'], target: people.typename, search };
    const enumerated: Mount.FieldMapping = { kind: 'enum', field: 'title', column: 'type', values: ['20'], search };
    const unnamed: Mount.FieldMapping = { kind: 'column', field: 'other', column: 'other' };
    const searchOf = (fields: Mount.FieldMapping[], filter: Filter.Any) => {
      const { plan, keys, truncated } = compiled(Query.select(Filter.and(workType, filter)), {
        mount: { ...mount, types: [people, { ...works, fields }] },
      });
      return { filters: plan.filters, truncated, keys, firstKeyOf: undefined };
    };
    const found = sent({ param: search, op: 'search', values: ['20'] });
    const onField = Filter.props({ title: Filter.text('20') });
    const onObject = Filter.text('20');

    for (const field of [column(), column('string'), concat]) {
      expect(searchOf([field], onField), field.kind).toEqual(found);
      expect(searchOf([field], onObject), field.kind).toEqual(found);
    }
    // No row shows text in these.
    for (const field of [ref, column('number'), column('boolean'), column('unix-s'), column('unix-ms')]) {
      expect(searchOf([field], onField), JSON.stringify(field)).toEqual(nothing);
      expect(searchOf([field], onObject), JSON.stringify(field)).toEqual(cut);
      expect(searchOf([field, column(undefined, 'other')], onObject), JSON.stringify(field)).toEqual(found);
    }
    // Rows show text in these, which the service does not find as ECHO does.
    for (const field of [enumerated, column('iso-date'), column('json'), column('bytes')]) {
      expect(searchOf([field], onField), JSON.stringify(field)).toEqual(cut);
      expect(searchOf([field], onObject), JSON.stringify(field)).toEqual(cut);
      expect(searchOf([field, column(undefined, 'other')], onObject), JSON.stringify(field)).toEqual({
        ...found,
        truncated: true,
      });
    }

    // A text field with no search parameter is not one the mount has searched.
    expect(searchOf([column(), unnamed], onObject)).toEqual(found);
    expect(searchOf([unnamed], onObject)).toEqual(cut);
    expect(searchOf([column(), { kind: 'const', field: 'other', value: 'A20' }], onObject)).toEqual({
      ...found,
      truncated: true,
    });
    expect(searchOf([column(), { kind: 'const', field: 'other', value: 'B' }], onObject)).toEqual(found);
  });

  test('an enum is compared by the code of its literal', ({ expect }) => {
    const byStatus = (status: unknown) => predicateOf(organizationType, Filter.props({ status }));
    expect(byStatus('prospect')).toEqual(sent({ param: 'type', op: 'eq', values: [0] }));
    expect(byStatus(Filter.neq('active'))).toEqual(sent({ param: 'type', op: 'neq', values: [2] }));
    expect(byStatus(Filter.in('commit', 'unknown', 'active'))).toEqual(
      sent({ param: 'type', op: 'in', values: [3, 2] }),
    );
    // The code itself is no value of the field.
    for (const value of ['unknown', 2, true]) {
      expect(byStatus(value), String(value)).toEqual(nothing);
      expect(byStatus(Filter.in(value)), String(value)).toEqual(nothing);
      expect(byStatus(Filter.neq(value)), String(value)).toEqual(sent());
    }
    // The codes have an order that ECHO does not see.
    for (const filter of [Filter.gt('commit'), Filter.lte('commit'), Filter.between('active', 'commit')]) {
      expect(byStatus(filter), Filter.pretty(filter)).toEqual(cut);
    }
  });

  test('a value of a type the codec does not show never reaches the service', ({ expect }) => {
    const cases: [Filter.Any, string, unknown][] = [
      [workType, 'topic', 5],
      [workType, 'topic', true],
      [workType, 'updated', 2020],
      [workType, 'year', '2020'],
      [workType, 'open', 1],
      [workType, 'open', 'true'],
      [workType, 'published', 60],
    ];
    for (const [type, field, value] of cases) {
      const label = `${field} ${JSON.stringify(value)}`;
      expect(predicateOf(type, Filter.props({ [field]: value })), label).toEqual(nothing);
      expect(predicateOf(type, Filter.props({ [field]: Filter.in(value) })), label).toEqual(nothing);
      expect(predicateOf(type, Filter.props({ [field]: Filter.neq(value) })), label).toEqual(sent());
    }
    expect(predicateOf(workType, Filter.props({ open: true }))).toEqual(
      sent({ param: 'is_oa', op: 'eq', values: [true] }),
    );
  });

  test('only numbers and dates are compared by order', ({ expect }) => {
    expect(predicateOf(workType, Filter.props({ updated: Filter.gt('2020-01-01') }))).toEqual(
      sent({ param: 'updated_date', op: 'gt', values: ['2020-01-01'] }),
    );
    for (const filter of [Filter.gt('A'), Filter.gte('A'), Filter.lt('A'), Filter.lte('A'), Filter.between('A', 'B')]) {
      expect(predicateOf(organizationType, byName(filter)), Filter.pretty(filter)).toEqual(cut);
    }
    expect(predicateOf(workType, Filter.props({ open: Filter.gt(false) }))).toEqual(cut);
  });

  test('a range with bounds of two types matches nothing', ({ expect }) => {
    const mixed = Filter.between<string | number>(2019, '2021');
    for (const field of ['year', 'published', 'updated', 'title']) {
      expect(predicateOf(workType, Filter.props({ [field]: mixed })), field).toEqual(nothing);
    }
    expect(predicateOf(organizationType, byName(mixed))).toEqual(nothing);
  });

  test('a field that shows one element of a list is not matched by the others', ({ expect }) => {
    const byTopic = (topic: unknown) => predicateOf(workType, Filter.props({ topic }));
    for (const topic of ['Biology', Filter.in('Biology', 'Physics'), Filter.gt('B'), Filter.text('bio')]) {
      expect(byTopic(topic)).toEqual(cut);
    }
    expect(byTopic(Filter.or(Filter.eq('Biology'), Filter.eq('Physics')))).toEqual(cut);
    // Only rows that match come back, without those that hold the value in a later element.
    const excluded = { ...sent({ param: 'topics.name', op: 'neq', values: ['Biology'] }), truncated: true };
    expect(byTopic(Filter.neq('Biology'))).toEqual(excluded);
    expect(predicateOf(workType, Filter.not(Filter.props({ topic: 'Biology' })))).toEqual(excluded);
    expect(byTopic(Filter.not(Filter.or(Filter.eq('Biology'), Filter.eq('Physics'))))).toEqual({
      ...sent(
        { param: 'topics.name', op: 'neq', values: ['Biology'] },
        { param: 'topics.name', op: 'neq', values: ['Physics'] },
      ),
      truncated: true,
    });
    expect(predicateOf(workType, Filter.not(Filter.and(byYear(2020), Filter.props({ topic: 'Biology' }))))).toEqual(
      cut,
    );
    expect(byTopic(5)).toEqual(nothing);
  });

  test('a path that leaves out values the service matches cuts a lookup', ({ expect }) => {
    const withField = (field: Mount.FieldMapping): Options => ({
      mount: { ...mount, types: [people, { ...works, fields: [field] }] },
    });
    const topic: Mount.FieldMapping = {
      kind: 'column',
      field: 'topic',
      column: 'topics.*.name',
      filter: 'topics.name',
    };
    const byTopic = compiled(Query.select(Filter.type(Work, { topic: 'Biology' })), withField(topic));
    expect(byTopic).toMatchObject({ keys: [], truncated: true });

    // `Row` shows no ref for a path with two `*`.
    for (const path of ['groups.0.members.*.id', 'groups.*.members.*.id']) {
      const authors: Mount.FieldMapping = {
        kind: 'ref',
        field: 'authors',
        columns: [path],
        target: people.typename,
        many: true,
        filter: 'groups.members.id',
      };
      const constrain = { field: 'authors', keys: [[7n]] };
      const byAuthor = compiled(Query.select(workType), { ...withField(authors), constrain });
      expect(byAuthor, path).toMatchObject({ keys: [], truncated: true });
    }
  });

  test('one predicate that cannot be sent cuts the answer of those beside it', ({ expect }) => {
    expect(predicateOf(organizationType, byName('A'), Filter.props({ website: 'https://dxos.org' }))).toEqual(cut);
    expect(predicateOf(organizationType, Filter.props({ website: 'https://dxos.org' }), byName('A'))).toEqual(cut);
  });

  test('an or over one parameter is an in', ({ expect }) => {
    const expected = sent({ param: 'display_name', op: 'in', values: ['A', 'B', 'C'] });
    expect(predicateOf(organizationType, Filter.or(byName('A'), byName(Filter.in('B', 'C'))))).toEqual(expected);
    expect(predicateOf(organizationType, byName(Filter.or(Filter.eq('A'), Filter.in('B', 'C'))))).toEqual(expected);
  });

  test('a not of an eq or an in excludes each value', ({ expect }) => {
    expect(predicateOf(organizationType, Filter.not(byName('A')))).toEqual(
      sentInPart({ param: 'display_name', op: 'neq', values: ['A'] }),
    );
    expect(predicateOf(organizationType, byName(Filter.not(Filter.in('A', 'B'))))).toEqual(
      sentInPart(
        { param: 'display_name', op: 'neq', values: ['A'] },
        { param: 'display_name', op: 'neq', values: ['B'] },
      ),
    );
    expect(predicateOf(organizationType, Filter.nothing())).toEqual(nothing);
  });

  test('text and enums that were matched for equality are to be checked in the row', ({ expect }) => {
    const [name, , description, status] = organizations.fields;
    const updated = works.fields.find(({ field }) => field === 'updated');
    const checksOf = (type: Filter.Any, ...filters: Filter.Any[]) => {
      const { plan, checks } = compiled(Query.select(Filter.and(type, ...filters)));
      return checks.map(({ field, filter }) => [field, plan.filters.indexOf(filter)]);
    };
    expect(checksOf(organizationType, byName('A'), Filter.props({ status: 'active', description: 'B' }))).toEqual([
      [name, 0],
      [status, 1],
      [description, 2],
    ]);
    expect(checksOf(organizationType, Filter.or(byName('A'), byName('B')))).toEqual([[name, 0]]);
    expect(checksOf(organizationType, Filter.not(byName(Filter.in('A', 'B'))))).toEqual([
      [name, 0],
      [name, 1],
    ]);
    expect(checksOf(workType, Filter.props({ updated: '2020-01-01' }))).toEqual([[updated, 0]]);
    for (const filter of [byYear(2020), Filter.props({ open: true }), Filter.props({ updated: Filter.gt('2020') })]) {
      expect(checksOf(workType, filter), Filter.pretty(filter)).toEqual([]);
    }
    expect(checksOf(organizationType, byName(Filter.text('lab')))).toEqual([]);
  });

  test('an or of two fields under one parameter cuts the answer, as a row is checked in one field', ({ expect }) => {
    const label: Mount.FieldMapping = { kind: 'column', field: 'label', column: 'label', filter: 'display_name' };
    const { keys, truncated } = compiled(
      Query.select(Filter.and(organizationType, Filter.or(byName('A'), Filter.props({ label: 'B' })))),
      { mount: { ...mount, types: [{ ...organizations, fields: [...organizations.fields, label] }] } },
    );
    expect({ keys, truncated }).toEqual({ keys: [], truncated: true });
  });

  test('an order uses the sort name of the field and ends with the id', ({ expect }) => {
    const id = { direction: 'asc', integer: true, text: false };
    const [name] = organizations.fields;
    const [fullName] = people.fields;
    const year = works.fields[1];
    const named = compiled(Query.select(organizationType).orderBy(Order.property('name', 'desc')));
    expect(named.order).toEqual([{ field: name, direction: 'desc', integer: false, text: true }, id]);
    expect(named.plan.order).toEqual([{ param: 'display_name', direction: 'desc' }]);

    const dated = compiled(Query.select(workType).orderBy(Order.property('year', 'asc')));
    expect(dated.order).toEqual([{ field: year, direction: 'asc', integer: false, text: false }, id]);

    const joined = compiled(Query.select(personType).orderBy(Order.property('fullName', 'asc')));
    expect(joined.order[0]).toEqual({ field: fullName, direction: 'asc', integer: false, text: true });
  });

  test('an order the service has no parameter for is refused', ({ expect }) => {
    for (const property of ['website', 'image', 'unmapped']) {
      const query = Query.select(Filter.type(Type.getURI(Organization.Organization)));
      expect(isUnsupported(query.orderBy(Order.property(property, 'asc'))), property).toBe(true);
    }
    expect(isUnsupported(Query.select(organizationType).orderBy(Order.natural()))).toBe(true);
  });

  test('an order by an enum is refused, with or without a sort parameter', ({ expect }) => {
    for (const sort of [undefined, 'type']) {
      const status: Mount.FieldMapping = { kind: 'enum', field: 'status', column: 'type', values: ['active'], sort };
      const query = Query.select(organizationType).orderBy(Order.property('status', 'asc'));
      const options = { mount: { ...mount, types: [{ ...organizations, fields: [status] }] } };
      expect(isUnsupported(query, options), String(sort)).toBe(true);
    }
  });

  test('an order by a ref, or by a value that is no scalar, is refused, by key too', ({ expect }) => {
    const shared = { field: 'topic', sort: 'topic' } as const;
    const refTo = { ...shared, kind: 'ref', columns: ['topic.id'], target: people.typename } as const;
    const fields: Mount.FieldMapping[] = [
      refTo,
      { ...refTo, columns: ['topics.*.id'], many: true },
      { ...shared, kind: 'column', column: 'topic', codec: 'json' },
      { ...shared, kind: 'column', column: 'topic', codec: 'bytes' },
    ];
    for (const field of fields) {
      const query = Query.select(workType).orderBy(Order.property('topic', 'asc'));
      const options = { mount: { ...mount, types: [{ ...works, fields: [field] }, people] } };
      expect(isUnsupported(query, options), JSON.stringify(field)).toBe(true);
      expect(isUnsupported(query, { ...options, constrain: { keys: [[1n]] } }), JSON.stringify(field)).toBe(true);
    }
  });

  it.effect('ids are keys as the service spells them', ({ expect }) =>
    Effect.gen(function* () {
      const first = yield* RowId.encode(mount, organizations, [27837315n]);
      const second = yield* RowId.encode(mount, organizations, [5n]);
      const person = yield* RowId.encode(mount, people, [5n]);
      const byId = compiled(Query.select(Filter.id(first, second)));
      expect(byId.mapping).toBe(organizations);
      expect(byId.keys).toEqual(['I27837315', 'I5']);
      expect(byId.plan.filters).toEqual([]);

      expect(predicateOf(organizationType, Filter.id(person, EntityId.random()))).toEqual(nothing);
      expect(predicateOf(organizationType, Filter.id(first, second), Filter.id(second)).keys).toEqual(['I5']);
      expect(predicateOf(organizationType, Filter.not(Filter.id(first)))).toEqual(cut);

      const constrained = compiled(Query.select(Filter.id(first, second)), { constrain: { keys: [[5n], [6n]] } });
      expect(constrained.keys).toEqual(['I5']);
    }),
  );

  test('a key with no prefix to strip is its own spelling', ({ expect }) => {
    const mapping: Mount.TypeMapping = { ...organizations, id: { kind: 'hash', columns: ['ror'] } };
    const { keys, order } = compiled(Query.select(organizationType), {
      mount: { ...mount, types: [mapping] },
      constrain: { keys: [['a/b']] },
    });
    expect(keys).toEqual(['a/b']);
    expect(order).toEqual([{ direction: 'asc', integer: false, text: false }]);
  });

  test('a key that holds a slash keeps all of it', ({ expect }) => {
    const mapping: Mount.TypeMapping = {
      ...works,
      id: { kind: 'hash', columns: ['doi'], strip: 'https://doi.org/' },
    };
    const { keys } = compiled(Query.select(workType), {
      mount: { ...mount, types: [mapping] },
      constrain: { keys: [['10.1/abc']] },
    });
    expect(keys).toEqual(['10.1/abc']);
  });

  it.effect('a ref filter takes the key of the target', ({ expect }) =>
    Effect.gen(function* () {
      const organization = yield* refTo(organizations, 7n);
      const other = yield* refTo(organizations, 8n);
      const author = yield* refTo(people, 7n);
      const param = 'last_known_institutions.id';
      const path = 'last_known_institutions.0.id';

      // `Filter.in` leaves its refs to be encoded with the query.
      const encoded = [organization, other].map((ref) => ref.noInline().encode());

      // The service matches any institution of an author, and the field shows the first.
      expect(predicateOf(personType, Filter.props({ organization }))).toEqual({
        ...sent({ param, op: 'eq', values: ['I7'] }),
        firstKeyOf: { path, keys: new Set(['I7']) },
      });
      expect(predicateOf(personType, Filter.props({ organization: Filter.in(...encoded) }))).toEqual({
        ...sent({ param, op: 'in', values: ['I7', 'I8'] }),
        firstKeyOf: { path, keys: new Set(['I7', 'I8']) },
      });
      expect(
        predicateOf(personType, Filter.or(Filter.props({ organization }), Filter.props({ organization: other }))),
      ).toEqual({
        ...sent({ param, op: 'in', values: ['I7', 'I8'] }),
        firstKeyOf: { path, keys: new Set(['I7', 'I8']) },
      });
      // An author whose second institution is excluded is lost.
      expect(predicateOf(personType, Filter.not(Filter.props({ organization })))).toEqual({
        ...sent({ param, op: 'neq', values: ['I7'] }),
        truncated: true,
      });

      // A row of another type is never the target.
      expect(predicateOf(personType, Filter.props({ organization: author }))).toEqual(nothing);
    }),
  );

  it.effect('a ref to many rows equals no ref, and contains each of its own', ({ expect }) =>
    Effect.gen(function* () {
      const author = yield* refTo(people, 7n);
      const other = yield* refTo(people, 8n);
      const organization = yield* refTo(organizations, 7n);
      const byAuthors = (authors: unknown) => predicateOf(workType, Filter.props({ authors }));
      const [encoded, otherEncoded, foreign] = [author, other, organization].map((ref) => ref.noInline().encode());

      // The field shows an array, which ECHO never finds equal to a ref.
      expect(byAuthors(author)).toEqual(nothing);
      expect(byAuthors(Filter.in(encoded, otherEncoded))).toEqual(nothing);
      expect(byAuthors(Filter.neq(encoded))).toEqual(sent());
      expect(byAuthors(Filter.not(Filter.in(encoded)))).toEqual(sent());

      const param = 'author.id';
      expect(byAuthors(Filter.contains(encoded))).toEqual(sent({ param, op: 'eq', values: ['A7'] }));
      expect(byAuthors(Filter.not(Filter.contains(encoded)))).toEqual(sent({ param, op: 'neq', values: ['A7'] }));
      expect(byAuthors(Filter.and(Filter.contains(encoded), Filter.contains(otherEncoded)))).toEqual(
        sent({ param, op: 'eq', values: ['A7'] }, { param, op: 'eq', values: ['A8'] }),
      );
      for (const value of [foreign, 'A7', 7]) {
        expect(byAuthors(Filter.contains(value)), JSON.stringify(value)).toEqual(nothing);
      }
      expect(predicateOf(personType, Filter.props({ organization: Filter.contains(foreign) }))).toEqual(cut);
    }),
  );

  it.effect('a ref that names a space cuts the answer', ({ expect }) =>
    Effect.gen(function* () {
      const spaceId = SpaceId.random();
      const encode = (entityId: EntityId, space?: SpaceId) =>
        Ref.fromURI(EID.make({ spaceId: space, entityId }))
          .noInline()
          .encode();
      const organizationId = yield* RowId.encode(mount, organizations, [7n]);
      const authorId = yield* RowId.encode(mount, people, [7n]);

      const organization = encode(organizationId, spaceId);
      const ref = Ref.fromURI(EID.make({ spaceId, entityId: organizationId }));
      for (const filter of [
        Filter.eq(ref),
        Filter.neq(organization),
        Filter.in(organization),
        Filter.in(encode(organizationId), organization),
        Filter.not(Filter.in(organization)),
      ]) {
        expect(predicateOf(personType, Filter.props({ organization: filter })), Filter.pretty(filter)).toEqual(cut);
      }
      const contains = Filter.contains(encode(authorId, spaceId));
      for (const filter of [contains, Filter.not(contains), Filter.or(contains, Filter.contains(encode(authorId)))]) {
        expect(predicateOf(workType, Filter.props({ authors: filter })), Filter.pretty(filter)).toEqual(cut);
      }

      // No row shows this id, whatever its space.
      const unknown = Filter.contains(encode(EntityId.random(), spaceId));
      expect(predicateOf(workType, Filter.props({ authors: unknown }))).toEqual(nothing);
    }),
  );

  test('a ref to a row keyed by several columns is shown by no row, so an operand that names one matches none', ({
    expect,
  }) => {
    const spaceId = SpaceId.random();
    const parts: Mount.TypeMapping = { ...organizations, id: { kind: 'hash', columns: ['id', 'name'] } };
    const only: Mount.Mount = { ...mount, types: [people] };
    const other: Mount.Mount = { ...mount, name: 'other', source: 'other', tag: 9, types: [parts] };
    const ref = Ref.fromURI(RowId.address(spaceId, other, parts, ['7', 'b']));
    const encoded = ref.noInline().encode();
    const ask = (organization: Filter.Any) => {
      const { plan, keys, truncated } = compiled(Query.select(Filter.type(Person.Person, { organization })), {
        mount: only,
        mounts: [only, other],
        spaceId,
      });
      return { filters: plan.filters, keys, truncated };
    };
    expect(ask(Filter.eq(ref))).toEqual({ filters: [], keys: [], truncated: false });
    expect(ask(Filter.in(encoded))).toEqual({ filters: [], keys: [], truncated: false });
    expect(ask(Filter.neq(encoded))).toEqual({ filters: [], keys: undefined, truncated: false });
  });

  test('a constraint on a ref is an in filter', ({ expect }) => {
    const single = compiled(Query.select(personType), { constrain: { field: 'organization', keys: [[7n], [8n]] } });
    expect(single.plan.filters).toEqual([{ param: 'last_known_institutions.id', op: 'in', values: ['I7', 'I8'] }]);
    expect(single.firstKeyOf).toEqual({ path: 'last_known_institutions.0.id', keys: new Set(['I7', 'I8']) });
    expect(single.keys).toBeUndefined();

    const many = compiled(Query.select(workType), { constrain: { field: 'authors', keys: [[7n]] } });
    expect(many.plan.filters).toEqual([{ param: 'author.id', op: 'in', values: ['A7'] }]);
    expect(many.firstKeyOf).toBeUndefined();

    expect(compiled(Query.select(workType), { constrain: { field: 'authors', keys: [] } }).keys).toEqual([]);
    expect(isUnsupported(Query.select(workType), { constrain: { field: 'title', keys: [['a']] } })).toBe(true);
  });

  it.effect('a constraint and a filter on one ref both hold for the first key', ({ expect }) =>
    Effect.gen(function* () {
      const organization = yield* refTo(organizations, 7n);
      const query = Query.select(Filter.and(personType, Filter.props({ organization })));
      const both = compiled(query, { constrain: { field: 'organization', keys: [[7n], [8n]] } });
      expect(both.plan.filters.map(({ values }) => values)).toEqual([['I7'], ['I7', 'I8']]);
      expect(both.firstKeyOf?.keys).toEqual(new Set(['I7']));
      expect(both.truncated).toBe(false);

      // The service would answer with the authors that have both institutions.
      expect(compiled(query, { constrain: { field: 'organization', keys: [[8n]] } }).keys).toEqual([]);
    }),
  );

  it.effect('filters on two single refs cut the answer, as only one first key can be checked', ({ expect }) =>
    Effect.gen(function* () {
      const organization = yield* refTo(organizations, 7n);
      const second: Mount.FieldMapping = {
        kind: 'ref',
        field: 'employer',
        columns: ['affiliations.0.institution.id'],
        target: organizations.typename,
        filter: 'affiliations.institution.id',
      };
      const mapping: Mount.TypeMapping = { ...people, fields: [...people.fields, second] };
      const { plan, keys, truncated } = compiled(
        Query.select(Filter.and(personType, Filter.props({ organization, employer: organization }))),
        { mount: { ...mount, types: [organizations, mapping] } },
      );
      expect({ filters: plan.filters, keys, truncated }).toEqual({ filters: [], keys: [], truncated: true });
    }),
  );

  test('a ref key is spelled by the mount that maps its target', ({ expect }) => {
    const target: Mount.Mount = { ...mount, name: 'other', tag: 4, types: [{ ...organizations, id: idOf('X') }] };
    const constrain = { field: 'organization', keys: [[7n]] };
    const only = { ...mount, types: [people] };
    const { plan } = compiled(Query.select(personType), { mount: only, mounts: [only, target], constrain });
    expect(plan.filters).toEqual([{ param: 'last_known_institutions.id', op: 'in', values: ['X7'] }]);
    // No mount maps the target, so no row shows the ref.
    expect(compiled(Query.select(personType), { mount: only, constrain }).keys).toEqual([]);
  });

  test('a constraint the service cannot take returns no rows', ({ expect }) => {
    const mapping: Mount.TypeMapping = {
      ...people,
      fields: [
        {
          kind: 'ref',
          field: 'organization',
          columns: ['last_known_institutions.0.id'],
          target: organizations.typename,
        },
      ],
    };
    const { keys, truncated } = compiled(Query.select(personType), {
      mount: { ...mount, types: [organizations, mapping] },
      constrain: { field: 'organization', keys: [[7n]] },
    });
    expect({ keys, truncated }).toEqual({ keys: [], truncated: true });
  });

  test('limit and skip', ({ expect }) => {
    const query = Query.select(organizationType);
    const pick = (value: Query.Any, limit = 500) => {
      const { plan, limit: rows, skip, truncated } = compiled(value, { limit });
      return { pageSize: plan.pageSize, limit: rows, skip, truncated };
    };
    expect(pick(query)).toEqual({ pageSize: 200, limit: 500, skip: 0, truncated: false });
    expect(pick(query.limit(20))).toEqual({ pageSize: 20, limit: 20, skip: 0, truncated: false });
    expect(pick(query.limit(20), 10)).toEqual({ pageSize: 10, limit: 10, skip: 0, truncated: false });
    expect(pick(query.skip(5).limit(20))).toEqual({ pageSize: 20, limit: 20, skip: 5, truncated: false });
    expect(pick(query.limit(20).skip(5))).toEqual({ pageSize: 15, limit: 15, skip: 5, truncated: false });
    expect(pick(query.limit(5).skip(20)).limit).toBe(0);
    const past = (skip: number) => {
      const { keys, truncated } = compiled(query.skip(skip));
      return { keys, truncated };
    };
    expect(past(10_000)).toEqual({ keys: undefined, truncated: false });
    expect(past(20_000)).toEqual({ keys: [], truncated: true });
  });

  test('query clauses that are not one list request are refused', ({ expect }) => {
    const cases: Query.Any[] = [
      Query.select(personType).reference('organization'),
      Query.select(organizationType).referencedBy(Person.Person, 'organization'),
      Query.all(Query.select(organizationType), Query.select(organizationType)),
      Query.select(organizationType).limit(5).select({ name: 'A' }),
      Query.select(organizationType).limit(5).orderBy(Order.property('name', 'asc')),
      Query.select(Filter.everything()),
      Query.select(Filter.or(organizationType, personType)),
    ];
    for (const query of cases) {
      expect(isUnsupported(query), Query.pretty(query)).toBe(true);
    }
  });

  test('deleted objects are never rows', ({ expect }) => {
    expect(compiled(Query.select(organizationType).options({ deleted: 'only' })).keys).toEqual([]);
  });
});
