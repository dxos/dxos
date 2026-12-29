//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';

import { Filter, Query, type QueryAST, Ref, type Tag, type Type } from '@dxos/echo';
import { DXN, type URI } from '@dxos/keys';

import { findTagByToken, formatTag } from '../parser/query-builder.ts';
import {
  type Expr,
  type FromItem,
  type OrderTerm,
  type Path,
  type ProjectionItem,
  type Select,
  type Span,
  type Statement,
  type Value,
} from './ast.ts';
import { CompileError } from './errors.ts';

/**
 * What the compiler needs from its caller; the text never carries any of it.
 */
export type CompileOptions = {
  /** Resolves a `/name` that is not a full typename. */
  types?: (name: string) => Type.AnyEntity | URI.URI | undefined;
  /** Resolves a `HAS_TAG` label; without it the string is used as the tag id. */
  tags?: Tag.Map;
  /** Values for `$1`, `$2`, … */
  params?: readonly unknown[];
  /** Where the query runs; required when the statement has an `IN` subquery. */
  scope?: readonly QueryAST.Scope[];
};

/**
 * Compiles a parsed statement to an ECHO query.
 */
export const compile = (statement: Statement, options: CompileOptions = {}): Result.Result<Query.Any, CompileError> => {
  try {
    const [first, ...rest] = statement.selects.map((select) => compileSelect(select, options, 'top').ast);
    const ast = rest.reduce<QueryAST.Query>((left, right, index) => {
      if (statement.operators[index] === 'except') {
        return { type: 'set-difference', source: left, exclude: right };
      }
      return left.type === 'union'
        ? { type: 'union', queries: [...left.queries, right] }
        : { type: 'union', queries: [left, right] };
    }, first);
    return Result.succeed(Query.fromAst(ast));
  } catch (error) {
    if (error instanceof CompileError) {
      return Result.fail(error);
    }
    throw error;
  }
};

const fail: (message: string, span: Span) => never = (message, span) => {
  throw new CompileError({ message, span });
};

//
// FROM: nodes and edges.
//

type Node = {
  readonly alias: string;
  /** Type URI; absent for `ANY`, for a traversal target and for a relation node. */
  readonly typename?: URI.URI;
  /** The relation objects of an arrow, whether or not the text named them. */
  readonly relation: boolean;
  readonly span: Span;
};

type Step =
  | { readonly kind: 'reference'; readonly property: string }
  | { readonly kind: 'relation'; readonly direction: 'outgoing' | 'incoming'; readonly typename?: URI.URI }
  | { readonly kind: 'endpoint'; readonly end: 'source' | 'target'; readonly typename?: URI.URI }
  | { readonly kind: 'hierarchy'; readonly direction: 'to-children' | 'to-parent' };

/** An edge as the text declared it, from `from` to `to`. */
type Edge = { readonly from: string; readonly to: string; readonly step: Step };

type Graph = {
  readonly nodes: Map<string, Node>;
  readonly edges: Edge[];
  /** The edge that binds each alias; every FROM item after the first declares its alias with one. */
  readonly binding: Map<string, Edge>;
};

const resolveTypename = (name: string, span: Span, options: CompileOptions): URI.URI => {
  const resolved = name.includes('.') ? makeTypeUri(name, span) : options.types?.(name);
  if (resolved === undefined) {
    return fail(`unknown type ${name}`, span);
  }

  const filter = Filter.type(resolved).ast;
  if (filter.type !== 'object' || filter.typename === null) {
    return fail(`type ${name} does not name a single type`, span);
  }
  return filter.typename;
};

const makeTypeUri = (name: string, span: Span): URI.URI => {
  try {
    return DXN.make(name);
  } catch {
    return fail(`invalid typename ${name}`, span);
  }
};

