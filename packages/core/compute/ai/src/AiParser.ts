//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import type * as Response from 'effect/ai/Response';
import type * as Tool from 'effect/ai/Tool';
import * as Effect from 'effect/Effect';
import * as Function from 'effect/Function';
import * as Predicate from 'effect/Predicate';
import * as Stream from 'effect/Stream';
import type * as Types from 'effect/Types';

import { Ref } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { EID, EntityId } from '@dxos/keys';
import { log } from '@dxos/log';
import { type ContentBlock } from '@dxos/types';

import { type StreamBlock, StreamTransform } from './parser/index.ts';

/**
 * Tags that are used by the model to indicate the type of content.
 *
 * NOTE: Keep in sync with system instructions.
 */
enum ModelTags {
  /**
   * Chain of thought.
   */
  COT = 'cot',

  /**
   * Chain of thought.
   * Used by DeepSeek.
   */
  THINK = 'think',

  /**
   * Chain of thought.
   * Not prescribed by the instructions, but models write it unprompted; without the alias it
   * falls through to the unknown-tag fallback and surfaces as literal text.
   */
  REASONING = 'reasoning',
  STATUS = 'status',
  ARTIFACT = 'artifact',

  /**
   * Block reference to an object.
   */
  OBJECT = 'object',
  SUGGESTION = 'suggestion',
  PROPOSAL = 'proposal',
  SELECT = 'select',
  TOOLKIT = 'toolkit',

  /**
   * Request to render a registered UI surface inline (e.g. a connector prompt).
   */
  SURFACE = 'surface',
}

export interface ParseResponseCallbacks<
  Tools extends Record<string, Tool.Any> = any,
  Mode extends Response.ToolParametersMode = Response.ToolParametersMode,
> {
  /**
   * Called when the stream begins.
   */
  onBegin: () => Effect.Effect<void>;

  /**
   * Called on every part received from the stream.
   */
  onPart: (part: Response.StreamPart<Tools, Mode>) => Effect.Effect<void>;

  /**
   * Called on every partial or completed content block.
   * Partial blocks will have `pending` set to `true`.
   * For each block this will be called 0..n times with a pending block and then once with the final state of the block.
   *
   * Example:
   *  1. { pending: true, text: "Hello"}
   *  2. { pending: true, text: "Hello, I am a"}
   *  3. { pending: false, text: "Hello, I am a helpful assistant!"}
   */
  onBlock: (block: ContentBlock.Any) => Effect.Effect<void>;

  /**
   * Called when the stream ends.
   */
  onEnd: (block: ContentBlock.Stats) => Effect.Effect<void>;

  /**
   * Emit partial blocks in the output stream.
   * Partial blocks will have `pending` set to `true`.
   * @default false
   */
  emitPartial?: boolean;
}

export interface ParseResponseOptions<
  Tools extends Record<string, Tool.Any>,
  Mode extends Response.ToolParametersMode = Response.ToolParametersMode,
> extends ParseResponseCallbacks<Tools, Mode> {
  /**
   * Whether to parse reasoning tags: <cot> and <think>.
   */
  parseReasoningTags: boolean;
}

/**
 * Transforms the Response stream into a stream of complete ContentBlock messages.
 * Partial blocks are emitted to support streaming to the UI.
 *
 * Uses `Stream.mapConcatEffect` instead of `Stream.asyncPush`: `asyncPush` batches
 * `emit.single` via `scheduler.scheduleTask`, so downstream operators often see
 * nothing until the producer fiber yields (e.g. after many SSE parts or end of stream).
 */
