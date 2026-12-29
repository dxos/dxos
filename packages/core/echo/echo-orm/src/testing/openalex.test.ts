//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type OpenAlexService, makeOpenAlexService } from './openalex.ts';

const BASE = 'https://api.openalex.org';
const size = { institutions: 60, authors: 120, works: 80 };

type Item = Record<string, unknown> & { id: string };
type Body = { meta: { count: number; next_cursor?: string | null }; results: Item[] };

const send = (service: OpenAlexService, path: string) => service.fetch(new Request(`${BASE}/${path}`));

const list = async (service: OpenAlexService, path: string): Promise<Body> => {
  const response = await send(service, path);
  if (!response.ok) {
    throw new Error(`${response.status}: ${await response.text()}`);
  }
  return response.json();
};

const idsOf = ({ results }: Body): string[] => results.map(({ id }) => id);

describe('in-process OpenAlex service', () => {
  test('holds the same rows each time, with ids as URLs', async ({ expect }) => {
    const first = await list(makeOpenAlexService(size), 'institutions?per-page=200');
    const second = await list(makeOpenAlexService(size), 'institutions?per-page=200');
    expect(first).toEqual(second);
    expect(first.meta.count).toBe(60);
    expect(new Set(idsOf(first)).size).toBe(60);
    expect(idsOf(first)).toContain('https://openalex.org/I1');
  });

  test('an author has two institutions, and every tenth none', async ({ expect }) => {
    const service = makeOpenAlexService(size);
    const institutionsOf = async (id: string) => {
      const response = await send(service, `authors/${id}`);
      const author: { last_known_institutions: Item[] } = await response.json();
      return author.last_known_institutions.map((institution) => institution.id);
    };
    expect(await institutionsOf('A67')).toEqual(['https://openalex.org/I7', 'https://openalex.org/I8']);
    expect(await institutionsOf('A59')).toEqual([]);
  });

  test('refuses what the live service refuses', async ({ expect }) => {
    const service = makeOpenAlexService(size);
    const values = (count: number) => Array.from({ length: count }, (_, index) => `"I${index}"`).join('|');
    for (const query of [
      'per-page=201',
      'per-page=0',
      'per-page=200&page=51',
      'page=0',
      'page=1&cursor=*',
      'cursor=nonsense',
      `filter=openalex:${values(101)}`,
      'filter=nosuch:1',
      'filter=nosuch.search:x',
      'filter=display_name',
      'filter=display_name:',
      'filter=works_count:many',
      'filter=display_name:"a"|!"b"',
      'filter=display_name:stanford university',
      'filter=display_name:"stanford',
      'filter=display_name:a|b',
      'filter=openalex:I1|I2',
      'filter=works_count:"1"',
      'filter=country_code:"nosuch"',
      'sort=nosuch',
      'sort=works_count:up',
      'select=nosuch',
      'select=geo.city',
      'nosuch=1',
    ]) {
      expect((await send(service, `institutions?${query}`)).status, query).toBe(400);
    }
    for (const query of ['per-page=200&page=50', `filter=openalex:${values(100)}`]) {
      expect((await send(service, `institutions?${query}`)).status, query).toBe(200);
    }
    const messageOf = async (query: string) => (await (await send(service, `institutions?${query}`)).json()).message;
    const fields = 'nosuch is not a valid field. Valid fields are underscore or hyphenated versions of: ';
    const names = 'cited_by_count, country_code, display_name, display_name.search, openalex, works_count';
    expect(await messageOf('filter=nosuch:1,other:1')).toBe(fields + names);
    expect(await messageOf('sort=nosuch')).toBe(fields + names);
    expect(await messageOf('select=nosuch')).toMatch(
      /^nosuch is not a valid select field\. Valid fields for select are: id, .*\.$/,
    );
    expect((await send(service, 'institutions?filter=display-name:"x"&sort=works-count')).status).toBe(200);
    expect((await send(service, 'nosuch')).status).toBe(404);
    const empty = makeOpenAlexService({ institutions: 0, authors: 0, works: 0 });
    expect(await list(empty, 'works?select=id&cursor=*')).toMatchObject({ meta: { count: 0 }, results: [] });
    expect((await send(empty, 'works?filter=publication_year:many')).status).toBe(400);
  });

  test('a cursor pages through every row once and ends with null', async ({ expect }) => {
    const service = makeOpenAlexService(size);
    const found: string[] = [];
    let cursor: string | null | undefined = '*';
    let pages = 0;
    while (cursor) {
      const body: Body = await list(service, `institutions?per-page=25&cursor=${encodeURIComponent(cursor)}`);
      expect(body.meta.count).toBe(60);
      found.push(...idsOf(body));
      cursor = body.meta.next_cursor;
      pages++;
    }
    expect(cursor).toBeNull();
    expect(pages).toBe(3);
    expect(new Set(found).size).toBe(60);
  });

  test('a cursor belongs to its query, and holds for any page size', async ({ expect }) => {
    const service = makeOpenAlexService(size);
    const { meta } = await list(service, 'institutions?per-page=10&cursor=*');
    const cursor = encodeURIComponent(meta.next_cursor ?? '');
    const whole = await list(service, 'institutions?per-page=200');
    expect(idsOf(await list(service, `institutions?per-page=30&cursor=${cursor}`))).toEqual(idsOf(whole).slice(10, 40));
    expect((await send(service, `institutions?sort=works_count&cursor=${cursor}`)).status).toBe(400);
  });

  test('page numbers reach the same rows', async ({ expect }) => {
    const service = makeOpenAlexService(size);
    const whole = await list(service, 'institutions?per-page=200');
    const page = await list(service, 'institutions?per-page=20&page=3');
    expect(idsOf(page)).toEqual(idsOf(whole).slice(40));
    expect(page.meta).not.toHaveProperty('next_cursor');
  });

  test('filters: and, or, not, ranges and search', async ({ expect }) => {
    const service = makeOpenAlexService(size);
    const all = (await list(service, 'works?per-page=200')).results;
    const matching = async (filter: string) => (await list(service, `works?per-page=200&filter=${filter}`)).results;
    const count = (predicate: (work: Item) => boolean) => all.filter(predicate).length;
    const year = (work: Item) => Number(work.publication_year);

    expect(await matching('publication_year:>2010')).toHaveLength(count((work) => year(work) > 2010));
    expect(await matching('publication_year:<2010')).toHaveLength(count((work) => year(work) < 2010));
    expect(await matching('publication_year:!2010')).toHaveLength(count((work) => year(work) !== 2010));
    expect(await matching('publication_year:>2005,publication_year:<2015')).toHaveLength(
      count((work) => year(work) > 2005 && year(work) < 2015),
    );
    expect(await matching('openalex:"W1"|"W2"|"https://openalex.org/W3"')).toHaveLength(3);

    const word = String(all[0].title).slice(0, 5);
    const found = await matching(`title.search:${encodeURIComponent(word.toUpperCase())}`);
    expect(found).toHaveLength(count((work) => String(work.title).toLowerCase().includes(word.toLowerCase())));
    expect(found.length).toBeGreaterThan(0);
  });

  test('text is matched whole and in its own case, quoted or not', async ({ expect }) => {
    const service = makeOpenAlexService(size);
    const { results } = await list(service, 'institutions?per-page=200');
    const name = results.map((item) => String(item.display_name)).find((name) => /^[A-Z]\S* \S/.test(name)) ?? '';
    const matching = async (value: string) =>
      (await list(service, `institutions?filter=display_name:${encodeURIComponent(value)}`)).results;
    const found = await matching(`"${name}"`);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((item) => item.display_name === name)).toBe(true);
    expect(await matching(`"${name.toLowerCase()}"`)).toEqual([]);
    expect(await matching(name.split(' ')[0])).toEqual([]);
  });

  test('text is matched in any case where the service is made to', async ({ expect }) => {
    const service = makeOpenAlexService(size, { caseless: ['country_code'] });
    const countOf = async (filter: string) => (await list(service, `institutions?filter=${filter}`)).meta.count;
    expect(await countOf('country_code:"US"')).toBeGreaterThan(0);
    expect(await countOf('country_code:"us"')).toBe(await countOf('country_code:"US"'));
    expect((await send(service, 'institutions?filter=country_code:"nosuch"')).status).toBe(400);
    const [{ display_name: name }] = (await list(service, 'institutions?per-page=1')).results;
    expect(await countOf(`display_name:"${String(name).toUpperCase()}"`)).toBe(0);
  });

  test('without a key, only the first page of a cursor is served', async ({ expect }) => {
    const service = makeOpenAlexService(size, { keyless: true });
    const { meta } = await list(service, 'institutions?per-page=10&cursor=*');
    const next = `institutions?per-page=10&cursor=${encodeURIComponent(meta.next_cursor ?? '')}`;
    const refused = await send(service, next);
    expect(refused.status).toBe(401);
    expect(await refused.text()).toContain('API key');
    expect((await send(service, `${next}&api_key=test-key`)).status).toBe(200);
  });

  test('a filter on a list matches any of its elements', async ({ expect }) => {
    const { results } = await list(
      makeOpenAlexService(size),
      'authors?per-page=200&filter=last_known_institutions.id:I7',
    );
    expect(results.map(({ id }) => id).sort()).toEqual([
      'https://openalex.org/A6',
      'https://openalex.org/A66',
      'https://openalex.org/A67',
      'https://openalex.org/A7',
    ]);
  });

  test('sorts by several keys, and text without regard to case', async ({ expect }) => {
    const service = makeOpenAlexService(size);
    const names = (await list(service, 'institutions?per-page=200&sort=display_name')).results.map((item) =>
      String(item.display_name),
    );
    const bytes = [...names].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
    const folded = names.map((name) => name.toLowerCase());
    expect(folded).toEqual([...folded].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0)));
    expect(names).not.toEqual(bytes);

    const works = (await list(service, 'works?per-page=200&sort=publication_year:desc,cited_by_count')).results;
    for (const [index, work] of works.slice(1).entries()) {
      const previous = works[index];
      const years = Number(previous.publication_year) - Number(work.publication_year);
      expect(years > 0 || (years === 0 && Number(previous.cited_by_count) <= Number(work.cited_by_count))).toBe(true);
    }
  });

  test('select names the fields of a list and of a record; an unknown record is a 404', async ({ expect }) => {
    const service = makeOpenAlexService(size);
    const { results } = await list(service, 'institutions?per-page=1&select=id,display_name');
    expect(Object.keys(results[0])).toEqual(['id', 'display_name']);
    const record = await send(service, 'institutions/I7?select=id');
    expect(await record.json()).toEqual({ id: 'https://openalex.org/I7' });
    expect((await send(service, 'institutions/I7?select=nosuch')).status).toBe(400);
    expect((await send(service, 'institutions/I999')).status).toBe(404);
  });

  test('refuses on demand, after some requests, and records each request', async ({ expect }) => {
    const service = makeOpenAlexService(size);
    service.refuse(429, 1);
    expect((await send(service, 'works?per-page=1')).status).toBe(200);
    expect((await send(service, 'works?per-page=2')).status).toBe(429);
    service.refuse(403);
    const response = await send(service, 'works?per-page=3');
    expect(response.status).toBe(403);
    expect(await response.text()).toContain('budget');
    service.refuse(undefined);
    expect((await send(service, 'works?per-page=4')).status).toBe(200);
    expect(service.requests).toEqual([1, 2, 3, 4].map((count) => `/works?per-page=${count}`));
  });
});