const buildGraph = (items: readonly FromItem[], options: CompileOptions): Graph => {
  const nodes = new Map<string, Node>();
  const edges: Edge[] = [];

  const declare = (node: Node) => {
    if (nodes.has(node.alias)) {
      fail(`alias ${node.alias} is declared twice`, node.span);
    }
    nodes.set(node.alias, node);
  };
  const requireEarlier = (alias: string, span: Span) => {
    if (!nodes.has(alias)) {
      fail(`unknown alias ${alias}`, span);
    }
  };

  items.forEach((item, index) => {
    if (index === 0 && item.kind !== 'type' && item.kind !== 'any') {
      fail('the first FROM item is /type or ANY', item.span);
    }
    if (index > 0 && (item.kind === 'type' || item.kind === 'any')) {
      fail('a FROM item after the first starts from an earlier alias; joins across types are not supported', item.span);
    }

    switch (item.kind) {
      case 'type': {
        declare({
          alias: item.alias,
          typename: resolveTypename(item.typename, item.span, options),
          relation: false,
          span: item.span,
        });
        break;
      }
      case 'any': {
        declare({ alias: item.alias, relation: false, span: item.span });
        break;
      }
      case 'path': {
        requireEarlier(item.path.alias, item.path.span);
        if (item.path.segments.length !== 1) {
          fail('a FROM path follows one property', item.path.span);
        }
        declare({ alias: item.alias, relation: false, span: item.span });
        edges.push({
          from: item.path.alias,
          to: item.alias,
          step: { kind: 'reference', property: item.path.segments[0] },
        });
        break;
      }
      case 'hierarchy': {
        requireEarlier(item.of, item.span);
        declare({ alias: item.alias, relation: false, span: item.span });
        edges.push({
          from: item.of,
          to: item.alias,
          step: { kind: 'hierarchy', direction: item.fn === 'children' ? 'to-children' : 'to-parent' },
        });
        break;
      }
      case 'relation': {
        requireEarlier(item.from, item.span);
        const typename = item.typename !== undefined ? resolveTypename(item.typename, item.span, options) : undefined;
        // `#` cannot start an alias, so an unnamed relation node never collides with one.
        const relationAlias = item.relationAlias ?? `#${index}`;
        declare({ alias: relationAlias, relation: true, span: item.span });
        declare({ alias: item.alias, relation: false, span: item.span });
        edges.push({
          from: item.from,
          to: relationAlias,
          step: { kind: 'relation', direction: item.direction, typename },
        });
        edges.push({
          from: relationAlias,
          to: item.alias,
          step: { kind: 'endpoint', end: item.direction === 'outgoing' ? 'target' : 'source', typename },
        });
        break;
      }
    }
  });

  return { nodes, edges, binding: new Map(edges.map((edge) => [edge.to, edge])) };
};

/** Each alias's neighbours, built once so a long chain is walked in linear time. */
const adjacency = (graph: Graph): Map<string, string[]> => {
  const adjacent = new Map<string, string[]>([...graph.nodes.keys()].map((alias) => [alias, []]));
  for (const edge of graph.edges) {
    adjacent.get(edge.from)?.push(edge.to);
    adjacent.get(edge.to)?.push(edge.from);
  }
  return adjacent;
};

/**
 * The aliases in walk order, ending at `selected`.
 */
const orient = (graph: Graph, selected: Node, constrained: ReadonlySet<string>): string[] => {
  const adjacent = adjacency(graph);
  const neighbours = (alias: string): string[] => adjacent.get(alias) ?? [];
  for (const node of graph.nodes.values()) {
    if (neighbours(node.alias).length > 2) {
      fail(`the FROM list branches at ${node.alias}; it must form one chain`, node.span);
    }
  }

  const walkFrom = (start: string, origin: string): string[] => {
    const walk = [start];
    let previous = origin;
    for (;;) {
      const current = walk[walk.length - 1];
      const next = neighbours(current).find((alias) => alias !== previous);
      if (next === undefined) {
        return walk;
      }
      previous = current;
      walk.push(next);
    }
  };

  const sides = neighbours(selected.alias).map((alias) => walkFrom(alias, selected.alias));
  if (sides.length < 2) {
    return [...(sides[0] ?? []).reverse(), selected.alias];
  }

  // Only a relation's own alias can be selected from the middle: one end is walked, the other is implied.
  const implied = (side: string[]) =>
    side.length === 1 && !constrained.has(side[0]) && graph.nodes.get(side[0])?.typename === undefined;
  if (!selected.relation) {
    return fail(`${selected.alias} is in the middle of the FROM path; select an alias at one end`, selected.span);
  }
  const walked = implied(sides[1]) ? sides[0] : implied(sides[0]) ? sides[1] : undefined;
  if (!walked) {
    return fail(`relation ${selected.alias} has conditions on both of its ends`, selected.span);
  }
  return [...walked.reverse(), selected.alias];
};

