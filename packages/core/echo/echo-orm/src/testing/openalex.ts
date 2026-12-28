//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { DXN, Ref, Type } from '@dxos/echo';
import { random } from '@dxos/random';
import { Employer, Organization, Person } from '@dxos/types';

import type * as Mount from '../Mount.ts';

/** The rows of each collection. */
export type OpenAlexSize = { institutions: number; authors: number; works: number };

/** What sets one service apart from another over the same rows. */
export type OpenAlexServiceOptions = {
  /** Refuses the second page of a cursor to a request without a key, as the live service does. */
  keyless?: boolean;
  /** The text filters that ignore case, as the live service does for some, such as `country_code`. */
  caseless?: readonly string[];
};

/** An OpenAlex in the test's process, as strict as the live one about what it is asked. */
export type OpenAlexService = {
  fetch: (request: Request) => Promise<Response>;
  /** Every request received, refused ones too, as its path and query. */
  requests: string[];
  /** Answers with this status once `after` more requests are served; `undefined` ends the refusal. */
  refuse(status: number | undefined, after?: number): void;
};

/** A publication; its authors are rows of the same service. */
export class Work extends Type.makeObject<Work>(DXN.make('com.example.type.work', '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    year: Schema.Number,
    citations: Schema.Number,
    /** Where to read it for free; a plain string, as many real addresses do not fit `Format.URL`. */
    pdf: Schema.String.pipe(Schema.optional),
    abstract: Schema.String.pipe(Schema.optional),
    authors: Schema.Array(Ref.Ref(Person.Person)).pipe(Schema.optional),
  }),
) {}

const mappedType = (type: Type.AnyEntity) => ({
  typename: Type.getTypename(type),
  version: Type.getVersion(type),
  writable: false,
});

const COUNTRY_CODES = ['US', 'GB', 'DE'];

const PREFIX = 'https://openalex.org/';

const idOf = (letter: string): Mount.IdStrategy => ({ kind: 'integer', columns: ['id'], strip: `${PREFIX}${letter}` });

const displayName = {
  column: 'display_name',
  filter: 'display_name',
  search: 'display_name.search',
  prefix: 'display_name.search',
  sort: 'display_name',
} as const;

/** The mapping of the service that {@link makeOpenAlexService} makes. */
export const openAlexMount: Mount.Mount = {
  name: 'openalex',
  source: 'openalex',
  tag: 3,
  types: [
    {
      ...mappedType(Organization.Organization),
      table: 'institutions',
      id: idOf('I'),
      fields: [
        { kind: 'column', field: 'name', ...displayName },
        { kind: 'column', field: 'website', column: 'homepage_url' },
      ],
    },
    {
      ...mappedType(Person.Person),
      table: 'authors',
      id: idOf('A'),
      fields: [
        { kind: 'column', field: 'fullName', ...displayName },
        {
          kind: 'ref',
          field: 'organization',
          columns: ['last_known_institutions.0.id'],
          target: Type.getTypename(Organization.Organization),
          filter: 'last_known_institutions.id',
        },
      ],
      // An author has several institutions, and a person one `organization`, so all of them are employers.
      relations: [
        {
          typename: Type.getTypename(Employer.Employer),
          version: Type.getVersion(Employer.Employer),
          columns: ['last_known_institutions.*.id'],
          target: Type.getTypename(Organization.Organization),
          filter: 'last_known_institutions.id',
        },
      ],
    },
    {
      ...mappedType(Work),
      table: 'works',
      id: idOf('W'),
      fields: [
        { kind: 'column', field: 'title', column: 'title', search: 'title.search', sort: 'display_name' },
        {
          kind: 'column',
          field: 'year',
          column: 'publication_year',
          codec: 'number',
          filter: 'publication_year',
          sort: 'publication_year',
        },
        {
          kind: 'column',
          field: 'citations',
          column: 'cited_by_count',
          codec: 'number',
          filter: 'cited_by_count',
          sort: 'cited_by_count',
        },
        // `open_access.oa_url` may be a page about the work rather than its PDF.
        { kind: 'column', field: 'pdf', column: 'best_oa_location.pdf_url' },
        // The service holds a text as its words' positions, and sends it only for one work.
        {
          kind: 'column',
          field: 'abstract',
          column: 'abstract_inverted_index',
          codec: 'inverted-index',
          detail: true,
        },
        {
          kind: 'ref',
          field: 'authors',
          columns: ['authorships.*.author.id'],
          target: Type.getTypename(Person.Person),
          many: true,
          filter: 'author.id',
        },
      ],
    },
  ],
};

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 200;
const MAX_VALUES = 100;
const MAX_OFFSET = 10_000;