export const parseResponse =
  <Tools extends Record<string, Tool.Any>, Mode extends Response.ToolParametersMode = Response.ToolParametersMode>({
    parseReasoningTags = false,
    onBegin = Function.constant(Effect.void),
    onPart = Function.constant(Effect.void),
    onBlock = Function.constant(Effect.void),
    onEnd = Function.constant(Effect.void),
    emitPartial = false,
  }: Partial<ParseResponseOptions<Tools, Mode>> = {}) =>
  <E, R>(input: Stream.Stream<Response.StreamPart<Tools, Mode>, E, R>): Stream.Stream<ContentBlock.Any, E, R> =>
    Stream.unwrap(
      Effect.gen(function* () {
        const transformer = new StreamTransform();
        const start = Date.now();

        /** Stack of open tags. */
        const tagStack: StreamBlock[] = [];
        const stats: Types.Mutable<ContentBlock.Stats> = {
          _tag: 'stats',
        };

        /** Current partial block used to accumulate content. */
        let current: StreamBlock | undefined;
        let block: Types.Mutable<ContentBlock.Any> | undefined;
        let blocks = 0;
        let parts = 0;
        let toolCalls = 0;

        const emitPartialContentBlock = Effect.fnUntraced(function* (
          contentBlock: Types.Mutable<ContentBlock.Any>,
          out: ContentBlock.Any[],
        ) {
          yield* onBlock({ ...contentBlock } as ContentBlock.Any);
          if (emitPartial) {
            log('emit partial content block', { type: contentBlock._tag });
            out.push({ ...contentBlock } as ContentBlock.Any);
          }
          blocks++;
        });

        const emitFullBlock = Effect.fnUntraced(function* (
          contentBlock: Types.Mutable<ContentBlock.Any>,
          out: ContentBlock.Any[],
        ) {
          if (contentBlock.pending === false) {
            delete contentBlock.pending;
          }
          yield* onBlock(contentBlock as ContentBlock.Any);
          out.push(contentBlock as ContentBlock.Any);
          blocks++;
        });

        const emitPartialBlock = Effect.fnUntraced(function* (streamBlock: StreamBlock, out: ContentBlock.Any[]) {
          // An unclosed unknown tag would be serialized as its literal text (the fallback below),
          // which flashes raw markup at the reader mid-stream; the text still arrives, complete,
          // when the tag closes or the stream flushes.
          if (streamBlock.type === 'tag' && !streamBlock.closed && !isModelTag(streamBlock.tag)) {
            return;
          }

          const parsed = makeContentBlock(streamBlock, { parseReasoningTags });
          if (parsed) {
            parsed.pending = true;
            yield* emitPartialContentBlock(parsed, out);
          }
        });

        const emitStreamBlock = Effect.fnUntraced(function* (streamBlock: StreamBlock, out: ContentBlock.Any[]) {
          const parsed = makeContentBlock(streamBlock, { parseReasoningTags });
          if (parsed) {
            yield* emitFullBlock(parsed, out);
          }
          current = undefined;
        });

        const flushText = Effect.fnUntraced(function* (out: ContentBlock.Any[]) {
          if (current) {
            yield* emitStreamBlock(current, out);
          }
        });

        /**
         * Finalizes a block left open when the stream ends mid-block, or when the provider opens the
         * next block without closing this one; it would otherwise stay pending forever and invisible
         * to the tool runner.
         */
        const flushBlock = Effect.fnUntraced(function* (out: ContentBlock.Any[]) {
          if (!block) {
            return;
          }
          log.warn('flushing unterminated block', { type: block._tag });
          block.pending = false;
          yield* emitFullBlock(block, out);
          if (block._tag === 'toolCall') {
            toolCalls++;
          }
          block = undefined;
        });

        const handlePart = Effect.fnUntraced(function* (
          part: Response.StreamPart<Tools, Mode>,
          out: ContentBlock.Any[],
        ) {
          log('part', { type: part.type });
          yield* onPart(part);
          switch (part.type) {
            case 'text-start': {
              // no-op
              break;
            }

            case 'text-delta': {
              const chunks = transformer.transform(part.delta);
              for (const chunk of chunks) {
                log('text_chunk', { type: current?.type, chunk });
                switch (current?.type) {
                  //
                  // XML Fragment.
                  //
                  case 'tag': {
                    if (chunk.type === 'tag') {
                      if (chunk.selfClosing) {
                        current.content.push(chunk);
                      } else if (chunk.closing) {
                        if (tagStack.length > 0) {
                          const top = tagStack.pop();
                          invariant(top && top.type === 'tag');
                          log('pop', { top });
                          current.closed = true;
                          top.content.push(current);
                          current = top;
                        } else {
                          current.closed = true;
                          yield* emitStreamBlock(current, out);
                          current = undefined;
                        }
                      } else {
                        tagStack.push(current);
                        current = chunk;
                      }
                    } else {
                      // Append text.
                      if (current.content.length === 0) {
                        current.content.push(chunk);
                      } else {
                        const last = current.content.at(-1);
                        invariant(last);
                        if (last.type === 'text') {
                          last.content += chunk.content;
                        } else {
                          current.content.push(chunk);
                        }
                      }
                    }
                    break;
                  }

                  //
                  // Text Fragment.
                  //
                  case 'text': {
                    if (chunk.type === 'tag') {
                      yield* emitStreamBlock(current, out);
                      if (chunk.selfClosing) {
                        yield* emitStreamBlock(chunk, out);
                        current = undefined;
                      } else {
                        current = chunk;
                      }
                    } else {
                      // Append text.
                      current.content += chunk.content;
                    }
                    break;
                  }

                  //
                  // No current chunk.
                  //
                  default: {
                    if (chunk.type === 'tag' && chunk.selfClosing) {
                      yield* emitStreamBlock(chunk, out);
                    } else {
                      current = chunk;
                    }
                  }
                }
              }

              if (current) {
                yield* emitPartialBlock(current, out);
              }
              break;
            }

            case 'text-end': {
              yield* flushText(out);
              break;
            }

            case 'tool-params-start': {
              // Providers streaming parallel tool calls (the OpenAI dialect) may open the next call
              // before closing the previous one; aborting the turn there loses the whole response.
              yield* flushBlock(out);
              block = {
                _tag: 'toolCall',
                toolCallId: part.id,
                name: part.name,
                input: '',
                pending: true,
                providerExecuted: part.providerExecuted,
                ...(Object.keys(part.metadata).length > 0 ? { providerMetadata: part.metadata } : {}),
              } satisfies ContentBlock.ToolCall;
              yield* emitPartialContentBlock(block, out);
              break;
            }

            case 'tool-params-delta': {
              invariant(block?._tag === 'toolCall');
              block.input += part.delta;
              yield* emitPartialContentBlock(block, out);
              break;
            }

            case 'tool-params-end': {
              // A provider that batches its terminators (the OpenAI dialect, where the wire format
              // has none per call) sends the end for a call already flushed when the next one
              // opened. That block is complete, so the late terminator is redundant — closing the
              // block that happens to be open instead would emit it under the wrong call's end.
              if (block?._tag !== 'toolCall' || block.toolCallId !== part.id) {
                log.warn('tool call terminator does not match the open block', {
                  id: part.id,
                  open: block?._tag === 'toolCall' ? block.toolCallId : block?._tag,
                });
                break;
              }
              block.pending = false;
              yield* emitFullBlock(block, out);
              toolCalls++;
              block = undefined;
              break;
            }

            case 'tool-call': {
              // NOTE: Tool calls are handled via tool-params-start/delta/end streaming parts.
              // This event is still emitted by Effect-ai but we ignore it.
              break;
            }

            case 'tool-result': {
              yield* emitFullBlock(
                {
                  _tag: 'toolResult',
                  toolCallId: part.id,
                  name: part.name,
                  // `JSON.stringify(undefined)` is `undefined`, not a string. A tool that answers
                  // with nothing — which is what a handler whose result failed its own schema
                  // produces — then persists a block with no `result`, and every later request over
                  // that conversation dies decoding it (`Missing key at [n]["result"]`). One bad
                  // block must not brick the whole thread.
                  result: part.result === undefined ? 'null' : JSON.stringify(part.result),
                  providerExecuted: part.providerExecuted,
                } satisfies ContentBlock.ToolResult,
                out,
              );
              break;
            }

            case 'reasoning-start': {
              yield* flushBlock(out);
              block = {
                _tag: 'reasoning',
                reasoningText: '',
                pending: true,
              } satisfies ContentBlock.Reasoning;
              const info = part.metadata.anthropic?.info;
              if (info?.type === 'thinking') {
                block.signature = info.signature;
              }
              if (info?.type === 'redacted_thinking') {
                block.redactedText = info.redactedData;
              }
              yield* emitPartialContentBlock(block, out);
              break;
            }
            case 'reasoning-delta': {
              invariant(block?._tag === 'reasoning');
              block.reasoningText += part.delta;
              yield* emitPartialContentBlock(block, out);
              break;
            }
            case 'reasoning-end': {
              invariant(block?._tag === 'reasoning');
              block.pending = false;
              yield* emitFullBlock(block, out);
              block = undefined;
              break;
            }

            case 'source': {
              yield* flushText(out);
              // TODO(dmaretskyi): Handle sources.
              break;
            }

            case 'response-metadata': {
              yield* flushText(out);
              stats.model = part.modelId;
              log('metadata', { metadata: part });
              break;
            }

            case 'finish': {
              yield* flushText(out);
              yield* flushBlock(out);
              const { inputTokens, outputTokens } = part.usage;
              stats.duration = Date.now() - start;
              stats.message = 'OK'; // part.reason;
              stats.finishReason = part.reason;
              stats.toolCalls = toolCalls;
              stats.usage = {
                inputTokens: inputTokens.total ?? 0,
                outputTokens: outputTokens.total ?? 0,
                totalTokens: (inputTokens.total ?? 0) + (outputTokens.total ?? 0),
                // Whether a call hit the prompt cache, which `inputTokens` alone cannot tell.
                ...(inputTokens.cacheRead !== undefined ? { cacheReadTokens: inputTokens.cacheRead } : {}),
                ...(inputTokens.cacheWrite !== undefined ? { cacheWriteTokens: inputTokens.cacheWrite } : {}),
              };
              yield* emitFullBlock(
                {
                  ...stats,
                  _tag: 'stats',
                } satisfies ContentBlock.Stats,
                out,
              );
              log('finish', { finish: part });
              break;
            }

            default: {
              log.warn('llm stream part ignored', { part: part.type });
              break;
            }
          }

          parts++;
        });

        log('begin');
        yield* onBegin();

        const main = input.pipe(
          Stream.mapEffect((part) =>
            Effect.gen(function* () {
              const out: ContentBlock.Any[] = [];
              yield* handlePart(part, out);
              return out;
            }),
          ),
          Stream.flattenIterable,
        );

        const epilogue = Stream.fromIterableEffect(
          Effect.gen(function* () {
            const out: ContentBlock.Any[] = [];
            yield* flushText(out);
            yield* flushBlock(out);
            log('end', { blocks, parts, summary: stats });
            yield* onEnd(stats);
            return out;
          }),
        );

        return Stream.concat(main, epilogue);
      }),
    );

