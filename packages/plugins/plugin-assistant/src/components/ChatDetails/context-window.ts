//
// Copyright 2026 DXOS.org
//

import * as Tool from 'effect/ai/Tool';

import { Model } from '@dxos/ai';
import { createSystemPrompt } from '@dxos/assistant';
import { DXN } from '@dxos/keys';
import { estimateTokenCount } from '@dxos/react-ui-trace';
import { ContentBlock, type Message } from '@dxos/types';
import { type Hue } from '@dxos/ui-theme';
import { Unit } from '@dxos/util';

import { DEFAULT_MODEL } from '../../chat-model/presets.ts';

/** Turns kept with full tool calls and results before `AiRequest` compacts earlier turns. */
const FULL_TURNS = 5;

/** Characters kept when an earlier turn's tool call is retired into a text note. */
const MAX_RETIRED_INPUT = 2_000;

/** Approximate vision token cost of an attached image block when no provider count has settled it yet. */
const IMAGE_TOKENS = 1_000;

/** Per-message overhead for the role and delimiters, as `AiPreprocessor.estimateTokens` counts it. */
const MESSAGE_TOKENS = 4;

const BASE_SYSTEM_TOKENS = estimateTokenCount(createSystemPrompt()) + 32;

/** What a share of the context window is spent on; `other` is what the provider counted beyond the estimates. */
export type ContextCategoryId = 'instructions' | 'skills' | 'context' | 'messages' | 'tools' | 'other';

/** The color each category is drawn in. */
export const CONTEXT_CATEGORY_HUES: Record<ContextCategoryId, Hue> = {
  instructions: 'indigo',
  skills: 'violet',
  context: 'teal',
  messages: 'sky',
  tools: 'amber',
  other: 'neutral',
};

const CATEGORY_ORDER: readonly ContextCategoryId[] = [
  'instructions',
  'skills',
  'context',
  'messages',
  'tools',
  'other',
];

/** What is estimated on its own: the categories, with tool activity apart from the rest of the messages. */
type Bucket = Exclude<ContextCategoryId, 'other'> | 'toolActivity';

type Counts = Record<Bucket, number>;

const BUCKETS: readonly Bucket[] = ['instructions', 'skills', 'context', 'messages', 'toolActivity', 'tools'];

const emptyCounts = (): Counts => ({
  instructions: 0,
  skills: 0,
  context: 0,
  messages: 0,
  toolActivity: 0,
  tools: 0,
});

/** One category's share of the window. */
export type ContextWindowSegment = {
  readonly id: ContextCategoryId;
  readonly hue: Hue;
  readonly tokens: number;
  /** Width fraction (0..1) of the bar track (`contextWindow` when known and >= `usedTokens`, else `usedTokens`). */
  readonly fraction: number;
};

/** What fills the model's context window. */
export type ContextWindowBreakdown = {
  readonly usedTokens: number;
  readonly contextWindow?: number;
  readonly freeTokens?: number;
  readonly cachedTokens?: number;
  readonly modelLabel?: string;
  /** The part of the `messages` segment that is tool calls and their results. */
  readonly toolActivityTokens: number;
  readonly segments: readonly ContextWindowSegment[];
};

/** A tool as a request offers it to the model. */
export type ToolDefinition = {
  readonly name: string;
  readonly description?: string;
  /** JSON schema of the tool's input. */
  readonly parameters?: unknown;
};

/** The definition of a toolkit's tool. */
export const toToolDefinition = (tool: Tool.Any): ToolDefinition => ({
  name: tool.name,
  description: tool.description,
  parameters: Tool.getJsonSchema(tool),
});

/** An enabled skill, as far as the system prompt states it. */
export type ContextWindowSkill = {
  readonly name?: string;
  readonly description?: string;
  /** The skill's instructions. */
  readonly text?: string;
};

