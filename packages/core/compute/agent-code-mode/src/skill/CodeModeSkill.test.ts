//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { expect } from 'vitest';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { callTool } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import { Database, Feed, Obj, Ref, Tag, Type } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';

import { EffectDialect } from '../dialect-effect.ts';
import { EVAL_TOOL_NAME, STATE_TRAILER, makeEvalToolkit } from '../eval-tool.ts';
import * as Sandbox from '../Sandbox.ts';
import * as Api from './api.ts';
import * as CodeModeSkill from './CodeModeSkill.ts';

/** What the code printed, without the trailer every result the model reads ends with. */
const untrailed = (text: string): string => text.replace(`\n\n${STATE_TRAILER}`, '');

/**
 * Every snippet the code mode skill's resources show the model, run through the Effect dialect against a real database:
 * a doc that names an API which does not exist, or does not behave as described, costs the model a
 * call, so the docs are tested like code.
 */

class Person extends Type.makeObject<Person>(DXN.make('com.example.type.person', '0.1.0'))(
  Schema.Struct({ name: Schema.String }),
) {}

class Task extends Type.makeObject<Task>(DXN.make('com.example.type.task', '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    status: Schema.String,
    priority: Schema.optional(Schema.Number),
    tags: Schema.optional(Schema.Array(Schema.String)),
    owner: Schema.optional(Ref.Ref(Person)),
  }),
) {}

class Project extends Type.makeObject<Project>(DXN.make('com.example.type.project', '0.1.0'))(
  Schema.Struct({ name: Schema.String, tasks: Schema.Array(Ref.Ref(Task)) }),
) {}

class Assigned extends Type.makeRelation<Assigned>(DXN.make('com.example.relation.assigned', '0.1.0'))({
  source: Person,
  target: Task,
})(Schema.Struct({ role: Schema.optional(Schema.String) })) {}

class ScoreFailed extends Schema.TaggedError<ScoreFailed>('ScoreFailed')('ScoreFailed', {
  title: Schema.String,
}) {}

/** Scores a title by its length, and fails on an empty one: the operation `operations.md` is written against. */
const Score = Operation.make({
  meta: { key: DXN.make('com.example.operation.score'), name: 'Score' },
  input: Schema.Struct({ title: Schema.String }),
  output: Schema.Number,
});

/** Names a task's owner: the operation whose `Ref` input `operations.md` says to pass as `Ref.make`. */
const OwnerOf = Operation.make({
  meta: { key: DXN.make('com.example.operation.ownerOf'), name: 'Owner of' },
  input: Schema.Struct({ task: Ref.Ref(Task) }),
  output: Schema.String,
  services: [Database.Service],
});

const handlers = OperationHandlerSet.make(
  OwnerOf.pipe(
    Operation.withHandler(({ task }) =>
      Effect.gen(function* () {
        const loaded = yield* Database.load(task);
        if (!Obj.instanceOf(Task, loaded) || loaded.owner === undefined) {
          return '';
        }
        const owner = yield* Database.load(loaded.owner);
        return Obj.instanceOf(Person, owner) ? owner.name : '';
      }),
    ),
  ),
  Score.pipe(
    Operation.withHandler(({ title }) =>
      title.length === 0 ? Effect.fail(new ScoreFailed({ title })) : Effect.succeed(title.length),
    ),
  ),
);

const TestLayer = AssistantTestLayer({
  types: [Person, Task, Project, Assigned, Feed.Feed, Tag.Tag],
  operationHandlers: [handlers],
});

/** Runs `code` through the eval tool as a turn would, failing the test if the code failed. */
const run = Effect.fnUntraced(function* (code: string) {
  const runtime = yield* Effect.context<Database.Service | Operation.Service | Process.ManagerService>();
  const toolkit = makeEvalToolkit({
    dialect: EffectDialect,
    sandbox: Sandbox.inProcess,
    runtime,
    operations: [
      { name: 'score', parameters: {}, definition: Score, invoke: () => Effect.void },
      { name: 'ownerOf', parameters: {}, definition: OwnerOf, invoke: () => Effect.void },
    ],
  });
  const result = yield* callTool(yield* toolkit.handlers, {
    _tag: 'toolCall',
    toolCallId: 'docs',
    name: EVAL_TOOL_NAME,
    input: JSON.stringify({ title: 'Run the program', code }),
    providerExecuted: false,
  });
  expect(result.error).toBeUndefined();
  return untrailed(Schema.decodeUnknownSync(Schema.String)(JSON.parse(String(result.result))));
});