const PARAMS: ReadonlySet<string> = new Set(['filter', 'sort', 'select', 'per-page', 'cursor', 'page', 'api_key']);

type Value = string | number;

type Item = Record<string, unknown> & { id: string; display_name: string; cited_by_count: number };

/** Whether `text` holds `value`, in which a word that ends in a wildcard is the start of a word of the text. */
const findsText = (text: string, value: string): boolean =>
  value.includes('*')
    ? value.split(/\s+/).every((word) =>
        // Both are split alike, so that a stem with a hyphen finds the words it spans.
        word.endsWith('*') ? ` ${wordsOf(text)}`.includes(` ${wordsOf(word.slice(0, -1))}`) : text.includes(word),
      )
    : text.includes(value);

/** The words of a text, which letters and digits make, with one space between them. */
const wordsOf = (text: string): string =>
  text
    .split(/[^\p{L}\p{N}_]+/u)
    .filter((word) => word.length > 0)
    .join(' ');

/** What a collection can be filtered, searched and sorted by. */
type Definition<Row extends Item> = {
  /** The fields `select` may name, given apart from the rows as there may be none. */
  columns: readonly (keyof Row & string)[];
  texts: Record<string, (row: Row) => readonly string[]>;
  /** The values that the text filters which take only some of them take. */
  codes?: Record<string, readonly string[]>;
  /** Each is a filter and a sort. */
  numbers: Record<string, (row: Row) => number>;
  searches: Record<string, (row: Row) => string>;
};

type Collection = {
  list(params: URLSearchParams): unknown;
  record(id: string, params: URLSearchParams): unknown;
};

/** A request the service answers with an error. */
class RefusedError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const refuseName = (kind: string, name: string, valid: readonly string[]) =>
  new RefusedError(400, `${name} is not a valid ${kind}. Valid ${kind}s are: ${valid.join(', ')}.`);

/** The wording of the live service, which lists filters and sorts together. */
const refuseField = (name: string, valid: readonly string[]) =>
  new RefusedError(
    400,
    `${name} is not a valid field. Valid fields are underscore or hyphenated versions of: ${valid.join(', ')}`,
  );

const refuseSelect = (name: string, valid: readonly string[]) =>
  new RefusedError(400, `${name} is not a valid select field. Valid fields for select are: ${valid.join(', ')}.`);

/** The live service takes a name in either spelling. */
const toUnderscores = (name: string): string => name.replaceAll('-', '_');

/** An id as its last part, since a filter takes it with or without the address before it. */
const shorten = (id: string): string => (id.startsWith(PREFIX) ? id.slice(PREFIX.length) : id);

const compareValues = (left: Value, right: Value): number => (left < right ? -1 : left > right ? 1 : 0);

/** Unlike UTF-8 bytes, which put every capital before `a`. */
const fold = (value: Value): Value => (typeof value === 'string' ? value.toLowerCase() : value);

/** The text a filter value stands for; quotes are needed around a space, and in a list. */
const parseText = (name: string, value: string, listed: boolean): string => {
  const [, quoted] = /^"([^"]*)"$/.exec(value) ?? [];
  if (quoted !== undefined) {
    return quoted;
  }
  if (value.includes('"') || listed) {
    throw new RefusedError(400, `Invalid value for ${name}: ${value}.`);
  }
  if (/\s/.test(value)) {
    throw new RefusedError(400, `A space in a filter value means AND; put the value of ${name} in double quotes.`);
  }
  return value;
};

const readInteger = (params: URLSearchParams, name: string, fallback: number): number => {
  const text = params.get(name);
  if (text === null) {
    return fallback;
  }
  if (!/^[1-9]\d*$/.test(text)) {
    throw new RefusedError(400, `${name} must be a positive integer.`);
  }
  return Number(text);
};

