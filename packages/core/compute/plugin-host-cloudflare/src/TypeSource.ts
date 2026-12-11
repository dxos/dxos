//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { type FunctionWrappingOptions } from '@dxos/compute-runtime/protocol';
import { Entity, JsonSchema, Obj, Type } from '@dxos/echo';
import { DXN } from '@dxos/keys';
import type { PluginProtocol } from '@dxos/protocols';

/** A record the cache holds, and whether it has outlived the cache's time to live. */
export type CacheEntry = {
  readonly record: PluginProtocol.TypeRecord;
  readonly stale: boolean;
};

/** The published types an isolate has resolved, by `typename@version`. */
export interface Cache {
  get(key: string): CacheEntry | undefined;
  set(key: string, record: PluginProtocol.TypeRecord): void;
}

export type CacheOptions = {
  /** Most records held; past it the least recently used is dropped. */
  readonly capacity?: number;
  /** Milliseconds a record stays fresh before the registry is asked again. */
  readonly ttl?: number;
  /** The clock, in milliseconds. */
  readonly now?: () => number;
};

const DEFAULT_CAPACITY = 256;

// A plugin can add a field to a type without bumping its version, so a record is only good until the next publish.
const DEFAULT_TTL = 60_000;

/**
 * A bounded least-recently-used cache of settled records. It holds values, never promises: a promise settled by a
 * later request than the one that created it is dropped by workerd, so concurrent lookups each ask the registry.
 */
export const makeCache = ({
  capacity = DEFAULT_CAPACITY,
  ttl = DEFAULT_TTL,
  now = Date.now,
}: CacheOptions = {}): Cache => {
  // A `Map` iterates in insertion order, so re-inserting on read keeps the least recently used first.
  const entries = new Map<string, { record: PluginProtocol.TypeRecord; storedAt: number }>();
  return {
    get: (key) => {
      const entry = entries.get(key);
      if (entry === undefined) {
        return undefined;
      }
      entries.delete(key);
      entries.set(key, entry);
      return { record: entry.record, stale: now() - entry.storedAt >= ttl };
    },
    set: (key, record) => {
      entries.delete(key);
      entries.set(key, { record, storedAt: now() });
      for (const oldest of entries.keys()) {
        if (entries.size <= capacity) {
          break;
        }
        entries.delete(oldest);
      }
    },
  };
};

/** The isolate's cache: every invocation builds its own type source, and the isolate outlives them. */
const isolateCache = makeCache();

/**
 * A type source backed by EDGE's registry of published types: a typename DXN the invocation has not registered is
 * looked up there and rebuilt from the JSON Schema the contributing bundle's catalog carries. A type found is cached
 * for the isolate until it goes stale, then asked for again, so a schema published since reaches a warm isolate; a
 * registry failure meanwhile answers the newest record cached. An unknown type or a failure is not cached, since a later
 * publish or retry may answer it.
 */
export const fromRegistry =
  (
    registry: PluginProtocol.TypeRegistry,
    cache: Cache = isolateCache,
  ): NonNullable<FunctionWrappingOptions['registrySource']>['resolve'] =>
  async (uri) => {
    if (!DXN.isDXN(uri)) {
      return undefined;
    }
    const typename = DXN.getName(uri);
    const version = DXN.getVersion(uri);
    const key = `${typename}@${version ?? ''}`;
    const cached = cache.get(key);
    if (cached !== undefined && !cached.stale) {
      return fromRecord(cached.record);
    }
    let record: PluginProtocol.TypeRecord | undefined;
    try {
      record = await registry.resolveType(typename, version);
    } catch (error) {
      if (cached === undefined) {
        throw error;
      }
      // A concurrent lookup may have stored a fresher record meanwhile; only the record this lookup read is restamped.
      const current = cache.get(key);
      if (current === undefined || current.record === cached.record) {
        cache.set(key, cached.record);
      }
      return fromRecord(current?.record ?? cached.record);
    }
    if (record === undefined) {
      return undefined;
    }
    // Converted first: a record that does not decode stays uncached, so a corrected registry answer resolves later.
    const type = fromRecord(record);
    cache.set(key, record);
    return type;
  };

/**
 * Rebuilds a published type as a static type, the form a plugin registers its own types in: a type entity rebuilt from
 * JSON Schema in memory reports no object or relation kind until it is persisted, and `space.addObject` needs one.
 * A relation's endpoints are any object, since the record names their types only by DXN.
 */
export const fromRecord = (record: PluginProtocol.TypeRecord): Type.AnyEntity => {
  const jsonSchema = Schema.decodeUnknownSync(JsonSchema.JsonSchema)(record.jsonSchema);
  const dxn = DXN.make(record.typename, record.version);
  const schema = JsonSchema.toEffectSchema(jsonSchema);
  return jsonSchema.entityKind === Entity.Kind.Relation
    ? Type.makeRelation(dxn)({ source: Obj.Unknown, target: Obj.Unknown })(schema)
    : Type.makeObject(dxn)(schema);
};