/** What {@link computeContextWindow} counts. */
export type ComputeContextWindowInput = {
  readonly model?: string;
  readonly instructions?: readonly string[];
  readonly skills?: readonly ContextWindowSkill[];
  /**
   * Characters of skill instructions the system prompt states; a skill that does not fit is only named.
   * Absent, every skill is stated in full.
   */
  readonly instructionsBudget?: number;
  readonly objects?: readonly string[];
  /** The tools the request offers; absent when they are not known, which leaves them to `other`. */
  readonly tools?: readonly ToolDefinition[];
  /** The conversation the last request was part of, up to the reply to it and what its thread added since. */
  readonly messages?: readonly Message.Message[];
  /** Messages the next request adds that the last one did not hold. */
  readonly laterMessages?: readonly Message.Message[];
};

/** Compact token readout (`850`, `18.4k`, `1.0M`). */
export const formatTokenCount = (tokens: number): string => {
  if (tokens >= 1_000_000) {
    return Unit.Million(tokens, 1).toString();
  }
  if (tokens >= 1_000) {
    return Unit.Thousand(tokens, 1).toString();
  }
  return String(Math.max(0, Math.round(tokens)));
};

/** Header badge readout for the Context window section (`18.4k / 200.0k (9%)` or `18.4k`). */
export const formatContextWindowSummary = ({ usedTokens, contextWindow }: ContextWindowBreakdown): string => {
  const used = formatTokenCount(usedTokens);
  if (!contextWindow || contextWindow <= 0) {
    return used;
  }
  const percent = Math.round((usedTokens / contextWindow) * 100);
  return `${used} / ${formatTokenCount(contextWindow)} (${percent}%)`;
};

const resolveModelInfo = (
  modelId: string | undefined,
): { readonly label?: string; readonly contextWindow?: number } => {
  const candidate = (modelId ? DXN.tryMake(modelId) : undefined) ?? DEFAULT_MODEL;
  const entry = Model.byId(candidate)[0] ?? Model.all.find((item) => item.backend === modelId);
  const explicit = entry?.characteristics?.contextWindow;
  if (explicit !== undefined) {
    return { label: entry?.label, contextWindow: explicit };
  }
  // Catalog entries whose upstream limit is fixed even when `Characteristics.contextWindow` is omitted.
  const id = entry?.id ?? (modelId ? DXN.tryMake(modelId) : undefined);
  const authority = id ? Model.developer(id) : undefined;
  const fallback =
    authority === 'com.anthropic'
      ? 200_000
      : authority === 'com.deepseek' || authority === 'com.openai'
        ? 128_000
        : undefined;
  return { label: entry?.label, contextWindow: fallback };
};

const TURN_INTERNALS = new Set<ContentBlock.Any['_tag']>(['toolCall', 'toolResult', 'reasoning', 'status', 'stats']);

const startsTurn = (message: Message.Message): boolean =>
  message.sender.role === 'user' &&
  message.blocks.some((block) =>
    block._tag === 'text'
      ? block.disposition !== 'synthetic' && block.text.trim() !== ''
      : !TURN_INTERNALS.has(block._tag),
  );

/** Mirrors `AiPreprocessor.applySummaryTrimming`: messages prior to the latest assistant summary are dropped. */
const trimToLatestSummary = (messages: readonly Message.Message[]): readonly Message.Message[] => {
  let lastSummaryIndex = -1;
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index].sender.role === 'assistant' && messages[index].blocks.some(ContentBlock.is('summary'))) {
      lastSummaryIndex = index;
      break;
    }
  }
  if (lastSummaryIndex === -1) {
    return messages;
  }
  const summaryMessage = messages[lastSummaryIndex];
  return [
    { ...summaryMessage, blocks: summaryMessage.blocks.filter(ContentBlock.is('summary')) },
    ...messages.slice(lastSummaryIndex + 1),
  ];
};

const syntheticCategory = (text: string): Bucket => {
  if (text.startsWith('<note from="repository-instructions">') || text.startsWith('## Instructions')) {
    return 'instructions';
  }
  if (
    text.startsWith('<note from="repository-skills">') ||
    text.startsWith('Operations available in this turn') ||
    text.startsWith('Skills enabled in this turn') ||
    text.startsWith('Skills disabled in this turn')
  ) {
    return 'skills';
  }
  // Bound objects, and whatever else the harness says: mode notes, hook follow-ups, the state of other threads.
  return 'context';
};