const makeCollection = <Row extends Item>(
  rows: readonly Row[],
  caseless: readonly string[],
  definition: Definition<Row>,
): Collection => {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const { texts, codes = {}, numbers, searches } = definition;
  const columns: readonly string[] = definition.columns;
  const fields = [...new Set([texts, numbers, searches].flatMap((entries) => Object.keys(entries)))].sort();

  const parseFilter = (text: string): ((row: Row) => boolean) => {
    const separator = text.indexOf(':');
    const name = toUnderscores(text.slice(0, separator));
    const spelled = text.slice(separator + 1);
    if (separator === -1 || spelled === '') {
      throw new RefusedError(400, `Invalid filter: ${text}.`);
    }
    const negated = spelled.startsWith('!');
    const values = (negated ? spelled.slice(1) : spelled).split('|');
    if (values.length > MAX_VALUES) {
      throw new RefusedError(400, `Maximum number of values exceeded for ${name}: ${MAX_VALUES}.`);
    }
    if (values.some((value) => value === '' || value.startsWith('!'))) {
      throw new RefusedError(400, `Invalid filter: ${text}.`);
    }

    const matches = parseValues(name, values);
    return (row) => matches(row) !== negated;
  };

  /** Whether a row has one of `values` under the filter `name`. */
  const parseValues = (name: string, values: readonly string[]): ((row: Row) => boolean) => {
    if (Object.hasOwn(searches, name)) {
      return (row) => values.some((value) => findsText(searches[name](row).toLowerCase(), value.toLowerCase()));
    }
    if (Object.hasOwn(texts, name)) {
      // Text has no ranges, so a value with a leading `>` or `<` matches nothing.
      const operands = values.map((value) => parseText(name, value, values.length > 1));
      const toKey = (value: string) => (caseless.includes(name) ? shorten(value).toLowerCase() : shorten(value));
      const known = Object.hasOwn(codes, name) ? new Set(codes[name].map(toKey)) : undefined;
      const unknown = operands.find((value) => known && !known.has(toKey(value)));
      if (unknown !== undefined) {
        throw new RefusedError(400, `${unknown} is not a valid value for ${name}.`);
      }
      const keys = new Set(operands.map(toKey));
      return (row) => texts[name](row).some((value) => keys.has(toKey(value)));
    }
    if (!Object.hasOwn(numbers, name)) {
      throw refuseField(name, fields);
    }
    const tests = values.map((value) => {
      const [, comparison, digits] = /^([<>]?)(-?\d+(?:\.\d+)?)$/.exec(value) ?? [];
      if (digits === undefined) {
        throw new RefusedError(400, `Value for ${name} must be a number: ${value}.`);
      }
      const operand = Number(digits);
      return (actual: number) =>
        comparison === '>' ? actual > operand : comparison === '<' ? actual < operand : actual === operand;
    });
    return (row) => tests.some((test) => test(numbers[name](row)));
  };

  const readSort = (name: string): ((row: Row) => Value) => {
    if (Object.hasOwn(numbers, name)) {
      return numbers[name];
    }
    if (Object.hasOwn(texts, name)) {
      return (row) => texts[name](row)[0] ?? '';
    }
    throw fields.includes(name) ? new RefusedError(400, `Cannot sort by ${name}.`) : refuseField(name, fields);
  };

  const parseSort = (text: string): ((left: Row, right: Row) => number) => {
    const terms = text.split(',').map((term) => {
      const [name, direction = 'asc'] = term.split(':');
      if (direction !== 'asc' && direction !== 'desc') {
        throw refuseName('sort direction', direction, ['asc', 'desc']);
      }
      return { read: readSort(toUnderscores(name)), sign: direction === 'desc' ? -1 : 1 };
    });
    return (left, right) =>
      terms.reduce((result, { read, sign }) => result || sign * compareValues(fold(read(left)), fold(read(right))), 0);
  };

  const parseSelect = (params: URLSearchParams): ((row: Row) => Record<string, unknown>) => {
    const names = params.get('select')?.split(',');
    const unknown = names?.find((name) => !columns.includes(name));
    if (unknown !== undefined) {
      throw refuseSelect(unknown, columns);
    }
    return (row) => (names ? Object.fromEntries(names.map((name) => [name, row[name]])) : row);
  };

  return {
    list: (params) => {
      const filter = params.get('filter') ?? '';
      const sort = params.get('sort') ?? '';
      const cursor = params.get('cursor');
      const pageSize = readInteger(params, 'per-page', DEFAULT_PAGE_SIZE);
      const page = readInteger(params, 'page', 1);
      if (pageSize > MAX_PAGE_SIZE) {
        throw new RefusedError(400, `per-page must be at most ${MAX_PAGE_SIZE}.`);
      }
      if (cursor !== null && params.has('page')) {
        throw new RefusedError(400, 'cursor and page cannot be combined.');
      }
      if (cursor === null && page * pageSize > MAX_OFFSET) {
        throw new RefusedError(400, `Page numbers reach ${MAX_OFFSET} records; use a cursor for more.`);
      }

      const filters = filter === '' ? [] : filter.split(',').map(parseFilter);
      const select = parseSelect(params);
      const compare = parseSort(sort === '' ? 'cited_by_count:desc' : sort);
      const found = rows.filter((row) => filters.every((matches) => matches(row))).sort(compare);

      const start = cursor === null ? (page - 1) * pageSize : readCursor(cursor, filter, sort);
      const end = start + pageSize;
      return {
        meta: {
          count: found.length,
          per_page: pageSize,
          ...(cursor === null
            ? { page }
            : { page: null, next_cursor: end < found.length ? makeCursor(end, filter, sort) : null }),
        },
        results: found.slice(start, end).map(select),
      };
    },
    record: (id, params) => {
      const select = parseSelect(params);
      const row = byId.get(`${PREFIX}${id}`);
      if (!row) {
        throw new RefusedError(404, `No record: ${id}.`);
      }
      return select(row);
    },
  };
};

