//
// Copyright 2026 DXOS.org
//

import type * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import type * as Scope from 'effect/Scope';

import * as ServiceBroker from '@dxos/compute/ServiceBroker';

/**
 * A service of the run's own context, else of its process's broker; none when neither serves it. For a service the
 * script does not declare, since a declared one fails the run in a space that lacks it.
 */
export const optionalService: <Id, Shape>(
  tag: Context.Key<Id, Shape>,
) => Effect.Effect<Option.Option<Shape>, never, Scope.Scope> = Effect.fnUntraced(function* <Id, Shape>(
  tag: Context.Key<Id, Shape>,
) {
  const own = yield* Effect.serviceOption(tag);
  const broker = yield* Effect.serviceOption(ServiceBroker.ServiceBroker);
  return Option.isSome(own) || Option.isNone(broker)
    ? own
    : yield* ServiceBroker.get(tag).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, broker.value),
        Effect.option,
      );
});