const isModelTag = (tag: string): boolean => (Object.values(ModelTags) as string[]).includes(tag);

/**
 * @returns Mutable content block made from stream block.
 */
const makeContentBlock = (
  block: StreamBlock,
  { parseReasoningTags }: Pick<ParseResponseOptions<any>, 'parseReasoningTags'>,
): Types.Mutable<ContentBlock.Any> | undefined => {
  switch (block.type) {
    //
    // Text
    //
    case 'text': {
      return {
        _tag: 'text',
        text: block.content,
      } satisfies ContentBlock.Text;
    }

    //
    // XML
    //
    case 'tag': {
      switch (block.tag) {
        case ModelTags.COT:
        case ModelTags.THINK:
        case ModelTags.REASONING: {
          const content = block.content
            .map((block) => {
              switch (block.type) {
                case 'text':
                  return block.content;
                default:
                  return null;
              }
            })
            .filter(Predicate.isTruthy)
            .join('\n');

          if (!parseReasoningTags) {
            return {
              _tag: 'text',
              text: content,
            } satisfies ContentBlock.Text;
          }
          return {
            _tag: 'reasoning',
            reasoningText: content,
          } satisfies ContentBlock.Reasoning;
        }

        case ModelTags.STATUS: {
          const content = block.content
            .map((block) => {
              switch (block.type) {
                case 'text':
                  return block.content;
                default:
                  return null;
              }
            })
            .filter(Predicate.isTruthy)
            .join('\n');

          return {
            _tag: 'status',
            statusText: content,
          } satisfies ContentBlock.Status;
        }

        case ModelTags.OBJECT: {
          return parseObjectBlock(block);
        }

        case ModelTags.ARTIFACT: {
          log.warn('artifact tags not implemented', { block });
          return undefined;
        }

        case ModelTags.SUGGESTION: {
          if (block.content.length === 1 && block.content[0].type === 'text') {
            return {
              _tag: 'suggestion',
              text: block.content[0].content,
            } satisfies ContentBlock.Suggestion;
          }

          return undefined;
        }

        case ModelTags.PROPOSAL: {
          if (block.content.length === 1 && block.content[0].type === 'text') {
            return {
              _tag: 'proposal',
              text: block.content[0].content,
            } satisfies ContentBlock.Proposal;
          }

          return undefined;
        }

        case ModelTags.SELECT: {
          return {
            _tag: 'select',
            options: block.content.flatMap((content) =>
              content.type === 'tag' && content.content.length === 1 && content.content[0].type === 'text'
                ? [content.content[0].content]
                : [],
            ),
          } satisfies ContentBlock.Select;
        }

        case ModelTags.TOOLKIT: {
          return {
            _tag: 'toolkit',
          } satisfies ContentBlock.Toolkit;
        }

        case ModelTags.SURFACE: {
          return parseSurfaceBlock(block);
        }
      }

      // Unknown tag — preserve the original literal text so it survives downstream as part
      // of the assistant's response (e.g. the model writes `<name>Claude</name>` because the
      // user asked for an XML-wrapped answer; the tag is not in `ModelTags`, so it must be
      // kept as plain text rather than silently dropped).
      return {
        _tag: 'text',
        text: serializeStreamBlock(block),
      } satisfies ContentBlock.Text;
    }
  }
};

