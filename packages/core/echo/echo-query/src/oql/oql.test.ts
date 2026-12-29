//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';
import { describe, test } from 'vitest';

import { Aggregate, Filter, Obj, Order, Query, Ref, Scope, Tag } from '@dxos/echo';
import { TestSchema } from '@dxos/echo/testing';

import { type CompileOptions } from './compiler.ts';
import { compile, editorParser, formatError, parse, print, toQuery } from './index.ts';

const types: CompileOptions['types'] = (name) =>
  ({
    Person: TestSchema.Person,
    Organization: TestSchema.Organization,
    Task: TestSchema.Task,
    HasManager: TestSchema.HasManager,
    EmployedBy: TestSchema.EmployedBy,
  })[name];

const QUERIES = [
  "SELECT p FROM /Person p WHERE p.age > 30 AND p.address.city = 'Paris' ORDER BY p.name LIMIT 10",
  'SELECT o FROM /Person p, p.employer o WHERE p.name = $1',
  "SELECT p FROM /Person p, p.employer o WHERE o.name = 'DXOS'",
  'SELECT m FROM /Message m WHERE m.threadId IN (SELECT t.threadId FROM /Thread t WHERE t.muted = FALSE)',
  'SELECT t.title, COUNT(*) AS n FROM /Task t GROUP BY t.title ORDER BY n DESC',
  'SELECT m FROM /Person p, p -[HasManager]-> m',
  'SELECT r FROM /Person p, p -[r:HasManager]-> m',
  'SELECT q FROM /Person p, p -[Parent]-> q',
  'SELECT e FROM /Organization o, o <-[EmployedBy]- e',
  "SELECT c FROM /Project p, CHILDREN(p) c WHERE HAS_TAG(c, 'urgent')",
  "SELECT x FROM ANY x WHERE MATCHES(x, 'quarterly report')",
  "SELECT p FROM /Person p WHERE (p.name = 'a' OR p.name = 'b') AND NOT p.age <> 3 LIMIT 5 OFFSET 10",
  "SELECT DISTINCT p FROM /Person p WHERE p.name IN SET('a', 'it''s') AND IS_DEFINED(p.email)",
  'SELECT p FROM /Person p UNION SELECT o FROM /Organization o EXCEPT SELECT x FROM ANY x WHERE x.count = -1.5',
  'SELECT * FROM /org.dxos.type.person p WHERE p.active = TRUE AND p.deleted = NULL',
];

const hasError = (text: string): boolean => {
  let error = false;
  editorParser.parse(text).iterate({
    enter: (node) => {
      error ||= node.type.isError;
    },
  });
  return error;
};

describe('OQL editor grammar', () => {
  test('parses every query the parser accepts', ({ expect }) => {
    for (const text of QUERIES) {
      expect(hasError(text), text).toBe(false);
      expect(hasError(text.toLowerCase()), text.toLowerCase()).toBe(false);
    }
    expect(hasError('select p -- people\nfrom /Person as p /* all */ where p.age >= 3')).toBe(false);
    expect(hasError('SELECT t FROM /Task t WHERE t.parent = 1 AND t.count = 2')).toBe(false);
  });

  test('marks text the parser rejects', ({ expect }) => {
    expect(hasError('SELECT p FROM /Person WHERE p.age > 30')).toBe(true);
    expect(hasError('SELECT FROM')).toBe(true);
  });

  test('names the nodes the highlighter styles', ({ expect }) => {
    const names = new Set<string>();
    editorParser.parse("SELECT p FROM /Person p WHERE p.age > 30 AND HAS_TAG(p, 'x')").iterate({
      enter: (node) => {
        names.add(node.name);
      },
    });
    expect([...names]).toEqual(
      expect.arrayContaining([
        'SELECT',
        'FROM',
        'WHERE',
        'AND',
        'TypeName',
        'Alias',
        'PropertyName',
        'Number',
        'String',
      ]),
    );
  });
});