const typeFilter = (typename: URI.URI | undefined): QueryAST.Filter | undefined =>
  typename === undefined ? undefined : { type: 'object', typename, props: {} };

const traverse = (graph: Graph, anchor: QueryAST.Query, from: string, to: string): QueryAST.Query => {
  const forward = graph.binding.get(to);
  if (forward?.from === from) {
    const step = forward.step;
    switch (step.kind) {
      case 'reference':
        return { type: 'reference-traversal', anchor, property: step.property };
      case 'relation':
        return { type: 'relation', anchor, direction: step.direction, filter: typeFilter(step.typename) };
      case 'endpoint':
        return { type: 'relation-traversal', anchor, direction: step.end };
      case 'hierarchy':
        return { type: 'hierarchy-traversal', anchor, direction: step.direction };
    }
  }

  const reverse = graph.binding.get(from);
  if (reverse?.from !== to) {
    throw new Error(`no edge between ${from} and ${to}`);
  }
  const step = reverse.step;
  switch (step.kind) {
    case 'reference':
      return {
        type: 'incoming-references',
        anchor,
        property: step.property,
        typename: graph.nodes.get(to)?.typename ?? null,
      };
    case 'relation':
      return { type: 'relation-traversal', anchor, direction: step.direction === 'outgoing' ? 'source' : 'target' };
    case 'endpoint':
      return {
        type: 'relation',
        anchor,
        direction: step.end === 'target' ? 'incoming' : 'outgoing',
        filter: typeFilter(step.typename),
      };
    case 'hierarchy':
      return {
        type: 'hierarchy-traversal',
        anchor,
        direction: step.direction === 'to-children' ? 'to-parent' : 'to-children',
      };
  }
};

//
// WHERE.
//

/** The filters of one alias, sorted by where the engine accepts them. */
type Constraints = {
  props: Record<string, QueryAST.Filter>;
  ids?: string[];
  tags: string[];
  text?: string;
  /** Filters that go in a chained step: `OR`, `NOT`, and a second condition on one property. */
  chained: QueryAST.Filter[];
};

const emptyConstraints = (): Constraints => ({ props: {}, tags: [], chained: [] });

const conjuncts = (expr: Expr | undefined): Expr[] =>
  expr === undefined ? [] : expr.kind === 'and' ? expr.operands.flatMap(conjuncts) : [expr];

const aliasesOf = (expr: Expr): string[] => {
  switch (expr.kind) {
    case 'and':
    case 'or':
      return expr.operands.flatMap(aliasesOf);
    case 'not':
      return aliasesOf(expr.operand);
    case 'has-tag':
    case 'matches':
      return [expr.alias];
    default:
      return [expr.path.alias];
  }
};

const resolveValue = (value: Value, options: CompileOptions): unknown => {
  if (value.kind === 'literal') {
    return value.value;
  }
  const params = options.params ?? [];
  if (value.index > params.length) {
    return fail(`no value for parameter $${value.index}`, value.span);
  }
  const param = params[value.index - 1];
  // The engine compares a stored reference with an encoded one, never with a live `Ref`.
  if (Ref.isRef(param)) {
    return param.noInline().encode();
  }
  if (typeof param === 'object' && param !== null) {
    return fail(
      `parameter $${value.index} is an object; pass a string, number, boolean, null or reference`,
      value.span,
    );
  }
  return param;
};

const resolveTag = (label: string, span: Span, options: CompileOptions): string => {
  if (!options.tags) {
    return label;
  }
  return findTagByToken(options.tags, formatTag(label))?.key ?? fail(`unknown tag ${label}`, span);
};

const nest = (segments: readonly string[], leaf: QueryAST.Filter): QueryAST.Filter =>
  segments.length === 0
    ? leaf
    : { type: 'object', typename: null, props: { [segments[0]]: nest(segments.slice(1), leaf) } };

const isId = (path: Path): boolean => path.segments.length === 1 && path.segments[0] === 'id';

const idsOf = (expr: Expr, options: CompileOptions): string[] | undefined => {
  if (expr.kind === 'compare' && isId(expr.path)) {
    if (expr.operator !== 'eq') {
      return fail('id supports = and IN SET only', expr.span);
    }
    return [toId(expr.value, options)];
  }
  if (expr.kind === 'in-set' && isId(expr.path)) {
    return expr.values.map((value) => toId(value, options));
  }
  if ((expr.kind === 'in-query' || expr.kind === 'defined') && isId(expr.path)) {
    return fail('id supports = and IN SET only', expr.span);
  }
  return undefined;
};

