//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Queue from 'effect/Queue';

import { type Client } from '@dxos/client';
import { type Space } from '@dxos/client/echo';
import { Filter } from '@dxos/echo';
import { MemoryQuery } from '@dxos/echo-memory';
import { log } from '@dxos/log';
import { type Support } from '@dxos/pipeline-support';
import { type Actor, Message, Task } from '@dxos/types';

import { ANALYST, RULEBOOK_FACTS } from '../fixtures/index.ts';
import { DeskError } from './errors.ts';
import { search } from './evidence.ts';
import { generalPassages } from './facts.ts';
import { type Citation, citationLabel } from './model.ts';
import { MINUTES, plusMinutes } from './timeline.ts';
import { until } from './wait.ts';

export type RulesAnalystOptions = {
  /** The analyst's own client: every read and write goes through its identity and memberships. */
  readonly client: Client;
  /** The Rulebook, as the analyst's own client opened it. */
  readonly rulebook: Space;
  /** One space of requests for each client's agent, as the analyst's own client opened them. */
  readonly requests: readonly Space[];
  /** Milliseconds to wait before each step, so that a viewer can follow. */
  readonly pace: number;
};

/**
 * An agent of no client, which the clients' agents ask about the rules. It alone reads the Rulebook, and it sees of a
 * client only the general question its agent put to it.
 */
export class RulesAnalyst {
  readonly #options: RulesAnalystOptions;
  readonly #actor: Actor.Actor;
  readonly #seen = new Set<string>();
  readonly #subscriptions: (() => void)[] = [];
  #fiber?: Fiber.Fiber<void, unknown>;

  constructor(options: RulesAnalystOptions) {
    this.#options = options;
    this.#actor = {
      role: 'assistant',
      name: ANALYST.name,
      identityDid: options.client.halo.identity.get()?.did,
    };
  }

  get client(): Client {
    return this.#options.client;
  }

  /** Who the analyst is, for an agent to hand a task to. */
  get actor(): Actor.Actor {
    return this.#actor;
  }

  /** Waits for the Rulebook to reach the analyst's client, then starts it. */
  start(): Effect.Effect<void, DeskError> {
    return Effect.gen({ self: this }, function* () {
      const rules = yield* until(
        'The Rulebook did not arrive',
        this.#rules().pipe(Effect.map((rules) => (rules.length === RULEBOOK_FACTS.length ? rules : undefined))),
      );
      const wakeups = yield* Queue.sliding<void>(1);
      const queries = this.#options.requests.map((space) => ({ space, tasks: space.db.query(Filter.type(Task.Task)) }));
      this.#subscriptions.push(
        ...queries.map(({ tasks }) => tasks.subscribe(() => Queue.offerUnsafe(wakeups, undefined))),
      );
      Queue.offerUnsafe(wakeups, undefined);
      const work = Effect.gen({ self: this }, function* () {
        yield* Queue.take(wakeups);
        for (const { space, tasks } of queries) {
          for (const request of yield* Effect.promise(() => tasks.run())) {
            if (request.status === 'todo' && !this.#seen.has(request.id)) {
              this.#seen.add(request.id);
              yield* this.#answer(space, request, rules);
            }
          }
        }
      });
      this.#fiber = Effect.runFork(
        // One failed round must not stop the analyst; the agent that waits goes to the operator instead.
        Effect.forever(
          work.pipe(Effect.catchCause((cause) => Effect.sync(() => log.warn('analyst round failed', { cause })))),
        ),
      );
    });
  }

  stop(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      this.#subscriptions.splice(0).forEach((unsubscribe) => unsubscribe());
      if (this.#fiber) {
        yield* Fiber.interrupt(this.#fiber);
        this.#fiber = undefined;
      }
    });
  }

  /** Answers a request from the Rulebook with what it cites, or says that the Rulebook does not settle it. */
  #answer(space: Space, request: Task.Task, rules: readonly Support.Passage[]): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      const asked = Task.statusChangedAt(request) ?? request.history?.at(0)?.date ?? '';
      Task.setStatus(request, 'started', { actor: this.#actor, date: asked });
      yield* this.#options.pace > 0 ? Effect.sleep(this.#options.pace) : Effect.void;
      const date = plusMinutes(asked, MINUTES.step);
      const { citations, reason } = search(request.title, { client: [], general: rules }, ['general']);
      if (reason === undefined) {
        const cited = citations.map((citation): Citation => ({ ...citation, scope: 'rulebook' }));
        const answer = space.db.add(
          Message.make({
            created: date,
            sender: { role: 'assistant', name: ANALYST.name },
            blocks: [{ _tag: 'text', text: cited.map(({ quote }) => quote).join('\n') }],
            properties: { citations: cited.map((citation) => ({ ...citation })) },
          }),
        );
        Task.addArtifact(request, answer);
      }
      const description =
        reason === undefined
          ? `Found: ${citations.map(citationLabel).join('; ')}.`
          : 'The Rulebook does not settle this.';
      Task.update(request, { description }, { actor: this.#actor, date, description });
      // Last, because the agent that asked waits for it.
      Task.setStatus(request, 'done', { actor: this.#actor, date });
      yield* Effect.promise(() => space.db.flush());
    });
  }

  #rules(): Effect.Effect<Support.Passage[], DeskError> {
    const { client, rulebook } = this.#options;
    return client
      .memory(rulebook.id)
      .query(MemoryQuery.facts())
      .pipe(
        Effect.map(generalPassages),
        Effect.mapError((cause) => new DeskError({ message: 'The Rulebook could not be read', cause })),
      );
  }
}
