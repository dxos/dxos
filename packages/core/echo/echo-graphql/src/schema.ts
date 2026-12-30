//
// Copyright 2026 DXOS.org
//

import * as Result from 'effect/Result';
import {
  GraphQLBoolean,
  GraphQLEnumType,
  type GraphQLFieldConfig,
  type GraphQLFieldConfigArgumentMap,
  GraphQLFloat,
  GraphQLID,
  type GraphQLInputFieldConfig,
  GraphQLInputObjectType,
  type GraphQLInputType,
  GraphQLInt,
  GraphQLList,
  GraphQLNonNull,
  GraphQLObjectType,
  type GraphQLOutputType,
  type GraphQLResolveInfo,
  GraphQLScalarType,
  GraphQLSchema,
  GraphQLString,
  validateSchema,
} from 'graphql';

import { type Database, Entity, Obj, Query, Ref, Relation, type Type } from '@dxos/echo';

import { type Batcher } from './batch.ts';
import { SchemaError } from './errors.ts';
import { type Entry, type Field, type Model, type Shape, SORTABLE, makeModel } from './model.ts';
import { edgeQuery, rootQuery, selectRefs } from './plan.ts';

/**
 * What a resolver needs to answer: the database the queries run against.
 */
export type Context = {
  readonly db: Database.Database;
  /** Answers a derived list field for all its parents at once; without one each parent runs a query of its own. */
  readonly batcher?: Batcher;
};

export type SchemaOptions = {
  /** The object and relation types to expose; a reference to a type not listed is left out. */
  readonly types: readonly Type.AnyEntity[];
};

type FieldConfig = GraphQLFieldConfig<unknown, Context>;

const models = new WeakMap<GraphQLSchema, Model>();

/**
 * The model a schema from {@link makeSchema} was built from.
 */
export const getModel = (schema: GraphQLSchema): Model | undefined => models.get(schema);

const Json = new GraphQLScalarType<unknown, unknown>({
  name: 'JSON',
  description: 'A value with no GraphQL type of its own: a record, a tuple or a union.',
  coerceOutputValue: (value) => value,
});

const Direction = new GraphQLEnumType({
  name: 'Direction',
  values: { ASC: { value: 'asc' }, DESC: { value: 'desc' } },
});

const comparable = (name: string, type: GraphQLScalarType): GraphQLInputObjectType =>
  new GraphQLInputObjectType({
    name,
    fields: {
      eq: { type },
      neq: { type },
      gt: { type },
      gte: { type },
      lt: { type },
      lte: { type },
      in: { type: new GraphQLList(new GraphQLNonNull(type)) },
    },
  });

const StringFilter = comparable('StringFilter', GraphQLString);
const NumberFilter = comparable('NumberFilter', GraphQLFloat);
const BooleanFilter = new GraphQLInputObjectType({
  name: 'BooleanFilter',
  fields: { eq: { type: GraphQLBoolean }, neq: { type: GraphQLBoolean } },
});

/** Where a field is in a query, without the positions of the lists above it: `repo.issueByRepository`. */
const fieldPath = (path: GraphQLResolveInfo['path'] | undefined): string =>
  path === undefined
    ? ''
    : [fieldPath(path.prev), ...(typeof path.key === 'string' ? [path.key] : [])].filter(Boolean).join('.');

const read = (source: unknown, name: string): unknown =>
  typeof source === 'object' && source !== null ? Reflect.get(source, name) : undefined;

const loadRef = (value: unknown): Promise<unknown> | undefined => (Ref.isRef(value) ? value.tryLoad() : undefined);

const hasRef = (shape: Shape): boolean => shape.kind === 'ref' || (shape.kind === 'list' && hasRef(shape.element));

/** Loads the references in a value of lists, keeping the lists as they are. */
const loadRefs = async (value: unknown, shape: Shape): Promise<unknown> => {
  if (shape.kind === 'ref') {
    return loadRef(value);
  }
  if (shape.kind === 'list') {
    const items = await Promise.all((Array.isArray(value) ? value : []).map((item) => loadRefs(item, shape.element)));
    // A reference whose target is gone is left out, as in a list of references that is not nested.
    return shape.element.kind === 'ref' ? items.filter((item) => item !== undefined) : items;
  }
  return value;
};

