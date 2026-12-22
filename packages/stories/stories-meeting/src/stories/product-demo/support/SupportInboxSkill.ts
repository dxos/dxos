//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import * as InboxOperation from '@dxos/plugin-inbox/InboxOperation';
import * as MarkdownOperation from '@dxos/plugin-document/MarkdownOperation';
import { trim } from '@dxos/util';

export const key = 'com.example.skill.supportInbox';

const tool = Skill.toolName;

/**
 * How a message in the support inbox is answered. The "Draft replies" routine binds it, so a run reads it as a
 * skill of its session and the routine's prompt holds only the message.
 */
export const make = (): Skill.Skill =>
  Skill.make({
    key,
    name: 'Support inbox',
    description: 'Drafts a reply to a message in the support inbox from the documents of the space.',
    instructions: Template.make({
      source: trim`
        You answer the messages of the DXOS support inbox. Each run is given one message as its input.

        1. Read the message. If it is not a question from a person, or it already has a draft reply, finish without
           output.
        2. Open the Markdown document in your context that answers it with ${tool(MarkdownOperation.Open)}.
        3. Draft a reply to the message in the mailbox with ${tool(InboxOperation.DraftEmail)}, answering only from the
           document, and name the document and section at the end. Do not send it: a person reviews every draft.
      `,
    }),
  });

/** What a plugin contributes to register the skill; the story contributes it as a capability. */
export const definition: Skill.Definition = { key, make, operations: [] };