/**
 * Reconstruct the original literal text of a `StreamBlock`. Used as a fallback when a tag
 * is not in `ModelTags` so the assistant's response text is preserved verbatim. Only emits
 * a closing tag when the source had one — synthesizing a `</tag>` for an unclosed `<tag>`
 * (e.g. mid-stream or when the model never closes it) corrupts the response text.
 */
const serializeStreamBlock = (block: StreamBlock): string => {
  switch (block.type) {
    case 'text':
    case 'json':
      return block.content;
    case 'tag': {
      const attrs = block.attributes
        ? Object.entries(block.attributes)
            .map(([key, value]) => ` ${key}="${value}"`)
            .join('')
        : '';
      if (block.selfClosing) {
        return `<${block.tag}${attrs}/>`;
      }
      const inner = block.content.map(serializeStreamBlock).join('');
      return block.closed ? `<${block.tag}${attrs}>${inner}</${block.tag}>` : `<${block.tag}${attrs}>${inner}`;
    }
  }
};

/**
 * Parse a `<surface>` tag into a {@link ContentBlock.Surface}. The `role` attribute selects
 * the surface to render; the optional `data` carries its payload, accepted either as a JSON
 * attribute (`data='{"service":"gmail.com"}'`) or as the tag's JSON text content. A missing or
 * unparseable `data` yields a surface with no payload rather than dropping the block.
 */
