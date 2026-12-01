//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { getUserFunctionIdInMetadata } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Entity, Obj, Ref } from '@dxos/echo';
import { BaseError } from '@dxos/errors';
import { EntityId } from '@dxos/keys';
import { Text } from '@dxos/schema';

/** A script is a stored operation whose body is the text the editor edits. */
export type Script = Operation.ScriptDefinition<unknown, Operation.ScriptResult>;

export const isScript = (value: unknown): value is Script => Operation.isScript(value);

export type MakeProps = {
  name?: string;
  description?: string;
  source?: string;
};

/**
 * Creates a script whose source is a new text object.
 * The key is provisional until the script is deployed, when the key its bundle declares replaces it.
 */
export const make = ({ name, description, source = '' }: MakeProps = {}): Script =>
  Operation.makeScript({
    meta: { key: DXN.make(`org.dxos.script.s${EntityId.random().toLowerCase()}`), name, description },
    source: Operation.scriptRef(Ref.make(Text.make({ content: source }))),
  });

/** The ref to the text the script runs; absent for an inline script, which has no text object. */
export const textRef = (script: Script): Ref.Ref<Obj.Unknown> | undefined => {
  const source = script.body.source;
  return source._tag === 'object' ? source.text : undefined;
};

export const isText = (value: unknown): value is Text.Text => Obj.instanceOf(Text.Text, value);

/** The script's text, when it is loaded. */
export const getText = (script: Script): Text.Text | undefined => {
  const text = textRef(script)?.target;
  return isText(text) ? text : undefined;
};

export const loadText = Effect.fn(function* (script: Script) {
  const ref = textRef(script);
  const text = ref ? yield* Database.load(ref) : undefined;
  if (!isText(text)) {
    return yield* Effect.fail(new ScriptSourceError({ message: 'The script has no source text.' }));
  }
  return text;
});

/** Records whether the source was edited since the script was last deployed. */
export const setChanged = (script: Script, changed: boolean): void => {
  if (script.body.changed === changed) {
    return;
  }
  Entity.update(script, (script) => {
    if (script.body) {
      script.body.changed = changed;
    }
  });
};

/** The id EDGE gave the script's function when it was deployed. */
export const getFunctionId = (script: Script): string | undefined =>
  getUserFunctionIdInMetadata(Entity.getMeta(script));

/** Whether the deployed function runs the current source. */
export const isDeployed = (script: Script): boolean => Boolean(getFunctionId(script)) && !script.body.changed;

export class ScriptSourceError extends BaseError.extend('ScriptSourceError', 'Script source could not be loaded') {}
