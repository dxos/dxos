//
// Copyright 2026 DXOS.org
//

import * as Layer from 'effect/Layer';

import { AiService } from '@dxos/ai';
import { type Message } from '@dxos/types';

import * as TranscriptFeed from './TranscriptFeed.ts';

/** The model that reads the transcript; a small one, since it is asked on every batch of new lines. */
export const MEETING_MODEL = 'com.anthropic.model.claude-haiku-5-5.default';

/** The transcript's language model, served by `ai`; it answers without thinking unless `thinking` is set. */
export const languageModel = (ai: AiService.Service, { thinking = false }: { readonly thinking?: boolean } = {}) =>
  AiService.languageModel(MEETING_MODEL, { thinking }).pipe(Layer.provide(Layer.succeed(AiService.AiService, ai)));

/** A line as a model reads it: `"Astrid Holm": "Thanks for joining."`, quoted so its text cannot pose as another line. */
export const describeLine = (
  { nameOf }: Pick<TranscriptFeed.Reading, 'nameOf'>,
  message: Message.Message,
  text = TranscriptFeed.textOf(message),
): string => `${JSON.stringify(nameOf(message) ?? 'Unknown')}: ${JSON.stringify(text)}`;
