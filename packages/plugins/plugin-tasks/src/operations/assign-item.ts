//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Operation from '@dxos/compute/Operation';
import * as Project from '@dxos/compute/Project';
import * as Skill from '@dxos/compute/Skill';
import { Database, Obj } from '@dxos/echo';
import { trim } from '@dxos/util';

import { OutlineOperation } from '#types';

import { InvalidOperationInput } from '../errors.ts';
import { resolveItem } from './outline-item.ts';

const handler: Operation.WithHandler<typeof OutlineOperation.AssignItem> = OutlineOperation.AssignItem.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ outline: outlineRef, item }) {
      const [runner] = yield* Capability.getAll(AppCapabilities.CompanionAgentRunner);
      if (!runner) {
        return;
      }

      const outline = yield* Database.load(outlineRef);
      const { content } = yield* Database.load(outline.content);
      const range = resolveItem(yield* Database.load(outline.content), item);
      if (!range) {
        return yield* Effect.fail(new InvalidOperationInput({ message: 'The item is no longer in the outline.' }));
      }

      const prompt = content.slice(range.from, range.to);
      // A project has one main session, so an item of its outline goes there rather than to a session of the outline's.
      const parent = Obj.getParent(outline);
      const subject = Obj.instanceOf(Project.Project, parent) ? parent : outline;

      yield* runner.run({
        subject,
        prompt,
        context: trim`
          The user assigned you this message, an item of the outline "${Obj.getLabel(outline) ?? 'Untitled'}" ({"/": "${Obj.getURI(outline)}"}).
          The outline, with the item between <request> tags, which are not part of it:
          <outline>
          ${content.slice(0, range.from)}<request>${prompt}</request>${content.slice(range.to)}
          </outline>
          The item's name, for the \`item\` parameter of ${Skill.toolName(OutlineOperation.UpdateOutlineItem)}: ${item}

          Do what the item asks. If it is a task to do, do it, and leave the item's text as it is.
          If it asks for something, put the answer in the item where it makes sense: replace the request with it, once.
          - If the answer is an object (a task, a person, a document), pass it as \`object\`, so the item becomes a
            reference to it. Do not describe it in text instead.
          - If it is a short fact or a rewording, pass it as \`text\`, in the style of the items around it.
          - If it is several things (a list, steps, a breakdown, search results), nest them under the item with
            \`children\`, and pass a short title for them as \`text\` in place of the request, such as "Launch risks".
            Link the ones that are objects. Never nest items under a reference to a view.
          Where none of these fits, do what makes sense instead: change other items, or answer here.
          Leave the request as it is if you could not do what it asks, and say why here.
          Then reply here in one short sentence. Do not repeat what you put in the outline.
        `,
      });
    }),
  ),
);

export default handler;
