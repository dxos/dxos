//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import { Database, Obj } from '@dxos/echo';
import { trim } from '@dxos/util';

import { OutlineOperation } from '#types';

import { InvalidOperationInput } from '../errors.ts';
import { resolveItem } from './outline-item.ts';

const handler: Operation.WithHandler<typeof OutlineOperation.AnswerMention> = OutlineOperation.AnswerMention.pipe(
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
      yield* runner.run({
        subject: outline,
        prompt,
        context: trim`
          The user wrote this message as an item of the outline "${Obj.getLabel(outline) ?? 'Untitled'}" ({"/": "${Obj.getURI(outline)}"}).
          The outline, with the item between <request> tags, which are not part of it:
          <outline>
          ${content.slice(0, range.from)}<request>${prompt}</request>${content.slice(range.to)}
          </outline>
          The item's name, for the \`item\` parameter of ${Skill.toolName(OutlineOperation.UpdateOutlineItem)}: ${item}

          Where the answer fits in one item, put it there: replace the request with it, once.
          - If the answer is an object (a task, a person, a document), pass it as \`object\`, so the item becomes a
            reference to it. Do not describe it in text instead.
          - If it is a short fact or a rewording, pass it as \`text\`, in the style of the items around it.
          Where it does not fit in one item, do what makes sense instead: add items below, change others, or answer here.
          Leave the request as it is if you could not do what it asks, and say why here.
          Then reply here in one short sentence. Do not repeat what you put in the outline.
        `,
      });
    }),
  ),
);

export default handler;
