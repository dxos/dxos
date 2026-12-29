//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';
import * as Schema from 'effect/Schema';
import { type GraphQLSchema } from 'graphql';
import { afterEach, beforeEach, describe, onTestFinished, test, vi } from 'vitest';

import { Filter, Obj, Order, Query, Ref, Relation, Type } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { TestSchema } from '@dxos/echo/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';

import { type QueryOptions, compile, execute, formatError, makeSchema, print } from './index.ts';

const TYPES = [
  TestSchema.Person,
  TestSchema.Organization,
  TestSchema.Task,
  TestSchema.HasManager,
  TestSchema.EmployedBy,
];

type Tree = { readonly label: string; readonly children: readonly Tree[] };
const Tree: Schema.Codec<Tree> = Schema.Struct({
  label: Schema.String,
  children: Schema.Array(Schema.suspend((): Schema.Codec<Tree> => Tree)),
});

type Nest = readonly Nest[];
const Nest: Schema.Codec<Nest> = Schema.suspend(() => Schema.Array(Nest));

const Payload = Schema.Struct({ id: Schema.String, value: Schema.String });

class Sample extends Type.makeObject<Sample>(DXN.make('com.example.type.sample', '0.1.0'))(
  Schema.Struct({
    _code: Schema.optional(Schema.String),
    payload: Schema.optional(Payload),
    backup: Schema.optional(Payload),
    nest: Schema.optional(Nest),
    opaque: Schema.optional(Schema.Struct({ 'not-a-name': Schema.String })),
    tree: Schema.optional(Tree),
    grid: Schema.optional(Schema.Array(Schema.Array(Ref.Ref(TestSchema.Person)))),
  }),
) {}

class PersonWhere extends Type.makeObject<PersonWhere>(DXN.make('com.example.type.personWhere', '0.1.0'))(
  Schema.Struct({ name: Schema.String }),
) {}

class Logical extends Type.makeObject<Logical>(DXN.make('com.example.type.logical', '0.1.0'))(
  Schema.Struct({ OR: Schema.String }),
) {}

class Keyword extends Type.makeObject<Keyword>(DXN.make('com.example.type.keyword', '0.1.0'))(
  Schema.Struct({ true: Schema.String }),
) {}

class Sourced extends Type.makeRelation<Sourced>(DXN.make('com.example.type.sourced', '0.1.0'))({
  source: TestSchema.Person,
  target: TestSchema.Person,
})(Schema.Struct({ source: Schema.String })) {}

const rejection = (types: readonly Type.AnyEntity[]): string =>
  Result.getOrThrowWith(Result.flip(makeSchema({ types })), () => new Error('a schema was built')).message;

const makeTestSchema = (): GraphQLSchema =>
  Result.getOrThrowWith(makeSchema({ types: TYPES }), (error) => new Error(error.message));