/** A cursor names its query, as one of another query must not page through this one. */
const makeCursor = (offset: number, filter: string, sort: string): string =>
  btoa(encodeURIComponent(JSON.stringify({ offset, filter, sort })));

const readCursor = (cursor: string, filter: string, sort: string): number => {
  if (cursor === '*') {
    return 0;
  }
  try {
    const parsed = JSON.parse(decodeURIComponent(atob(cursor)));
    if (parsed.filter === filter && parsed.sort === sort && Number.isInteger(parsed.offset)) {
      return parsed.offset;
    }
  } catch {
    // An undecodable cursor is refused below, as one of another query is.
  }
  throw new RefusedError(400, 'Invalid cursor.');
};

const times = <T>(count: number, make: (index: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => make(index));

/** The abstract of the work with a title, which repeats a word as a real one does. */
export const abstractOf = (title: string): string => `We study ${title} and we report what ${title} shows.`;

/** A text as OpenAlex holds it: each word with the positions it has. */
const invert = (text: string): Record<string, number[]> => {
  const index: Record<string, number[]> = {};
  text
    .split(' ')
    .forEach((word, position) => (index[word] = [...(Object.hasOwn(index, word) ? index[word] : []), position]));
  return index;
};

/** A PDF of one page that shows `title`, as a `data:` address, so that opening it takes no network. */
const makePdf = (title: string): string => {
  const text = title.replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&');
  const content = `BT /F1 24 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let file = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = file.length;
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const start = file.length;
  const entries = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return `data:application/pdf;base64,${btoa(file)}`;
};

// The generator's seed is global, so rows are drawn at once, where nothing else can draw in between.
const makeCollections = (size: OpenAlexSize, caseless: readonly string[]): Record<string, Collection> => {
  random.seed(1);
  const institutions = times(size.institutions, (index) => {
    const name = random.company.name();
    return {
      id: `${PREFIX}I${index}`,
      // Lowercase names make the order of the service differ from that of UTF-8 bytes.
      display_name: index % 7 === 0 ? name.toLowerCase() : name,
      country_code: random.helpers.arrayElement(COUNTRY_CODES),
      homepage_url: index % 5 === 0 ? null : `https://institution-${index}.example.com`,
      works_count: random.number.int({ min: 0, max: 1_000 }),
      cited_by_count: random.number.int({ min: 0, max: 10_000 }),
    };
  });
  const authors = times(size.authors, (index) => ({
    id: `${PREFIX}A${index}`,
    display_name: random.person.fullName(),
    orcid: null,
    works_count: random.number.int({ min: 0, max: 100 }),
    cited_by_count: random.number.int({ min: 0, max: 1_000 }),
    last_known_institutions:
      index % 10 === 9 || institutions.length === 0
        ? []
        : [index, index + 1]
            .map((position) => institutions[position % institutions.length])
            .map(({ id, display_name }) => ({ id, display_name })),
  }));
  const works = times(size.works, (index) => {
    const title = random.commerce.productName();
    return {
      id: `${PREFIX}W${index}`,
      title,
      display_name: title,
      publication_year: random.number.int({ min: 2000, max: 2025 }),
      cited_by_count: random.number.int({ min: 0, max: 100 }),
      authorships: times(
        Math.min(1 + (index % 3), authors.length),
        (position) => authors[(index + position) % authors.length],
      ).map(({ id, display_name }) => ({ author: { id, display_name } })),
      // A getter, as few of many works are ever sent. Some have no free copy, and some a page but no PDF.
      get best_oa_location() {
        return index % 4 === 3 ? null : { pdf_url: index % 4 === 2 ? null : makePdf(title) };
      },
      // Some works have no abstract.
      get abstract_inverted_index() {
        return index % 5 === 4 ? null : invert(abstractOf(title));
      },
    };
  });

  return {
    institutions: makeCollection(institutions, caseless, {
      columns: ['id', 'display_name', 'country_code', 'homepage_url', 'works_count', 'cited_by_count'],
      texts: {
        openalex: ({ id }) => [id],
        display_name: ({ display_name }) => [display_name],
        country_code: ({ country_code }) => [country_code],
      },
      codes: { country_code: COUNTRY_CODES },
      numbers: {
        works_count: ({ works_count }) => works_count,
        cited_by_count: ({ cited_by_count }) => cited_by_count,
      },
      searches: { 'display_name.search': ({ display_name }) => display_name },
    }),
    authors: makeCollection(authors, caseless, {
      columns: ['id', 'display_name', 'orcid', 'works_count', 'cited_by_count', 'last_known_institutions'],
      texts: {
        'openalex': ({ id }) => [id],
        'display_name': ({ display_name }) => [display_name],
        'last_known_institutions.id': ({ last_known_institutions }) => last_known_institutions.map(({ id }) => id),
      },
      numbers: {
        works_count: ({ works_count }) => works_count,
        cited_by_count: ({ cited_by_count }) => cited_by_count,
      },
      searches: { 'display_name.search': ({ display_name }) => display_name },
    }),
    works: makeCollection(works, caseless, {
      columns: [
        'id',
        'title',
        'display_name',
        'publication_year',
        'cited_by_count',
        'authorships',
        'best_oa_location',
        'abstract_inverted_index',
      ],
      texts: {
        'openalex': ({ id }) => [id],
        'display_name': ({ display_name }) => [display_name],
        'author.id': ({ authorships }) => authorships.map(({ author }) => author.id),
      },
      numbers: {
        publication_year: ({ publication_year }) => publication_year,
        cited_by_count: ({ cited_by_count }) => cited_by_count,
      },
      searches: {
        'title.search': ({ title }) => title,
        'display_name.search': ({ display_name }) => display_name,
      },
    }),
  };
};

