//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { OutlineOperation } from '#types';

export const key = 'org.dxos.skill.outline';

export const make = (): Skill.Skill =>
  Skill.make({
    key,
    name: 'Outline',
    description: 'Read and edit outlines: nested lists of notes, checkboxes and references to objects.',
    tools: Skill.toolDefinitions({
      operations: [OutlineOperation.GetOutline, OutlineOperation.UpdateOutline, OutlineOperation.UpdateOutlineItem],
    }),
    instructions: Template.make({
      source: trim`
        {{! Outline }}

        An outline is a markdown list. Each item is one line: "- " for a note, "- [ ] " or "- [x] " for a checkbox.
        Two spaces of indentation make an item a child of the one above it.
        An item that is only a link to an object, such as "- [Title](echo:...)", shows as a live reference to it.
        If that object is a view, its results show below it by themselves: never write children under it.

        - Read the outline with ${Skill.toolName(OutlineOperation.GetOutline)} before you change it: the user edits it too.
        - To check, uncheck or append checkboxes, call ${Skill.toolName(OutlineOperation.UpdateOutline)} with \`items\`.
        - To reword one item and nest new items under it, call ${Skill.toolName(OutlineOperation.UpdateOutlineItem)} when
          you were given the item's name.
        - To add, move, nest, reword or remove items, call ${Skill.toolName(OutlineOperation.UpdateOutline)} with
          \`content\`: the whole markdown, with every item you were not asked to change exactly as it was.
        - Refer to an object by its link, not by retyping its title.
        - When asked to change the outline, change it. Do not paste the new version into your reply; say in one sentence
          what you changed.
      `,
    }),
    agentCanEnable: true,
  });
