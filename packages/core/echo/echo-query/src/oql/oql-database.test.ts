//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Obj, Ref, Relation, Scope } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { TestSchema } from '@dxos/echo/testing';

import { type CompileOptions } from './compiler.ts';
import { formatError, toQuery } from './index.ts';

const TYPES = [
  TestSchema.Person,
  TestSchema.Organization,
  TestSchema.Task,
  TestSchema.HasManager,
  TestSchema.EmployedBy,
];

const types: CompileOptions['types'] = (name) =>
  ({
    Person: TestSchema.Person,
    Organization: TestSchema.Organization,
    Task: TestSchema.Task,
    HasManager: TestSchema.HasManager,
    EmployedBy: TestSchema.EmployedBy,
  })[name];

describe('OQL against a database', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    const peer = await builder.createPeer({ types: TYPES });
    db = await peer.createDatabase();

    const dxos = db.add(Obj.make(TestSchema.Organization, { name: 'DXOS' }));
    const acme = db.add(Obj.make(TestSchema.Organization, { name: 'Acme' }));
    const person = (name: string, age: number, employer: TestSchema.Organization, city: string) =>
      db.add(
        Obj.make(TestSchema.Person, { name, age, employer: Ref.make(employer), address: { city, coordinates: {} } }),
      );
    const ada = person('Ada', 36, dxos, 'London');
    const bob = person('Bob', 25, dxos, 'Paris');
    const cyd = person('Cyd', 41, acme, 'Paris');

    db.add(Relation.make(TestSchema.HasManager, { [Relation.Source]: bob, [Relation.Target]: ada }));
    db.add(Relation.make(TestSchema.EmployedBy, { [Relation.Source]: ada, [Relation.Target]: dxos, role: 'CTO' }));
    db.add(Relation.make(TestSchema.EmployedBy, { [Relation.Source]: cyd, [Relation.Target]: acme, role: 'CEO' }));

    const child = db.add(Obj.make(TestSchema.Task, { title: 'Write parser', assignee: Ref.make(bob) }));
    const parent = db.add(
      Obj.make(TestSchema.Task, { title: 'Ship OQL', assignee: Ref.make(ada), subTasks: [Ref.make(child)] }),
    );
    Obj.setParent(child, parent);
    await db.flush({ indexes: true });
  });

  afterEach(async () => {
    await builder.close();
  });

  const run = async (text: string, options: CompileOptions = {}) => {
    const query = Result.getOrThrowWith(toQuery(text, { types, ...options }), (error) => new Error(formatError(error)));
    return db.query(query).run();
  };

  const names = async (text: string, options?: CompileOptions) => {
    const objects: { name?: string; title?: string }[] = await run(text, options);
    return objects.map((object) => object.name ?? object.title).sort();
  };

  test('filters, order and limit', async ({ expect }) => {
    expect(await names('SELECT p FROM /Person p WHERE p.age > 30')).toEqual(['Ada', 'Cyd']);
    expect(
      await names("SELECT p FROM /Person p WHERE p.address.city = 'Paris' AND p.age < $1", { params: [30] }),
    ).toEqual(['Bob']);
    expect(await names("SELECT p FROM /Person p WHERE p.name = 'Ada' OR p.age > 40")).toEqual(['Ada', 'Cyd']);
    const ordered: { name?: string }[] = await run('SELECT p FROM /Person p ORDER BY p.age DESC LIMIT 2');
    expect(ordered.map((person) => person.name)).toEqual(['Cyd', 'Ada']);
  });

  test('references in both directions', async ({ expect }) => {
    expect(await names("SELECT o FROM /Person p, p.employer o WHERE p.name = 'Cyd'")).toEqual(['Acme']);
    expect(await names("SELECT p FROM /Person p, p.employer o WHERE o.name = 'DXOS'")).toEqual(['Ada', 'Bob']);
  });

  test('relations in both directions', async ({ expect }) => {
    expect(await names("SELECT m FROM /Person p, p -[HasManager]-> m WHERE p.name = 'Bob'")).toEqual(['Ada']);
    expect(await names("SELECT p FROM /Person p, p -[HasManager]-> m WHERE m.name = 'Ada'")).toEqual(['Bob']);
    expect(await names("SELECT e FROM /Organization o, o <-[EmployedBy]- e WHERE o.name = 'Acme'")).toEqual(['Cyd']);
    const roles: { role?: string }[] = await run("SELECT r FROM /Person p, p -[r:EmployedBy]-> o WHERE p.name = 'Ada'");
    expect(roles.map((relation) => relation.role)).toEqual(['CTO']);
  });

  test('hierarchy', async ({ expect }) => {
    expect(await names("SELECT c FROM /Task t, CHILDREN(t) c WHERE t.title = 'Ship OQL'")).toEqual(['Write parser']);
    expect(await names("SELECT t FROM /Task c, PARENT(c) t WHERE c.title = 'Write parser'")).toEqual(['Ship OQL']);
  });

  test('set operators and subquery', async ({ expect }) => {
    expect(
      await names("SELECT p FROM /Person p WHERE p.age > 40 UNION SELECT o FROM /Organization o WHERE o.name = 'DXOS'"),
    ).toEqual(['Cyd', 'DXOS']);
    expect(
      await names("SELECT p FROM /Person p EXCEPT SELECT p FROM /Person p WHERE p.address.city = 'Paris'"),
    ).toEqual(['Ada']);
    expect(
      await names('SELECT p FROM /Person p WHERE p.name IN (SELECT q.name FROM /Person q WHERE q.age > 30)', {
        scope: [Scope.space()],
      }),
    ).toEqual(['Ada', 'Cyd']);
  });

  test('aggregates', async ({ expect }) => {
    expect(await run('SELECT COUNT(*) AS n, MAX(p.age) AS oldest FROM /Person p')).toMatchObject([
      { n: 3, oldest: 41 },
    ]);
  });
});
