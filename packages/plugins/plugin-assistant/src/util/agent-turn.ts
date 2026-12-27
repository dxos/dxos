//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Stream from 'effect/Stream';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Agent from '@dxos/compute/Agent';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { log } from '@dxos/log';

import { toolStepLabel } from './step-label.ts';

export type RunAgentTurnOptions<E, R> = {
  session: Agent.Session;
  /** Submits the prompt, without waiting for the turn. */
  submit: Effect.Effect<unknown, E, R>;
  /** Called with a short line on each step the agent takes, fit for everyone who reads the conversation. */
  onStatus?: (status: string) => void;
};

/** Runs a turn on behalf of a conversation between people, and ends it when the caller gives up on it. */
export const runAgentTurn = <E, R>({ session, submit, onStatus }: RunAgentTurnOptions<E, R>) =>
  Effect.suspend(() => {
    const since = Date.now();
    return submit.pipe(
      Effect.andThen(waitForTurn(session, { since, onStatus })),
      // The turn runs in a process of its own, which outlives a caller that gives up on it.
      Effect.onInterrupt(() => stop(session)),
    );
  });

const withAgent = <A, E>(effect: Effect.Effect<A, E, Agent.Service>) =>
  Effect.gen(function* () {
    const serviceBroker = yield* Capability.get(Capabilities.ServiceBroker);
    return yield* effect.pipe(
      Effect.provide(
        ServiceBroker.provide({}, Agent.Service).pipe(
          Layer.provide(Layer.succeed(ServiceBroker.ServiceBroker, serviceBroker)),
        ),
      ),
    );
  });

type WaitForTurnOptions = Pick<RunAgentTurnOptions<never, never>, 'onStatus'> & {
  /** The session's trace still holds its earlier turns, which end before this time. */
  since: number;
};

const waitForTurn = (session: Agent.Session, { since, onStatus }: WaitForTurnOptions) => {
  const completed = Agent.waitForCompletion(session);
  if (!onStatus) {
    return withAgent(completed);
  }
  const report = Agent.subscribeEphemeral(session).pipe(
    Stream.runForEach((message) =>
      Effect.sync(() => {
        const status = describeStep(message, since);
        if (status) {
          onStatus(status);
        }
      }),
    ),
    Effect.catchCause((cause) => Effect.sync(() => log.warn('agent steps not followed', { cause }))),
    Effect.andThen(Effect.never),
  );
  return withAgent(Effect.raceFirst(completed, report));
};

/** The step a trace message shows the agent taking: by the tool's name only, as its input may not be for everyone. */
const describeStep = ({ events }: Trace.Message, since: number): string | undefined => {
  for (const event of events) {
    if (!Trace.isOfType(Trace.PartialBlock, event) || event.timestamp < since || event.data.role !== 'assistant') {
      continue;
    }
    const { block } = event.data;
    if (block._tag === 'toolCall') {
      return toolStepLabel(block.operationName ?? block.name);
    }
    if (block._tag === 'text' && block.text.trim().length > 0) {
      return 'Writing a reply…';
    }
  }
  return undefined;
};

const stop = (session: Agent.Session) =>
  withAgent(Agent.terminate(session)).pipe(
    Effect.catchCause((cause) => Effect.sync(() => log.warn('agent turn not stopped', { cause }))),
  );
