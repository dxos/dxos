//
// Copyright 2026 DXOS.org
//

import { AnthropicWebSearchTool } from '@dxos/ai/resolvers';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Skill from '@dxos/compute/Skill';
import * as MeetingOperation from '@dxos/plugin-meeting/MeetingOperation';

import { type JobContext, type KaiJob, PACE, type Turn } from '../kai.ts';
import { FINDINGS, QUERY, REPLIES, RESULTS } from './script.ts';

//
// Web search is the provider's own tool: the model's provider runs the search inside the model call, and the call and
// its results come back in the model's response. There is no search service on this side to stand in for, so the
// search belongs to the model boundary, and the scripted model answers with the provider's result blocks.
//

const { text, reasoning, toolCall, providerToolCall } = ScriptedLanguageModel;

/** The key the assistant plugin registers the web search skill under, which offers the session the search tool. */
export const WEB_SEARCH_SKILL = 'org.dxos.skill.webSearch';

/** The search tool's name, as the chat shows its call. */
export const SEARCH_TOOL = AnthropicWebSearchTool.name;

const REPLY = Skill.toolName(MeetingOperation.Reply);

const searchTurns = ({ header }: JobContext): Turn[] => [
  {
    delay: PACE,
    parts: [
      reasoning('Nothing in the space says what Okapi raised, so this needs the web.'),
      text('Searching the web for the funding round.'),
      providerToolCall(SEARCH_TOOL, { query: QUERY }, RESULTS),
      text(FINDINGS),
      toolCall(REPLY, { meeting: header.meeting, replyTo: header.line, text: REPLIES.search.text }),
    ],
  },
  {
    delay: PACE,
    parts: [text('I answered on the call with the round, its lead investor and what it pays for.')],
  },
];

/** Kai looks a customer's funding round up on the web and answers on the call. */
export const searchJob: KaiJob = {
  id: 'search',
  asks: (said) => said.includes('search the web'),
  turns: searchTurns,
  reply: REPLIES.search,
};