const toId = (value: Value, options: CompileOptions): string => {
  const resolved = resolveValue(value, options);
  return typeof resolved === 'string' ? resolved : fail('an id is a string', value.span);
};

/** The filter a predicate puts on its property; undefined for a predicate that is not on a property. */
const leafOf = (expr: Expr, options: CompileOptions): QueryAST.Filter | undefined => {
  switch (expr.kind) {
    case 'compare': {
      // The engine's matcher compares references by identity for every operator but `=`.
      if (expr.operator !== 'eq' && expr.value.kind === 'param' && Ref.isRef(options.params?.[expr.value.index - 1])) {
        fail('a reference parameter supports = and IN SET only', expr.value.span);
      }
      return { type: 'compare', operator: expr.operator, value: resolveValue(expr.value, options) };
    }
    case 'in-set':
      return { type: 'in', values: expr.values.map((value) => resolveValue(value, options)) };
    case 'in-query': {
      const subquery = compileSelect(expr.query, options, 'subquery');
      return { type: 'in-query', subquery: subquery.ast, property: subquery.property };
    }
    case 'defined':
      return { type: 'compare', operator: expr.defined ? 'neq' : 'eq', value: undefined };
    default:
      return undefined;
  }
};

/** A whole expression as one filter, for a chained step. */
const toFilter = (expr: Expr, options: CompileOptions): QueryAST.Filter => {
  switch (expr.kind) {
    case 'and':
    case 'or':
      return { type: expr.kind, filters: expr.operands.map((operand) => toFilter(operand, options)) };
    case 'not':
      return { type: 'not', filter: toFilter(expr.operand, options) };
    case 'has-tag':
      return { type: 'tag', tag: resolveTag(expr.tag, expr.span, options) };
    case 'matches':
      return fail('MATCHES is allowed once, as a top-level condition on the first alias of the walk', expr.span);
    default: {
      const ids = idsOf(expr, options);
      if (ids) {
        return { type: 'object', typename: null, id: ids, props: {} };
      }
      const leaf = leafOf(expr, options);
      if (!leaf) {
        throw new Error(`unhandled predicate ${expr.kind}`);
      }
      return nest(expr.path.segments, leaf);
    }
  }
};

const addConstraint = (constraints: Constraints, expr: Expr, options: CompileOptions) => {
  switch (expr.kind) {
    case 'and':
    case 'or':
    case 'not':
      constraints.chained.push(toFilter(expr, options));
      return;
    case 'has-tag':
      constraints.tags.push(resolveTag(expr.tag, expr.span, options));
      return;
    case 'matches':
      if (constraints.text !== undefined) {
        fail('MATCHES is allowed once', expr.span);
      }
      constraints.text = expr.text;
      return;
  }

  const ids = idsOf(expr, options);
  if (ids) {
    if (constraints.ids) {
      fail('id is constrained twice', expr.span);
    }
    constraints.ids = ids;
    return;
  }

  const [head, ...tail] = expr.path.segments;
  if (head in constraints.props) {
    constraints.chained.push(toFilter(expr, options));
    return;
  }
  const leaf = leafOf(expr, options);
  if (leaf) {
    constraints.props[head] = nest(tail, leaf);
  }
};

const allOf = (filters: QueryAST.Filter[]): QueryAST.Filter | undefined =>
  filters.length === 0 ? undefined : filters.length === 1 ? filters[0] : { type: 'and', filters };

/** The filters the root select takes: type, properties, tags and text. */
const rootFilter = (node: Node, constraints: Constraints): QueryAST.Filter => {
  const object: QueryAST.Filter = {
    type: 'object',
    typename: node.typename ?? null,
    ...(constraints.ids ? { id: constraints.ids } : {}),
    props: constraints.props,
  };
  const constrains = node.typename !== undefined || constraints.ids || Object.keys(constraints.props).length > 0;
  const others: QueryAST.Filter[] = [
    ...constraints.tags.map((tag): QueryAST.Filter => ({ type: 'tag', tag })),
    ...(constraints.text !== undefined ? [{ type: 'text-search', text: constraints.text } as const] : []),
  ];
  return allOf(constrains || others.length === 0 ? [object, ...others] : others) ?? object;
};

