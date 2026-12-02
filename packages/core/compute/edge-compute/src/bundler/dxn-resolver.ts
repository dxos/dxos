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
 * Looks up the entity a `dxn:` import names in the current database, as `Database.resolve` would at run time.
 */
export const resolveDxnImport = ({
  dxn,
  kind,
}: DxnImportRequest): Effect.Effect<DxnImportSnapshot | undefined, never, Database.Service> =>
  Effect.gen(function* () {
    const name = DXN.getName(dxn);
    switch (kind) {
      case 'type': {
        const types = yield* Database.query(Filter.type(Type.Type)).run;
        const type = types.find((type) => Type.getTypename(type) === name);
        if (!type) {
          return undefined;
        }
        return {
          kind: 'type',
          typename: name,
          version: Type.getMeta(type).version,
          name: type.name,
          jsonSchema: type.jsonSchema,
        } satisfies DxnImportSnapshot;
      }

      case 'operation': {
        // Operation records keep the full DXN (`dxn:<nsid>`) as their meta key.
        const key = DXN.make(name);
        const version = DXN.getVersion(dxn);
        const records = yield* Database.query(
          Query.select(Filter.and(Filter.type(Operation.PersistentOperation), Filter.key(key, { version }))),
        ).run;
        const record = records[0];
        if (!record) {
          return undefined;
        }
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
        } satisfies DxnImportSnapshot;
      }
    }
  });

/**
 * A {@link DxnImportResolver} over a database, for `bundleFunction`'s `resolveDxn`.
 */
export const makeDatabaseDxnResolver =
  (db: Database.Database): DxnImportResolver =>
  (request) =>
    EffectEx.runPromise(resolveDxnImport(request).pipe(Effect.provide(Database.layer(db))));
