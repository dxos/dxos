//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import type * as Prompt from 'effect/ai/Prompt';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Skill from '@dxos/compute/Skill';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';

const { reasoning, text, toolCall } = ScriptedLanguageModel;

/** Model calls per user prompt that query the database before the closing answer. */
export const SCRIPTED_QUERY_TURNS = 20;

const QUERY_TOOL = Skill.toolName(SpaceOperation.QueryObjects);

/** Rotated so successive turns exercise different query paths: by type, full-text, and unfiltered. */
const QUERIES: readonly { label: string; input: Record<string, unknown> }[] = [
  { label: 'projects', input: { typename: 'org.dxos.type.project', includeContent: true } },
  { label: 'tasks', input: { typename: 'org.dxos.type.task', limit: 50 } },
  { label: 'documents', input: { typename: 'org.dxos.type.document' } },
  { label: 'tasks mentioning "zephyr"', input: { text: 'zephyr', limit: 25 } },
  { label: 'everything', input: { limit: 100 } },
];

/** Surveys one named part of the space, for several threads whose answers a test must tell apart. */
const NAMED_SURVEY = /^Survey the (\w+)\.$/;

/** Queries of a named survey: several of them run at once. */
const NAMED_SURVEY_TURNS = 5;

/** Asks for one long answer. */
const REPORT = 'Write a long report.';

/** Length of the long answer, and how it arrives: about 8 s of an evenly streaming model. */
const REPORT_CHARS = 6_000;
const REPORT_PACE = { chars: 40, every: '50 millis' } as const;

const isRequest = (content: string): boolean => NAMED_SURVEY.test(content) || content === REPORT;

const textsOf = ({ content }: Prompt.UserMessage): string[] =>
  content.flatMap((part) => (part.type === 'text' ? [part.text.trim()] : []));

/**
 * Where the user's latest prompt is.
 *
 * A user message right after a tool result is a mid-loop injection (a reminder), not a new prompt, so it does not
 * reset the count of a survey — otherwise one injection would restart the 20 turns forever. A thread begun while
 * another one works has its prompt there too, which its words tell apart.
 */
const latestPromptIndex = ({ content }: Prompt.Prompt): number =>
  content.findLastIndex(
    (message, index) =>
      message.role === 'user' && (content[index - 1]?.role !== 'tool' || textsOf(message).some(isRequest)),
  );

/** The scripted request the call answers; none for a prompt that is not one of them. */
const requestOf = (prompt: Prompt.Prompt): string | undefined => {
  const message = prompt.content[latestPromptIndex(prompt)];
  return message?.role === 'user' ? textsOf(message).findLast(isRequest) : undefined;
};

/** Markdown of the kinds a long answer mixes, so that rendering it costs what a real one does. */
const report = (): string => {
  let content = '# Report\n\n';
  for (let section = 1; content.length < REPORT_CHARS; section++) {
    content += [
      `## Section ${section}`,
      `The space holds *${section * 7}* objects that match, and the **oldest** is \`object-${section}\`.`,
      `- first finding ${section}\n- second finding ${section}\n- third finding ${section}`,
      `\`\`\`ts\nconst value${section} = await query(${section});\n\`\`\``,
      '',
    ].join('\n\n');
  }
  return `${content}The report is complete.`;
};

/** Tool calls to `toolName` since the user's latest prompt. */
export const countTurnsSincePrompt = (prompt: Prompt.Prompt, toolName: string): number =>
  prompt.content
    .slice(latestPromptIndex(prompt) + 1)
    .reduce(
      (count, message) =>
        message.role === 'assistant'
          ? count + message.content.filter((part) => part.type === 'tool-call' && part.name === toolName).length
          : count,
      0,
    );

/**
 * Gives a rendered turn time to be seen: a zero-latency model finishes 20 turns inside one frame,
 * which measures nothing a user would feel of a real stream.
 */
const TURN_DELAY = '250 millis';

const generate: ScriptedLanguageModel.ScriptedTurnGenerator = (request) => {
  // Titles, summaries and other side calls offer no tools; answer them rather than emitting a call
  // nobody can dispatch.
  if (!request.tools.includes(QUERY_TOOL)) {
    return { parts: [text('Scripted conversation')] };
  }

  const asked = requestOf(request.prompt);
  if (asked === REPORT) {
    return { delay: TURN_DELAY, pace: REPORT_PACE, parts: [text(report())] };
  }

  const turns = asked ? NAMED_SURVEY_TURNS : SCRIPTED_QUERY_TURNS;
  const turn = countTurnsSincePrompt(request.prompt, QUERY_TOOL);
  if (turn >= turns) {
    return {
      delay: TURN_DELAY,
      parts: [
        reasoning(`All ${turns} queries returned; summarizing.`),
        text(
          `Done — ran ${turns} database queries across ${QUERIES.length} query shapes.${
            asked ? ` Finished: ${asked}` : ''
          }`,
        ),
      ],
    };
  }

  const query = QUERIES[turn % QUERIES.length];
  return {
    delay: TURN_DELAY,
    parts: [
      reasoning(`Turn ${turn + 1} of ${turns}: the next thing to check is ${query.label}.`),
      text(`<status>Querying ${query.label} (${turn + 1}/${turns})</status>`),
      toolCall(QUERY_TOOL, query.input),
    ],
  };
};

/**
 * One model shared by every resolution, like `scriptedAiServiceMiddleware`; the generator keeps no
 * cursor, so the share only saves reconstructing it.
 */
const model = Effect.runSync(Effect.cached(ScriptedLanguageModel.makeScriptedLanguageModel(generate)));

export const makeScriptedModel = () => Effect.succeed(Layer.effect(LanguageModel.LanguageModel, model));
