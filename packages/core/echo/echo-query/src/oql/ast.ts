//
// Copyright 2026 DXOS.org
//

/**
 * Where a node sits in the source text; `line` and `column` are 1-based.
 */
export type Span = {
  readonly offset: number;
  readonly length: number;
  readonly line: number;
  readonly column: number;
};

export type SetOperator = 'union' | 'except';

/**
 * A parsed query: one select, or several joined left to right by `UNION` and `EXCEPT`.
 */
export type Statement = {
  readonly selects: readonly Select[];
  /** One fewer than `selects`, in source order. */
  readonly operators: readonly SetOperator[];
  readonly span: Span;
};

export type Select = {
  readonly distinct: boolean;
  readonly projection: Projection;
  readonly from: readonly FromItem[];
  readonly where?: Expr;
  readonly groupBy?: readonly Path[];
  readonly orderBy?: readonly OrderTerm[];
  readonly limit?: number;
  readonly offset?: number;
  readonly span: Span;
};

export type Projection =
  | { readonly kind: 'star'; readonly span: Span }
  | { readonly kind: 'items'; readonly items: readonly ProjectionItem[]; readonly span: Span };

export type ProjectionItem =
  | { readonly kind: 'alias'; readonly alias: string; readonly span: Span }
  | { readonly kind: 'path'; readonly path: Path; readonly span: Span }
  | {
      readonly kind: 'aggregate';
      readonly fn: AggregateFunction;
      /** Absent for `COUNT(*)`. */
      readonly path?: Path;
      readonly name?: string;
      readonly span: Span;
    };

export type AggregateFunction = 'count' | 'min' | 'max' | 'sum';

/**
 * A property path from an alias: `alias.a.b`.
 */
export type Path = {
  readonly alias: string;
  readonly segments: readonly string[];
  readonly span: Span;
};

export type OrderTerm = {
  /** A property path, or the bare name of an aggregate field. */
  readonly target: Path | { readonly name: string; readonly span: Span };
  readonly direction: 'asc' | 'desc';
  readonly span: Span;
};

export type FromItem = TypeSource | AnySource | PathSource | RelationSource | HierarchySource;

export type TypeSource = {
  readonly kind: 'type';
  readonly typename: string;
  readonly alias: string;
  readonly span: Span;
};

export type AnySource = {
  readonly kind: 'any';
  readonly alias: string;
  readonly span: Span;
};

export type PathSource = {
  readonly kind: 'path';
  readonly path: Path;
  readonly alias: string;
  readonly span: Span;
};

export type RelationSource = {
  readonly kind: 'relation';
  /** The earlier alias the arrow starts from. */
  readonly from: string;
  /** `outgoing` for `a -[R]-> b` (a is the source), `incoming` for `a <-[R]- b`. */
  readonly direction: 'outgoing' | 'incoming';
  readonly typename?: string;
  /** Binds the relation objects themselves. */
  readonly relationAlias?: string;
  readonly alias: string;
  readonly span: Span;
};

export type HierarchySource = {
  readonly kind: 'hierarchy';
  readonly fn: 'children' | 'parent';
  readonly of: string;
  readonly alias: string;
  readonly span: Span;
};

export type CompareOperator = 'eq' | 'neq' | 'lt' | 'lte' | 'gt' | 'gte';

export type Value =
  | { readonly kind: 'literal'; readonly value: string | number | boolean | null; readonly span: Span }
  | { readonly kind: 'param'; readonly index: number; readonly span: Span };

export type Expr =
  | { readonly kind: 'and'; readonly operands: readonly Expr[]; readonly span: Span }
  | { readonly kind: 'or'; readonly operands: readonly Expr[]; readonly span: Span }
  | { readonly kind: 'not'; readonly operand: Expr; readonly span: Span }
  | {
      readonly kind: 'compare';
      readonly path: Path;
      readonly operator: CompareOperator;
      readonly value: Value;
      readonly span: Span;
    }
  | { readonly kind: 'in-set'; readonly path: Path; readonly values: readonly Value[]; readonly span: Span }
  | { readonly kind: 'in-query'; readonly path: Path; readonly query: Select; readonly span: Span }
  | { readonly kind: 'defined'; readonly path: Path; readonly defined: boolean; readonly span: Span }
  | { readonly kind: 'has-tag'; readonly alias: string; readonly tag: string; readonly span: Span }
  | { readonly kind: 'matches'; readonly alias: string; readonly text: string; readonly span: Span };
