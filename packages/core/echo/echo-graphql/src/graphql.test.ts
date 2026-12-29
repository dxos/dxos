//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';
import { type GraphQLSchema } from 'graphql';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Filter, Obj, Order, Query, Ref, Relation } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { TestSchema } from '@dxos/echo/testing';
import * as EffectEx from '@dxos/effect/EffectEx';

import { type QueryOptions, compile, execute, formatError, makeSchema, print } from './index.ts';

const TYPES = [
  TestSchema.Person,
  TestSchema.Organization,
  TestSchema.Task,
  TestSchema.HasManager,
  TestSchema.EmployedBy,
];

const makeTestSchema = (): GraphQLSchema =>
  Result.getOrThrowWith(makeSchema({ types: TYPES }), (error) => new Error(error.message));

describe('schema', () => {
  test('a type per ECHO type, with its references, relations and referrers', ({ expect }) => {
    const text = print(makeTestSchema());
    expect(text).toContain('type Person {');
    expect(text).toContain('employer: Organization');
    expect(text).toContain('tasks: [Task!]!');
    expect(text).toContain('address: PersonAddress');
    // Person is the source of the relation, Organization its target.
    expect(text).toMatch(/type Person \{[^}]*\n  employedBy\(/);
    expect(text).toMatch(/type Organization \{[^}]*\n  employedByInverse\(/);
    // Organization is referenced by `Person.employer`.
    expect(text).toMatch(/type Organization \{[^}]*\n  personByEmployer\(/);
    expect(text).toMatch(/type EmployedBy \{[^}]*source: Person[^}]*target: Organization/);
    expect(text).toContain('person(where: PersonWhere, orderBy: [PersonOrder!], limit: Int, offset: Int): [Person!]!');
  });

  test('two types with one name are rejected', ({ expect }) => {
    const result = makeSchema({ types: [TestSchema.Person, TestSchema.Person] });
    expect(Result.isFailure(result) && result.failure.message).toContain('both map to the GraphQL type Person');
  });
});

describe('compile', () => {
  const schema = makeTestSchema();
  const queries = (text: string, options?: QueryOptions) =>
    Result.getOrThrowWith(compile(schema, text, options), (error) => new Error(formatError(error)));
  const failure = (text: string, options?: QueryOptions) =>
    Result.getOrThrowWith(Result.flip(compile(schema, text, options)), () => new Error(`compiled: ${text}`));

  test('a root field is the ECHO query a builder would make', ({ expect }) => {
    const [{ key, field, query }] = queries(
      '{ adults: person(where: { age: { gt: 30 } }, orderBy: [{ field: age, direction: DESC }], limit: 2) { name } }',
    );
    expect(key).toEqual('adults');
    expect(field).toEqual('person');
    expect(query.ast).toEqual(
      Query.select(Filter.type(TestSchema.Person, { age: Filter.gt(30) }))
        .orderBy(Order.property('age', 'desc'))
        .limit(2).ast,
    );
  });

  test('variables, nested structs and boolean operators', ({ expect }) => {
    const [{ query }] = queries(
      'query ($city: String) { person(where: { address: { city: { eq: $city } }, OR: [{ name: { eq: "Ada" } }, { age: { gt: 40 } }] }) { id } }',
      { variables: { city: 'Paris' } },
    );
    expect(query.ast).toEqual(
      Query.select(
        Filter.and(
          Filter.type(TestSchema.Person, { address: { city: Filter.eq('Paris') } }),
          Filter.or(
            Filter.type(TestSchema.Person, { name: Filter.eq('Ada') }),
            Filter.type(TestSchema.Person, { age: Filter.gt(40) }),
          ),
        ),
      ).ast,
    );
  });

  test('errors carry a position', ({ expect }) => {
    expect(formatError(failure('{ person { nam } }'))).toEqual(
      'line 1, column 12: Cannot query field "nam" on type "Person". Did you mean "name"?',
    );
    expect(formatError(failure('{ person { name }'))).toMatch(/^line 1, column 18: Syntax Error/);
    expect(failure('mutation { person { name } }').message).toBeDefined();
    expect(failure('query ($n: Int!) { person(limit: $n) { name } }').message).toContain('$n');
  });
});

describe('execute', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;
  const schema = makeTestSchema();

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
    db.add(Obj.make(TestSchema.Task, { title: 'Ship it', assignee: Ref.make(ada), subTasks: [Ref.make(child)] }));
    await db.flush({ indexes: true });
  });

  afterEach(async () => {
    await builder.close();
  });

  const run = async (text: string, options?: QueryOptions) => {
    const { data, errors } = await EffectEx.runPromise(execute(schema, db, text, options));
    if (errors) {
      throw new Error(errors.map((error) => error.message).join('; '));
    }
    // The executor builds `data` on a null prototype, which `toEqual` tells apart from a literal.
    return JSON.parse(JSON.stringify(data));
  };

  test('filter, order and page', async ({ expect }) => {
    expect(
      await run('{ person(where: { age: { gt: 30 } }, orderBy: [{ field: age, direction: DESC }]) { name age } }'),
    ).toEqual({
      person: [
        { name: 'Cyd', age: 41 },
        { name: 'Ada', age: 36 },
      ],
    });
    expect(await run('{ person(orderBy: [{ field: name }], limit: 1, offset: 1) { name } }')).toEqual({
      person: [{ name: 'Bob' }],
    });
    expect(
      await run('query ($city: String) { person(where: { address: { city: { eq: $city } } }) { address { city } } }', {
        variables: { city: 'London' },
      }),
    ).toEqual({ person: [{ address: { city: 'London' } }] });
  });

  test('references, forward and back', async ({ expect }) => {
    expect(await run('{ person(where: { name: { eq: "Cyd" } }) { employer { name } } }')).toEqual({
      person: [{ employer: { name: 'Acme' } }],
    });
    expect(
      await run(
        '{ organization(where: { name: { eq: "DXOS" } }) { personByEmployer(orderBy: [{ field: name }]) { name } } }',
      ),
    ).toEqual({ organization: [{ personByEmployer: [{ name: 'Ada' }, { name: 'Bob' }] }] });
    expect(await run('{ task(where: { title: { eq: "Ship it" } }) { subTasks { title assignee { name } } } }')).toEqual(
      {
        task: [{ subTasks: [{ title: 'Write parser', assignee: { name: 'Bob' } }] }],
      },
    );
  });

  test('relations, from both ends', async ({ expect }) => {
    expect(
      await run(
        '{ person(where: { name: { eq: "Ada" } }) { employedBy { role target { name } } hasManagerInverse { source { name } } } }',
      ),
    ).toEqual({
      person: [
        { employedBy: [{ role: 'CTO', target: { name: 'DXOS' } }], hasManagerInverse: [{ source: { name: 'Bob' } }] },
      ],
    });
    expect(await run('{ employedBy(where: { role: { eq: "CEO" } }) { source { name } } }')).toEqual({
      employedBy: [{ source: { name: 'Cyd' } }],
    });
    expect(
      await run(
        '{ organization(where: { name: { eq: "Acme" } }) { employedByInverse(where: { role: { eq: "CEO" } }) { role } } }',
      ),
    ).toEqual({ organization: [{ employedByInverse: [{ role: 'CEO' }] }] });
  });

  test('a bad query is a result with errors, not a failure', async ({ expect }) => {
    const result = await EffectEx.runPromise(execute(schema, db, '{ person { nam } }'));
    expect(result.data).toBeUndefined();
    expect(result.errors?.[0].message).toContain('Cannot query field "nam"');
  });
});