describe('schema', () => {
  test('a type per ECHO type, with its references, relations and referrers', ({ expect }) => {
    const text = print(makeTestSchema());
    expect(text).toContain('type Person {');
    expect(text).toContain('employer: Organization');
    expect(text).toMatch(/  tasks\([^)]*\): \[Task!\]!/);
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

  test('a list of references takes the list arguments', ({ expect }) => {
    expect(print(makeTestSchema())).toContain(
      'subTasks(where: TaskWhere, orderBy: [TaskOrder!], limit: Int, offset: Int): [Task!]!',
    );
  });

  test('nested structs: names, ids, recursion and a struct with nothing to show', ({ expect }) => {
    const text = print(
      Result.getOrThrowWith(makeSchema({ types: [Sample, TestSchema.Person] }), (error) => new Error(error.message)),
    );
    expect(text).toMatch(/type Sample \{[^}]*\n  _code: String/);
    expect(text).toMatch(/type SamplePayload \{\n  id: String\n  value: String\n\}/);
    expect(text).toMatch(/input SamplePayloadWhere \{\n  id: StringFilter\n  value: StringFilter\n/);
    expect(text).toMatch(/type Sample \{[^}]*\n  opaque: JSON/);
    // One schema under two fields is a type per field, and a list of itself ends at JSON.
    expect(text).toMatch(/type SampleBackup \{\n  id: String\n  value: String\n\}/);
    expect(text).toMatch(/type Sample \{[^}]*\n  nest: \[JSON\]/);
    expect(text).toMatch(/type SampleTree \{\n  label: String\n  children: \[SampleTree\]\n\}/);
    expect(text).toMatch(/type Sample \{[^}]*\n  grid: \[\[Person\]\]/);
  });

  test('names the schema cannot keep apart are rejected', ({ expect }) => {
    expect(rejection([TestSchema.Person, PersonWhere])).toContain('both define the GraphQL type PersonWhere');
    expect(rejection([Logical])).toContain('a property named OR');
    expect(rejection([TestSchema.Person, Sourced])).toContain('a property named source');
    expect(rejection([])).toContain('Query');
    expect(rejection([Keyword])).toContain('true');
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

  test('one query per response key, as the executor reads the selections', ({ expect }) => {
    const keys = (text: string, options?: QueryOptions) => queries(text, options).map(({ key }) => key);
    expect(keys('{ person @skip(if: true) { name } organization { name } }')).toEqual(['organization']);
    expect(
      keys('query ($on: Boolean!) { ... @include(if: $on) { person { name } } }', { variables: { on: false } }),
    ).toEqual([]);
    expect(keys('{ person { name } person { age } }')).toEqual(['person']);
    expect(keys('{ a: person { name } b: person { age } }')).toEqual(['a', 'b']);

    // Each fragment spreads the one before it twice, which is 2^24 fields if every spread is followed.
    const fragments = Array.from({ length: 24 }, (_, index) =>
      index === 0
        ? 'fragment F0 on Query { person { name } }'
        : `fragment F${index} on Query { ...F${index - 1} ...F${index - 1} }`,
    );
    expect(keys(`{ ...F23 } ${fragments.join(' ')}`)).toEqual(['person']);
  });

  test('an empty OR matches nothing', ({ expect }) => {
    const [{ query }] = queries('{ person(where: { OR: [] }) { name } }');
    expect(JSON.stringify(query.ast)).toContain('{"type":"or","filters":[]}');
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
    const peer = await builder.createPeer({ types: [...TYPES, Sample] });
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
    const review = db.add(Obj.make(TestSchema.Task, { title: 'Review it', assignee: Ref.make(cyd) }));
    db.add(
      Obj.make(TestSchema.Task, {
        title: 'Ship it',
        assignee: Ref.make(ada),
        subTasks: [Ref.make(child), Ref.make(review)],
      }),
    );
    db.add(
      Obj.make(TestSchema.Task, { title: 'Twice', subTasks: [Ref.make(review), Ref.make(child), Ref.make(child)] }),
    );
    const untitled = db.add(Obj.make(TestSchema.Task, { description: 'No title' }));
    db.add(Obj.make(TestSchema.Task, { title: 'Partly titled', subTasks: [Ref.make(review), Ref.make(untitled)] }));
    // A second space of the same peer, whose objects `db` reaches only through references.
    const other = await peer.createDatabase();
    const remote = other.add(Obj.make(TestSchema.Task, { title: 'Remote task' }));
    other.add(Obj.make(TestSchema.Task, { title: 'Remote parent', subTasks: [Ref.make(remote)] }));
    await other.flush({ indexes: true });
    db.add(
      Obj.make(TestSchema.Task, {
        title: 'Mixed',
        subTasks: [Ref.make(child), Ref.fromURI(Obj.getURI(remote, { prefer: 'absolute' }))],
      }),
    );
    db.add(Obj.make(Sample, { grid: [[Ref.make(ada)], [Ref.make(bob), Ref.make(cyd)]] }));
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
        task: [
          {
            subTasks: [
              { title: 'Write parser', assignee: { name: 'Bob' } },
              { title: 'Review it', assignee: { name: 'Cyd' } },
            ],
          },
        ],
      },
    );
  });

  test('a list of references is filtered, ordered and paged', async ({ expect }) => {
    const subTasks = async (args: string) =>
      (await run(`{ task(where: { title: { eq: "Ship it" } }) { subTasks(${args}) { title } } }`)).task[0].subTasks;
    expect(await subTasks('limit: 1')).toEqual([{ title: 'Write parser' }]);
    expect(await subTasks('offset: 1')).toEqual([{ title: 'Review it' }]);
    expect(await subTasks('where: { title: { eq: "Review it" } }')).toEqual([{ title: 'Review it' }]);
    expect(await subTasks('orderBy: [{ field: title }], limit: 1')).toEqual([{ title: 'Review it' }]);
    expect(await subTasks('orderBy: [{ field: title, direction: DESC }], limit: 1')).toEqual([
      { title: 'Write parser' },
    ]);
    expect(await subTasks('limit: -1')).toEqual([]);
    expect(await run('{ person(limit: -1) { name } }')).toEqual({ person: [] });
  });

  test('a missing sort key is last in both directions, in a root list and a reference list', async ({ expect }) => {
    const first = async (direction: string) => {
      const order = `orderBy: [{ field: title, direction: ${direction} }], limit: 1`;
      const { task, partly } = await run(
        `{ task(${order}) { description } partly: task(where: { title: { eq: "Partly titled" } }) { subTasks(${order}) { description } } }`,
      );
      return [task[0].description, partly[0].subTasks[0].description];
    };
    expect(await first('ASC')).toEqual([null, null]);
    expect(await first('DESC')).toEqual([null, null]);
  });

  test('a filtered list of references keeps its order and its repeats', async ({ expect }) => {
    const stored = [{ title: 'Review it' }, { title: 'Write parser' }, { title: 'Write parser' }];
    const subTasks = async (args: string) =>
      (await run(`{ task(where: { title: { eq: "Twice" } }) { subTasks${args} { title } } }`)).task[0].subTasks;
    expect(await subTasks('')).toEqual(stored);
    expect(await subTasks('(where: {})')).toEqual(stored);
    expect(await subTasks('(where: {}, orderBy: [])')).toEqual(stored);
    expect(await subTasks('(orderBy: [{ field: title, direction: DESC }])')).toEqual([...stored].reverse());
  });

  test('a target in another space stays in the list, with its own edges', async ({ expect }) => {
    const subTasks = async (args: string) =>
      (
        await run(
          `{ task(where: { title: { eq: "Mixed" } }) { subTasks${args} { title taskBySubTasks(orderBy: [{ field: title }]) { title } } } }`,
        )
      ).task[0].subTasks;
    const local = {
      title: 'Write parser',
      taskBySubTasks: [{ title: 'Mixed' }, { title: 'Ship it' }, { title: 'Twice' }],
    };
    // The edge is read in the target's own space, which also knows the reference from this one.
    const remote = { title: 'Remote task', taskBySubTasks: [{ title: 'Mixed' }, { title: 'Remote parent' }] };
    expect(await subTasks('')).toEqual([local, remote]);
    expect(await subTasks('(where: {})')).toEqual([local, remote]);
    expect(await subTasks('(orderBy: [{ field: title }])')).toEqual([remote, local]);
    expect(await subTasks('(where: { title: { eq: "Remote task" } })')).toEqual([remote]);
  });

  test('references in nested lists are loaded', async ({ expect }) => {
    const nested = Result.getOrThrowWith(
      makeSchema({ types: [Sample, TestSchema.Person] }),
      (error) => new Error(error.message),
    );
    const { data } = await EffectEx.runPromise(execute(nested, db, '{ sample { grid { name } } }'));
    expect(JSON.parse(JSON.stringify(data))).toEqual({
      sample: [{ grid: [[{ name: 'Ada' }], [{ name: 'Bob' }, { name: 'Cyd' }]] }],
    });
  });

  test('an empty OR matches nothing', async ({ expect }) => {
    expect(await run('{ person(where: { OR: [] }) { name } }')).toEqual({ person: [] });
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

  test('a derived list is one query for all its parents', async ({ expect }) => {
    const query = vi.spyOn(db, 'query');
    onTestFinished(() => query.mockRestore());
    expect(
      await run(`{
        organization(orderBy: [{ field: name }]) {
          name
          personByEmployer(orderBy: [{ field: name }]) { name hasManager { target { name } } }
          employedByInverse { role }
        }
      }`),
    ).toEqual({
      organization: [
        { name: 'Acme', personByEmployer: [{ name: 'Cyd', hasManager: [] }], employedByInverse: [{ role: 'CEO' }] },
        {
          name: 'DXOS',
          personByEmployer: [
            { name: 'Ada', hasManager: [] },
            { name: 'Bob', hasManager: [{ target: { name: 'Ada' } }] },
          ],
          employedByInverse: [{ role: 'CTO' }],
        },
      ],
    });
    // The root, then one for each derived field, whatever the number of organizations and people.
    expect(query).toHaveBeenCalledTimes(4);
  });

  test('each parent of a batched list has its own offset and limit', async ({ expect }) => {
    expect(
      await run(`{
        organization(orderBy: [{ field: name }]) {
          first: personByEmployer(orderBy: [{ field: name }], limit: 1) { name }
          rest: personByEmployer(orderBy: [{ field: name }], offset: 1) { name }
        }
      }`),
    ).toEqual({
      organization: [
        { first: [{ name: 'Cyd' }], rest: [] },
        { first: [{ name: 'Ada' }], rest: [{ name: 'Bob' }] },
      ],
    });
  });

  test('a batched list that fills what was read for it is reported truncated', async ({ expect }) => {
    const text = `{
      organization(orderBy: [{ field: name }]) {
        name
        personByEmployer(orderBy: [{ field: name }], limit: 1) { name }
      }
    }`;
    const whole = await EffectEx.runPromise(execute(schema, db, text));
    expect(whole.extensions).toBeUndefined();

    // Two parents of one each read two people, which are both of DXOS.
    const cut = await EffectEx.runPromise(execute(schema, db, text, { batchLimit: 1 }));
    expect(cut.errors).toBeUndefined();
    expect(JSON.parse(JSON.stringify(cut.data))).toEqual({
      organization: [
        { name: 'Acme', personByEmployer: [] },
        { name: 'DXOS', personByEmployer: [{ name: 'Ada' }] },
      ],
    });
    expect(cut.extensions).toEqual({ truncated: ['organization.personByEmployer'] });
  });

  test('a field of a fragment that is cut is reported at every place it is asked', async ({ expect }) => {
    const text = `
      query {
        first: organization(orderBy: [{ field: name }], limit: 1) { ...People }
        second: organization(orderBy: [{ field: name, direction: DESC }], limit: 1) { ...People }
      }
      fragment People on Organization { personByEmployer(limit: 1) { name } }
    `;
    const cut = await EffectEx.runPromise(execute(schema, db, text, { batchLimit: 1 }));
    expect(cut.errors).toBeUndefined();
    expect(cut.extensions).toEqual({ truncated: ['first.personByEmployer', 'second.personByEmployer'] });
  });

  test('a bad query is a result with errors, not a failure', async ({ expect }) => {
    const result = await EffectEx.runPromise(execute(schema, db, '{ person { nam } }'));
    expect(result.data).toBeUndefined();
    expect(result.errors?.[0].message).toContain('Cannot query field "nam"');
    expect(result.errors?.[0].locations).toEqual([{ line: 1, column: 12 }]);
  });
});
