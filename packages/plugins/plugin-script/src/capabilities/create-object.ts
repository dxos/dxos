//
// Copyright 2023 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as DefaultParent from '@dxos/app-toolkit/DefaultParent';
import * as Operation from '@dxos/compute/Operation';
import { Database, Entity, Type } from '@dxos/echo';
import * as SpaceCapabilities from '@dxos/plugin-space/SpaceCapabilities';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';

import { Notebook, ScriptOperation } from '#types';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return [
      Capability.contributeAll(SpaceCapabilities.CreateObjectEntry, [
        {
          id: Type.getTypename(Operation.Definition),
          inputSchema: ScriptOperation.ScriptProps,
          // A script is an operation definition, not an object, so it is filed here rather than
          // through `SpaceOperation.AddObject`, which takes objects.
          createObject: (props, options) =>
            Effect.gen(function* () {
              const { object } = yield* Operation.invoke(ScriptOperation.CreateScript, props);
              yield* DefaultParent.add({ object, target: options.target });
              return { id: Entity.getURI(object), object };
            }).pipe(Effect.provide(Database.layer(options.db))),
        },
        {
          id: Type.getTypename(Notebook.Notebook),
          inputSchema: ScriptOperation.NotebookProps,
          createObject: (props, options) =>
            Effect.gen(function* () {
              const object = Notebook.make(props);
              return yield* Operation.invoke(
                SpaceOperation.AddObject,
                {
                  object,
                  target: options.target,
                },
                { spaceId: options.db.spaceId },
              );
            }),
        },
      ]),
    ];
  }),
);
