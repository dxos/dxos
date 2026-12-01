//
// Copyright 2025 DXOS.org
//

import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as Option from 'effect/Option';

import * as AppAnnotation from '@dxos/app-toolkit/AppAnnotation';
import * as ContainerModel from '@dxos/app-toolkit/ContainerModel';
import { CommandConfig } from '@dxos/cli-util';
import { type Space } from '@dxos/client/echo';
import { getUserFunctionIdInMetadata } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import { Annotation, Collection, Database, Entity, Filter, Obj, Ref, Type } from '@dxos/echo';
import { incrementSemverPatch } from '@dxos/edge-compute';
import { Text } from '@dxos/schema';

import { CliError } from '../../../util/errors.ts';

export const DATA_TYPES: Type.AnyEntity[] = [Operation.Definition, Collection.Collection, Text.Text];

export const getNextVersion = (fnObject: Option.Option<Operation.Definition.Any>) => {
  return Option.match(fnObject, {
    onNone: () => '0.0.1',
    onSome: (fnObject) => incrementSemverPatch(Entity.getMeta(fnObject).version ?? '0.0.0'),
  });
};

export const loadFunctionObject: (
  space: Space,
  functionId: string,
) => Effect.Effect<Operation.Definition.Any, Error, never> = Effect.fn(function* (space: Space, functionId: string) {
  // TODO(wittjosiah): Derive Database.Service from ClientService.
  const functions = yield* Effect.tryPromise(() => space.db.query(Filter.type(Operation.Definition)).run());
  const functionObject = functions.find((fn) => getUserFunctionIdInMetadata(Entity.getMeta(fn)) === functionId);
  if (!functionObject) {
    return yield* Effect.fail(new CliError({ message: `Function ECHO object not found for ${functionId}` }));
  }

  return functionObject;
});

const makeNavigableInComposer = Effect.fn(function* (space: Space, entity: Entity.Unknown) {
  const collectionRef = Annotation.get(space.properties, AppAnnotation.RootCollectionAnnotation).pipe(
    Option.getOrUndefined,
  );
  if (collectionRef) {
    const collection = yield* Database.load(collectionRef);
    if (collection) {
      ContainerModel.link({ container: ContainerModel.collection(collection), object: entity });
    }
  }
});

/**
 * Makes the deployed function a script that Composer opens: its body holds the source file as text.
 * A function that is a script already has its text replaced.
 */
export const upsertComposerScript = Effect.fn(function* ({
  space,
  functionObject,
  filePath,
}: {
  space: Space;
  functionObject: Operation.Definition.Any;
  filePath: string;
}) {
  const { verbose } = yield* CommandConfig;
  const fs = yield* FileSystem.FileSystem;
  const content = yield* fs.readFileString(filePath);

  const source = functionObject.body?.source;
  if (source?._tag === 'object') {
    const text = yield* Database.load(source.text);
    if (!Obj.instanceOf(Text.Text, text)) {
      return yield* Effect.fail(new CliError({ message: 'The function source is not a text object.' }));
    }
    Obj.update(text, (text) => {
      text.content = content;
    });
    if (verbose) {
      yield* Console.log('Updated composer script', functionObject.id);
    }
  } else {
    const text = yield* Database.add(Text.make({ content }));
    Entity.update(functionObject, (functionObject) => {
      functionObject.body = { kind: 'script', source: Operation.scriptRef(Ref.make(text)) };
    });
    yield* makeNavigableInComposer(space, functionObject);
    if (verbose) {
      yield* Console.log('Created composer script', functionObject.id);
    }
  }
});
