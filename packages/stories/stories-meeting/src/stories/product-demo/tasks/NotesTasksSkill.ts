//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import * as MeetingOperation from '@dxos/plugin-meeting/MeetingOperation';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { trim } from '@dxos/util';

export const key = 'com.example.skill.meetingNotesTasks';

/** The heading the call's tasks are kept under in the meeting's notes. */
export const HEADING = '## Tasks';

/**
 * The generic object verbs: a meeting's notes are a bare `Text`, which the markdown skill's edit tool does not take
 * (it edits an object that holds a `content` reference).
 */
export const operations: readonly Operation.Definition.Any[] = [SpaceOperation.GetObjects, SpaceOperation.UpdateObject];

const tool = Skill.toolName;

/**
 * Tells the meeting's agent to keep the call's action items in the meeting's own notes, as a Markdown checklist,
 * rather than as task objects. The whole mechanism is this instruction: the tools it names are the space's own.
 */
export const make = (): Skill.Skill =>
  Skill.make({
    key,
    name: 'Meeting notes tasks',
    description:
      "Keeps a meeting's action items in the meeting's own notes, as a Markdown checklist under a " +
      `\`${HEADING}\` heading, instead of creating task objects.`,
    tools: Skill.toolDefinitions({ operations }),
    instructions: Template.make({
      source: trim`
        In this meeting, action items live in the meeting's own notes, written as Markdown. When someone asks you to
        track, complete or change a task, edit the notes. Do not create task or project objects.

        The notes are the Text object the meeting's \`notes\` field refers to. Read the meeting (the \`meeting\`
        reference in the header) with ${tool(SpaceOperation.GetObjects)} to get that reference. Read the notes the same
        way before every change, because people edit them during the call.

        Keep the tasks under a \`${HEADING}\` heading, one checklist item for each task, with the owner and the due date
        in the text:

        \`- [ ] **Owner**: what they will do (due Friday)\`

        - If the notes have no \`${HEADING}\` heading, add one at the end.
        - To add a task, append an item to the list.
        - To complete a task, change its \`- [ ]\` to \`- [x]\`.
        - To change a task, edit its line.
        - "The first one" and the like count the items in list order.
        - Leave everything else in the notes exactly as it is.

        Write the notes back with ${tool(SpaceOperation.UpdateObject)}: \`object\` is the notes reference, and
        \`properties\` is \`{ "content": "<the whole Markdown text>" }\`. Then say what you did in the meeting with
        ${tool(MeetingOperation.Reply)}.
      `,
    }),
  });

/** What a plugin contributes to register the skill; the story contributes it as a capability. */
export const definition: Skill.Definition = { key, make, operations };
