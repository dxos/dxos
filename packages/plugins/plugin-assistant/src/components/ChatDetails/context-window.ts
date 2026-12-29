//
// Copyright 2026 DXOS.org
//

import { Model } from '@dxos/ai';
import { AiRequest, createSystemPrompt } from '@dxos/assistant';
import { DXN } from '@dxos/keys';
import { estimateTokenCount } from '@dxos/react-ui-trace';
import { ContentBlock, type Message } from '@dxos/types';
import { type Hue } from '@dxos/ui-theme';
import { Unit } from '@dxos/util';

import { DEFAULT_MODEL } from '../../chat-model/presets.ts';

/** Approximate vision token cost of an attached image block when no provider count has settled it yet. */
const IMAGE_TOKENS = 1_000;

/** Approximate schema overhead per tool offered by an active skill. */
const TOOL_SCHEMA_TOKENS = 120;

const BASE_SYSTEM_TOKENS = estimateTokenCount(createSystemPrompt()) + 32;

export type ContextCategoryId = 'instructions' | 'skills' | 'context' | 'messages' | 'tools';

export const CONTEXT_CATEGORY_HUES: Record<ContextCategoryId, Hue> = {
  instructions: 'indigo',
  skills: 'violet',
  context: 'teal',
  messages: 'sky',
  tools: 'amber',
};

const CATEGORY_ORDER: readonly ContextCategoryId[] = ['instructions', 'skills', 'context', 'messages', 'tools'];

export type ContextWindowSegment = {
  readonly id: ContextCategoryId;
  readonly hue: Hue;
  readonly tokens: number;
  /** Width fraction (0..1) of the bar track (`contextWindow` when known and >= `usedTokens`, else `usedTokens`). */
  readonly fraction: number;
};

export type ContextWindowBreakdown = {
  readonly usedTokens: number;
  readonly contextWindow?: number;
  readonly freeTokens?: number;
  /** Prompt tokens of the last call read from the provider's cache; absent when it did not report them. */
  readonly cachedTokens?: number;
  readonly modelLabel?: string;
  readonly segments: readonly ContextWindowSegment[];
};

export type ComputeContextWindowInput = {
  readonly model?: string;
  readonly instructions?: readonly string[];
  readonly skills?: readonly { readonly text?: string; readonly toolCount?: number }[];
  readonly objects?: readonly string[];
  readonly messages?: readonly Message.Message[];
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
  const id = entry?.id ?? candidate;
  return { label: entry?.label, contextWindow: Model.limits(id, entry?.provider).contextWindow };
};

/**
 * The messages in the prompt: from the latest summary on, that summary first, and before it the last turns a compaction
 * leaves whole. `reported` is the index provider reports count from, since one made before the summary measured another
 * prompt.
 */
const trimToLatestSummary = (
  messages: readonly Message.Message[],
): { readonly active: readonly Message.Message[]; readonly reported: number } => {
  const last = messages.findLastIndex(
    (message) => message.sender.role === 'assistant' && message.blocks.some(ContentBlock.is('summary')),
  );
  if (last === -1) {
    return { active: messages, reported: 0 };
  }
  const earlier = messages.slice(0, last);
  const from = AiRequest.keptTurnsFrom(earlier);
  // With no more turns than are kept, the summary stands for part of them, and which part is not known here.
  const kept = from === 0 ? [] : earlier.slice(from);
  const summary = { ...messages[last], blocks: messages[last].blocks.filter(ContentBlock.is('summary')) };
  return { active: [summary, ...kept, ...messages.slice(last + 1)], reported: 1 + kept.length };
};

const syntheticCategory = (text: string): ContextCategoryId => {
  if (text.startsWith('<note from="repository-instructions">') || text.startsWith('## Instructions')) {
    return 'instructions';
  }
  if (
    text.startsWith('<note from="repository-skills">') ||
    text.startsWith('Skills enabled in this turn') ||
    text.startsWith('Skills disabled in this turn')
  ) {
    return 'skills';
  }
  if (
    text.startsWith('Objects added to the context in this turn') ||
    text.startsWith('Objects removed from the context in this turn')
  ) {
    return 'context';
  }
  return 'tools';
};

const addBlockTokens = (totals: Record<ContextCategoryId, number>, block: ContentBlock.Any): void => {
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
      totals.context += estimateTokenCount(block.name ?? block.url);
      break;
    }
    case 'toolCall': {
      totals.tools += estimateTokenCount(block.name) + estimateTokenCount(block.input ?? '');
      break;
    }
    case 'toolResult': {
      const payload = typeof block.result === 'string' ? block.result : JSON.stringify(block.result ?? '');
      totals.tools +=
        estimateTokenCount(block.name) + estimateTokenCount(payload) + estimateTokenCount(block.error ?? '');
      break;
    }
    default:
      break;
  }
};