/** The objects every snippet below is written against, under the names the docs give them. */
const SETUP = `
  const Task = yield* Database.resolve('dxn:com.example.type.task:0.1.0');
  const Person = yield* Database.resolve('dxn:com.example.type.person:0.1.0');
  const Project = yield* Database.resolve('dxn:com.example.type.project:0.1.0');
  const Assigned = yield* Database.resolve('dxn:com.example.relation.assigned:0.1.0');
  const ada = yield* Database.add(Obj.make(Person, { name: 'Ada' }));
  const grace = yield* Database.add(Obj.make(Person, { name: 'Grace' }));
  const task = yield* Database.add(Obj.make(Task, { title: 'Write', status: 'open', priority: 5, tags: ['urgent'], owner: Ref.make(ada) }));
  const other = yield* Database.add(Obj.make(Task, { title: 'Ship', status: 'blocked', priority: 2, owner: Ref.make(grace) }));
  yield* Database.add(Obj.make(Task, { title: 'Done', status: 'done', priority: 1 }));
  const project = yield* Database.add(Obj.make(Project, { name: 'Launch', tasks: [] }));
  yield* Database.flush();
`;

describe('code mode skill resources', () => {
  it.effect(
    'database.md: create, update, refs, relations and parents',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          const created = yield* Database.add(Obj.make(Task, { title: 'New', status: 'open' }));
          Obj.update(created, (task) => { task.status = 'done'; });
          const owner = yield* Database.load(task.owner);
          yield* Database.add(Relation.make(Assigned, { [Relation.Source]: ada, [Relation.Target]: task, role: 'reviewer' }));
          Obj.setParent(task, project);
          yield* Database.remove(created);
          yield* Database.flush();
          yield* print(owner.name, Obj.getParent(task)?.name);
        `);
        expect(output).toEqual('Ada Launch');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'database.md: removing an object removes its children, and a re-parented child is kept',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          const otherProject = yield* Database.add(Obj.make(Project, { name: 'Next', tasks: [] }));
          const chat = other;
          Obj.setParent(task, project);
          Obj.setParent(chat, project);
          const grandchild = yield* Database.add(Obj.make(Task, { [Obj.Parent]: task, title: 'Nested', status: 'open' }));
          yield* Database.flush();

          const doomed = yield* Database.query(Filter.childOf(project)).run;
          yield* print(doomed.map((child) => child.title).sort().join(','));
          Obj.setParent(chat, otherProject);
          yield* Database.remove(project);
          yield* Database.flush();
          const left = yield* Database.query(Filter.type(Task)).run;
          yield* print(left.map((task) => task.title).sort().join(','));
        `);
        expect(output.split('\n')).toEqual(['Nested,Ship,Write', 'Done,Ship']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'database.md: a tag is found or made, attached, read from the meta and queried by',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          const Tag = yield* Database.resolve('dxn:org.dxos.type.tag:0.1.0');
          for (const pass of [1, 2]) {
            const [existing] = yield* Database.query(Filter.type(Tag, { label: 'pipeline' })).run;
            const tag = existing ?? (yield* Database.add(Obj.make(Tag, { label: 'pipeline' })));
            Obj.update(task, (task) => {
              Obj.addTag(task, tag);
            });
            yield* Database.flush();
            yield* print(pass, existing !== undefined, Obj.getMeta(task).tags.map((tag) => tag.label).join(','), task.tags.join(','));
          }
          const [tag] = yield* Database.query(Filter.type(Tag)).run;
          const tagged = yield* Database.query(Filter.and(Filter.type(Task), Filter.tag(Obj.getURI(tag)))).run;
          yield* print('tagged', tagged.map((task) => task.title).join(','));
          Obj.update(task, (task) => {
            Obj.removeTag(task, tag);
          });
          yield* Database.flush();
          yield* print('removed', Obj.getMeta(task).tags.length, (yield* Database.query(Filter.tag(Obj.getURI(tag))).run).length);
        `);
        expect(output.split('\n')).toEqual([
          '1 false pipeline urgent',
          '2 true pipeline urgent',
          'tagged Write',
          'removed 0 0',
        ]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'api.md: lists exactly the helpers the modules in scope have, and the names it says are missing are',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          const modules = { Database, Filter, Query, Order, Obj, Relation, Ref, Type, Feed };
          const members = Object.entries(modules).flatMap(([name, module]) =>
            Object.entries(module).map(([key, value]) => name + '.' + key + (typeof value === 'function' ? '()' : '')),
          );
          const proto = Object.getPrototypeOf(Query.select(Filter.everything()));
          yield* print(JSON.stringify({
            members: members.sort(),
            missing: [Obj.getSchema, Filter.typename, Database.get, Database.find].map((helper) => typeof helper),
            chained: ['orderBy', 'limit', 'children', 'referencedBy'].map((method) => typeof proto[method]),
            schema: typeof Type.getSchema(Obj.getType(yield* Database.add(Obj.make(yield* Database.resolve('dxn:com.example.type.task:0.1.0'), { title: 'Typed', status: 'open' })))),
          }));
        `);
        const { members, missing, chained, schema } = Schema.decodeUnknownSync(
          Schema.Struct({
            members: Schema.Array(Schema.String),
            missing: Schema.Array(Schema.String),
            chained: Schema.Array(Schema.String),
            schema: Schema.String,
          }),
        )(JSON.parse(output));
        const listed = Object.entries(Api.MODULES).flatMap(([name, module]) => Api.membersOf(name, module));
        expect([...listed].sort()).toEqual(members);
        expect(missing).toEqual(['undefined', 'undefined', 'undefined', 'undefined']);
        expect(chained).toEqual(['function', 'function', 'function', 'function']);
        expect(schema).not.toEqual('undefined');

        const api = CodeModeSkill.RESOURCES.find((resource) => resource.name === 'api.md')?.text ?? '';
        for (const member of [...listed, ...Api.queryMethods()]) {
          expect(api).toContain(`\`${member}\``);
        }
        expect(Api.queryMethods()).toEqual(expect.arrayContaining(['.orderBy()', '.limit()', '.children()']));
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'database.md: a foreign key finds the object a second import would add again',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          for (const pass of [1, 2]) {
            const key = { source: 'com.example.mail', id: 'message-42' };
            const [known] = yield* Database.query(Filter.foreignKeys(Task, [key])).run;
            const imported = known ?? (yield* Database.add(Obj.make(Task, { [Obj.Meta]: { keys: [key] }, title: 'Reply', status: 'open' })));
            yield* Database.flush();
            yield* print(pass, known !== undefined, Obj.getMeta(imported).keys.map((key) => key.id).join(','));
          }
          yield* print('tasks', (yield* Database.query(Filter.type(Task, { title: 'Reply' })).run).length);
        `);
        expect(output.split('\n')).toEqual(['1 false message-42', '2 true message-42', 'tasks 1']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'queries.md: filters, combinators, ordering and limits',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          const count = (rows) => rows.length;
          yield* print('open', count(yield* Database.query(Filter.type(Task, { status: 'open' })).run));
          yield* print('gt', count(yield* Database.query(Filter.type(Task, { priority: Filter.gt(3) })).run));
          yield* print('between', count(yield* Database.query(Filter.type(Task, { priority: Filter.between(1, 5) })).run));
          yield* print('contains', count(yield* Database.query(Filter.type(Task, { tags: Filter.contains('urgent') })).run));
          const [byId] = yield* Database.query(Filter.id(task.id)).run;
          yield* print('id', byId.title);
          yield* print('or', count(yield* Database.query(Filter.type(Task, { status: Filter.or(Filter.eq('open'), Filter.eq('blocked')) })).run));
          yield* print('not', count(yield* Database.query(Filter.and(Filter.type(Task), Filter.not(Filter.type(Task, { status: 'done' })))).run));
          const top = yield* Database.query(Query.select(Filter.type(Task)).orderBy(Order.property('priority', 'desc')).limit(2)).run;
          yield* print('top', top.map((task) => task.title).join(','));
          const skipped = yield* Database.query(Query.select(Filter.type(Task)).orderBy(Order.natural()).skip(1)).run;
          yield* print('skip', skipped.length);
        `);
        expect(output.split('\n')).toEqual([
          'open 1',
          'gt 1',
          'between 3',
          'contains 1',
          'id Write',
          'or 2',
          'not 2',
          'top Write,Ship',
          'skip 2',
        ]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'queries.md: references, relations, parents and children',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          yield* Database.add(Relation.make(Assigned, { [Relation.Source]: ada, [Relation.Target]: other, role: 'reviewer' }));
          Obj.setParent(task, project);
          yield* Database.flush();

          const owners = yield* Database.query(Query.select(Filter.type(Task, { status: 'open' })).reference('owner')).run;
          yield* print('owners', owners.map((person) => person.name).join(','));
          const adasTasks = yield* Database.query(Query.select(Filter.type(Person, { name: 'Ada' })).referencedBy(Task, 'owner')).run;
          yield* print('referencedBy', adasTasks.map((task) => task.title).join(','));

          const assigned = yield* Database.query(Query.select(Filter.id(ada.id)).sourceOf(Assigned)).run;
          yield* print('sourceOf', assigned.map((relation) => relation.role).join(','));
          const tasks = yield* Database.query(Query.select(Filter.id(ada.id)).sourceOf(Assigned).target()).run;
          yield* print('target', tasks.map((task) => task.title).join(','));
          const reviewers = yield* Database.query(Query.select(Filter.id(ada.id)).sourceOf(Assigned, { role: 'reviewer' })).run;
          yield* print('narrowed', reviewers.length, Relation.getTarget(reviewers[0]).title, Relation.getSource(reviewers[0]).name);
          const assignees = yield* Database.query(Query.select(Filter.id(other.id)).targetOf(Assigned).source()).run;
          yield* print('source', assignees.map((person) => person.name).join(','));

          const children = yield* Database.query(Query.select(Filter.id(project.id)).children()).run;
          yield* print('children', children.length);
          const tasksOf = yield* Database.query(Filter.and(Filter.type(Task), Filter.childOf(project))).run;
          yield* print('childOf', tasksOf.map((task) => task.title).join(','));
          const roots = yield* Database.query(Filter.and(Filter.type(Task), Filter.hasParent(false))).run;
          yield* print('roots', roots.length);
        `);
        expect(output.split('\n')).toEqual([
          'owners Ada',
          'referencedBy Write',
          'sourceOf reviewer',
          'target Ship',
          'narrowed 1 Ship Ada',
          'source Ada',
          'children 1',
          'childOf Write',
          'roots 2',
        ]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'queries.md: a feed holds its items apart from the space',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          const feed = yield* Database.add(Feed.make());
          yield* Feed.append(feed, [Obj.make(Task, { title: 'Logged', status: 'open' })]);
          yield* Database.flush();

          const space = yield* Database.query(Filter.type(Task, { title: 'Logged' })).run;
          yield* print('space', space.length);
          const logged = yield* Feed.query(feed, Filter.type(Task)).run;
          yield* print('feed', logged.map((task) => task.title).join(','));
          const children = yield* Database.query(Query.select(Filter.id(feed.id)).children()).run;
          yield* print('children', children.map((task) => task.title).join(','));
        `);
        expect(output.split('\n')).toEqual(['space 0', 'feed Logged', 'children Logged']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'database.md: a feed item is changed with Obj.update and removed with Feed.remove',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          const feed = yield* Database.add(Feed.make());
          yield* Feed.append(feed, [Obj.make(Task, { title: 'Logged', status: 'open' }), Obj.make(Task, { title: 'Kept', status: 'open' })]);
          yield* Database.flush();
          const [logged] = yield* Feed.query(feed, Filter.type(Task, { title: 'Logged' })).run;

          Obj.update(logged, (logged) => {
            logged.status = 'done';
          });
          yield* Database.flush();
          const updated = yield* Feed.query(feed, Filter.type(Task)).run;
          yield* print('updated', updated.map((task) => task.title + ' ' + task.status).sort().join(','));

          const removal = yield* Effect.exit(Database.remove(logged));
          yield* print('Database.remove', removal._tag);
          yield* Feed.remove(feed, [logged]);
          yield* Database.flush();
          const left = yield* Feed.query(feed, Filter.type(Task)).run;
          yield* print('left', left.map((task) => task.title).join(','));
        `);
        expect(output.split('\n')).toEqual(['updated Kept open,Logged done', 'Database.remove Failure', 'left Kept']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'printing.md: an object prints as a card whose fetch lines return what they count',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          Obj.update(project, (project) => { project.tasks.push(Ref.make(task)); });
          Obj.setParent(task, project);
          yield* Database.add(Relation.make(Assigned, { [Relation.Source]: ada, [Relation.Target]: task, role: 'reviewer' }));
          yield* Database.flush();
          yield* print(task);
        `);
        const lines = output.split('\n');
        // No label: the fixture's task type declares no label field.
        expect(lines[0]).toMatch(/^com\.example\.type\.task \w+$/);
        expect(lines).toContain('  title: "Write"');
        expect(lines.some((line) => /^ {2}owner: → com\.example\.type\.person \w+ "Ada"$/.test(line))).toBe(true);
        expect(lines.some((line) => /^ {2}parent: → com\.example\.type\.project \w+ "Launch"$/.test(line))).toBe(true);
        expect(lines).toContain('  relations: in: assigned ×1');
        expect(lines).toContain('  referenced by: project.tasks ×1');

        const fetches = lines.flatMap((line) => {
          const match = /^ {4}(yield\* .*) {2}\/\/ (\d+)/.exec(line);
          return match ? [{ code: match[1], count: match[2] }] : [];
        });
        expect(fetches).toHaveLength(2);
        for (const { code, count } of fetches) {
          expect(yield* run(`yield* print((${code}).length);`)).toEqual(count);
        }
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'printing.md and errors.md: Effect values print by their real fields',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          const result = yield* Effect.result(Database.load(task.owner));
          yield* print(result._tag, result.success.name);
          yield* print(result);
        `);
        expect(output).toContain('Success Ada');
        expect(output).toContain('"success": {\n    "@": "com.example.type.person');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'operations.md: a ref input takes `Ref.make(obj)`, and a URI string is named as the mistake',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          ${SETUP}
          const OwnerOf = yield* Database.resolve('dxn:com.example.operation.ownerOf');
          yield* print(yield* Operation.invoke(OwnerOf, { task: Ref.make(task) }));
          const exit = yield* Effect.exit(Operation.invoke(OwnerOf, { task: Obj.getURI(task) }));
          yield* print(exit._tag, exit._tag === 'Failure' ? String(exit.cause) : exit.value);
        `);
        const [first, second] = output.split('\n');
        expect(first).toEqual('Ada');
        expect(second).toMatch(/^Failure .*Expected Ref<dxn:com\.example\.type\.task>, got "echo:\/\//);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'operations.md and errors.md: Effect.exit contains a failed operation',
    Effect.fnUntraced(
      function* (_) {
        const output = yield* run(`
          const Score = yield* Database.resolve('dxn:com.example.operation.score');
          for (const title of ['Write the docs', '']) {
            const exit = yield* Effect.exit(Operation.invoke(Score, { title }));
            if (exit._tag === 'Failure') {
              yield* print('failed', String(exit.cause).includes('ScoreFailed'));
            } else {
              yield* print('score', exit.value);
            }
          }
        `);
        expect(output).toEqual('score 14\nfailed true');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
