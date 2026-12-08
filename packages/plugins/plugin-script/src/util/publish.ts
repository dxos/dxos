//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import wasmUrl from 'esbuild-wasm/esbuild.wasm?url';

import { getUserFunctionIdInMetadata } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import { Database, Obj, Query, Ref } from '@dxos/echo';
import { EdgeHttpClientService } from '@dxos/edge-client';
import { initializeBundler } from '@dxos/edge-compute/bundler';
import { Identity } from '@dxos/halo';

import { FunctionError } from '../skills/functions/errors.ts';
import { deployScript, isScriptDeployed } from './deploy.ts';

/**
 * Makes a routine's `remote` triggers runnable on EDGE, which invokes only a deployed function: deploys the Script the
 * routine runs (again only if it changed since) and points those triggers at the function. The routine itself keeps
 * the Script, which is what a person edits and what a local trigger runs. Returns the function, or undefined for a
 * routine with no remote trigger or whose action is already a deployed function.
 */
export const publishRoutine = (
  routine: Routine.Routine,
): Effect.Effect<
  Operation.PersistentOperation | undefined,
  FunctionError,
  Database.Service | EdgeHttpClientService | Identity.Service
> =>
  Effect.gen(function* () {
    const triggers = yield* Effect.forEach(routine.triggers, (ref) => Database.load(ref).pipe(Effect.orDie));
    const remote = triggers.filter((trigger) => trigger.remote === true);
    if (remote.length === 0 || routine.spec?.kind !== 'runnable') {
      return undefined;
    }
    const runnable = yield* Database.load(routine.spec.runnable).pipe(Effect.orDie);
    if (!Obj.instanceOf(Script.Script, runnable)) {
      return undefined;
    }

    const fn = yield* deployIfChanged(runnable);
    for (const trigger of remote) {
      if (trigger.runnable?.uri !== Ref.make(fn).uri) {
        Obj.update(trigger, (trigger) => {
          trigger.runnable = Ref.make(fn);
        });
      }
    }
    return fn;
  });

const deployIfChanged = (
  script: Script.Script,
): Effect.Effect<
  Operation.PersistentOperation,
  FunctionError,
  Database.Service | EdgeHttpClientService | Identity.Service
> =>
  Effect.gen(function* () {
    const { db } = yield* Database.Service;
    const findFunction = Database.query(
      Query.type(Operation.PersistentOperation, { source: Ref.make(script) }),
    ).run.pipe(Effect.map(([fn]) => fn));
    const existing = yield* findFunction;
    if (existing && isScriptDeployed({ script, fn: existing })) {
      return existing;
    }

    if (script.source) {
      yield* Database.load(script.source).pipe(Effect.orDie);
    }
    const edgeHttpClient = yield* EdgeHttpClientService;
    const identity = Option.getOrUndefined(yield* Identity.getSnapshot);
    yield* Effect.promise(() => initializeBundler({ wasmUrl }));
    const result = yield* Effect.promise(() =>
      deployScript({
        script,
        getEdgeHttpClient: () => edgeHttpClient,
        ownerDid: identity?.did,
        db,
        fn: existing,
        existingFunctionId: existing && getUserFunctionIdInMetadata(Obj.getMeta(existing)),
      }),
    );
    if (!result.success) {
      return yield* Effect.fail(new FunctionError({ message: 'Deploying the script failed.', cause: result.error }));
    }
    const fn = existing ?? (yield* findFunction);
    if (!fn) {
      return yield* Effect.fail(new FunctionError({ message: 'Deploy stored no function for the script.' }));
    }
    return fn;
  });