/** A file by its name: its content is not estimated, and its URL can hold it whole as base64. */
const estimateFile = ({ name, mediaType }: ContentBlock.File): number => estimateTokenCount(name ?? mediaType ?? '');

const estimateToolResult = ({ name, result, error }: ContentBlock.ToolResult): number => {
  const content = ContentBlock.isContentBlockResult(result)
    ? result.content.reduce((sum, block) => {
        switch (block._tag) {
          case 'text':
            return sum + estimateTokenCount(block.text);
          case 'image':
            return sum + IMAGE_TOKENS;
          case 'file':
            return sum + estimateFile(block);
        }
      }, 0)
    : estimateTokenCount(result ?? '');
  return estimateTokenCount(name) + content + estimateTokenCount(error ?? '');
};

const estimateTool = ({ name, description, parameters }: ToolDefinition): number =>
  estimateTokenCount(JSON.stringify({ name, description, input_schema: parameters }));

/** The skills as the system prompt states them: in order, each whole if it fits what is left of `budget`. */
const estimateSkills = (skills: readonly ContextWindowSkill[], budget = Number.POSITIVE_INFINITY): number => {
  let remaining = budget;
  return skills.reduce((sum, { name = '', description = '', text = '' }) => {
    if (text.length > remaining) {
      return sum + estimateTokenCount(`${name} ${description}`);
    }
    remaining -= text.length;
    return sum + estimateTokenCount(`${name} ${text}`);
  }, 0);
};

const addBlockTokens = (totals: Counts, block: ContentBlock.Any, compactedEarlierTurn: boolean): void => {
  if (compactedEarlierTurn && TURN_INTERNALS.has(block._tag)) {
    if (block._tag === 'toolCall') {
      const capped = (block.input || '{}').slice(0, MAX_RETIRED_INPUT);
      totals.toolActivity += estimateTokenCount(`[Called \`${block.name}\`. Input: ${capped}]`);
    }
    return;
  }

  switch (block._tag) {
    case 'text': {
      const category = block.disposition === 'synthetic' ? syntheticCategory(block.text) : 'messages';
      totals[category] += estimateTokenCount(block.text);
      break;
    }
    case 'summary': {
      totals.messages += estimateTokenCount(block.content);
      break;
    }
    case 'reasoning': {
      totals.messages += estimateTokenCount(block.reasoningText ?? '') + estimateTokenCount(block.redactedText ?? '');
      break;
    }
    case 'transcript': {
      totals.messages += estimateTokenCount(block.text);
      break;
    }
    case 'reference': {
      totals.context += estimateTokenCount(`<object>${String(block.reference)}</object>`);
      break;
    }
    case 'image': {
      totals.context += IMAGE_TOKENS;
      break;
    }
    case 'file': {
      totals.context += estimateFile(block);
      break;
    }
    case 'toolCall': {
      totals.toolActivity += estimateTokenCount(block.name) + estimateTokenCount(block.input ?? '');
      break;
    }
    case 'toolResult': {
      totals.toolActivity += estimateToolResult(block);
      break;
    }
    default:
      break;
  }
};

/** Scales `counts` so their rounded integer values sum to `target`. */
const scaleToTotal = (counts: Counts, target: number): Counts => {
  const factor = target / sumCounts(counts);
  const scaled = emptyCounts();
  const remainders: { id: Bucket; remainder: number }[] = [];
  for (const id of BUCKETS) {
    const exact = counts[id] * factor;
    scaled[id] = Math.floor(exact);
    remainders.push({ id, remainder: exact - scaled[id] });
  }
  remainders.sort((left, right) => right.remainder - left.remainder);
  const leftover = Math.round(target) - sumCounts(scaled);
  for (const { id } of remainders.slice(0, leftover)) {
    scaled[id] += 1;
  }
  return scaled;
};

const sumCounts = (counts: Counts): number => BUCKETS.reduce((sum, id) => sum + counts[id], 0);

