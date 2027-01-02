//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { AiProtocol } from '@dxos/ai/protocol';

/** Where a request stops being the continuation of the one before it. */
export type Divergence = {
  /** What differs: a request field, or the prompt part at that index. */
  readonly at: string;
  /** Characters the two requests share before it, of `length`. */
  readonly shared: number;
  /** Characters of the earlier request. */
  readonly length: number;
  /** The earlier request's text there. */
  readonly before: string;
  /** The later request's text there. */
  readonly after: string;
};

const EXCERPT = 200;

/**
 * The prompt as the sequence a provider reads: one entry per part, with its role and whether it opens a message, since
 * the same parts split into other messages are another prompt. A message's own options are left out: they hold the Anthropic cache marker, which moves to the last message of every request and is not text the model reads.
 */
const parts = ({ prompt }: AiProtocol.GenerateRequest): string[] =>
  prompt.flatMap(({ role, content }) =>
    (typeof content === 'string' ? [{ type: 'text', text: content }] : content).map((part, index) =>
      JSON.stringify({ role, opens: index === 0, part }),
    ),
  );

const commonLength = (left: string, right: string): number => {
  let index = 0;
  while (index < left.length && index < right.length && left[index] === right[index]) {
    index++;
  }
  return index;
};

/**
 * Whether the request `after` begins with the whole of `before`, which is what lets a provider that caches by prefix
 * read `before` from its cache: the same model, tools and settings, and a prompt that only grew. Answers the first
 * difference, or `undefined` when there is none.
 */
export const findDivergence = (
  before: AiProtocol.GenerateRequest,
  after: AiProtocol.GenerateRequest,
): Divergence | undefined => {
  const { prompt: _before, ...settingsBefore } = before;
  const { prompt: _after, ...settingsAfter } = after;
  const earlier = [JSON.stringify(settingsBefore), ...parts(before)];
  const later = [JSON.stringify(settingsAfter), ...parts(after)];
  const length = earlier.reduce((sum, part) => sum + part.length, 0);
  let shared = 0;
  for (const [index, part] of earlier.entries()) {
    const next = later[index] ?? '';
    if (part !== next) {
      const common = commonLength(part, next);
      return {
        at: index === 0 ? 'settings' : `prompt part ${index - 1}`,
        shared: shared + common,
        length,
        before: part.slice(common, common + EXCERPT),
        after: next.slice(common, common + EXCERPT),
      };
    }
    shared += part.length;
  }
  return undefined;
};

/** Decodes a request body as the AI protocol's request. */
export const decodeRequest = Schema.decodeUnknownSync(Schema.fromJsonString(AiProtocol.GenerateRequest));