/**
 * Builds a GraphQL schema from ECHO types: an object type per ECHO type, and a root query field per type
 * that lists it with `where`, `orderBy`, `limit` and `offset`.
 */
export const makeSchema = (options: SchemaOptions): Result.Result<GraphQLSchema, SchemaError> =>
  // graphql-js throws on a name it rejects, such as an enum value `true`, wherever the type is built.
  Result.try({
    try: () => buildSchema(options),
    catch: (error) => new SchemaError({ message: error instanceof Error ? error.message : String(error) }),
  }).pipe(Result.flatMap((built) => built));

const buildSchema = (options: SchemaOptions): Result.Result<GraphQLSchema, SchemaError> =>
  Result.flatMap(makeModel(options.types), (model) => {
    const outputs = new Map<string, GraphQLObjectType<unknown, Context>>();
    const wheres = new Map<string, GraphQLInputObjectType>();
    const orders = new Map<string, GraphQLInputObjectType | undefined>();

    const output = (shape: Shape): GraphQLOutputType => {
      switch (shape.kind) {
        case 'string':
          return GraphQLString;
        case 'number':
          return GraphQLFloat;
        case 'boolean':
          return GraphQLBoolean;
        case 'json':
          return Json;
        case 'ref':
          return entityType(shape.target);
        case 'struct':
          return structType(shape.name, shape.fields);
        case 'list':
          return new GraphQLList(output(shape.element));
      }
    };

    const fieldConfig = ({ name, shape }: Field): FieldConfig => {
      if (shape.kind === 'ref') {
        return { type: output(shape), resolve: (source) => loadRef(read(source, name)) };
      }
      const element = shape.kind === 'list' ? shape.element : undefined;
      const target = element?.kind === 'ref' ? model.get(element.target) : undefined;
      if (target) {
        return {
          type: listOf(target.name),
          args: listArgs(target),
          resolve: async (source, args) => {
            const refs = read(source, name);
            const loaded = await Promise.all((Array.isArray(refs) ? refs : []).map(loadRef));
            // A reference whose target is gone has nothing to return.
            return selectRefs(target, loaded.filter(Entity.isEntity), args);
          },
        };
      }
      if (shape.kind === 'list' && hasRef(shape)) {
        return { type: output(shape), resolve: (source) => loadRefs(read(source, name), shape) };
      }
      return { type: output(shape) };
    };

    const structType = (name: string, fields: readonly Field[]): GraphQLObjectType<unknown, Context> => {
      const existing = outputs.get(name);
      if (existing) {
        return existing;
      }
      const type = new GraphQLObjectType<unknown, Context>({
        name,
        fields: () => Object.fromEntries(fields.map((field) => [field.name, fieldConfig(field)])),
      });
      outputs.set(name, type);
      return type;
    };

    const whereType = (name: string, fields: readonly Field[], entity: boolean): GraphQLInputObjectType => {
      const existing = wheres.get(name);
      if (existing) {
        return existing;
      }
      const type: GraphQLInputObjectType = new GraphQLInputObjectType({
        name: `${name}Where`,
        fields: () => {
          const inputs: Record<string, GraphQLInputFieldConfig> = entity ? { id: { type: GraphQLID } } : {};
          for (const field of fields) {
            const input = whereInput(field.shape);
            if (input) {
              inputs[field.name] = { type: input };
            }
          }
          return {
            ...inputs,
            AND: { type: new GraphQLList(new GraphQLNonNull(type)) },
            OR: { type: new GraphQLList(new GraphQLNonNull(type)) },
            NOT: { type },
          };
        },
      });
      wheres.set(name, type);
      return type;
    };

    const whereInput = (shape: Shape): GraphQLInputType | undefined => {
      switch (shape.kind) {
        case 'string':
          return StringFilter;
        case 'number':
          return NumberFilter;
        case 'boolean':
          return BooleanFilter;
        case 'struct':
          return whereType(shape.name, shape.fields, false);
        default:
          return undefined;
      }
    };

    /** Only a scalar field at the top of a type can order it. */
    const orderType = (entry: Entry): GraphQLInputObjectType | undefined => {
      if (orders.has(entry.name)) {
        return orders.get(entry.name);
      }
      const sortable = entry.fields.filter(({ shape }) => SORTABLE.includes(shape.kind));
      const type =
        sortable.length === 0
          ? undefined
          : new GraphQLInputObjectType({
              name: `${entry.name}Order`,
              fields: {
                field: {
                  type: new GraphQLNonNull(
                    new GraphQLEnumType({
                      name: `${entry.name}Field`,
                      values: Object.fromEntries(sortable.map((field) => [field.name, { value: field.name }])),
                    }),
                  ),
                },
                direction: { type: Direction, default: { value: 'ASC' } },
              },
            });
      orders.set(entry.name, type);
      return type;
    };

    const listArgs = (entry: Entry): GraphQLFieldConfigArgumentMap => {
      const order = orderType(entry);
      return {
        where: { type: whereType(entry.name, entry.fields, true) },
        ...(order ? { orderBy: { type: new GraphQLList(new GraphQLNonNull(order)) } } : {}),
        limit: { type: GraphQLInt },
        offset: { type: GraphQLInt },
      };
    };

    const listOf = (name: string): GraphQLOutputType =>
      new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(entityType(name))));

    const entityType = (name: string): GraphQLObjectType<unknown, Context> => {
      const existing = outputs.get(name);
      if (existing) {
        return existing;
      }
      const entry = model.get(name);
      const type = new GraphQLObjectType<unknown, Context>({
        name,
        fields: () => {
          const fields: Record<string, FieldConfig> = { id: { type: new GraphQLNonNull(GraphQLID) } };
          for (const field of entry?.fields ?? []) {
            fields[field.name] = fieldConfig(field);
          }
          if (entry?.endpoints?.source) {
            fields.source = {
              type: entityType(entry.endpoints.source),
              resolve: (source) => (Relation.isRelation(source) ? Relation.getSource(source) : undefined),
            };
          }
          if (entry?.endpoints?.target) {
            fields.target = {
              type: entityType(entry.endpoints.target),
              resolve: (source) => (Relation.isRelation(source) ? Relation.getTarget(source) : undefined),
            };
          }
          for (const edge of entry?.edges ?? []) {
            const target = model.get(edge.kind === 'relation' ? edge.relation : edge.source);
            if (!target) {
              continue;
            }
            fields[edge.name] = {
              type: listOf(target.name),
              args: listArgs(target),
              resolve: (source, args, { db, batcher }, { fieldNodes: [node], path }) => {
                const id = read(source, 'id');
                if (typeof id !== 'string') {
                  return [];
                }
                // An object reached through a reference may live in another space, where its edges are.
                const owner = (Entity.isEntity(source) ? Obj.getDatabase(source) : undefined) ?? db;
                if (batcher && Entity.isEntity(source)) {
                  return batcher.load(node, fieldPath(path), owner, edge, source, args);
                }
                const query = edgeQuery(model, edge, [id], args);
                return query ? owner.query(Query.fromAst(query)).run() : [];
              },
            };
          }
          return fields;
        },
      });
      outputs.set(name, type);
      return type;
    };

    const roots: Record<string, FieldConfig> = {};
    for (const entry of model.values()) {
      roots[entry.root] = {
        type: listOf(entry.name),
        args: listArgs(entry),
        resolve: (_source, args, { db }) => db.query(Query.fromAst(rootQuery(entry, args))).run(),
      };
    }
    const schema = new GraphQLSchema({
      query: new GraphQLObjectType<unknown, Context>({ name: 'Query', fields: roots }),
    });
    // No types, or none with a field GraphQL can show, leaves a schema no query can be checked against.
    const [invalid] = validateSchema(schema);
    if (invalid) {
      return Result.fail(new SchemaError({ message: invalid.message }));
    }
    models.set(schema, model);
    return Result.succeed(schema);
  });