const parseSurfaceBlock = (block: StreamBlock): ContentBlock.Surface | undefined => {
  if (block.type !== 'tag' || typeof block.attributes?.role !== 'string') {
    return undefined;
  }

  const dataSource =
    typeof block.attributes.data === 'string'
      ? block.attributes.data
      : block.content.length === 1 && block.content[0].type === 'text'
        ? block.content[0].content
        : undefined;

  let data: Record<string, unknown> | undefined;
  if (dataSource) {
    try {
      const parsed: unknown = JSON.parse(dataSource);
      if (parsed != null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        // Model-supplied JSON: narrowed to a non-array object above; no typed schema exists at this boundary.
        data = parsed as Record<string, unknown>;
      }
    } catch {}
  }

  return {
    _tag: 'surface',
    role: block.attributes.role,
    ...(data ? { data } : {}),
  };
};

const parseObjectBlock = (block: StreamBlock): ContentBlock.Reference | undefined => {
  if (block.type !== 'tag') {
    return undefined;
  }

  // <object dxn="..." />
  if (typeof block.attributes?.dxn === 'string') {
    try {
      return {
        _tag: 'reference',
        reference: Ref.fromURI(EID.parse(block.attributes.dxn)),
      };
    } catch {}
  }

  // <object id="..." />
  if (typeof block.attributes?.id === 'string' && EntityId.isValid(block.attributes.id)) {
    try {
      return {
        _tag: 'reference',
        reference: Ref.fromURI(EID.make({ entityId: block.attributes.id })),
      };
    } catch {}
  }

  // <object>dxn:...</object>
  if (block.content.length === 1 && block.content[0].type === 'text') {
    try {
      return {
        _tag: 'reference',
        reference: Ref.fromURI(EID.parse(block.content[0].content)),
      };
    } catch {}
  }

  // <object><dxn>...</dxn></object>
  const dxnTag = block.content.find((content) => content.type === 'tag' && content.tag === 'dxn');
  if (dxnTag && dxnTag.type === 'tag' && dxnTag.content.length === 1 && dxnTag.content[0].type === 'text') {
    try {
      return {
        _tag: 'reference',
        reference: Ref.fromURI(EID.parse(dxnTag.content[0].content)),
      };
    } catch {}
  }

  return undefined;
};
