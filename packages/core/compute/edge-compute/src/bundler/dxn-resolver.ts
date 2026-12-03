//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Filter, Obj, Query, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';

import { type DxnImportRequest, type DxnImportResolver, type DxnImportSnapshot } from './plugins/dxn-import-plugin.ts';

/**
 * The entity a `dxn:` import names, as stored in the space.
 */
export type DxnImportEntity =
  | { kind: 'type'; entity: Type.AnyEntity }
  | { kind: 'operation'; entity: Operation.PersistentOperation };

/**
 * Finds the entity a `dxn:` import names in the current database, as `Database.resolve` would.
 */
export const findDxnImport = ({
  dxn,
  kind,
}: DxnImportRequest): Effect.Effect<DxnImportEntity | undefined, never, Database.Service> =>
  Effect.gen(function* () {
    const name = DXN.getName(dxn);
    switch (kind) {
      case 'type': {
        const version = DXN.getVersion(dxn);
        const types = yield* Database.query(Filter.type(Type.Type)).run;
        const entity = types.find(
          (type) =>
            Type.getTypename(type) === name && (version === undefined || Type.getMeta(type).version === version),
        );
        return entity ? { kind, entity } : undefined;
      }

      case 'operation': {
        // Operation records keep the full DXN (`dxn:<nsid>`) as their meta key.
        const key = DXN.make(name);
        const version = DXN.getVersion(dxn);
        const records = yield* Database.query(
          Query.select(Filter.and(Filter.type(Operation.PersistentOperation), Filter.key(key, { version }))),
        ).run;
        const entity = records[0];
        return entity ? { kind, entity } : undefined;
      }
    }
  });

/**
 * The value a `dxn:` import evaluates to: the Type entity, or the `Operation.Definition` its record describes.
 */
export const dxnImportValue = (found: DxnImportEntity): Type.AnyEntity | Operation.Definition.Any =>
  found.kind === 'type' ? found.entity : Operation.deserialize(found.entity);

/**
 * Serializable snapshot of the entity a `dxn:` import names, for inlining into a bundle.
 */
export const resolveDxnImport = (
  request: DxnImportRequest,
): Effect.Effect<DxnImportSnapshot | undefined, never, Database.Service> =>
  findDxnImport(request).pipe(Effect.map((found) => (found ? toSnapshot(found) : undefined)));

const toSnapshot = (found: DxnImportEntity): DxnImportSnapshot => {
  switch (found.kind) {
    case 'type': {
      const type = found.entity;
      return {
        kind: 'type',
        typename: Type.getTypename(type),
        version: Type.getMeta(type).version,
        name: type.name,
        jsonSchema: type.jsonSchema,
      };
    }

    case 'operation': {
      const record = found.entity;
      const meta = Obj.getMeta(record);
      return {
        kind: 'operation',
        meta: { key: meta.key, version: meta.version, keys: meta.keys, annotations: meta.annotations },
        data: {
          name: record.name,
          description: record.description,
          icon: record.icon,
          inputSchema: record.inputSchema,
          outputSchema: record.outputSchema,
          services: record.services,
        },
      };
    }
  }
};

/**
 * A {@link DxnImportResolver} over a database, for `bundleFunction`'s `resolveDxn`.
 */
export const makeDatabaseDxnResolver =
  (db: Database.Database): DxnImportResolver =>
  (request) =>
    EffectEx.runPromise(resolveDxnImport(request).pipe(Effect.provide(Database.layer(db))));