describe('OQL parser', () => {
  test('print round-trips every query', ({ expect }) => {
    for (const text of QUERIES) {
      const statement = Result.getOrThrow(parse(text));
      const printed = print(statement);
      expect(printed).toEqual(text);
      expect(print(Result.getOrThrow(parse(printed)))).toEqual(printed);
    }
  });

  test('keywords are case-insensitive and comments are skipped', ({ expect }) => {
    const statement = Result.getOrThrow(parse('select p -- people\nfrom /Person as p /* all */ where p.age >= 3'));
    expect(print(statement)).toEqual('SELECT p FROM /Person p WHERE p.age >= 3');
  });

  test('a keyword is a valid property name', ({ expect }) => {
    const statement = Result.getOrThrow(parse('SELECT t FROM /Task t WHERE t.parent = 1 AND t.count = 2'));
    expect(print(statement)).toEqual('SELECT t FROM /Task t WHERE t.parent = 1 AND t.count = 2');
  });

  test('a relation typename may be a keyword', ({ expect }) => {
    const text = 'SELECT q FROM /Person p, p -[Parent]-> q, q <-[r:Set]- s';
    expect(print(Result.getOrThrow(parse(text)))).toEqual(text);
  });

  test('numbers print in the digits the lexer reads', ({ expect }) => {
    const text =
      'SELECT p FROM /Person p WHERE p.x = 0.0000001 AND p.y = -1250000000000000000000 LIMIT 1000000000000000000000';
    const statement = Result.getOrThrow(parse(text));
    expect(print(statement)).toEqual(text);
    expect(print(Result.getOrThrow(parse(print(statement))))).toEqual(text);
  });

  test('a number past the double range is a parse error', ({ expect }) => {
    const digits = '9'.repeat(400);
    for (const text of [
      `SELECT p FROM /Person p WHERE p.x = ${digits}`,
      `SELECT p FROM /Person p WHERE p.x = $${digits}`,
      `SELECT p FROM /Person p LIMIT ${digits}`,
    ]) {
      const error = Result.getOrThrowWith(Result.flip(parse(text)), () => new Error(`parsed: ${text}`));
      expect(error.message).toEqual('the number is too large');
    }
  });

  test('nesting past the limit is a parse error with a position', ({ expect }) => {
    const nested = (depth: number) => `SELECT p FROM /Person p WHERE ${'('.repeat(depth)}p.age > 1${')'.repeat(depth)}`;
    expect(Result.isSuccess(parse(nested(100)))).toBe(true);
    const error = Result.getOrThrowWith(Result.flip(parse(nested(20_000))), () => new Error());
    expect(error.message).toEqual('nesting deeper than 100 levels is not supported');
    expect(error.span).toMatchObject({ line: 1, column: 131 });
    const negated = `SELECT p FROM /Person p WHERE ${'NOT '.repeat(20_000)}p.age > 1`;
    expect(Result.isFailure(parse(negated))).toBe(true);
  });

  test('a syntax error says what was expected and where', ({ expect }) => {
    const error = Result.getOrThrowWith(
      Result.flip(parse('SELECT p FROM /Person WHERE p.age > 30')),
      () => new Error(),
    );
    expect(error.expected).toEqual(['alias']);
    expect(error.found).toEqual('WHERE');
    expect(error.span).toMatchObject({ line: 1, column: 23 });
    expect(formatError(error)).toEqual('line 1, column 23: expected alias, found WHERE');
  });

  test('errors carry the line', ({ expect }) => {
    const error = Result.getOrThrowWith(
      Result.flip(parse('SELECT p\nFROM /Person p\nWHERE p.age >')),
      () => new Error(),
    );
    expect(error.span).toMatchObject({ line: 3, column: 14 });
    expect(error.found).toEqual('end of query');
  });

  test.for([
    ["SELECT p FROM /Person p WHERE p.name LIKE 'R%'", 'LIKE is not supported'],
    ['SELECT p FROM /Person p WHERE p.getName() = 1', 'method invocation is not supported'],
    ['SELECT AVG(p.age) FROM /Person p', 'AVG() is not supported'],
    ['SELECT p FROM ELEMENT(x) p', 'ELEMENT() is not supported'],
    ['IMPORT a.b; SELECT p FROM /Person p', 'IMPORT is not supported'],
    ['<TRACE> SELECT p FROM /Person p', 'a query hint such as <TRACE> or <HINT> is not supported'],
    ['SELECT p FROM /Person p WHERE p.name = "x"', 'strings are single-quoted'],
  ])('rejects %s', ([text, message], { expect }) => {
    const error = Result.getOrThrowWith(Result.flip(parse(text)), () => new Error(`parsed: ${text}`));
    expect(error.message).toEqual(message);
  });
});

