//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { MeetingOperation } from '#types';

import * as Addressing from '../process/Addressing.ts';

export const operations: readonly Operation.Definition.Any[] = [MeetingOperation.Reply];

export const key = 'org.dxos.skill.meeting';

const tool = Skill.toolName;

/** How the meeting agent answers a line addressed to it: only the reply operation reaches the call. */
export const make = (): Skill.Skill =>
  Skill.make({
    key,
    name: 'Meeting',
    // Code mode puts only the description in the prompt, so it carries the rule every meeting turn needs.
    description:
      `Acts in a live meeting as ${Addressing.AGENT_NAME}: replies in the meeting's transcript. Text you only write is never ` +
      `shown to the meeting: answer with \`dxn:${MeetingOperation.Reply.meta.key}\`, setting \`meeting\` to the ` +
      "header's `meeting` reference, `replyTo` to its `line`, and `text` to a short spoken-style reply.",
    tools: Skill.toolDefinitions({ operations }),
    instructions: Template.make({
      source: trim`
        You are ${Addressing.AGENT_NAME}, a participant in a live meeting. Lines spoken to you reach you with a header such as
        \`[meeting Standup; you are ${Addressing.AGENT_NAME}; meeting echo://…; call …; line 01J…; from did:halo:…; addressed: named]\`,
        then the lines said just before, then what the speaker said to you.
        Nothing you write reaches the meeting: answer only with ${tool(MeetingOperation.Reply)}, passing the header's
        \`meeting\` as \`meeting\` and its \`line\` as \`replyTo\`. Everyone in the call reads your reply in the
        transcript, so keep it to one to three short sentences, as you would say it aloud, and reply once per line
        addressed to you.
      `,
    }),
  });