/** Scales `counts` so their rounded integer values sum to `target`. */
const scaleToTotal = (counts: Record<ContextCategoryId, number>, target: number): Record<ContextCategoryId, number> => {
  const sum = CATEGORY_ORDER.reduce((acc, id) => acc + counts[id], 0);
  if (sum <= 0 || target <= 0) {
    return { ...counts };
  }
  const factor = target / sum;
  const floored: Record<ContextCategoryId, number> = {
    instructions: 0,
    skills: 0,
    context: 0,
    messages: 0,
    tools: 0,
  };
  const remainders: { id: ContextCategoryId; remainder: number }[] = [];
  let allocated = 0;
  for (const id of CATEGORY_ORDER) {
    const exact = counts[id] * factor;
    const whole = Math.floor(exact);
    floored[id] = whole;
    allocated += whole;
    remainders.push({ id, remainder: exact - whole });
  }
  remainders.sort((left, right) => right.remainder - left.remainder);
  let leftover = Math.round(target) - allocated;
  for (let index = 0; index < remainders.length && leftover > 0; index++, leftover--) {
    floored[remainders[index].id] += 1;
  }
  return floored;
};

/**
 * Computes the active context-window token breakdown across system instructions, active skills, bound context,
 * conversation messages, and tool activity, reconciling against the latest provider-reported prompt usage when present.
 */
export const computeContextWindow = ({
  model,
  instructions = [],
  skills = [],
  objects = [],
  messages = [],
}: ComputeContextWindowInput): ContextWindowBreakdown => {
  const baseCounts: Record<ContextCategoryId, number> = {
    instructions: BASE_SYSTEM_TOKENS + instructions.reduce((sum, text) => sum + estimateTokenCount(text), 0),
    skills: skills.reduce(
      (sum, skill) => sum + estimateTokenCount(skill.text ?? '') + (skill.toolCount ?? 0) * TOOL_SCHEMA_TOKENS,
      0,
    ),
    context: objects.reduce((sum, line) => sum + estimateTokenCount(line), 0),
    messages: 0,
    tools: 0,
  };

  const { active, reported } = trimToLatestSummary(messages);

  let lastStatsMessageIndex = -1;
  let lastStats: ContentBlock.Stats | undefined;
  for (let index = reported; index < active.length; index++) {
    for (const block of active[index].blocks) {
      if (block._tag === 'stats' && (block.usage?.inputTokens ?? 0) > 0) {
        lastStatsMessageIndex = index;
        lastStats = block;
      }
    }
  }

  const countsAtStats: Record<ContextCategoryId, number> = { ...baseCounts };
  const countsAfterStats: Record<ContextCategoryId, number> = {
    instructions: 0,
    skills: 0,
    context: 0,
    messages: 0,
    tools: 0,
  };

  for (let index = 0; index < active.length; index++) {
    const message = active[index];
    const target = lastStatsMessageIndex === -1 || index <= lastStatsMessageIndex ? countsAtStats : countsAfterStats;
    target.messages += 4;
    for (const block of message.blocks) {
      addBlockTokens(target, block);
    }
  }

  const reconciled =
    lastStats?.usage?.inputTokens !== undefined && lastStats.usage.inputTokens > 0
      ? scaleToTotal(countsAtStats, lastStats.usage.inputTokens + (lastStats.usage.outputTokens ?? 0))
      : countsAtStats;

  const finalCounts: Record<ContextCategoryId, number> = {
    instructions: reconciled.instructions + countsAfterStats.instructions,
    skills: reconciled.skills + countsAfterStats.skills,
    context: reconciled.context + countsAfterStats.context,
    messages: reconciled.messages + countsAfterStats.messages,
    tools: reconciled.tools + countsAfterStats.tools,
  };

  // The last call may report its cache without an input total, which the breakdown cannot use.
  const lastCall = active
    .slice(reported)
    .flatMap((message) => message.blocks)
    .findLast(ContentBlock.is('stats'));
  const cachedTokens = lastCall?.usage?.cacheReadTokens;

  const usedTokens = CATEGORY_ORDER.reduce((sum, id) => sum + finalCounts[id], 0);
  const modelInfo = resolveModelInfo(model ?? lastStats?.model);
  const contextWindow = modelInfo.contextWindow;
  const trackTotal =
    contextWindow !== undefined && contextWindow > 0 ? Math.max(contextWindow, usedTokens) : Math.max(1, usedTokens);

  const segments: ContextWindowSegment[] = CATEGORY_ORDER.filter((id) => finalCounts[id] > 0).map((id) => ({
    id,
    hue: CONTEXT_CATEGORY_HUES[id],
    tokens: finalCounts[id],
    fraction: finalCounts[id] / trackTotal,
  }));

  return {
    usedTokens,
    ...(contextWindow !== undefined ? { contextWindow, freeTokens: Math.max(0, contextWindow - usedTokens) } : {}),
    // Zero is shown, as a prompt the provider read whole; a provider that does not report it shows nothing.
    ...(cachedTokens !== undefined ? { cachedTokens } : {}),
    ...(modelInfo.label ? { modelLabel: modelInfo.label } : {}),
    segments,
  };
};
