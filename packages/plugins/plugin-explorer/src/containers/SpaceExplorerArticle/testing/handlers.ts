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

import { type Actor, loadAccess } from './access.ts';
import * as Facet from './Facet.ts';
import * as Gateway from './Gateway.ts';
import { Compensation } from './types.ts';
import { type Verb, VERBS, argumentOf, explainVerb, makeMessage } from './verbs.ts';
import { companyObject } from './view.ts';

/** Why a call gave nothing. */
export class CallError extends Data.TaggedError('CallError')<{ readonly message: string }> {}

// A handler is given its input alone, so the explorer says here who it is viewed as.
let viewer: Actor | undefined;

/** Sets whom the calls are made for; nobody may call an operation. */
export const setViewer = (actor: Actor | undefined): void => {
  viewer = actor;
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
  const company = Obj.isObject(object) ? companyObject(object.id) : undefined;
  if (!viewer || !Obj.isObject(object) || !company) {
    return yield* new CallError({ message: viewer ? 'The company has no such object' : 'Nobody makes the call' });
  }
  return { caller: viewer, object, company, model: yield* Effect.promise(loadAccess) };
});

const callService = Effect.fnUntraced(function* (operation: Gateway.ServiceOperation, input: unknown) {
  const { caller, object, company, model } = yield* prepare(operation.about.argument, input);
  const resource = Gateway.resourceFor(operation, company);
  if (!resource) {
    return yield* new CallError({ message: `${operation.mount} holds nothing of the object` });
  }
  const outcome = Gateway.invoke(model, caller, operation, resource, company);
  if (outcome._tag !== 'Called') {
    return yield* new CallError({ message: Gateway.describeOutcome(outcome) });
  }
  switch (operation.returns) {
    case 'facet':
      return Option.getOrUndefined(Facet.get(object, Compensation));
    case 'message':
      return makeMessage(caller.name, input);
    default:
      return object;
  }
});

const callVerb = Effect.fnUntraced(function* (verb: Verb, input: unknown) {
  const { caller, object, company, model } = yield* prepare(verb.about.argument, input);
  const { permitted, reason } = explainVerb(model, caller, verb, company);
  if (!permitted || !verb.give) {
    return yield* new CallError({ message: reason ?? 'The demo does not do the work of this operation' });
  }
  return verb.give(object, input, caller);
});

/** The operations people may choose from, with their handlers. */
export const COMPANY_OPERATIONS: OperationHandlerSet.OperationHandlerSet = OperationHandlerSet.make(
  ...Gateway.operations()
    .filter(({ operation }) => isVisible(operation))
    .map((entry) => entry.operation.pipe(Operation.withHandler((input: unknown) => callService(entry, input)))),
  ...VERBS.map((verb) => verb.operation.pipe(Operation.withHandler((input: unknown) => callVerb(verb, input)))),
);
