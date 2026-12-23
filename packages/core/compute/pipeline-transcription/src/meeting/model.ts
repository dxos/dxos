//
// Copyright 2026 DXOS.org
//

import type * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import { AiService } from '@dxos/ai';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { type Message } from '@dxos/types';

import * as TranscriptFeed from './TranscriptFeed.ts';

/** The model that reads the transcript; a small one, since it is asked on every batch of new lines. */
export const MEETING_MODEL = 'com.anthropic.model.claude-haiku-5-5.default';

/**
 * A service of the run's own context, else of its process's broker; none when neither serves it. For a service the
 * script does not declare, since a declared one fails the run in a space that lacks it.
 */
export const optionalService = <Tag extends Context.Key<any, any>>(tag: Tag) =>
  Effect.gen(function* () {
    const own = yield* Effect.serviceOption(tag);
    const broker = yield* Effect.serviceOption(ServiceBroker.ServiceBroker);
    return Option.isSome(own) || Option.isNone(broker)
      ? own
      : yield* ServiceBroker.get(tag).pipe(
          Effect.provideService(ServiceBroker.ServiceBroker, broker.value),
          Effect.option,
        );
  });

/** The transcript's language model, served by `ai`; it answers without thinking unless `thinking` is set. */
export const languageModel = (ai: AiService.Service, { thinking = false }: { readonly thinking?: boolean } = {}) =>
  AiService.languageModel(MEETING_MODEL, { thinking }).pipe(Layer.provide(Layer.succeed(AiService.AiService, ai)));

/** A line as a model reads it: `"Astrid Holm": "Thanks for joining."`, quoted so its text cannot pose as another line. */
export const describeLine = (message: Message.Message, text = TranscriptFeed.textOf(message)): string =>
  `${JSON.stringify(message.sender.name ?? 'Unknown')}: ${JSON.stringify(text)}`;
