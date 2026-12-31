//
// Copyright 2026 DXOS.org
//

// Operations that no service stands behind: what may be done with an object that reading and writing its data does not
// already do.

import * as Schema from 'effect/Schema';

import * as Operation from '@dxos/compute/Operation';
import { DXN, Obj, Type } from '@dxos/echo';
import { Check, type Permission, Requirement } from '@dxos/permission';
import { Message } from '@dxos/types';

import { type AccessModel, check, partTarget } from './access.ts';
import { type Actor, type Workspace, type WorkspaceObject } from './workspace.ts';

/** An operation on an object of the graph, which no service and no credential stands behind. */
export type Verb = {
  operation: Operation.Definition.Any;
  /** The argument that names the object it is done to, and that object's type. */
  about: { argument: string; type: string };
  /** What the demo gives in place of the work; absent where it gives nothing. */
  give?: (object: Obj.Unknown, input: unknown, caller: Actor) => unknown;
};

/** The value of an argument of a call; undefined where the input has none. */
export const argumentOf = (input: unknown, name: string): unknown =>
  typeof input === 'object' && input !== null ? Reflect.get(input, name) : undefined;

/** An operation as a workspace writes it down. */
export type OwnProps = {
  /** The key, such as `io.alienlabs.operation.graph.assignTask`. */
  key: string;
  title: string;
  description: string;
  icon: string;
  about: { argument: string; of: Type.AnyEntity };
  input: Schema.Codec<any, any, never, never>;
  output: Schema.Codec<any, any, never, never>;
  /** What the caller must be allowed on the object. */
  needs?: Permission.Definition;
  give: NonNullable<Verb['give']>;
};

/** Declares an operation of the workspace's own. */
export const own = ({ key, title, description, icon, about, input, output, needs, give }: OwnProps): Verb => {
  const operation = Operation.make({
    meta: { key: DXN.make(key), name: title, description, icon },
    input,
    output,
  }).pipe(Operation.visible);
  return {
    operation: needs
      ? operation.pipe(Operation.requires(Requirement.make(needs, { subject: Requirement.arg(about.argument) })))
      : operation,
    about: { argument: about.argument, type: Type.getTypename(about.of) },
    give,
  };
};

/** One of the repo's own definitions, which its plugin keeps out of the lists people choose from and a workspace shows. */
export const existing = (operation: Operation.Definition.Any, argument: string, of: Type.AnyEntity): Verb => ({
  operation: operation.pipe(Operation.visible),
  about: { argument, type: Type.getTypename(of) },
});

/** A message of the caller's with the text that was given, which is in no feed, sent on the day given. */
export const makeMessage = (sender: string, input: unknown, on: string): Message.Message => {
  const text = argumentOf(input, 'text');
  return Obj.make(Message.Message, {
    created: new Date(on).toISOString(),
    sender: { name: sender },
    blocks: [{ _tag: 'text', text: typeof text === 'string' ? text : '' }],
  });
};

/** The operation of the graph a contributed definition is, by its key. */
export const verbByKey = ({ verbs }: Workspace, key: string): Verb | undefined =>
  verbs.find(({ operation }) => String(operation.meta.key) === key);

/** Whether the caller may do it to the object: what the definition requires, asked of the system the object came from. */
export const explainVerb = (
  model: AccessModel,
  caller: Actor,
  { operation, about }: Verb,
  object: WorkspaceObject,
): { permitted: boolean; reason?: string } => {
  const part = object.parts.find(({ kind }) => kind !== 'facet') ?? object.parts[0];
  const denied = Operation.getRequirements(operation)
    .map((requirement) => check(model, caller, requirement, partTarget(object, part), about.argument))
    .find(Check.isDenied);
  return denied ? { permitted: false, reason: Check.describeReason(denied.reason) } : { permitted: true };
};