/** Adds the messages of one request to `totals`, with the turns before its last {@link FULL_TURNS} compacted. */
const addMessages = (totals: Counts, messages: readonly Message.Message[]): void => {
  const starts = messages.flatMap((message, index) => (startsTurn(message) ? [index] : []));
  const keepFullFrom = starts.length <= FULL_TURNS ? 0 : starts[starts.length - FULL_TURNS];
  messages.forEach((message, index) => {
    totals.messages += MESSAGE_TOKENS;
    for (const block of message.blocks) {
      addBlockTokens(totals, block, index < keepFullFrom);
    }
  });
};

/**
 * What fills the context window: instructions, enabled skills, bound context, the conversation (tool calls and results
 * included) and tool definitions. The total is the provider's count of the last request and its reply, plus an estimate
 * of what was written since. Estimates above that count are scaled down to it; what they leave of it is `other`.
 */
export const computeContextWindow = ({
  model,
  instructions = [],
  skills = [],
  instructionsBudget,
  objects = [],
  tools = [],
  messages = [],
  laterMessages = [],
}: ComputeContextWindowInput): ContextWindowBreakdown => {
  const active = trimToLatestSummary([...messages, ...laterMessages]);
  const lastRequest = findLastUsage(active.slice(0, Math.max(0, active.length - laterMessages.length)));
  const requestEnd = lastRequest ? lastRequest.index + 1 : active.length;

  const estimated = emptyCounts();
  estimated.instructions = BASE_SYSTEM_TOKENS + instructions.reduce((sum, text) => sum + estimateTokenCount(text), 0);
  estimated.skills = estimateSkills(skills, instructionsBudget);
  estimated.context = objects.reduce((sum, line) => sum + estimateTokenCount(line), 0);
  estimated.tools = tools.reduce((sum, tool) => sum + estimateTool(tool), 0);
  addMessages(estimated, active.slice(0, requestEnd));

  const since = emptyCounts();
  addMessages(since, active.slice(requestEnd));

  const reported = lastRequest && lastRequest.inputTokens + lastRequest.outputTokens;
  const other = reported === undefined ? 0 : Math.max(0, Math.round(reported) - sumCounts(estimated));
  const counts = reported === undefined || other > 0 ? estimated : scaleToTotal(estimated, reported);

  const toolActivityTokens = counts.toolActivity + since.toolActivity;
  const totals: Record<ContextCategoryId, number> = {
    instructions: counts.instructions + since.instructions,
    skills: counts.skills + since.skills,
    context: counts.context + since.context,
    messages: counts.messages + since.messages + toolActivityTokens,
    tools: counts.tools + since.tools,
    other,
  };

  const usedTokens = CATEGORY_ORDER.reduce((sum, id) => sum + totals[id], 0);
  const modelInfo = resolveModelInfo(model ?? lastRequest?.stats.model);
  const contextWindow = modelInfo.contextWindow;
  const trackTotal =
    contextWindow !== undefined && contextWindow > 0 ? Math.max(contextWindow, usedTokens) : Math.max(1, usedTokens);
  const cachedTokens = lastRequest?.stats.usage?.cacheReadTokens ?? 0;

  return {
    usedTokens,
    ...(contextWindow !== undefined ? { contextWindow, freeTokens: Math.max(0, contextWindow - usedTokens) } : {}),
    ...(cachedTokens > 0 ? { cachedTokens } : {}),
    ...(modelInfo.label ? { modelLabel: modelInfo.label } : {}),
    toolActivityTokens,
    segments: CATEGORY_ORDER.filter((id) => totals[id] > 0).map((id) => ({
      id,
      hue: CONTEXT_CATEGORY_HUES[id],
      tokens: totals[id],
      fraction: totals[id] / trackTotal,
    })),
  };
};

/** The last reply the provider reported usage for, by the index of the message that holds its stats. */
const findLastUsage = (messages: readonly Message.Message[]) => {
  for (let index = messages.length - 1; index >= 0; index--) {
    const stats = messages[index].blocks.findLast(ContentBlock.is('stats'));
    const inputTokens = stats?.usage?.inputTokens ?? 0;
    if (stats && inputTokens > 0) {
      return { index, stats, inputTokens, outputTokens: stats.usage?.outputTokens ?? 0 };
    }
  }
  return undefined;
};
