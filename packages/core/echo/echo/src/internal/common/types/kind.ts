//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { invariant } from '@dxos/invariant';

import { EntityKind } from './entity.ts';

/**
 * Name of an entity kind declared outside ECHO (see {@link defineKind}).
 * Stored verbatim in `system.kind`, beside the built-in `object`, `relation` and `type`.
 */
export const CustomKind = Schema.String.pipe(Schema.brand('~@dxos/echo/CustomKind'));
export type CustomKind = Schema.Schema.Type<typeof CustomKind>;

/** Schema of any entity kind: a built-in one or a custom one. */
export const AnyEntityKindSchema = Schema.Union([Schema.Enum(EntityKind), CustomKind]);

/**
 * A member a kind adds to every entity of that kind, computed from the entity's stored data.
 * The result is reused until the entity next changes.
 */
export type KindMember<Value = any> = {
  readonly get: (entity: any) => Value;
};

/**
 * Declaration of an entity kind: its name and the members its entities carry on top of their data.
 * ECHO stores and hydrates the entity; the declaring package owns what the members mean.
 */
export type KindSpec = {
  readonly kind: CustomKind;
  /** Typename of the kind's meta-type: every entity of that type is of this kind. */
  readonly typename: string;
  readonly members: Readonly<Record<string, KindMember>>;
  /**
   * An entity of the kind that is in no database is referenced by its key DXN (`dxn:<key>`), as a
   * static type is by its typename, and resolves through the registry; assigning such a ref never
   * adds the entity to a database. For kinds whose entities are declared in code.
   */
  readonly refByKey?: boolean;
};

const BUILTIN_KINDS = new Set(['object', 'relation', 'type']);

const kinds = new Map<string, KindSpec>();

const kindsByTypename = new Map<string, KindSpec>();

/**
 * Declares an entity kind. Idempotent for the same spec object; a second, different declaration of
 * one name throws, since two packages would then disagree about what its entities are.
 */
export const defineKind = (spec: {
  kind: string;
  typename: string;
  members: KindSpec['members'];
  refByKey?: boolean;
}): KindSpec => {
  invariant(!BUILTIN_KINDS.has(spec.kind), `Entity kind is built in: ${spec.kind}`);
  invariant(!kinds.has(spec.kind), `Entity kind already defined: ${spec.kind}`);
  const defined: KindSpec = {
    kind: CustomKind.make(spec.kind),
    typename: spec.typename,
    members: spec.members,
    refByKey: spec.refByKey,
  };
  kinds.set(spec.kind, defined);
  kindsByTypename.set(spec.typename, defined);
  return defined;
};

/**
 * The custom kind whose meta-type has `typename`, if any. Recovers the kind of an entity from forms
 * that carry its type but not its kind (the JSON form and index rows).
 */
export const getKindSpecByTypename = (typename: string | undefined): KindSpec | undefined =>
  typename === undefined ? undefined : kindsByTypename.get(typename);

/** The declaration of a custom kind, or `undefined` for a built-in or unknown kind. */
export const getKindSpec = (kind: string | undefined): KindSpec | undefined =>
  kind === undefined ? undefined : kinds.get(kind);

const memberCache = new WeakMap<object, Map<string, unknown>>();

/**
 * Drops the cached members of one entity, so the next read recomputes them. Called by a proxy handler
 * whenever the entity changes; `key` is what that handler's `keyOf` returns for the entity.
 */
export const invalidateKindMembers = (key: object): void => {
  memberCache.delete(key);
};

const prototypes = new WeakMap<object, Map<string, object>>();

/**
 * The behaviour prototype for entities of `kind`: `base` (a proxy handler's own prototype) extended
 * with one accessor per kind member. Returns `base` itself for a kind that declares none, so the
 * built-in kinds keep the chain they have.
 *
 * Members are accessors on the prototype chain rather than data, so they are never written to the
 * document and both proxy families (in-memory and database-backed) serve them the same way.
 * `keyOf` maps an accessor's receiver to the per-entity object the handler invalidates on change.
 */
export const kindPrototype = (kind: string | undefined, base: object, keyOf: (self: any) => object): object => {
  const spec = getKindSpec(kind);
  if (spec === undefined) {
    return base;
  }
  let byKind = prototypes.get(base);
  if (byKind === undefined) {
    byKind = new Map();
    prototypes.set(base, byKind);
  }
  let prototype = byKind.get(spec.kind);
  if (prototype === undefined) {
    const created: object = Object.create(base);
    prototype = created;
    for (const [name, member] of Object.entries(spec.members)) {
      Object.defineProperty(created, name, {
        configurable: false,
        enumerable: false,
        get(this: object) {
          const key = keyOf(this);
          let cache = memberCache.get(key);
          if (cache === undefined) {
            cache = new Map();
            memberCache.set(key, cache);
          }
          if (!cache.has(name)) {
            cache.set(name, member.get(this));
          }
          return cache.get(name);
        },
      });
    }
    byKind.set(spec.kind, prototype);
  }
  return prototype;
};
