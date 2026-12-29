//
// Copyright 2026 DXOS.org
//

import {
  type Expr,
  type FromItem,
  type OrderTerm,
  type Path,
  type ProjectionItem,
  type Select,
  type Statement,
  type Value,
} from './ast.ts';

/**
 * Canonical text of a statement: keywords in upper case, one space between tokens.
 */
export const print = (statement: Statement): string =>
  statement.selects
    .map((select, index) =>
      index === 0 ? printSelect(select) : `${statement.operators[index - 1].toUpperCase()} ${printSelect(select)}`,
    )
    .join(' ');

const printSelect = (select: Select): string => {
  const parts = ['SELECT'];
  if (select.distinct) {
    parts.push('DISTINCT');
  }
  parts.push(select.projection.kind === 'star' ? '*' : select.projection.items.map(printProjectionItem).join(', '));
  parts.push('FROM', select.from.map(printFromItem).join(', '));
  if (select.where) {
    parts.push('WHERE', printExpr(select.where, 0));
  }
  if (select.groupBy) {
    parts.push('GROUP BY', select.groupBy.map(printPath).join(', '));
  }
  if (select.orderBy) {
    parts.push('ORDER BY', select.orderBy.map(printOrderTerm).join(', '));
  }
  if (select.limit !== undefined) {
    parts.push('LIMIT', String(select.limit));
  }
  if (select.offset !== undefined) {
    parts.push('OFFSET', String(select.offset));
  }
  return parts.join(' ');
};

const printProjectionItem = (item: ProjectionItem): string => {
  switch (item.kind) {
    case 'alias':
      return item.alias;
    case 'path':
      return printPath(item.path);
    case 'aggregate': {
      const call = `${item.fn.toUpperCase()}(${item.path ? printPath(item.path) : '*'})`;
      return item.name ? `${call} AS ${item.name}` : call;
    }
  }
};

const printFromItem = (item: FromItem): string => {
  switch (item.kind) {
    case 'type':
      return `/${item.typename} ${item.alias}`;
    case 'any':
      return `ANY ${item.alias}`;
    case 'path':
      return `${printPath(item.path)} ${item.alias}`;
    case 'hierarchy':
      return `${item.fn.toUpperCase()}(${item.of}) ${item.alias}`;
    case 'relation': {
      const label = `${item.relationAlias ? `${item.relationAlias}:` : ''}${item.typename ?? ''}`;
      return item.direction === 'outgoing'
        ? `${item.from} -[${label}]-> ${item.alias}`
        : `${item.from} <-[${label}]- ${item.alias}`;
    }
  }
};

const PRECEDENCE = { or: 1, and: 2, not: 3 } as const;

const COMPARE_TEXT = { eq: '=', neq: '<>', lt: '<', lte: '<=', gt: '>', gte: '>=' } as const;

const printExpr = (expr: Expr, parent: number): string => {
  switch (expr.kind) {
    case 'or':
    case 'and': {
      const precedence = PRECEDENCE[expr.kind];
      const text = expr.operands
        .map((operand) => printExpr(operand, precedence))
        .join(expr.kind === 'or' ? ' OR ' : ' AND ');
      return precedence < parent ? `(${text})` : text;
    }
    case 'not':
      return `NOT ${printExpr(expr.operand, PRECEDENCE.not)}`;
    case 'compare':
      return `${printPath(expr.path)} ${COMPARE_TEXT[expr.operator]} ${printValue(expr.value)}`;
    case 'in-set':
      return `${printPath(expr.path)} IN SET(${expr.values.map(printValue).join(', ')})`;
    case 'in-query':
      return `${printPath(expr.path)} IN (${printSelect(expr.query)})`;
    case 'defined':
      return `${expr.defined ? 'IS_DEFINED' : 'IS_UNDEFINED'}(${printPath(expr.path)})`;
    case 'has-tag':
      return `HAS_TAG(${expr.alias}, ${printString(expr.tag)})`;
    case 'matches':
      return `MATCHES(${expr.alias}, ${printString(expr.text)})`;
  }
};

const printOrderTerm = (term: OrderTerm): string => {
  const target = 'alias' in term.target ? printPath(term.target) : term.target.name;
  return term.direction === 'desc' ? `${target} DESC` : target;
};

const printPath = (path: Path): string => [path.alias, ...path.segments].join('.');

const printValue = (value: Value): string => {
  if (value.kind === 'param') {
    return `$${value.index}`;
  }
  if (typeof value.value === 'string') {
    return printString(value.value);
  }
  return value.value === null ? 'NULL' : String(value.value).toUpperCase();
};

const printString = (value: string): string => `'${value.replaceAll("'", "''")}'`;