/** A property filter with no type, as the compiler emits for an alias the text gave no type. */
const props = (value: Record<string, Filter.Any>): Filter.Any => Filter.props(value);

describe('OQL compiler', () => {
  const ast = (text: string, options: CompileOptions = {}) =>
    Result.getOrThrowWith(toQuery(text, { types, ...options }), (error) => new Error(formatError(error))).ast;

  const failure = (text: string, options: CompileOptions = {}) =>
    Result.getOrThrowWith(Result.flip(toQuery(text, { types, ...options })), () => new Error(`compiled: ${text}`));

  test('a Geode query compiles to the builder query', ({ expect }) => {
    expect(ast('SELECT p FROM /Person p WHERE p.age > 30 ORDER BY p.name LIMIT 10')).toEqual(
      Query.select(Filter.type(TestSchema.Person, { age: Filter.gt(30) }))
        .orderBy(Order.property('name', 'asc'))
        .limit(10).ast,
    );
  });

  test('nested properties, IN SET and parameters', ({ expect }) => {
    expect(
      ast("SELECT p FROM /Person p WHERE p.address.city = $1 AND p.name IN SET('a', 'b')", { params: ['Paris'] }),
    ).toEqual(
      Query.select(Filter.type(TestSchema.Person, { address: { city: Filter.eq('Paris') }, name: Filter.in('a', 'b') }))
        .ast,
    );
  });

  test('OR and NOT go in a chained filter step', ({ expect }) => {
    expect(ast("SELECT p FROM /Person p WHERE p.age > 3 AND (p.name = 'a' OR p.name = 'b')")).toEqual(
      Query.select(Filter.type(TestSchema.Person, { age: Filter.gt(3) })).select(
        Filter.or(props({ name: Filter.eq('a') }), props({ name: Filter.eq('b') })),
      ).ast,
    );
  });

  test('selecting the far end of a path walks forward', ({ expect }) => {
    expect(ast("SELECT o FROM /Person p, p.employer o WHERE p.name = 'Rich'")).toEqual(
      Query.select(Filter.type(TestSchema.Person, { name: Filter.eq('Rich') })).reference('employer').ast,
    );
  });

  test('selecting the near end of a path walks backward', ({ expect }) => {
    expect(ast("SELECT p FROM /Person p, p.employer o WHERE o.name = 'DXOS'")).toEqual(
      Query.select(props({ name: Filter.eq('DXOS') }))
        .referencedBy(TestSchema.Person, 'employer')
        .select(Filter.type(TestSchema.Person)).ast,
    );
  });

  test('relations in both directions', ({ expect }) => {
    expect(ast('SELECT m FROM /Person p, p -[HasManager]-> m')).toEqual(
      Query.select(Filter.type(TestSchema.Person)).sourceOf(TestSchema.HasManager).target().ast,
    );
    expect(ast("SELECT p FROM /Person p, p -[HasManager]-> m WHERE m.name = 'Ada'")).toEqual(
      Query.select(props({ name: Filter.eq('Ada') }))
        .targetOf(TestSchema.HasManager)
        .source()
        .select(Filter.type(TestSchema.Person)).ast,
    );
    expect(ast('SELECT e FROM /Organization o, o <-[EmployedBy]- e')).toEqual(
      Query.select(Filter.type(TestSchema.Organization)).targetOf(TestSchema.EmployedBy).source().ast,
    );
  });

  test('a relation alias selects the relation objects', ({ expect }) => {
    expect(ast("SELECT r FROM /Person p, p -[r:EmployedBy]-> o WHERE r.role = 'Engineer'")).toEqual(
      Query.select(Filter.type(TestSchema.Person))
        .sourceOf(TestSchema.EmployedBy)
        .select(props({ role: Filter.eq('Engineer') })).ast,
    );
  });

  test('hierarchy and tags', ({ expect }) => {
    const tags: Tag.Map = { tag_1: Tag.make({ label: 'Urgent' }) };
    expect(ast("SELECT c FROM /Task p, CHILDREN(p) c WHERE HAS_TAG(c, 'urgent')", { tags })).toEqual(
      Query.select(Filter.type(TestSchema.Task)).children().select(Filter.tag('tag_1')).ast,
    );
    expect(ast('SELECT p FROM /Task c, PARENT(c) p')).toEqual(Query.select(Filter.type(TestSchema.Task)).parent().ast);
    expect(failure("SELECT c FROM ANY c WHERE HAS_TAG(c, 'nope')", { tags }).message).toEqual('unknown tag nope');
  });

  test('text search on the first alias', ({ expect }) => {
    expect(ast("SELECT x FROM ANY x WHERE MATCHES(x, 'report')")).toEqual(Query.select(Filter.text('report')).ast);
    expect(ast("SELECT p FROM /Person p WHERE MATCHES(p, 'ada') AND p.age > 3")).toEqual(
      Query.select(Filter.and(Filter.type(TestSchema.Person, { age: Filter.gt(3) }), Filter.text('ada'))).ast,
    );
    expect(failure("SELECT o FROM /Person p, p.employer o WHERE MATCHES(o, 'labs')").message).toContain(
      'MATCHES is allowed only on the first alias of the walk',
    );
    expect(failure("SELECT p FROM /Person p WHERE NOT MATCHES(p, 'x')").message).toContain('MATCHES is allowed once');
  });

  test('aggregates', ({ expect }) => {
    expect(ast('SELECT t.title, COUNT(*) AS n FROM /Task t GROUP BY t.title ORDER BY n DESC')).toEqual(
      Query.select(Filter.type(TestSchema.Task))
        .aggregate({ title: Aggregate.group('title'), n: Aggregate.count() })
        .orderBy(Order.property('n', 'desc')).ast,
    );
    expect(ast('SELECT COUNT(*) FROM /Person p')).toEqual(
      Query.select(Filter.type(TestSchema.Person)).aggregate({ count: Aggregate.count() }).ast,
    );
    expect(failure('SELECT t.deadline, COUNT(*) FROM /Task t GROUP BY t.title').message).toEqual(
      'deadline is selected but is not in GROUP BY',
    );
    expect(failure('SELECT COUNT(*) FROM /Task t LIMIT 3').message).toEqual(
      'LIMIT and OFFSET cannot follow an aggregate',
    );
  });

  test('set operators, offset and scope', ({ expect }) => {
    const scope = [Scope.space()];
    expect(ast('SELECT p FROM /Person p LIMIT 5 OFFSET 2', { scope })).toEqual(
      Query.select(Filter.type(TestSchema.Person))
        .skip(2)
        .limit(5)
        .from(...scope).ast,
    );
    expect(ast('SELECT p FROM /Person p UNION SELECT o FROM /Organization o')).toEqual(
      Query.all(Query.select(Filter.type(TestSchema.Person)), Query.select(Filter.type(TestSchema.Organization))).ast,
    );
    expect(ast('SELECT x FROM ANY x EXCEPT SELECT p FROM /Person p')).toEqual(
      Query.without(Query.select(Filter.everything()), Query.select(Filter.type(TestSchema.Person))).ast,
    );
  });

  test('an IN subquery carries the scope', ({ expect }) => {
    const text = "SELECT t FROM /Task t WHERE t.title IN (SELECT o.name FROM /Organization o WHERE o.name = 'x')";
    expect(failure(text).message).toEqual('a statement with an IN subquery needs a scope');

    const scope = [Scope.space()];
    const subquery = Query.select(Filter.type(TestSchema.Organization, { name: Filter.eq('x') })).from(...scope);
    expect(ast(text, { scope })).toEqual(
      Query.select(
        Filter.type(TestSchema.Task, {
          title: Filter.fromAst({ type: 'in-query', subquery: subquery.ast, property: 'name' }),
        }),
      ).from(...scope).ast,
    );
  });

  test.for([
    ['SELECT p.name FROM /Person p', 'a query yields whole objects: select one alias, or aggregate with GROUP BY'],
    ['SELECT p FROM /Nope p', 'unknown type Nope'],
    ['SELECT p FROM /Person p WHERE q.name = 1', 'unknown alias q'],
    [
      'SELECT p FROM /Person p, /Organization o',
      'a FROM item after the first starts from an earlier alias; joins across types are not supported',
    ],
    [
      'SELECT a FROM /Person p, p.employer a, p.manager b, p.spouse c',
      'the FROM list branches at p; it must form one chain',
    ],
    [
      'SELECT o FROM /Person p, p.employer o, o.parent x',
      'o is in the middle of the FROM path; select an alias at one end',
    ],
    ['SELECT p FROM /Person p ORDER BY p.address.city', 'ORDER BY takes a single property, not a dotted path'],
    ['SELECT p FROM /Person p WHERE p.id > 3', 'id supports = and IN SET only'],
    ['SELECT p FROM /Person p WHERE p.name = $2', 'no value for parameter $2'],
    [
      'SELECT * FROM ANY p GROUP BY p.age',
      'SELECT * cannot be grouped; select the GROUP BY properties and an aggregate',
    ],
    [
      'SELECT * FROM ANY p GROUP BY q.age LIMIT 1',
      'SELECT * cannot be grouped; select the GROUP BY properties and an aggregate',
    ],
  ])('rejects %s', ([text, message], { expect }) => {
    expect(failure(text, { params: ['one'] }).message).toEqual(message);
  });

  test('a path on each side of the first alias is one chain', ({ expect }) => {
    expect(ast('SELECT a FROM /Task t, t.assignee a, t.previous b')).toEqual(
      Query.select(Filter.everything())
        .referencedBy(TestSchema.Task, 'previous')
        .select(Filter.type(TestSchema.Task))
        .reference('assignee').ast,
    );
  });

  test('a reference parameter is encoded and any other object is rejected', ({ expect }) => {
    const organization = Obj.make(TestSchema.Organization, { name: 'DXOS' });
    const text = 'SELECT p FROM /Person p WHERE p.employer = $1';
    expect(ast(text, { params: [Ref.make(organization)] })).toEqual(
      Query.select(Filter.type(TestSchema.Person, { employer: Filter.eq(Ref.make(organization)) })).ast,
    );
    expect(
      failure('SELECT p FROM /Person p WHERE p.employer <> $1', { params: [Ref.make(organization)] }).message,
    ).toEqual('a reference parameter supports = and IN SET only');
    expect(ast('SELECT p FROM /Person p WHERE p.employer IN SET($1)', { params: [Ref.make(organization)] })).toEqual(
      Query.select(Filter.type(TestSchema.Person, { employer: Filter.in(Ref.make(organization).noInline().encode()) }))
        .ast,
    );
    expect(failure(text, { params: [{ name: 'DXOS' }] }).message).toEqual(
      'parameter $1 is an object; pass a string, number, boolean, null or reference',
    );
  });

  test('a long chain compiles in linear time', ({ expect }) => {
    const steps = 4_000;
    const from = Array.from({ length: steps }, (_, index) => `a${index}.next a${index + 1}`).join(', ');
    const started = performance.now();
    expect(Result.isSuccess(toQuery(`SELECT a${steps} FROM ANY a0, ${from}`, { types }))).toBe(true);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  test('a compile error points at its node', ({ expect }) => {
    const error = failure('SELECT p FROM /Person p WHERE p.id > 3');
    expect(error.span).toMatchObject({ line: 1, column: 31 });
  });

  test('compile takes a statement', ({ expect }) => {
    const statement = Result.getOrThrow(parse('SELECT p FROM /Person p'));
    expect(Result.getOrThrow(compile(statement, { types })).ast).toEqual(
      Query.select(Filter.type(TestSchema.Person)).ast,
    );
  });
});