/** The filter of an alias reached by a traversal. */
const stepFilter = (node: Node, constraints: Constraints): QueryAST.Filter | undefined => {
  if (constraints.text !== undefined) {
    return fail(
      `MATCHES is allowed only on the first alias of the walk, and ${node.alias} is reached by a traversal`,
      node.span,
    );
  }
  const constrains = node.typename !== undefined || constraints.ids || Object.keys(constraints.props).length > 0;
  return allOf([
    ...(constrains
      ? [
          {
            type: 'object',
            typename: node.typename ?? null,
            ...(constraints.ids ? { id: constraints.ids } : {}),
            props: constraints.props,
          } as const,
        ]
      : []),
    ...constraints.tags.map((tag): QueryAST.Filter => ({ type: 'tag', tag })),
    ...constraints.chained,
  ]);
};

//
// SELECT.
//

type Compiled = { readonly ast: QueryAST.Query; readonly property: string };

const compileSelect = (select: Select, options: CompileOptions, mode: 'top' | 'subquery'): Compiled => {
  const graph = buildGraph(select.from, options);
  const projection = analyzeProjection(select, graph, mode);
  const selected = graph.nodes.get(projection.alias) ?? fail(`unknown alias ${projection.alias}`, select.span);

  const byAlias = new Map<string, Constraints>();
  for (const expr of conjuncts(select.where)) {
    const aliases = [...new Set(aliasesOf(expr))];
    const alias = aliases[0];
    if (aliases.length > 1) {
      fail(`a condition names one alias; this one names ${aliases.join(' and ')}`, expr.span);
    }
    const node = graph.nodes.get(alias);
    if (!node || alias.startsWith('#')) {
      fail(`unknown alias ${alias}`, expr.span);
    }
    const constraints = byAlias.get(alias) ?? emptyConstraints();
    byAlias.set(alias, constraints);
    addConstraint(constraints, expr, options);
  }

  const walk = orient(graph, selected, new Set(byAlias.keys()));
  const unreached = [...byAlias.keys()].find((alias) => !walk.includes(alias));
  if (unreached) {
    fail(`a condition on ${unreached} cannot apply: it is past the selected alias`, select.span);
  }

  let ast: QueryAST.Query = { type: 'select', filter: { type: 'object', typename: null, props: {} } };
  walk.forEach((alias, index) => {
    const node = graph.nodes.get(alias);
    if (!node) {
      throw new Error(`no node for ${alias}`);
    }
    const constraints = byAlias.get(alias) ?? emptyConstraints();
    if (index === 0) {
      ast = { type: 'select', filter: rootFilter(node, constraints) };
      const chained = allOf(constraints.chained);
      if (chained) {
        ast = { type: 'filter', selection: ast, filter: chained };
      }
      return;
    }

    ast = traverse(graph, ast, walk[index - 1], alias);
    const filter = stepFilter(node, constraints);
    if (filter) {
      ast = { type: 'filter', selection: ast, filter };
    }
  });

  ast = compileTail(select, projection, ast);
  if (options.scope) {
    ast = { type: 'from', query: ast, from: { _tag: 'scope', scopes: [...options.scope] } };
  } else if (mode === 'subquery') {
    fail('a statement with an IN subquery needs a scope', select.span);
  }
  return { ast, property: projection.property ?? '' };
};

type AnalyzedProjection = {
  /** The alias whose objects the query yields, or aggregates over. */
  readonly alias: string;
  /** The projected property of a subquery. */
  readonly property?: string;
  readonly aggregates?: QueryAST.GroupAggregate[];
};

const single = (path: Path, what: string): string =>
  path.segments.length === 1 ? path.segments[0] : fail(`${what} takes a single property, not a dotted path`, path.span);

