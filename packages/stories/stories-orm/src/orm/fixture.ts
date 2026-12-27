//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

const SCHEMA = [
  `CREATE TABLE companies (
    company_id INTEGER PRIMARY KEY,
    legal_name TEXT NOT NULL,
    blurb TEXT,
    stage INTEGER NOT NULL,
    homepage TEXT,
    rev INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE employees (
    emp_id INTEGER PRIMARY KEY,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    title TEXT,
    dept TEXT,
    email TEXT,
    company_id INTEGER NOT NULL REFERENCES companies(company_id),
    rev INTEGER NOT NULL DEFAULT 1
  )`,
  'CREATE INDEX companies_legal_name ON companies(legal_name)',
  'CREATE INDEX employees_company ON employees(company_id, last_name)',
];

const PREFIXES = [
  'Blue',
  'North',
  'Iron',
  'Bright',
  'Quiet',
  'Red',
  'Silver',
  'Stone',
  'Amber',
  'Wild',
  'Clear',
  'Deep',
];
const NOUNS = [
  'River',
  'Harbor',
  'Field',
  'Forge',
  'Orchard',
  'Summit',
  'Lantern',
  'Meadow',
  'Anchor',
  'Canyon',
  'Grove',
];
const SUFFIXES = [
  'Labs',
  'Systems',
  'Holdings',
  'Works',
  'Partners',
  'Logistics',
  'Analytics',
  'Robotics',
  'Foods',
  'Energy',
];
const FIRST = [
  'Ada',
  'Alan',
  'Grace',
  'Linus',
  'Barbara',
  'Edsger',
  'Radia',
  'Ken',
  'Margaret',
  'Dennis',
  'Frances',
  'Tim',
];
const LAST = [
  'Lovelace',
  'Turing',
  'Hopper',
  'Torvalds',
  'Liskov',
  'Dijkstra',
  'Perlman',
  'Thompson',
  'Hamilton',
  'Ritchie',
];
const TITLES = ['Engineer', 'Designer', 'Analyst', 'Director', 'Manager', 'Researcher', 'Accountant', 'Counsel'];
const DEPTS = ['Engineering', 'Design', 'Finance', 'Sales', 'Operations', 'Legal', 'Research'];

/** Small deterministic generator, so every run builds the same database. */
const makeRandom = (seed: number) => {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (max: number) => Math.floor(next() * max),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
  };
};

export type FixtureOptions = {
  companies: number;
  employees: number;
  seed?: number;
};

export type FixtureStats = FixtureOptions & { elapsedMs: number };

/** SQLite caps bound parameters per statement at 32,766. */
const ROWS_PER_INSERT = 2_000;

const insertRows = (sql: SqlClient.SqlClient, table: string, columns: readonly string[], rows: unknown[][]) =>
  Effect.gen(function* () {
    const tuple = `(${columns.map(() => '?').join(',')})`;
    for (let offset = 0; offset < rows.length; offset += ROWS_PER_INSERT) {
      const chunk = rows.slice(offset, offset + ROWS_PER_INSERT);
      yield* sql.unsafe(
        `INSERT INTO ${table} (${columns.join(',')}) VALUES ${chunk.map(() => tuple).join(',')}`,
        chunk.flat(),
      );
    }
  });

/**
 * Creates the foreign `crm` schema and fills it.
 * Nothing here knows about ECHO: the tables stand in for a database another system owns.
 */
export const createFixture = (
  options: FixtureOptions,
): Effect.Effect<FixtureStats, SqlError.SqlError, SqlClient.SqlClient> =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const start = performance.now();
    const random = makeRandom(options.seed ?? 1);
    for (const statement of SCHEMA) {
      yield* sql.unsafe(statement);
    }

    const companies: unknown[][] = [];
    for (let id = 1; id <= options.companies; id++) {
      const name = `${random.pick(PREFIXES)} ${random.pick(NOUNS)} ${random.pick(SUFFIXES)} ${id}`;
      const slug = name.toLowerCase().replaceAll(' ', '-');
      companies.push([id, name, `${name} is a fixture company.`, random.int(5), `https://${slug}.example.com`]);
    }

    const employees: unknown[][] = [];
    for (let id = 1; id <= options.employees; id++) {
      const first = random.pick(FIRST);
      const last = random.pick(LAST);
      const company = 1 + random.int(options.companies);
      const email = `${first}.${last}.${id}@example.com`.toLowerCase();
      employees.push([id, first, last, random.pick(TITLES), random.pick(DEPTS), email, company]);
    }

    yield* sql.withTransaction(
      Effect.gen(function* () {
        yield* insertRows(sql, 'companies', ['company_id', 'legal_name', 'blurb', 'stage', 'homepage'], companies);
        yield* insertRows(
          sql,
          'employees',
          ['emp_id', 'first_name', 'last_name', 'title', 'dept', 'email', 'company_id'],
          employees,
        );
      }),
    );

    return { ...options, elapsedMs: performance.now() - start };
  });
