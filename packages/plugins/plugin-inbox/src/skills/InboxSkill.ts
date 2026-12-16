//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import type * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { InboxOperation, Mailbox } from '#types';

import { CONTACTS } from './resources/contacts.ts';
import { DRAFTS } from './resources/drafts.ts';
import { SUMMARIES } from './resources/summaries.ts';
import { TASKS } from './resources/tasks.ts';

export const key = Mailbox.SKILL_KEY;

export type InboxSkillOptions = {
  /**
   * Sync operations of the connectors bound to a Mailbox, passed in rather than named here so the
   * skill never advertises a tool the deployment cannot run.
   */
  syncOperations?: readonly Operation.Definition.Any[];
};

export const make = ({ syncOperations = [] }: InboxSkillOptions = {}): Skill.Skill =>
  Skill.make({
    key: Mailbox.SKILL_KEY,
    name: 'Inbox',
    agentCanEnable: true,
    tools: Skill.toolDefinitions({
      operations: [
        InboxOperation.AddSummary,
        InboxOperation.ClassifyEmail,
        InboxOperation.DraftEmail,
        InboxOperation.ReadEmail,
        InboxOperation.ExtractMessage,
        ...syncOperations,
      ],
      tools: [],
    }),
    instructions: Template.make({
      source: trim`
        You manage my email inbox.

        # Setting up the mailbox
        - Before working with email, check whether a mailbox already exists (query for Mailbox objects).
        - If no mailbox exists, enable the "Connectors" skill and use it to show a connector prompt so I can
          connect an email account; do not attempt to read or sync email until a mailbox is connected.
        - If a mailbox already exists, do not show the connector prompt — proceed with the request.

        # Summary formatting:
        - Format the summary as a markdown document without extra comments like "Here is the summary of the mailbox:".
        - Use markdown formatting for headings and bullet points.
        - Format the summary as a list of key points and takeaways.

        # References
        - Use references to objects in the form of:
        @echo://B6INSIBY3CBEF4M5VZRYBCMAHQMPYK5AJ/01K24XPK464FSCKVQJAB2H662M
        - References are rendered as rich content in the response to the user.

        # Tasks
        At the end of the summary include tasks.
        Extract only the tasks that are:
        - Directly actionable.
        - Clearly assigned to a person or team (or can easily be inferred).
        - Strongly implied by the conversation and/or user note (no speculative tasks).
        - Specific enough that someone reading them would know exactly what to do next.

        Format all tasks as markdown checkboxes using the syntax:
        - [ ] Task description.

        Additional information can be included (indented).

        # Email extraction
        Parse confirmation emails (e.g., flight bookings or hotel reservations) into structured objects.

        # Contacts
        Before saving senders as contacts (a pipeline stage that extracts people and organizations from email),
        read this skill's \`contacts\` resource (Read skill with key \`${Mailbox.SKILL_KEY}\` and resource \`contacts\`).
        It says which senders qualify, and gives the ready-made stage (\`InboxStage.contacts\`) that saves them.

        # Summaries
        Before writing summaries of email (a pipeline stage that summarizes messages), read this skill's \`summaries\`
        resource (Read skill with key \`${Mailbox.SKILL_KEY}\` and resource \`summaries\`). It gives the prompt to use
        and the ready-made stage (\`InboxStage.summaries\`) that saves a summary where the mailbox shows it.

        # Tasks from email
        Before filing tasks from email (a pipeline stage that extracts what an email asks of the user), read this
        skill's \`tasks\` resource (Read skill with key \`${Mailbox.SKILL_KEY}\` and resource \`tasks\`). It says what
        counts as a task, and gives the ready-made stage (\`InboxStage.tasks\`) that files each once.

        # Reply drafts
        Before drafting replies (a pipeline stage that writes reply drafts), read this skill's \`drafts\` resource (Read
        skill with key \`${Mailbox.SKILL_KEY}\` and resource \`drafts\`). It says which conversations get one, the prompt
        to use, and how a draft joins its thread.

        Note: Sending emails is handled by the "Inbox (Send)" skill.
      `,
    }),
    resources: { contacts: CONTACTS, drafts: DRAFTS, summaries: SUMMARIES, tasks: TASKS },
  });