const analyzeProjection = (select: Select, graph: Graph, mode: 'top' | 'subquery'): AnalyzedProjection => {
  const { projection } = select;
  if (projection.kind === 'star') {
    if (select.groupBy) {
      fail('SELECT * cannot be grouped; select the GROUP BY properties and an aggregate', projection.span);
    }
    if (select.from.length !== 1 || mode === 'subquery') {
      fail('SELECT * needs a FROM list of one item; name the alias to select', projection.span);
    }
    return { alias: select.from[0].alias };
  }

  const items = projection.items;
  const isAggregate = select.groupBy !== undefined || items.some((item) => item.kind === 'aggregate');
  if (mode === 'subquery') {
    const item = items[0];
    if (items.length !== 1 || item.kind !== 'path' || isAggregate) {
      return fail('an IN subquery projects exactly one property', projection.span);
    }
    return { alias: item.path.alias, property: single(item.path, 'an IN subquery') };
  }

  if (!isAggregate) {
    const item = items[0];
    if (items.length === 1 && item.kind === 'alias') {
      return { alias: item.alias };
    }
    const offending = items.find((candidate) => candidate.kind === 'path') ?? items[1] ?? item;
    return fail('a query yields whole objects: select one alias, or aggregate with GROUP BY', offending.span);
  }

  return analyzeAggregate(select, items, graph);
};

const analyzeAggregate = (select: Select, items: readonly ProjectionItem[], graph: Graph): AnalyzedProjection => {
  const groupBy = select.groupBy ?? [];
  const paths = [...groupBy, ...items.flatMap((item) => (item.kind === 'alias' ? [] : item.path ? [item.path] : []))];
  const aliases = [...new Set(paths.map((path) => path.alias))];
  if (aliases.length > 1) {
    fail(`an aggregate reads one alias; this one reads ${aliases.join(' and ')}`, select.projection.span);
  }
  // `COUNT(*)` alone names no alias, so it counts what the last FROM item binds.
  const alias = aliases[0] ?? select.from[select.from.length - 1].alias;
  if (!graph.nodes.has(alias)) {
    fail(`unknown alias ${alias}`, select.projection.span);
  }

  const groups = groupBy.map((path) => single(path, 'GROUP BY'));
  const aggregates: QueryAST.GroupAggregate[] = groups.map((property) => ({
    name: property,
    kind: 'group',
    properties: [property],
  }));

  for (const item of items) {
    switch (item.kind) {
      case 'alias':
        fail('an alias cannot be selected beside an aggregate', item.span);
        break;
      case 'path': {
        const property = single(item.path, 'a grouped projection');
        if (!groups.includes(property)) {
          fail(`${property} is selected but is not in GROUP BY`, item.span);
        }
        break;
      }
      case 'aggregate': {
        const name = item.name ?? item.fn;
        if (aggregates.some((aggregate) => aggregate.name === name)) {
          fail(`two result fields are named ${name}; name one with AS`, item.span);
        }
        if (item.fn === 'count' || !item.path) {
          aggregates.push({ name, kind: 'count' });
        } else {
          aggregates.push({ name, kind: item.fn, property: single(item.path, item.fn.toUpperCase()) });
        }
        break;
      }
    }
  }

  return { alias, aggregates };
};

const compileTail = (select: Select, projection: AnalyzedProjection, selection: QueryAST.Query): QueryAST.Query => {
  let ast = selection;
  const { aggregates } = projection;
  if (aggregates) {
    if (select.limit !== undefined || select.offset !== undefined) {
      fail('LIMIT and OFFSET cannot follow an aggregate', select.span);
    }
    ast = { type: 'aggregate', query: ast, aggregates };
  }

  if (select.orderBy) {
    const order = select.orderBy.map((term) => compileOrder(term, projection));
    ast = { type: 'order', query: ast, order };
  }
  if (select.offset !== undefined) {
    ast = { type: 'skip', query: ast, skip: select.offset };
  }
  if (select.limit !== undefined) {
    ast = { type: 'limit', query: ast, limit: select.limit };
  }
  return ast;
};

const compileOrder = (term: OrderTerm, projection: AnalyzedProjection): QueryAST.Order => {
  const names = projection.aggregates?.map((aggregate) => aggregate.name);
  if ('alias' in term.target) {
    if (term.target.alias !== projection.alias) {
      fail(`ORDER BY reads the selected alias ${projection.alias}`, term.span);
    }
    const property = single(term.target, 'ORDER BY');
    if (names && !names.includes(property)) {
      fail(`${property} is not a field of the aggregate result`, term.span);
    }
    return { kind: 'property', property, direction: term.direction };
  }

  if (!names?.includes(term.target.name)) {
    fail(`ORDER BY takes a path, or the name of an aggregate field; ${term.target.name} is neither`, term.span);
  }
  return { kind: 'property', property: term.target.name, direction: term.direction };
};
