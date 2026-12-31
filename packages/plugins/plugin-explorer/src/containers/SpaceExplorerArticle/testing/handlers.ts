//
// Copyright 2026 DXOS.org
//

// The operations as a plugin would contribute them. A service's goes through the gateway and any other through its own
// requirements, both for whoever the graph is viewed as; the ones that only read stay out, since the data says as much.

import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { Annotation, Obj, Ref } from '@dxos/echo';

import { type AccessModel } from './access.ts';
import * as Gateway from './Gateway.ts';
import { type Verb, argumentOf, explainVerb, makeMessage } from './verbs.ts';
import { workspaceObject } from './view.ts';
import { type Actor, type WorkspaceDefinition } from './workspace.ts';

/** Why a call gave nothing. */
export class CallError extends Data.TaggedError('CallError')<{ readonly message: string }> {}

// A handler is given its input alone, so the explorer says here who it is viewed as.
let viewer: { model: AccessModel; actor: Actor } | undefined;

/** Sets whom the calls are made for, and in which workspace; nobody may call an operation. */
export const setViewer = (caller: typeof viewer): void => {
  viewer = caller;
};

/** Whether the definition is marked for people to see; one that is not is internal. */
export const isVisible = ({ meta }: Operation.Definition.Any): boolean =>
  meta.annotations !== undefined &&
  Option.getOrElse(Annotation.getDictionary(meta.annotations, Operation.VisibleAnnotation), () => false);

const prepare = Effect.fnUntraced(function* (argument: string, input: unknown) {
  const ref = argumentOf(input, argument);
  if (!Ref.isRef(ref)) {
    return yield* new CallError({ message: `The call needs a ref at ${argument}` });
  }
  const object = yield* Effect.promise(() => ref.load());
  if (!viewer) {
    return yield* new CallError({ message: 'Nobody makes the call' });
  }
  const { model, actor: caller } = viewer;
  const given = Obj.isObject(object) ? workspaceObject(model, object.id) : undefined;
  if (!Obj.isObject(object) || !given) {
    return yield* new CallError({ message: 'The workspace has no such object' });
  }
  return { caller, object, given, model };
});

const callService = Effect.fnUntraced(function* (operation: Gateway.ServiceOperation, input: unknown) {
  const { caller, object, given, model } = yield* prepare(operation.about.argument, input);
  const resource = Gateway.resourceFor(operation, given);
  if (!resource) {
    return yield* new CallError({ message: `${operation.mount} holds nothing of the object` });
  }
  const outcome = Gateway.invoke(model, caller, operation, resource, given);
  if (outcome._tag !== 'Called') {
    return yield* new CallError({ message: Gateway.describeOutcome(outcome) });
  }
  switch (operation.returns) {
    case 'facet': {
      const value = model.workspace.facets.find(({ id }) => id === operation.data.facet)?.read(object);
      return value?._tag === 'present' ? value.value : undefined;
    }
    case 'message':
      return makeMessage(caller.name, input, model.workspace.today);
    default:
      return object;
  }
});

const callVerb = Effect.fnUntraced(function* (verb: Verb, input: unknown) {
  const { caller, object, given, model } = yield* prepare(verb.about.argument, input);
  const { permitted, reason } = explainVerb(model, caller, verb, given);
  if (!permitted || !verb.give) {
    return yield* new CallError({ message: reason ?? 'The demo does not do the work of this operation' });
  }
  return verb.give(object, input, caller);
});

/** The operations of a workspace that people may choose from, with their handlers. */
export const makeHandlers = ({
  operations,
  verbs = [],
}: Pick<WorkspaceDefinition, 'operations' | 'verbs'>): OperationHandlerSet.OperationHandlerSet =>
  OperationHandlerSet.make(
    ...operations
      .filter(({ operation }) => isVisible(operation))
      .map((entry) => entry.operation.pipe(Operation.withHandler((input: unknown) => callService(entry, input)))),
    ...verbs.map((verb) => verb.operation.pipe(Operation.withHandler((input: unknown) => callVerb(verb, input)))),
  );
