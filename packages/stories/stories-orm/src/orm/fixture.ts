//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { random } from '@dxos/random';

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
    // The generator's seed is global, so the same seed builds the same database.
    random.seed(options.seed ?? 1);
    for (const statement of SCHEMA) {
      yield* sql.unsafe(statement);
    }

    const companyName = random.helpers.unique(
      () => `${random.person.lastName()} & ${random.person.lastName()} ${random.helpers.arrayElement(SUFFIXES)}`,
    );
    const companies: unknown[][] = [];
    for (let id = 1; id <= options.companies; id++) {
      const name = companyName();
      const slug = name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      companies.push([
        id,
        name,
        `${name} is a fixture company.`,
        random.number.int({ min: 0, max: 4 }),
        `https://${slug}.example.com`,
      ]);
    }

    const employees: unknown[][] = [];
    for (let id = 1; id <= options.employees; id++) {
      const first = random.person.firstName();
      const last = random.person.lastName();
      const company = random.number.int({ min: 1, max: options.companies });
      const email = `${first}.${last}.${id}@example.com`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[^a-z0-9.@]+/g, '');
      employees.push([id, first, last, random.person.jobTitle(), random.commerce.department(), email, company]);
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