/** A service over generated rows, which are the same for the same size. */
export const makeOpenAlexService = (
  size: OpenAlexSize,
  { keyless = false, caseless = [] }: OpenAlexServiceOptions = {},
): OpenAlexService => {
  const collections = makeCollections(size, caseless);
  const requests: string[] = [];
  let refusal: { status: number; after: number } | undefined;

  const answer = (request: Request): unknown => {
    const { pathname, searchParams } = new URL(request.url);
    const [name, id, ...rest] = pathname.slice(1).split('/').map(decodeURIComponent);
    if (request.method !== 'GET') {
      throw new RefusedError(405, `Method not allowed: ${request.method}.`);
    }
    if (!Object.hasOwn(collections, name) || rest.length > 0) {
      throw new RefusedError(404, `No such address: ${pathname}.`);
    }
    for (const param of searchParams.keys()) {
      if (!PARAMS.has(param)) {
        throw refuseName('parameter', param, [...PARAMS]);
      }
    }
    const cursor = searchParams.get('cursor');
    if (keyless && cursor !== null && cursor !== '*' && !searchParams.has('api_key')) {
      throw new RefusedError(401, 'An API key is required to page past the first page.');
    }
    return id === undefined ? collections[name].list(searchParams) : collections[name].record(id, searchParams);
  };

  const serve = (request: Request): Response => {
    const { pathname, search } = new URL(request.url);
    requests.push(`${pathname}${search}`);
    try {
      if (refusal && refusal.after === 0) {
        const message = refusal.status === 403 ? 'Daily budget is spent.' : 'Refused.';
        throw new RefusedError(refusal.status, message);
      }
      if (refusal) {
        refusal.after--;
      }
      return Response.json(answer(request));
    } catch (error) {
      if (error instanceof RefusedError) {
        return Response.json({ error: 'Refused.', message: error.message }, { status: error.status });
      }
      throw error;
    }
  };

  return {
    // An `async` arrow turns a throw into a rejection, as `fetch` does.
    fetch: async (request) => serve(request),
    requests,
    refuse: (status, after = 0) => {
      refusal = status === undefined ? undefined : { status, after };
    },
  };
};
